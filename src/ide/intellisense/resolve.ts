// The resolver: turns a member chain (`Form2.Text1`, `rs.Fields("x")`) into a type, lists the members of a type, and finds the
// entry of a called name. Gives null (show nothing) whenever a step is unknown, a Variant or an Object.

import type { ControlType } from '../../model/types';
import { builtin, controlMembers, globalObject, objectType, type Entry, type Param } from './catalog';
import type { ProjectIndex, Sym } from './symbols';

export type TypeRef =
  | { kind: 'control'; type: ControlType }
  | { kind: 'form'; name: string }
  | { kind: 'class'; name: string }
  | { kind: 'object'; name: string }
  | { kind: 'udt'; module: string; name: string }
  | { kind: 'enum'; name: string }
  | { kind: 'scalar'; name: string };

const lc = (s: string) => s.toLowerCase();

/** What a run-time form has besides its registry members (formInstance.ts FORM_OBJECTS). */
const FORM_OBJECTS: Entry[] = [
  { name: 'ActiveControl', kind: 'property', info: 'The control on the form that has the focus.' },
  { name: 'Controls', kind: 'property', returns: 'Controls', info: 'The controls of the form, as a collection: Controls.Count, Controls(0).' },
  { name: 'Count', kind: 'property', returns: 'Long', info: 'The number of controls on the form.' },
];

const SCALARS = new Set(['boolean', 'byte', 'integer', 'long', 'single', 'double', 'currency', 'date', 'string', 'decimal']);

/** The name of a chain segment without its arguments: `Fields("x")` gives `Fields`. */
const segName = (seg: string) => /^\s*(\w+)/.exec(seg)?.[1] ?? '';
const hasArgs = (seg: string) => /^\s*\w+\s*\(/.test(seg);

function formControls(ix: ProjectIndex, form: string): Sym[] {
  return ix.module(form)?.symbols.filter(s => s.kind === 'control') ?? [];
}

/** The type a declared type name stands for, seen from a module and line; null for Variant, Object and what is unknown. */
function typeFromName(ix: ProjectIndex, moduleName: string, line: number, name: string | undefined): TypeRef | null {
  if (!name) return null;
  const key = lc(name);
  if (key === 'variant' || key === 'object') return null;
  const own = ix.inScope(moduleName, line).find(s => lc(s.name) === key && (s.kind === 'class' || s.kind === 'form' || s.kind === 'type'));
  if (own) {
    if (own.kind === 'type') return { kind: 'udt', module: own.module, name: own.name };
    return own.kind === 'class' ? { kind: 'class', name: own.name } : { kind: 'form', name: own.name };
  }
  const declared = ix.findDeclared(name, 'type');
  if (declared) return { kind: 'udt', module: declared.module, name: declared.name };
  if (ix.findDeclared(name, 'enum')) return { kind: 'scalar', name };
  if (SCALARS.has(key)) return { kind: 'scalar', name };
  const ot = objectType(name);
  return ot ? { kind: 'object', name: ot.name } : null;
}

/** An object's default member (`Item`) applied to the arguments of a segment: `rs.Fields("x")` is `Fields.Item("x")`. */
function viaDefault(t: TypeRef | null): TypeRef | null {
  if (t?.kind !== 'object') return null;
  const ot = objectType(t.name);
  const def = ot?.defaultMember && ot.members.find(m => m.name === ot.defaultMember);
  return def ? typeFromReturns(def.returns) : null;
}

/** The type an Entry.returns names (an object type of the catalogue, or a plain type). */
function typeFromReturns(returns: string | undefined): TypeRef | null {
  if (!returns) return null;
  const key = lc(returns);
  if (SCALARS.has(key)) return { kind: 'scalar', name: returns };
  const ot = objectType(returns);
  return ot ? { kind: 'object', name: ot.name } : null;
}

/** The type of a symbol used as the first segment of a chain. */
function typeOfSym(ix: ProjectIndex, sym: Sym, args: boolean): TypeRef | null {
  switch (sym.kind) {
    case 'control':
      if (!!sym.isArray !== args) return null;
      return sym.controlType ? { kind: 'control', type: sym.controlType } : null;
    case 'form': return { kind: 'form', name: sym.name };
    case 'enum': return { kind: 'enum', name: sym.name };
    case 'variable': case 'parameter': case 'constant': {
      if (sym.isArray && !args) return null;
      const t = typeFromName(ix, sym.module, 0, sym.type);
      return args && !sym.isArray ? viaDefault(t) : t;
    }
    case 'procedure': return typeFromName(ix, sym.module, 0, sym.returns);
    default: return null;
  }
}

/** The type of what follows a dot on a type: the next step of a chain. */
function stepMember(ix: ProjectIndex, t: TypeRef, seg: string): TypeRef | null {
  const name = lc(segName(seg));
  const args = hasArgs(seg);
  switch (t.kind) {
    case 'form': {
      const c = formControls(ix, t.name).find(s => lc(s.name) === name);
      if (c) return typeOfSym(ix, c, args);
      const m = [...controlMembers('Form').filter(e => e.kind !== 'event'), ...FORM_OBJECTS].find(e => lc(e.name) === name);
      return m ? afterEntry(m, args) : null;
    }
    case 'control': {
      const m = controlMembers(t.type).find(e => e.kind !== 'event' && lc(e.name) === name);
      return m ? afterEntry(m, args) : null;
    }
    case 'object': {
      const m = objectType(t.name)?.members.find(e => lc(e.name) === name);
      return m ? afterEntry(m, args) : null;
    }
    case 'udt': {
      const f = ix.module(t.module)?.symbols.find(s => s.kind === 'type' && lc(s.name) === lc(t.name))?.fields?.find(x => lc(x.name) === name);
      if (!f) return null;
      if (f.isArray && !args) return null;
      return typeFromName(ix, t.module, 0, f.type);
    }
    case 'class': {
      const m = classMembers(ix, t.name).find(e => lc(e.name) === name);
      if (!m) return null;
      return args && m.kind === 'property' && !m.signature ? viaDefault(typeFromName(ix, t.name, 0, m.returns)) : typeFromName(ix, t.name, 0, m.returns);
    }
    default: return null;
  }
}

/** The type after a catalogue member; a property that is not a call and is given arguments goes through its default member. */
function afterEntry(e: Entry, args: boolean): TypeRef | null {
  const t = typeFromReturns(e.returns);
  return args && e.kind === 'property' && !e.signature ? viaDefault(t) : t;
}

/** The Sym that stands for a name at a line: the nearest, and a procedure that gives back a type before its Let and Set twins. */
function lookup(ix: ProjectIndex, moduleName: string, line: number, name: string): Sym | undefined {
  const key = lc(name);
  const hits = ix.inScope(moduleName, line).filter(s => lc(s.name) === key);
  const first = hits[0];
  if (first?.kind === 'procedure') return hits.find(s => s.kind === 'procedure' && s.returns) ?? first;
  return first;
}

export function typeOfChain(ix: ProjectIndex, moduleName: string, line: number, chain: string[]): TypeRef | null {
  if (!chain.length) return null;
  const first = segName(chain[0]);
  const args = hasArgs(chain[0]);
  let t: TypeRef | null;
  if (lc(first) === 'me') {
    const kind = ix.module(moduleName)?.kind;
    t = kind === 'form' ? { kind: 'form', name: ix.module(moduleName)!.name } : kind === 'class' ? { kind: 'class', name: ix.module(moduleName)!.name } : null;
  } else {
    const sym = lookup(ix, moduleName, line, first);
    if (sym) t = typeOfSym(ix, sym, args);
    else {
      const g = globalObject(first);
      const b = builtin(first);
      t = g ? { kind: 'object', name: g } : b?.returns ? typeFromReturns(b.returns) : null;
      // In a form, a member of the form can be written without Me: `Controls.Count`
      const own = ix.module(moduleName);
      if (!t && !b && own?.kind === 'form') t = stepMember(ix, { kind: 'form', name: own.name }, chain[0]);
    }
  }
  for (let i = 1; t && i < chain.length; i++) t = stepMember(ix, t, chain[i]);
  return t;
}

/** A class's Public members: Public variables as properties, Public procedures as methods (a Property Get and its Let as one property). */
function classMembers(ix: ProjectIndex, cls: string): Entry[] {
  const out: Entry[] = [];
  const seen = new Set<string>();
  for (const s of ix.module(cls)?.symbols ?? []) {
    if (s.visibility !== 'public' || seen.has(lc(s.name))) continue;
    if (s.kind === 'variable') {
      seen.add(lc(s.name));
      out.push({ name: s.name, kind: 'property', ...(s.type ? { returns: s.type } : {}), info: `A Public variable of ${cls}.` });
    } else if (s.kind === 'procedure') {
      seen.add(lc(s.name));
      const twins = (ix.module(cls)?.symbols ?? []).filter(x => x.kind === 'procedure' && lc(x.name) === lc(s.name) && x.visibility === 'public');
      const isProp = twins.some(x => x.procKind === 'get' || x.procKind === 'let' || x.procKind === 'set');
      const get = twins.find(x => x.procKind === 'get');
      const main = isProp ? get ?? s : s;
      const e: Entry = { name: s.name, kind: isProp ? 'property' : 'method', info: isProp ? `A property of ${cls}, written by its Property procedures.` : `A ${s.procKind === 'function' ? 'Function' : 'Sub'} of ${cls}.` };
      if (main.returns) e.returns = main.returns;
      // A Property Let or Set has the assigned value as its last parameter; it is not written in a call.
      const sig: Param[] | undefined = main.procKind === 'let' || main.procKind === 'set' ? main.signature?.slice(0, -1) : main.signature;
      if (!isProp || sig?.length) e.signature = sig ?? [];
      out.push(e);
    }
  }
  return out;
}

export function membersOf(ix: ProjectIndex, t: TypeRef): Entry[] {
  switch (t.kind) {
    case 'control': return controlMembers(t.type).filter(e => e.kind !== 'event');
    case 'object': return objectType(t.name)?.members ?? [];
    case 'form': {
      const out: Entry[] = formControls(ix, t.name).map(c => ({
        name: c.name, kind: 'control' as const,
        info: c.isArray ? `A control array of ${c.controlType} controls; give an index, as in ${c.name}(0).` : `A ${c.controlType} control on this form.`,
      }));
      const seen = new Set(out.map(e => lc(e.name)));
      for (const e of [...controlMembers('Form').filter(x => x.kind !== 'event'), ...FORM_OBJECTS]) {
        if (!seen.has(lc(e.name))) { seen.add(lc(e.name)); out.push(e); }
      }
      return out;
    }
    case 'class': return classMembers(ix, t.name);
    case 'udt': {
      const fields = ix.module(t.module)?.symbols.find(s => s.kind === 'type' && lc(s.name) === lc(t.name))?.fields ?? [];
      return fields.map(f => ({ name: f.name, kind: 'property' as const, ...(f.type ? { returns: f.type } : {}), info: `A field of the Type ${t.name}.` }));
    }
    case 'enum': {
      const e = ix.findDeclared(t.name, 'enum');
      return (e?.members ?? []).map(m => ({ name: m.name, kind: 'constant' as const, value: m.value, info: `A value of the Enum ${t.name}.` }));
    }
    default: return [];
  }
}

/** The entry of the procedure a call names: a built-in, a statement, a method of a control or object, or the project's own procedure. */
export function calleeEntry(ix: ProjectIndex, moduleName: string, line: number, callee: string[]): Entry | null {
  if (!callee.length) return null;
  const name = segName(callee[callee.length - 1]);
  if (callee.length > 1) {
    const t = typeOfChain(ix, moduleName, line, callee.slice(0, -1));
    const e = t && membersOf(ix, t).find(m => lc(m.name) === lc(name));
    return e && (e.kind === 'method' || e.signature) ? e : null;
  }
  if (!/^\w+$/.test(callee[0])) return builtin(callee[0]) ?? null;   // `Print #`, `Line Input #`, `Mid =`
  const sym = lookup(ix, moduleName, line, name);
  if (sym) {
    if (sym.kind !== 'procedure') return null;
    const e: Entry = {
      name: sym.name, kind: 'procedure', signature: sym.signature ?? [],
      info: `A ${sym.procKind === 'function' ? 'Function' : sym.procKind === 'sub' ? 'Sub' : 'Property'} of your project.`,
    };
    if (sym.returns) e.returns = sym.returns;
    return e;
  }
  const b = builtin(name);
  if (b) return b;
  if (ix.module(moduleName)?.kind === 'form') {
    return controlMembers('Form').find(m => m.kind === 'method' && lc(m.name) === lc(name)) ?? null;
  }
  return null;
}
