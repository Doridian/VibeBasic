// What the AI has written so far, in one line, for the waiting dialog: worked out from the streamed answer itself, with no
// request of its own. A JSON answer (form ops, the wizard's plan) gets its sections with how many items each holds and the
// place being written ("controls › item 7 › purpose"), VB code its lines and procedures, prose its words. A runaway answer
// shows here at once: a section that keeps growing, or one item with hundreds of keys.
import { stripThinking } from './clean';

export interface AnswerProgress { sofar: string; at: string }

/** An object holds more keys than this: the count goes into the place ("(412 keys)"). */
const MANY_KEYS = 20;
const MAX_NAME = 40;
const short = (s: string) => (s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 3)}...` : s);
const n = (v: number) => v.toLocaleString('en-US');

/** The line for a partial answer, or null before it has started. */
export function answerProgress(answer: string): AnswerProgress | null {
  let text = stripThinking(answer).trim();
  if (!text) return null;
  const fence = /^```[^\n]*\n?/.exec(text);
  if (fence) text = text.slice(fence[0].length).replace(/```[\s\S]*$/, '');
  if (/^[{[]/.test(text)) return jsonProgress(text);
  if (fence || /^\s*(?:(?:Public|Private|Friend|Static)\s+)*(?:Sub|Function|Property|Dim|Const|Option)\b/im.test(text)) return codeProgress(text);
  const words = text.split(/\s+/).filter(Boolean).length;
  return { sofar: `${n(words)} ${words === 1 ? 'word' : 'words'}`, at: 'text' };
}

/** What is being written at the place the answer has come to: a form (ops), code, a plan, or plain text (for the animation). */
export function workKind(p: AnswerProgress | null): 'form' | 'code' | 'plan' | 'text' | null {
  if (!p) return null;
  if (p.at === 'text') return 'text';
  if (/^[\d,]+ lines?, [\d,]+ procedures?$/.test(p.sofar)) return 'code';
  const root = p.at.split(' › ')[0];
  if (root === 'ops') return 'form';
  if (root === 'code') return 'code';
  if (root === 'explanation' || root === 'summary') return 'text';
  if (root === 'done' || root === 'start') return /^ops\b/.test(p.sofar) ? 'form' : 'plan';
  return 'plan';
}

/** VB code: its lines and procedures, and the procedure being written. */
function codeProgress(code: string): AnswerProgress {
  const lines = code.split('\n').filter(l => l.trim()).length;
  let procs = 0, open: string | null = null;
  for (const line of code.split('\n')) {
    const start = /^\s*(?:(?:Public|Private|Friend|Static)\s+)*(Sub|Function|Property\s+(?:Get|Let|Set))\s+(\w+)/i.exec(line);
    if (start) { procs++; open = `${start[1].replace(/\s+/g, ' ')} ${start[2]}`; }
    else if (/^\s*End\s+(Sub|Function|Property)\b/i.test(line)) open = null;
  }
  return { sofar: `${n(lines)} ${lines === 1 ? 'line' : 'lines'}, ${n(procs)} ${procs === 1 ? 'procedure' : 'procedures'}`, at: open ?? 'declarations' };
}

type Frame = { kind: 'obj' | 'arr'; count: number; lastKey: string | null; expectKey: boolean; expectValue: boolean };
type Section = { key: string; frame?: Frame; lines: number; ops: Map<string, number> };

/**
 * A JSON answer, read as far as it goes (it is unfinished): the top-level keys with the size of their value (items of an
 * array, keys of an object, lines of a long string; the kinds of ops of an "ops" array), and the path to where it ends.
 */
function jsonProgress(json: string): AnswerProgress {
  const stack: Frame[] = [];
  const sections: Section[] = [];
  /** The root key whose value is being read (an object, so the loop below sees what valueStarts sets). */
  const cur: { section: Section | null } = { section: null };
  let inString = false, escaped = false, isKey = false, buf = '';
  /** A value begins in the top frame: an array counts an item, an object's value belongs to its last key. */
  const valueStarts = () => {
    const top = stack[stack.length - 1];
    if (top?.kind === 'arr' && top.expectValue) { top.count++; top.expectValue = false; }
    // a value directly in the root object starts that key's section
    if (stack.length === 1 && top.kind === 'obj' && top.lastKey !== null) {
      cur.section = { key: top.lastKey, lines: 0, ops: new Map() };
      sections.push(cur.section);
    }
  };
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inString) {
      if (escaped) { escaped = false; if (c === 'n' && !isKey && stack.length === 1 && cur.section) cur.section.lines++; }
      else if (c === '\\') escaped = true;
      else if (c === '"') {
        inString = false;
        const top = stack[stack.length - 1];
        if (isKey) { top.count++; top.lastKey = buf; top.expectKey = false; }
        // "op": "add" in an item of a root array: counted by kind
        else if (stack.length === 3 && top.kind === 'obj' && top.lastKey === 'op' && cur.section && buf) cur.section.ops.set(buf, (cur.section.ops.get(buf) ?? 0) + 1);
      } else if (buf.length < 200) buf += c;
      continue;
    }
    if (/\s/.test(c) || c === ':') continue;
    const top = stack[stack.length - 1];
    if (c === '"') {
      isKey = top?.kind === 'obj' && top.expectKey;
      if (!isKey) valueStarts();
      inString = true; buf = '';
    } else if (c === '{' || c === '[') {
      if (top) valueStarts();
      const frame: Frame = { kind: c === '{' ? 'obj' : 'arr', count: 0, lastKey: null, expectKey: c === '{', expectValue: c === '[' };
      if (stack.length === 1 && cur.section && !cur.section.frame) cur.section.frame = frame;
      stack.push(frame);
    } else if (c === '}' || c === ']') {
      stack.pop();
    } else if (c === ',') {
      if (top?.kind === 'obj') top.expectKey = true; else if (top) top.expectValue = true;
    } else if (top && (top.kind === 'arr' ? top.expectValue : !top.expectKey)) {
      // a number, true, false or null
      valueStarts();
      while (i + 1 < json.length && /[\w.+-]/.test(json[i + 1])) i++;
    }
  }
  const root = stack[0];
  const describe = (s: Section): string => {
    const f = s.frame;
    if (!f) return s.lines > 0 ? `${short(s.key)} ${n(s.lines + 1)} lines` : short(s.key);
    if (f.kind === 'obj') return `${short(s.key)} ${n(f.count)} ${f.count === 1 ? 'key' : 'keys'}`;
    const kinds = [...s.ops].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${n(v)} ${short(k)}`).join(', ');
    return `${short(s.key)} ${n(f.count)}${kinds ? ` (${kinds})` : ''}`;
  };
  const sofar = sections.length ? sections.map(describe).join(' · ')
    : root?.kind === 'arr' ? `${n(root.count)} ${root.count === 1 ? 'item' : 'items'}` : 'starting';
  // the place: each object's last key and each array's item number, from the root inwards
  const parts: string[] = [];
  const inner = stack[stack.length - 1];
  for (const f of stack) {
    if (f.kind === 'arr') parts.push(`item ${n(Math.max(1, f.count))}`);
    // a key the answer ends inside is the place, as far as it came
    else if (f === inner && inString && isKey) parts.push(short(buf));
    else if (f.lastKey !== null) parts.push(short(f.lastKey));
  }
  const many = inner?.kind === 'obj' && inner.count > MANY_KEYS ? ` (${n(inner.count)} keys)` : '';
  return { sofar, at: stack.length ? `${parts.join(' › ') || 'start'}${many}` : 'done' };
}
