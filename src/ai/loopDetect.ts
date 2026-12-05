// Endless repetition in a streamed AI answer: the same block over and over (seen on a quantized Qwen with a form picture:
// `{"op":"form","props":{...}},` until max_tokens or Cancel). The answer and the thinking are watched separately.

/** The shortest and longest block that counts as a loop. */
export const MIN_PERIOD = 16, MAX_PERIOD = 800;
/** Only the end of the text is looked at, and only after this many new characters. */
export const LOOP_WINDOW = 4000, LOOP_CHECK_EVERY = 500;
/** The repeated stretch must be at least this long, so a few identical short lines in real code never count. */
const MIN_SPAN = 256;
/**
 * A block that is itself a run of something shorter than MIN_PERIOD ("End If End If ", "=====", "STOP STOP ") needs a longer
 * stretch: a few End Ifs or a banner comment are normal, a word repeated for 600 characters is not.
 */
const SHORT_SPAN = 600;
const SHORT_PERIOD = MIN_PERIOD - 1;

/** How many characters at the end of `s` repeat with period `p` (s[i] === s[i - p]), looking back at most `max`. */
function periodicRun(s: string, p: number, max: number): number {
  const n = s.length;
  let k = 0;
  while (k < max && n - 1 - k - p >= 0 && s.charCodeAt(n - 1 - k) === s.charCodeAt(n - 1 - k - p)) k++;
  return k;
}

/** Whether `block` repeats with a period shorter than MIN_PERIOD over its whole length. */
function short(block: string): boolean {
  for (let q = 1; q <= SHORT_PERIOD && q < block.length; q++) {
    let ok = true;
    for (let i = q; i < block.length && ok; i++) ok = block.charCodeAt(i) === block.charCodeAt(i - q);
    if (ok) return true;
  }
  return false;
}

/**
 * The loop at the end of `text`, or null: one block of 16-800 characters repeated at least 4 times in a row (3 times from
 * 200 characters on), whitespace-normalised, over at least 256 characters (600 when the block is a run of something shorter).
 * The text may end inside the next copy of the block. Blocks that differ anywhere (other names, numbers or list items) never count.
 */
export function findLoop(text: string): { period: number; repeats: number } | null {
  const s = text.slice(-LOOP_WINDOW).replace(/\s+/g, ' ');
  for (let p = MIN_PERIOD; p <= MAX_PERIOD && 3 * p <= s.length; p++) {
    const need = Math.max(p >= 200 ? 3 : 4, Math.ceil(MIN_SPAN / p));
    // the stretch is the run plus the first copy it is compared against
    if (periodicRun(s, p, (need - 1) * p) < (need - 1) * p) continue;
    if (short(s.slice(-p)) && periodicRun(s, p, SHORT_SPAN) + p < SHORT_SPAN) continue;
    return { period: p, repeats: Math.floor((periodicRun(s, p, s.length) + p) / p) };
  }
  return null;
}

// A counting loop: the same block with one number going up by 1 each time (seen live on a quantized Qwen planning a program:
// `"purpose heath1": "", "purpose heath2": "", ...` for 50,000 tokens). Real code and form ops do that too (60 AddItem lines,
// Text1 to Text80), so it needs far more copies than an exact loop, and every other number must stay the same: a column of
// labels whose Top grows by 360 never counts.

/** How many copies in a row make a counting loop, and the window they are looked for in. */
export const COUNT_REPEATS = 100, COUNT_WINDOW = 12000;
/** The shortest and longest block of a counting loop. */
const COUNT_MIN_PERIOD = 6, COUNT_MAX_PERIOD = Math.floor(COUNT_WINDOW / COUNT_REPEATS);

/**
 * The counting loop at the end of `text`, or null: one block of 6-120 characters repeated at least 100 times in a row,
 * whitespace-normalised, the same in each copy but for numbers, where each number either stays the same or goes up by
 * exactly 1 from one copy to the next, and at least one goes up.
 */
export function findCountingLoop(text: string): { period: number; repeats: number } | null {
  // every run of digits becomes '#', and its value is kept by its position
  const values = new Map<number, number>();
  let s = '';
  for (const m of text.slice(-COUNT_WINDOW).matchAll(/(\s+)|(\d+)|([^\s\d]+)/g)) {
    if (m[1] !== undefined) s += ' ';
    else if (m[2] !== undefined) { values.set(s.length, m[2].length > 15 ? NaN : Number(m[2])); s += '#'; }
    else s += m[3];
  }
  const n = s.length;
  for (let p = COUNT_MIN_PERIOD; p <= COUNT_MAX_PERIOD && COUNT_REPEATS * p <= n; p++) {
    if (periodicRun(s, p, (COUNT_REPEATS - 1) * p) < (COUNT_REPEATS - 1) * p) continue;
    const block = s.slice(-p);
    const slots: number[] = [];
    for (let i = 0; i < p; i++) if (block[i] === '#') slots.push(i);
    if (!slots.length) continue;   // an exact loop: findLoop's business
    // copy j starts at n - (j + 1) * p; the newest copy may end inside a number, so the comparison starts one copy back
    const copies = Math.floor((periodicRun(s, p, n) + p) / p);
    const at = (j: number, k: number) => values.get(n - (j + 1) * p + slots[k]) ?? NaN;
    const step = slots.map((_, k) => at(1, k) - at(2, k));
    if (!step.every(d => d === 0 || d === 1) || !step.includes(1)) continue;
    let repeats = 2;
    // the oldest copy may start inside a number cut by the window: it is never compared
    for (let j = 2; j + 1 < copies - 1 && step.every((d, k) => at(j, k) - at(j + 1, k) === d); j++) repeats++;
    if (repeats >= COUNT_REPEATS) return { period: p, repeats };
  }
  return null;
}

/** Watches one request's stream: `add` is true once the answer or the thinking has started to loop. */
export class LoopWatch {
  private text: Record<'content' | 'reasoning', string> = { content: '', reasoning: '' };
  private checked: Record<'content' | 'reasoning', number> = { content: 0, reasoning: 0 };
  looped: 'content' | 'reasoning' | null = null;

  add(kind: 'content' | 'reasoning', delta: string): boolean {
    if (this.looped) return true;
    // only the windows are ever looked at, so older text is dropped
    let t = this.text[kind] + delta;
    if (t.length > 2 * COUNT_WINDOW) { this.checked[kind] -= t.length - COUNT_WINDOW; t = t.slice(-COUNT_WINDOW); }
    this.text[kind] = t;
    if (t.length - this.checked[kind] < LOOP_CHECK_EVERY) return false;
    this.checked[kind] = t.length;
    if (findLoop(t) || findCountingLoop(t)) this.looped = kind;
    return this.looped !== null;
  }
}
