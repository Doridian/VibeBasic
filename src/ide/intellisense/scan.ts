// The scanner: reads the code before the cursor and says what the user is typing: a member of a chain (`rs.Fields("x").Va`), an
// argument of a call, a type after `As`, a value after `=`, or a plain word. Pure functions over the document text and a
// position; each answers null inside a string or a comment. A line continuation (` _` at the end of a line) joins lines.

import { builtin } from './catalog';

export interface MemberContext { chain: string[]; prefix: string; from: number; withLeading: boolean }
export interface CallContext { callee: string[]; argIndex: number; paren: boolean; openPos: number }

/** The statement the position is in, up to the position: `code` with strings blanked (same length as `plain`), `plain` with them kept. */
interface Stmt { start: number; code: string; plain: string; inString: boolean; inComment: boolean }

const WORD = /\w/;
const isWord = (c: string | undefined) => c !== undefined && WORD.test(c);
const isIdentStart = (c: string | undefined) => c !== undefined && /[A-Za-z_]/.test(c);

/** Where the line a position is on starts. */
function lineStart(text: string, pos: number): number {
  return text.lastIndexOf('\n', pos - 1) + 1;
}

/** True when the code of a line (comment cut) ends with a continuation mark. */
function continues(line: string): boolean {
  const code = cutComment(line).replace(/\s+$/, '');
  return /(^|\s)_$/.test(code);
}

/** The line without its comment (a quote outside a string, or a `Rem` statement). */
function cutComment(line: string): string {
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inStr = !inStr;
    else if (!inStr && c === "'") return line.slice(0, i);
    else if (!inStr && (c === 'R' || c === 'r') && /^rem(?!\w)/i.test(line.slice(i)) && /^\s*(?:\d+\s+)?$/.test(line.slice(0, i))) return line.slice(0, i);
  }
  return line;
}

function statementAt(text: string, pos: number): Stmt {
  let start = lineStart(text, pos);
  while (start > 0) {
    const prevStart = lineStart(text, start - 1);
    const prev = text.slice(prevStart, start - 1).replace(/\r$/, '');
    if (!continues(prev)) break;
    start = prevStart;
  }
  const src = text.slice(start, pos);
  const plain: string[] = [];
  const code: string[] = [];
  let inString = false;
  let inComment = false;
  let sinceColon = '';   // the code of this statement so far, to tell a `Rem` at its start
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inComment) { plain.push(' '); code.push(' '); continue; }
    if (c === '\n' || c === '\r') {
      // A newline inside the statement is a continuation: blank the `_` before it and the newline itself.
      if (c === '\n') {
        let j = code.length - 1;
        while (j >= 0 && /[ \t\r]/.test(code[j])) j--;
        if (j >= 0 && code[j] === '_') { plain[j] = ' '; code[j] = ' '; }
      }
      plain.push(' '); code.push(' ');
      continue;
    }
    if (inString) {
      plain.push(c);
      if (c === '"') { inString = false; code.push('"'); } else code.push(' ');
      continue;
    }
    if (c === '"') { inString = true; plain.push(c); code.push(c); sinceColon += c; continue; }
    if (c === "'" || ((c === 'R' || c === 'r') && /^rem\s/i.test(src.slice(i, i + 4)) && /^\s*(?:\d+\s+)?$/.test(sinceColon))) {
      inComment = true; plain.push(' '); code.push(' ');
      continue;
    }
    plain.push(c); code.push(c);
    if (c === ':') sinceColon = ''; else sinceColon += c;
  }
  return { start, code: code.join(''), plain: plain.join(''), inString, inComment };
}

/** The index of the `(` that closes at `close` (a `)`), or -1. `code` has its strings blanked. */
function openOf(code: string, close: number): number {
  let depth = 0;
  for (let i = close; i >= 0; i--) {
    if (code[i] === ')') depth++;
    else if (code[i] === '(') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/**
 * Reads the member chain that ends just before `end` (its last character is the one before a dot or a word): `rs.Fields("x")`
 * gives `['rs', 'Fields("x")']`. `leading` is true when the chain starts with a dot (a With member), `start` where it starts.
 * Null when the text is no chain (a number, a `!` member, a grouping parenthesis).
 */
function chainBefore(s: Stmt, end: number): { segs: string[]; start: number; leading: boolean } | null {
  const { code, plain } = s;
  const segs: string[] = [];
  let i = end;
  for (;;) {
    const segEnd = i;
    let identEnd = i;
    if (code[i - 1] === ')') {
      identEnd = openOf(code, i - 1);
      if (identEnd < 0) return null;
    }
    let j = identEnd;
    while (j > 0 && isWord(code[j - 1])) j--;
    if (j === identEnd || !isIdentStart(code[j])) return null;
    segs.unshift(plain.slice(j, segEnd).trim());
    if (j > 0 && code[j - 1] === '!') return null;
    if (j > 0 && code[j - 1] === ')') return null;   // `a(1)(2)` is not understood
    if (code[j - 1] !== '.') return { segs, start: j, leading: false };
    const dot = j - 1;
    const before = code[dot - 1];
    if (isWord(before) || before === ')') { i = dot; continue; }
    return { segs, start: dot, leading: true };
  }
}

export function memberContext(text: string, pos: number): MemberContext | null {
  const s = statementAt(text, pos);
  if (s.inString || s.inComment) return null;
  const { code } = s;
  let k = code.length;
  while (k > 0 && isWord(code[k - 1])) k--;
  const prefix = code.slice(k);
  if (code[k - 1] !== '.') return null;
  if (prefix && !isIdentStart(prefix[0])) return null;
  const dot = k - 1;
  if (isWord(code[dot - 1]) || code[dot - 1] === ')') {
    const c = chainBefore(s, dot);
    if (!c) return null;
    if (c.leading && withTarget(text, pos) === null) return null;
    return { chain: c.segs, prefix, from: pos - prefix.length, withLeading: c.leading };
  }
  // A dot with nothing before it: a member of the With block.
  if (withTarget(text, pos) === null) return null;
  return { chain: [], prefix, from: pos - prefix.length, withLeading: true };
}

/** Splits an expression such as `Form1.Text1` or `.Fields("x")` into chain segments; null when it is not a pure member chain. */
function parseChain(expr: string): { segs: string[]; leading: boolean } | null {
  const e = expr.trim();
  const segs: string[] = [];
  let i = 0;
  const leading = e[0] === '.';
  if (leading) i = 1;
  for (;;) {
    const m = /^[A-Za-z_]\w*/.exec(e.slice(i));
    if (!m) return null;
    let j = i + m[0].length;
    if (e[j] === '(') {
      let depth = 0;
      let inStr = false;
      let k = j;
      for (; k < e.length; k++) {
        if (e[k] === '"') inStr = !inStr;
        else if (!inStr && e[k] === '(') depth++;
        else if (!inStr && e[k] === ')') { depth--; if (depth === 0) break; }
      }
      if (k >= e.length) return null;
      j = k + 1;
    }
    segs.push(e.slice(i, j));
    if (j === e.length) return { segs, leading };
    if (e[j] !== '.') return null;
    i = j + 1;
  }
}

const PROC_HEADER = /^\s*(?:(?:public|private|friend)\s+)?(?:static\s+)?(?:sub|function|property\s+(?:get|let|set))\b/i;

/** The chain of the innermost With block that is open at the position (null when none, or when it is not a plain chain). */
export function withTarget(text: string, pos: number): string[] | null {
  const cur = lineStart(text, pos);
  // Go back to the header of the procedure the position is in (or the top of the text).
  let from = cur;
  while (from > 0) {
    const prev = lineStart(text, from - 1);
    from = prev;
    if (PROC_HEADER.test(text.slice(prev, text.indexOf('\n', prev) === -1 ? text.length : text.indexOf('\n', prev)))) break;
  }
  const lines = text.slice(from, cur).split('\n');
  const stack: (string[] | null)[] = [];
  for (let n = 0; n < lines.length; n++) {
    let line = lines[n].replace(/\r$/, '');
    // Join continuation lines.
    while (continues(line) && n + 1 < lines.length) line = cutComment(line).replace(/\s*_\s*$/, ' ') + lines[++n].replace(/\r$/, '');
    const code = cutComment(line);
    if (PROC_HEADER.test(code)) { stack.length = 0; continue; }
    const w = /^\s*(?:\d+\s+)?with\s+(.+?)\s*$/i.exec(code);
    if (w) {
      const c = parseChain(w[1]);
      if (!c) stack.push(null);
      else if (c.leading) {
        const outer = stack[stack.length - 1];
        stack.push(outer ? [...outer, ...c.segs] : null);
      } else stack.push(c.segs);
    } else if (/^\s*(?:\d+\s+)?end\s+with\b/i.test(code)) stack.pop();
  }
  return stack.length ? stack[stack.length - 1] : null;
}

const NOT_CALLS = new Set(['if', 'elseif', 'else', 'while', 'wend', 'do', 'loop', 'until', 'for', 'next', 'select', 'case', 'with', 'end', 'set', 'let',
  'dim', 'redim', 'static', 'const', 'public', 'private', 'friend', 'global', 'option', 'sub', 'function', 'property', 'type', 'enum', 'declare',
  'implements', 'goto', 'gosub', 'return', 'resume', 'on', 'exit', 'then', 'to', 'step', 'call', 'and', 'or', 'not', 'xor', 'eqv', 'imp', 'mod',
  'is', 'like', 'in', 'new', 'as', 'byval', 'byref', 'optional', 'paramarray', 'event', 'raiseevent', 'stop']);

interface Frame { open: number; commas: number; callee: string[] | null; calleeLeading: boolean; coord?: boolean; pair?: boolean }

/** Where the part of a statement that matters starts: after the last `:` outside parentheses, a line number, `If .. Then` and the last `Else`. */
function statementBase(code: string): number {
  let base = 0;
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')') depth = Math.max(0, depth - 1);
    else if (code[i] === ':' && depth === 0 && code[i + 1] !== '=') base = i + 1;
  }
  const strip = (re: RegExp) => { const m = re.exec(code.slice(base)); if (m) base += m[0].length; };
  strip(/^\s*\d+\s+/);
  for (let round = 0; round < 2; round++) {
    strip(/^\s*(?:else\s+)?if\b.*?\bthen\b/i);
    // A single-line If: the statement after the last top-level Else is the one being typed.
    const rest = code.slice(base);
    let last = -1;
    for (const m of rest.matchAll(/\belse\b/gi)) {
      let d = 0;
      for (const c of rest.slice(0, m.index)) { if (c === '(') d++; else if (c === ')') d--; }
      if (d === 0) last = m.index! + 4;
    }
    if (last >= 0) base += last;
  }
  return base;
}

const DECLARATIONS = new Set(['dim', 'redim', 'private', 'public', 'static', 'const', 'global', 'friend', 'sub', 'function', 'property', 'declare', 'event']);
const DRAWING = /^\s*(?:call\s+)?(?:[A-Za-z_]\w*\.)*(?:line|pset|circle|scale)\s+(?!input\b)/i;

/** Gives the callee chain made absolute: a With-relative one gets the With target in front. */
function absolute(text: string, pos: number, segs: string[], leading: boolean): string[] | null {
  if (!leading) return segs;
  const w = withTarget(text, pos);
  return w ? [...w, ...segs] : null;
}

export function callContext(text: string, pos: number): CallContext | null {
  const s = statementAt(text, pos);
  if (s.inString || s.inComment) return null;
  const { code } = s;
  const base = statementBase(code);
  const frames: Frame[] = [];
  const top: Frame = { open: -1, commas: 0, callee: null, calleeLeading: false };
  frames.push(top);
  const firstWord = /^\s*(\w+)/.exec(code.slice(base))?.[1].toLowerCase() ?? '';
  if (DECLARATIONS.has(firstWord)) return null;
  // Line, PSet, Circle and Scale: the commas inside the coordinate parentheses and the `-` between two points separate arguments too.
  const drawing = DRAWING.test(code.slice(base));
  const isLine = /^\s*(?:call\s+)?(?:[A-Za-z_]\w*\.)*line\s/i.test(code.slice(base));
  let coordClose = -1;   // where the last coordinate pair closed
  const prevChar = (i: number) => { let j = i - 1; while (j >= base && code[j] === ' ') j--; return j; };
  for (let i = base; i < code.length; i++) {
    const c = code[i];
    const f = frames[frames.length - 1];
    if (c === '(') {
      const ch = isWord(code[i - 1]) || code[i - 1] === ')' ? chainBefore(s, i) : null;
      const isCall = !!ch && !NOT_CALLS.has(ch.segs[ch.segs.length - 1].toLowerCase());
      let coord = false;
      if (drawing && !isCall && frames.every(x => x === top || x.coord)) {
        const j = prevChar(i);
        const before = j >= base ? code.slice(0, j + 1) : '';
        coord = !(isWord(code[j]) || code[j] === ')') || /\bstep$/i.test(before) || /^\s*(?:call\s+)?(?:[A-Za-z_]\w*\.)*(?:line|pset|circle|scale)$/i.test(code.slice(base, j + 1));
      }
      frames.push({ open: i, commas: 0, callee: isCall ? ch!.segs : null, calleeLeading: isCall && ch!.leading, coord });
    } else if (c === ')') {
      if (frames.length > 1 && frames.pop()!.pair && frames.length === 1) coordClose = i;
    }
    else if (c === ',') { if (f.coord) f.pair = true; (f.coord ? top : f).commas++; }
    else if (c === '-' && drawing && f === top) {
      const j = prevChar(i);
      if (j === coordClose) top.commas++;
      else if (isLine && /^\s*(?:call\s+)?(?:[A-Za-z_]\w*\.)*line$/i.test(code.slice(base, j + 1))) top.commas += 2;
    }
  }
  for (let k = frames.length - 1; k > 0; k--) {
    const f = frames[k];
    if (!f.callee) continue;
    const callee = absolute(text, pos, f.callee, f.calleeLeading);
    return callee ? { callee, argIndex: f.commas, paren: true, openPos: s.start + f.open } : null;
  }
  // A statement call: `MsgBox "a", ` or `rs.AddNew x, `.
  const rest = code.slice(base);
  const m = /^(\s*)(?:call\s+)?(\.?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)(\s+)/i.exec(rest);
  if (!m) return null;
  const nameEnd = base + m[0].length - m[3].length;
  const args = code.slice(base + m[0].length);
  if (/^=/.test(args)) return null;
  let words = m[2];
  const leading = words.startsWith('.');
  if (leading) words = words.slice(1);
  const segs = words.split('.');
  if (!leading && segs.length === 1 && NOT_CALLS.has(segs[0].toLowerCase()) && !/^call$/i.test(segs[0])) return null;
  let argText = args;
  if (segs.length === 1 && !leading) {
    // `Line Input #1, x` and `Print #1, x`: the statements whose own entry has a `#` in its name.
    let name = segs[0];
    if (/^line$/i.test(name) && /^input\b/i.test(argText)) {
      name = 'Line Input';
      argText = argText.slice(5).replace(/^\s+/, '');
    }
    if (argText.startsWith('#') && builtin(`${name} #`)) segs[0] = `${name} #`;
    else if (name === 'Line Input') return null;
  }
  let commas = 0;
  if (drawing) commas = top.commas;
  else {
    let d = 0;
    for (const c of argText) {
      if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && d === 0) commas++;
    }
  }
  const callee = absolute(text, pos, segs, leading);
  return callee ? { callee, argIndex: commas, paren: false, openPos: s.start + nameEnd } : null;
}

export function asTypeContext(text: string, pos: number): { prefix: string; from: number } | null {
  const s = statementAt(text, pos);
  if (s.inString || s.inComment) return null;
  const m = /\bas\s+(?:new\s+)?(\w*)$/i.exec(s.code);
  if (!m) return null;
  if (m[1] && !isIdentStart(m[1][0])) return null;
  // `Open f For Input As #1` is not a type position, and a qualified type (`ADODB.Rec`) gets no list.
  if (/^\s*(?:open|name)\s+(?!as\b)\S/i.test(s.code.slice(statementBase(s.code)))) return null;
  if (s.code[s.code.length - m[1].length - 1] === '.') return null;
  return { prefix: m[1], from: pos - m[1].length };
}

export function assignContext(text: string, pos: number): { target: string[]; prefix: string; from: number } | null {
  const s = statementAt(text, pos);
  if (s.inString || s.inComment) return null;
  const { code } = s;
  let k = code.length;
  while (k > 0 && isWord(code[k - 1])) k--;
  const prefix = code.slice(k);
  if (prefix && !isIdentStart(prefix[0])) return null;
  let j = k;
  while (j > 0 && /[ \t]/.test(code[j - 1])) j--;
  if (code[j - 1] === '.') return null;
  if (code[j - 1] !== '=' && !(code[j - 1] === '>' && code[j - 2] === '<')) return null;
  j -= code[j - 1] === '>' ? 2 : 1;
  if (code[j - 1] === '<' || code[j - 1] === '>' || code[j - 1] === '=' || code[j - 1] === ':') return null;
  while (j > 0 && /[ \t]/.test(code[j - 1])) j--;
  const c = chainBefore(s, j);
  if (!c) return null;
  const target = absolute(text, pos, c.segs, c.leading);
  return target ? { target, prefix, from: pos - prefix.length } : null;
}

export function wordContext(text: string, pos: number): { prefix: string; from: number } | null {
  const s = statementAt(text, pos);
  if (s.inString || s.inComment) return null;
  let k = s.code.length;
  while (k > 0 && isWord(s.code[k - 1])) k--;
  const prefix = s.code.slice(k);
  if (prefix && !isIdentStart(prefix[0])) return null;
  if (s.code[k - 1] === '.' || s.code[k - 1] === '!') return null;
  return { prefix, from: pos - prefix.length };
}
