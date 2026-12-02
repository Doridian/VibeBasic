// The lists of the code window: List Members after a dot (also a leading dot inside With), List Constants after `=` or `<>` on a
// property with fixed values and at an argument that takes constants, the types after As, and Complete Word. Each option has an
// icon (its `type`) and a one-line explanation (its `info`, below the signature when it has one). At most one kind of list answers
// at a position. The lists open by themselves only when Auto List Members is on; Ctrl+J and Ctrl+Space open them always.

import {
  acceptCompletion, closeCompletion, completionStatus, currentCompletions, moveCompletionSelection, startCompletion,
  type Completion, type CompletionContext, type CompletionResult, type CompletionSource,
} from '@codemirror/autocomplete';
import { Prec, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { keymap, type Command, type EditorView } from '@codemirror/view';
import { BUILTIN_CLASSES } from '../../lang/builtins';
import type { IdeOptions } from '../ideState';
import {
  BUILTIN_TYPES, KEYWORDS, allBuiltins, allConstants, allObjectTypes, constantGroup, constantGroupOfProperty, globalObject, objectType,
  signatureText, type ConstantGroup, type Entry,
} from './catalog';
import { calleeEntry, membersOf, typeOfChain } from './resolve';
import { asTypeContext, assignContext, callContext, memberContext, withTarget, wordContext } from './scan';
import type { ProjectIndex, Sym } from './symbols';

export interface ListEnv { ix: ProjectIndex; moduleName: () => string; options: () => IdeOptions }

type ListKind = 'member' | 'with' | 'constant' | 'type' | 'word';

const lc = (s: string) => s.toLowerCase();
const byLabel = (a: Completion, b: Completion) => { const x = lc(a.label), y = lc(b.label); return x < y ? -1 : x > y ? 1 : 0; };

/** The icon of each kind of entry (a `cm-completionIcon-<type>` class, drawn in codeWindow.css). */
const ICON: Record<Entry['kind'], string> = {
  function: 'function', statement: 'keyword', keyword: 'keyword', property: 'property', method: 'method', event: 'event',
  constant: 'constant', type: 'type', variable: 'variable', procedure: 'method', control: 'control', module: 'module',
};

/** The info panel's text: the signature on its own line when there is one, then the explanation. */
const withSig = (sig: string, name: string, info: string) => (sig && sig !== name ? `${sig}\n${info}` : info);

function entryOption(e: Entry): Completion {
  const sig = e.kind === 'constant' ? (e.value !== undefined && e.value !== e.name ? `${e.name} = ${e.value}` : '') : signatureText(e);
  return { label: e.name, type: ICON[e.kind], info: withSig(sig, e.name, e.info) };
}

const PROC_WORD = { sub: 'Sub', function: 'Function', get: 'Property', let: 'Property', set: 'Property' } as const;

/** An option for a name of the user's project. */
function symOption(s: Sym): Completion {
  const local = s.visibility === undefined;
  const typed = `${s.name}${s.isArray ? '()' : ''} As ${s.type ?? 'Variant'}`;
  const opt = (type: string, sig: string, info: string): Completion => ({ label: s.name, type, info: withSig(sig, s.name, info) });
  switch (s.kind) {
    case 'variable': return opt('variable', typed, local ? 'A variable of this procedure.' : `A variable of ${s.module}.`);
    case 'parameter': return opt('variable', typed, 'An argument of this procedure.');
    case 'constant': return opt('constant', `${s.name} = ${s.value ?? ''}`, local ? 'A constant of this procedure.' : `A constant of ${s.module}.`);
    case 'enumMember': return opt('constant', `${s.name} = ${s.value ?? ''}`, `A value of the Enum ${s.type}.`);
    case 'procedure': {
      const e: Entry = { name: s.name, kind: 'procedure', signature: s.signature ?? [], info: '' };
      if (s.returns) e.returns = s.returns;
      return opt('method', signatureText(e), `A ${PROC_WORD[s.procKind ?? 'sub']} of your project.`);
    }
    case 'type': return opt('type', '', 'A Type of your project: a group of fields under one name.');
    case 'enum': return opt('type', '', 'An Enum of your project: a list of named whole numbers.');
    case 'control': return opt('control', '', s.isArray ? `A control array of ${s.controlType} controls; give an index, as in ${s.name}(0).` : `A ${s.controlType} control on this form.`);
    case 'form': return opt('form', '', 'A form of your project.');
    case 'class': return opt('class', '', 'A class module of your project: New makes objects of it.');
    default: return opt('module', '', 'A module of your project.');
  }
}

/**
 * The options that start with what is typed (any case), in the given order, an option typed in full first (so `vbYesNo`
 * selects vbYesNo, not vbYesNoCancel, which comes first in its group); null when none does.
 */
function result(options: Completion[], from: number, prefix: string, sort: boolean): CompletionResult | null {
  const p = lc(prefix);
  const hits = options.filter(o => lc(o.label).startsWith(p));
  if (!hits.length) return null;
  if (sort) hits.sort(byLabel);
  const exact = hits.findIndex(o => lc(o.label) === p);
  if (exact > 0) hits.unshift(...hits.splice(exact, 1));
  return { from, options: hits, filter: false };
}

/** Adds options, the first of each name (any case) wins. */
function uniq(): { add(o: Completion): void; list: Completion[] } {
  const seen = new Set<string>();
  const list: Completion[] = [];
  return { list, add(o) { const k = lc(o.label); if (!seen.has(k)) { seen.add(k); list.push(o); } } };
}

/** Object types code cannot name in a declaration: the Data control's recordset, a form's Controls, and Debug. */
const NOT_DECLARABLE = new Set(['daorecordset', 'controls', 'debug']);

/** The types after As; after New only what New can make (a class, a form, Collection, the ADO and Scripting classes). */
function typeOptions(env: ListEnv, line: number, isNew: boolean): Completion[] {
  const u = uniq();
  if (!isNew) for (const e of BUILTIN_TYPES) u.add(entryOption(e));
  for (const s of env.ix.inScope(env.moduleName(), line)) {
    if (s.kind === 'class' || s.kind === 'form' || (!isNew && (s.kind === 'type' || s.kind === 'enum'))) u.add(symOption(s));
  }
  for (const t of allObjectTypes()) {
    if (NOT_DECLARABLE.has(lc(t.name)) || (isNew && !BUILTIN_CLASSES.has(lc(t.name)))) continue;
    u.add({ label: t.name, type: 'class', info: t.info });
  }
  return u.list;
}

/** The global objects a program uses without declaring them. */
const GLOBAL_NAMES = ['App', 'Clipboard', 'Debug', 'Err', 'Forms', 'Printer', 'Printers', 'Screen'];

let builtinWords: Completion[] | undefined;
/** The words of the language for Complete Word: the built-ins, the global objects, the keywords and the constants. */
function languageWords(): Completion[] {
  if (builtinWords) return builtinWords;
  const u = uniq();
  for (const n of GLOBAL_NAMES) u.add({ label: n, type: 'variable', info: objectType(globalObject(n)!)!.info });
  const plain = allBuiltins().filter(e => /^\w+$/.test(e.name));
  for (const e of plain) u.add(entryOption(e));
  for (const e of KEYWORDS) u.add(entryOption(e));
  // `Print #`, `On Error`, `Select Case` ...: their first word, when the language has no entry of its own for it
  for (const e of allBuiltins()) {
    if (/^\w+$/.test(e.name)) continue;
    const first = /^\w+/.exec(e.name)![0];
    u.add({ ...entryOption(e), label: first });
  }
  for (const e of allConstants()) u.add(entryOption(e));
  return (builtinWords = u.list);
}

/** The group of constants a property with fixed values takes (`Me.WindowState`, or `WindowState` alone in a form). */
function propertyGroup(env: ListEnv, line: number, target: string[]): ConstantGroup | undefined {
  const mod = env.moduleName();
  const prop = /^\w+/.exec(target[target.length - 1])?.[0];
  if (!prop || /\(/.test(target[target.length - 1])) return undefined;
  let id: string | undefined;
  if (target.length === 1) {
    if (env.ix.module(mod)?.kind === 'form' && !env.ix.resolveName(mod, line, prop)) id = constantGroupOfProperty('Form', prop);
  } else {
    const t = typeOfChain(env.ix, mod, line, target.slice(0, -1));
    if (t?.kind === 'control') id = constantGroupOfProperty(t.type, prop);
    else if (t?.kind === 'form') id = constantGroupOfProperty('Form', prop);
  }
  return id ? constantGroup(id) : undefined;
}

/** True when the argument being typed is still empty, or adds another flag (`vbYesNo + `, `vbBold Or `). */
function argumentOpen(text: string, start: number, from: number): boolean {
  let depth = 0;
  let inStr = false;
  let argStart = start;
  for (let i = start; i < from; i++) {
    const c = text[i];
    if (c === '"') inStr = !inStr;
    else if (inStr) continue;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) argStart = i + 1;
  }
  const arg = text.slice(argStart, from);
  return /^\s*$/.test(arg) || /(?:\+|\bor)\s*$/i.test(arg);
}

/** The constants at an argument that takes them (`MsgBox "Hi", `), or null. */
function argumentConstants(env: ListEnv, text: string, pos: number, line: number): { group: ConstantGroup; prefix: string; from: number } | null {
  const c = callContext(text, pos);
  const w = wordContext(text, pos);
  // the text test first: the callee is looked up only where a list could open
  if (!c || !w || !argumentOpen(text, c.openPos + (c.paren ? 1 : 0), w.from)) return null;
  const sig = calleeEntry(env.ix, env.moduleName(), line, c.callee)?.signature;
  if (!sig?.length) return null;
  const last = sig[sig.length - 1];
  const p = sig[c.argIndex] ?? (last.paramArray ? last : undefined);
  const group = p?.constants ? constantGroup(p.constants) : undefined;
  return group ? { group, ...w } : null;
}

/** Where the last Ctrl+J / Ctrl+Space was pressed, until the text changes: Complete Word lists every word only there. */
const listStart = StateEffect.define<number>();
const listStartField = StateField.define<number | null>({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(listStart)) return e.value;
    return tr.docChanged ? null : v;
  },
});

/** Whether the user moved the selection in the open list with the arrow or Page keys; cleared when the text changes. */
const listMoved = StateEffect.define<boolean>();
const listMovedField = StateField.define<boolean>({
  create: () => false,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(listMoved)) return e.value;
    return tr.docChanged ? false : v;
  },
});

/** Ctrl+J, Ctrl+Space and the Edit menu: opens the list that fits the position. */
export function showList(view: EditorView): boolean {
  view.dispatch({ effects: listStart.of(view.state.selection.main.head) });
  return startCompletion(view);
}

/** The one list that fits a position, worked out once per editor state. */
function pick(env: ListEnv, ctx: CompletionContext): { kind: ListKind; result: CompletionResult | null } | null {
  if (!ctx.explicit && !env.options().autoListMembers) return null;
  const text = ctx.state.sliceDoc(0, ctx.pos);
  const pos = ctx.pos;
  const line = ctx.state.doc.lineAt(pos).number;
  const mod = env.moduleName();
  const m = memberContext(text, pos);
  if (m) {
    const chain = m.withLeading ? [...(withTarget(text, pos) ?? []), ...m.chain] : m.chain;
    const t = chain.length ? typeOfChain(env.ix, mod, line, chain) : null;
    const options = t ? membersOf(env.ix, t).map(entryOption) : [];
    return { kind: m.withLeading ? 'with' : 'member', result: result(options, m.from, m.prefix, true) };
  }
  const a = asTypeContext(text, pos);
  if (a) {
    const isNew = /\bnew\s+$/i.test(text.slice(Math.max(0, a.from - 12), a.from));
    return { kind: 'type', result: result(typeOptions(env, line, isNew), a.from, a.prefix, true) };
  }
  const as = assignContext(text, pos);
  const group = as && propertyGroup(env, line, as.target);
  if (as && group) return { kind: 'constant', result: result(group.constants.map(entryOption), as.from, as.prefix, false) };
  const arg = argumentConstants(env, text, pos, line);
  if (arg) return { kind: 'constant', result: result(arg.group.constants.map(entryOption), arg.from, arg.prefix, false) };
  if (!ctx.explicit) return null;
  const w = wordContext(text, pos);
  if (!w || (!w.prefix && ctx.state.field(listStartField, false) !== pos)) return null;
  const u = uniq();
  for (const s of env.ix.inScope(mod, line)) u.add(symOption(s));
  for (const o of languageWords()) u.add(o);
  return { kind: 'word', result: result(u.list, w.from, w.prefix, true) };
}

/**
 * The sources of the lists: member, with-member, constant, as-type and word. They are exclusive: one position gets one list
 * (a dot never gets the word list, even when the members are unknown).
 */
export function intellisenseSources(env: ListEnv): CompletionSource[] {
  const memo = new WeakMap<EditorState, { pos: number; explicit: boolean; picked: ReturnType<typeof pick> }>();
  const picked = (ctx: CompletionContext) => {
    const hit = memo.get(ctx.state);
    if (hit && hit.pos === ctx.pos && hit.explicit === ctx.explicit) return hit.picked;
    const p = pick(env, ctx);
    memo.set(ctx.state, { pos: ctx.pos, explicit: ctx.explicit, picked: p });
    return p;
  };
  const source = (kind: ListKind): CompletionSource => ctx => {
    const p = picked(ctx);
    return p?.kind === kind ? p.result : null;
  };
  return (['member', 'with', 'constant', 'type', 'word'] as const).map(source);
}

/**
 * The keys of the lists: Ctrl+J (List Members) and Ctrl+Space (Complete Word; Alt+Esc on a Mac, where Ctrl+Space switches the
 * input source); while a list is open, the arrows and Page Up/Down move in it, Escape closes it, and Enter chooses the selected
 * option, except when the word typed is already one of the options in full, or nothing is typed and the selection was not moved with the keys: then the list closes and Enter does `newline`.
 */
export function listKeys(newline: Command): Extension {
  const enter: Command = view => {
    if (completionStatus(view.state) !== 'active') return false;
    const head = view.state.selection.main.head;
    const word = lc(/\w*$/.exec(view.state.sliceDoc(view.state.doc.lineAt(head).from, head))![0]);
    const moved = view.state.field(listMovedField, false);
    view.dispatch({ effects: listMoved.of(false) });
    // a list that opened by itself with nothing typed (after `Show `, a comma) offers a choice nobody made: Enter is a newline
    if (!word && !moved) {
      closeCompletion(view);
      return newline(view);
    }
    if (word && currentCompletions(view.state).some(o => lc(o.label) === word)) {
      closeCompletion(view);
      return newline(view);
    }
    return acceptCompletion(view);
  };
  const move = (forward: boolean, by?: 'page'): Command => view => {
    const ran = moveCompletionSelection(forward, by)(view);
    if (ran) view.dispatch({ effects: listMoved.of(true) });
    return ran;
  };
  return [
    listStartField,
    listMovedField,
    Prec.highest(keymap.of([
      { key: 'Mod-j', run: showList, preventDefault: true },
      { mac: 'Ctrl-j', run: showList, preventDefault: true },
      { key: 'Ctrl-Space', run: showList, preventDefault: true },
      { mac: 'Alt-Escape', run: showList, preventDefault: true },
      { key: 'Escape', run: view => { const ran = closeCompletion(view); if (ran) view.dispatch({ effects: listMoved.of(false) }); return ran; } },
      { key: 'ArrowDown', run: move(true) },
      { key: 'ArrowUp', run: move(false) },
      { key: 'PageDown', run: move(true, 'page') },
      { key: 'PageUp', run: move(false, 'page') },
      { key: 'Enter', run: enter },
    ])),
  ];
}
