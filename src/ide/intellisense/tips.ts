// The tips of the code window. Parameter Info: above the line of a call, the call's signature with the parameter being typed in
// bold and the explanation below; it opens on `(`, on a space after a call's name and on `,`, follows the cursor, and closes after
// `)`, at the end of the statement and on Escape. Quick Info: what a name is (a variable's type and declaration line, a
// procedure's signature, a built-in's or member's signature and explanation, a constant's value), on hover and with Ctrl+Shift+I
// outside a call. Auto Quick Info off: no Parameter Info opens by itself and no hover; Ctrl+Shift+I works always.

import { completionStatus } from '@codemirror/autocomplete';
import { Facet, Prec, StateEffect, StateField, type EditorState, type Extension, type Transaction } from '@codemirror/state';
import { hoverTooltip, keymap, showTooltip, type Command, type EditorView, type Tooltip } from '@codemirror/view';
import { h } from '../../ui98/dom';
import {
  BUILTIN_TYPES, KEYWORDS, allConstants, builtin, controlMembers, globalObject, objectType, paramText, signatureText, type Entry,
} from './catalog';
import { calleeEntry, membersOf, typeOfChain } from './resolve';
import { callContext, memberContext, withTarget, wordContext } from './scan';
import type { ListEnv } from './sources';
import type { Sym } from './symbols';

export interface TipEnv extends ListEnv {
  /** False while the program runs: no tips then. */
  active?: () => boolean;
  /** True where the break-mode data tip shows a value: hover Quick Info leaves the place to it. */
  hasValue?: (view: EditorView, pos: number) => boolean;
}

const lc = (s: string) => s.toLowerCase();

const tipEnv = Facet.define<TipEnv, TipEnv | null>({ combine: v => v[0] ?? null });
const envOf = (state: EditorState): TipEnv | null => {
  const env = state.facet(tipEnv);
  return env && (env.active?.() ?? true) ? env : null;
};

// ---- the text of a tip ----------------------------------------------------------------------------------------------------

/**
 * The signature as Parameter Info shows it, with where each parameter is in it. A statement with a syntax line shows that
 * line when every parameter is named in it, in order (`Print #FileNumber, [OutputList]`); else its name and the parameters.
 */
export function signatureParts(e: Entry): { text: string; params: [number, number][] } {
  const sig = e.signature ?? [];
  if (e.kind === 'statement' && e.value) {
    const params: [number, number][] = [];
    let at = 0;
    for (const p of sig) {
      const m = new RegExp(`\\b${p.name}\\b`).exec(e.value.slice(at));
      if (!m) break;
      params.push([at + m.index, at + m.index + p.name.length]);
      at += m.index + p.name.length;
    }
    if (params.length === sig.length) return { text: e.value, params };
  }
  const paren = e.kind !== 'statement';
  let text = e.name + (paren ? '(' : sig.length ? ' ' : '');
  const params: [number, number][] = [];
  sig.forEach((p, i) => {
    if (i) text += ', ';
    const t = paramText(p);
    params.push([text.length, text.length + t.length]);
    text += t;
  });
  if (paren) text += ')' + (e.returns ? ` As ${e.returns}` : '');
  return { text, params };
}

/**
 * The parameter to show in bold for an argument index: past the last parameter, a last parameter that takes a list
 * (a ParamArray, Print's OutputList) stays bold, else none is (-1).
 */
export function boldParam(e: Entry, argIndex: number): number {
  const sig = e.signature ?? [];
  if (argIndex < sig.length) return argIndex;
  const last = sig[sig.length - 1];
  return last && (last.paramArray || /List$/.test(last.name)) ? sig.length - 1 : -1;
}

/**
 * The statements whose arguments are separated by words, not commas: each word (or `=`) starts the parameter at that index
 * of the signature, or a part that is no parameter (-1: nothing in bold). Commas mean nothing in them.
 */
const CLAUSES: Record<string, Record<string, number>> = {
  open: { for: 1, access: 2, shared: -1, lock: -1, as: 3, len: 4 },
  name: { as: 1 },
  lset: { '=': 1 },
  rset: { '=': 1 },
};

/** The parameter a statement with clauses is at: the last clause word the typed arguments have passed, outside strings and parentheses. */
function clauseParam(clauses: Record<string, number>, args: string): number {
  let at = 0;
  let depth = 0;
  for (const m of args.matchAll(/"[^"]*"?|[()]|\w+|=/g)) {
    const t = m[0];
    if (t === '(') depth++;
    else if (t === ')') depth--;
    else if (depth === 0 && t[0] !== '"' && lc(t) in clauses) at = clauses[lc(t)];
  }
  return at;
}

const tipDom = (cls: string, head: Node | string, info: string) =>
  h('div', { class: `cm-vb-tip ${cls}` }, h('div', { class: 'cm-vb-tip-sig' }, head), ...(info ? [h('div', { class: 'cm-vb-tip-info' }, info)] : []));

// ---- Parameter Info -------------------------------------------------------------------------------------------------------

/** `argIndex` counts the commas before the cursor; for a statement with clauses it is the parameter's index itself. */
interface ParamTip { entry: Entry; argIndex: number; anchor: number }

/** Where the string the cursor is in opens on its line: the cursor itself when it is in no string; null in a comment. */
function outsideString(line: string, col: number, from: number): number | null {
  let open = -1;
  for (let i = 0; i < col; i++) {
    if (line[i] === '"') open = open < 0 ? i : -1;
    else if (open < 0 && line[i] === "'") return null;
  }
  return open < 0 ? from + col : from + open;
}

/**
 * The call the cursor is in that has a signature: the innermost one, or the call around an array element or unknown call.
 * Inside a string argument it is the call the string is in.
 */
function paramAt(state: EditorState, env: TipEnv): ParamTip | null {
  const sel = state.selection.main;
  if (!sel.empty) return null;
  const ln = state.doc.lineAt(sel.head);
  const head = outsideString(ln.text, sel.head - ln.from, ln.from);
  if (head === null) return null;
  const text = state.sliceDoc(0, head);
  const line = state.doc.lineAt(head).number;
  const mod = env.moduleName();
  for (let c = callContext(text, head); c; c = c.paren ? callContext(text, c.openPos) : null) {
    const entry = calleeEntry(env.ix, mod, line, c.callee);
    if (entry && (entry.signature || entry.kind === 'method')) {
      const name = /^\s*(\w+)/.exec(c.callee[c.callee.length - 1])?.[1] ?? '';
      const anchor = Math.max(state.doc.lineAt(c.openPos).from, c.openPos - name.length);
      const clauses = entry.kind === 'statement' && !c.paren ? CLAUSES[lc(entry.name)] : undefined;
      return { entry, argIndex: clauses ? clauseParam(clauses, text.slice(c.openPos, head)) : c.argIndex, anchor };
    }
  }
  return null;
}

const showParam = StateEffect.define<null>();
const closeTips = StateEffect.define<null>();

/** The character a transaction typed, when it typed one. */
function typedChar(tr: Transaction): string | null {
  if (!tr.isUserEvent('input.type')) return null;
  let typed: string | null = null;
  let n = 0;
  tr.changes.iterChanges((_a, _b, _c, _d, ins) => { n++; typed = ins.toString(); });
  return n === 1 && typed !== null && (typed as string).length === 1 ? typed : null;
}

const paramField = StateField.define<ParamTip | null>({
  create: () => null,
  update(tip, tr) {
    const env = envOf(tr.state);
    if (!env) return null;
    if (tr.effects.some(e => e.is(closeTips))) return null;
    // the same tip keeps its object, so the tooltip is not drawn again (the project's procedures get a new Entry each time)
    const same = (a: Entry, b: Entry) => a === b || (a.name === b.name && a.info === b.info && signatureText(a) === signatureText(b));
    const keep = (next: ParamTip | null) =>
      next && tip && same(next.entry, tip.entry) && next.argIndex === tip.argIndex && next.anchor === tip.anchor ? tip : next;
    if (tr.effects.some(e => e.is(showParam))) return keep(paramAt(tr.state, env));
    if (tip) return tr.docChanged || tr.selection ? keep(paramAt(tr.state, env)) : tip;
    // closed: opens by itself on `(`, on a space after a call's name and on `,`, when Auto Quick Info is on
    const ch = typedChar(tr);
    if (!ch || !'(, '.includes(ch) || !env.options().autoQuickInfo) return null;
    if (ch !== ',') {
      // `(` and the space open a tip only right after the name of the call they belong to
      const head = tr.state.selection.main.head;
      const ctx = callContext(tr.state.sliceDoc(0, head), head);
      if (!ctx || ctx.openPos !== head - 1 || ctx.paren !== (ch === '(')) return null;
    }
    const next = paramAt(tr.state, env);
    return next && ch === ' ' && !next.entry.signature?.length ? null : next;
  },
  provide: f => showTooltip.from(f, tip => (tip ? paramTooltip(tip) : null)),
});

function paramTooltip(tip: ParamTip): Tooltip {
  return {
    pos: tip.anchor, above: true,
    create: () => {
      const { text, params } = signatureParts(tip.entry);
      const b = boldParam(tip.entry, tip.argIndex);
      const head = b < 0 ? text
        : h('span', {}, text.slice(0, params[b][0]), h('b', {}, text.slice(params[b][0], params[b][1])), text.slice(params[b][1]));
      return { dom: tipDom('cm-vb-paraminfo', head, tip.entry.info) };
    },
  };
}

// ---- Quick Info -----------------------------------------------------------------------------------------------------------

interface QuickTip { from: number; to: number; title: string; info: string }

const PROC_WORD = { sub: 'Sub', function: 'Function', get: 'Property Get', let: 'Property Let', set: 'Property Set' } as const;

function symTip(s: Sym, mod: string): { title: string; info: string } {
  const where = lc(s.module) === lc(mod) ? `declared on line ${s.line}` : `declared in ${s.module} on line ${s.line}`;
  const local = s.visibility === undefined;
  const of = local ? 'this procedure' : s.module;
  const scope = local ? '' : s.visibility === 'public' ? 'Public ' : 'Private ';
  const typed = `${s.name}${s.isArray ? '()' : ''} As ${s.type ?? 'Variant'}`;
  switch (s.kind) {
    case 'variable': return { title: typed, info: `A ${scope}variable of ${of}, ${where}.` };
    case 'parameter': return { title: typed, info: `An argument of this procedure, ${where}.` };
    case 'constant': return { title: `${s.name} = ${s.value ?? ''}`, info: `A ${scope}constant of ${of}, ${where}.` };
    case 'enumMember': return { title: `${s.name} = ${s.value ?? ''}`, info: `A value of the Enum ${s.type}, ${where}.` };
    case 'procedure': {
      const e: Entry = { name: s.name, kind: 'procedure', signature: s.signature ?? [], info: '' };
      if (s.returns) e.returns = s.returns;
      return { title: `${PROC_WORD[s.procKind ?? 'sub']} ${signatureText(e)}`, info: `A ${PROC_WORD[s.procKind ?? 'sub']} of your project, ${where}.` };
    }
    case 'type': return { title: `Type ${s.name}`, info: `A Type of your project: a group of fields under one name, ${where}.` };
    case 'enum': return { title: `Enum ${s.name}`, info: `An Enum of your project: a list of named whole numbers, ${where}.` };
    case 'control': return {
      title: `${s.name}${s.isArray ? '()' : ''} As ${s.controlType}`,
      info: s.isArray ? `A control array of ${s.controlType} controls; give an index, as in ${s.name}(0).` : `A ${s.controlType} control on this form.`,
    };
    case 'form': return { title: s.name, info: 'A form of your project.' };
    case 'class': return { title: s.name, info: 'A class module of your project: New makes objects of it.' };
    default: return { title: s.name, info: 'A module of your project.' };
  }
}

function entryTip(e: Entry): { title: string; info: string } {
  if (e.kind === 'constant') return { title: e.value !== undefined && e.value !== e.name ? `${e.name} = ${e.value}` : e.name, info: e.info };
  return { title: signatureText(e), info: e.info };
}

let constants: Map<string, Entry> | undefined;
let words: Map<string, Entry> | undefined;
const constantNamed = (name: string) => (constants ??= new Map(allConstants().map(e => [lc(e.name), e]))).get(lc(name));
const wordNamed = (name: string) => (words ??= new Map([...BUILTIN_TYPES, ...KEYWORDS].map(e => [lc(e.name), e]))).get(lc(name));

/** What a plain name (no dot before it) is, seen from a line of the module: the project's names first, as VB6 resolves them. */
function nameTip(state: EditorState, env: TipEnv, word: string, from: number, to: number, line: number): { title: string; info: string } | null {
  const mod = env.moduleName();
  const own = env.ix.module(mod);
  // after As (or As New) a name is a type: `Dim s As String` is not the String function
  if (/\bas\s+(?:new\s+)?$/i.test(state.sliceDoc(state.doc.lineAt(from).from, from))) {
    const t = typeTip(env, mod, line, word);
    if (t) return t;
  }
  if (lc(word) === 'me') {
    if (own?.kind === 'form') return { title: `Me As ${own.name}`, info: 'The form this code belongs to.' };
    if (own?.kind === 'class') return { title: `Me As ${own.name}`, info: 'The object of this class that runs the code.' };
    return null;
  }
  const hits = env.ix.named(mod, line, word);
  const sym = hits[0]?.kind === 'procedure' ? hits.find(s => s.kind === 'procedure' && s.returns) ?? hits[0] : hits[0];
  if (sym) return symTip(sym, mod);
  const b = builtin(word);
  // in a form, a name alone is the form's member (`Caption`, `Left = 0`), unless a built-in is called (`Left(s, 1)`)
  const member = own?.kind === 'form' ? controlMembers('Form').find(e => e.kind !== 'event' && lc(e.name) === lc(word)) : undefined;
  if (member && !(b && /^\s*\(/.test(state.sliceDoc(to, state.doc.lineAt(to).to)))) return entryTip(member);
  if (b) return entryTip(b);
  const g = globalObject(word);
  if (g) return { title: word, info: objectType(g)?.info ?? '' };
  const c = constantNamed(word) ?? wordNamed(word);
  return c ? entryTip(c) : null;
}

/** A type name: a built-in type, then the project's classes, forms, Types and Enums, then the object types. */
function typeTip(env: TipEnv, mod: string, line: number, word: string): { title: string; info: string } | null {
  const b = BUILTIN_TYPES.find(e => lc(e.name) === lc(word));
  if (b) return entryTip(b);
  const own = env.ix.named(mod, line, word).find(s => s.kind === 'class' || s.kind === 'form' || s.kind === 'type' || s.kind === 'enum');
  if (own) return symTip(own, mod);
  const ot = objectType(word);
  return ot ? { title: ot.name, info: ot.info } : null;
}

/** The Quick Info of the word around `pos` (or ending at it), or null. */
function quickAt(state: EditorState, env: TipEnv, pos: number): QuickTip | null {
  const line = state.doc.lineAt(pos);
  let a = pos - line.from;
  let b = a;
  while (a > 0 && /\w/.test(line.text[a - 1])) a--;
  while (b < line.text.length && /\w/.test(line.text[b])) b++;
  const word = line.text.slice(a, b);
  if (!word || !/^[A-Za-z_]/.test(word)) return null;
  const from = line.from + a, to = line.from + b;
  const text = state.sliceDoc(0, to);
  const m = memberContext(text, to);
  let tip: { title: string; info: string } | null = null;
  if (m) {
    // a member: its type's entry, or nothing when the chain's type is unknown
    const chain = m.withLeading ? [...(withTarget(text, to) ?? []), ...m.chain] : m.chain;
    const t = chain.length ? typeOfChain(env.ix, env.moduleName(), line.number, chain) : null;
    const e = t && membersOf(env.ix, t).find(x => lc(x.name) === lc(word));
    tip = e ? entryTip(e) : null;
  } else if (wordContext(text, to)) tip = nameTip(state, env, word, from, to, line.number);
  return tip && { from, to, ...tip };
}

const showQuick = StateEffect.define<QuickTip>();

const quickField = StateField.define<QuickTip | null>({
  create: () => null,
  update(tip, tr) {
    for (const e of tr.effects) if (e.is(showQuick)) return e.value;
    if (!envOf(tr.state) || tr.effects.some(e => e.is(closeTips))) return null;
    return tr.docChanged || tr.selection ? null : tip;
  },
  provide: f => showTooltip.from(f, tip => (tip ? quickTooltip(tip) : null)),
});

const quickTooltip = (tip: QuickTip): Tooltip => ({
  pos: tip.from, end: tip.to, create: () => ({ dom: tipDom('cm-vb-quickinfo', tip.title, tip.info) }),
});

/** The hover's Quick Info at a position (the source of the hover tooltip); null where the break-mode data tip has a value. */
export function quickInfoHover(view: EditorView, pos: number): Tooltip | null {
  const env = envOf(view.state);
  if (!env || !env.options().autoQuickInfo || env.hasValue?.(view, pos)) return null;
  const tip = quickAt(view.state, env, pos);
  return tip && quickTooltip(tip);
}

// ---- commands and keys ----------------------------------------------------------------------------------------------------

/** Edit > Parameter Info: the tip of the call the cursor is in, whatever Auto Quick Info says. */
export const showParameterInfo: Command = view => {
  const env = envOf(view.state);
  if (!env || !paramAt(view.state, env)) return false;
  view.dispatch({ effects: showParam.of(null) });
  return true;
};

/** Edit > Quick Info: what the word at the cursor is. */
export const showQuickInfo: Command = view => {
  const env = envOf(view.state);
  const tip = env && quickAt(view.state, env, view.state.selection.main.head);
  if (!tip) return false;
  view.dispatch({ effects: showQuick.of(tip) });
  return true;
};

/** Ctrl+Shift+I: Parameter Info inside a call, else Quick Info. */
export const showTipAtCursor: Command = view => {
  if (!envOf(view.state)) return false;
  if (!showParameterInfo(view)) showQuickInfo(view);
  return true;
};

/**
 * Escape closes an open tip; with none open it is left to the other keys (the lists, the selection). A list open (or about to
 * open) gets the same Escape, so one press closes both.
 */
const closeTip: Command = view => {
  if (!view.state.field(paramField, false) && !view.state.field(quickField, false)) return false;
  view.dispatch({ effects: closeTips.of(null) });
  return completionStatus(view.state) === null;
};

// One instance, so that both features may include it: CodeMirror adds the same extension once. It goes before the lists' keys,
// so that Escape reaches both.
const TIP_KEYS = Prec.highest(keymap.of([
  { key: 'Mod-Shift-i', run: showTipAtCursor, preventDefault: true },
  { key: 'Escape', run: closeTip },
]));

/** Parameter Info, its keys (Ctrl+Shift+I, Escape) and the env it reads. */
export function parameterInfo(env: TipEnv): Extension {
  return [tipEnv.of(env), paramField, quickField, TIP_KEYS];
}

/** Quick Info on hover and with Ctrl+Shift+I outside a call. */
export function quickInfo(env: TipEnv): Extension {
  return [tipEnv.of(env), paramField, quickField, TIP_KEYS, hoverTooltip((view, pos) => quickInfoHover(view, pos), { hoverTime: 400 })];
}
