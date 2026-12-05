// Edit and Continue: matching edited code with the running code (pure helpers), and applying it in break mode (plan, then
// commit, so nothing is half-applied).
import { argNames, type ModuleAst, type ProcDecl, type Stmt, type VarDecl, type VBTypeName } from '../ast';
import { compileProblems } from '../compileCheck';
import { VBRuntimeError, VBSyntaxError } from '../errors';
import { parseModule } from '../parser';
import { innerLists, lastLine } from './debugger';
import { declareLocal, forgetCaches, localDecls, localVariable, replacedConds, type LocalDecl, type MadeLocal } from './exec';
import type { Runtime, SourceModule } from './program';
import { ProcRef, PropRef, Variable, lc, storeValue, type Frame, type ModuleScope } from './scope';
import { NothingT, VBArray, VBRecord, isObject, type VBValue } from '../values';

const LINE_KEYS = new Set(['line', 'endLine', 'nextLine', 'col']);

/** A deep copy of an AST value without line/column fields, so comparisons ignore positions. */
export function stripLines(x: unknown): unknown {
  return JSON.parse(JSON.stringify(x, (k, v) => {
    if (LINE_KEYS.has(k)) return undefined;
    // JSON ignores non-index properties of arrays, including the labels in an argument list.
    const names = Array.isArray(v) ? argNames(v) : undefined;
    return names ? { args: [...v], names } : v;
  }));
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(stripLines(a)) === JSON.stringify(stripLines(b));

/** Maps a 1-based old line to the new line, or null when it was deleted (LCS over lines, trailing whitespace ignored). */
export function lineMap(oldText: string, newText: string): (oldLine: number) => number | null {
  const a = oldText.split(/\r?\n/).map(s => s.trimEnd());
  const b = newText.split(/\r?\n/).map(s => s.trimEnd());
  const map = new Uint32Array(a.length + 1);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++;
    map[prefix] = prefix;
  }
  if (prefix < a.length && prefix < b.length && !mapSmallEdit(a, b, prefix, map))
    mapWideEdit(a, b, prefix, a.length, prefix, b.length, map);
  return (oldLine: number) => map[oldLine] || null;
}

// The Myers search follows matching lines between edits, so the cost depends on how many
// lines changed, even if they are far apart. Cap the saved history at this many edits.
const MAX_EDIT_STEPS = 128;

/** Maps a small edit using frontiers from the end of the file, furthest old-line offsets for each edit count and diagonal. */
function mapSmallEdit(a: string[], b: string[], start: number, map: Uint32Array): boolean {
  const n = a.length - start, m = b.length - start;
  if (Math.abs(n - m) > MAX_EDIT_STEPS) return false;
  const offset = MAX_EDIT_STEPS + 1;
  const makeFrontier = () => new Int32Array(2 * offset + 1).fill(-1);
  const history: Int32Array[] = [];
  let prev = makeFrontier();
  prev[offset + 1] = 0;
  for (let edits = 0; edits <= MAX_EDIT_STEPS; edits++) {
    const frontier = makeFrontier();
    history.push(frontier);
    for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
      const k = offset + diagonal;
      const insert = diagonal === -edits || (diagonal !== edits && prev[k - 1] < prev[k + 1]);
      let x = insert ? prev[k + 1] : prev[k - 1] + 1;
      let y = x - diagonal;
      while (x < n && y < m && a[a.length - 1 - x] === b[b.length - 1 - y]) { x++; y++; }
      frontier[k] = x;
      if (x >= n && y >= m) {
        // Walk forwards. Equal lines match first. On a mismatch, prefer deleting an old line
        // when the reverse frontier shows a shortest path still reaches the end after the deletion.
        let i = start, j = start, remaining = edits;
        while (i < a.length && j < b.length) {
          if (a[i] === b[j]) { map[++i] = ++j; continue; }
          const afterDelete = (a.length - i - 1) - (b.length - j);
          if (history[--remaining][offset + afterDelete] >= a.length - i - 1) i++;
          else j++;
        }
        return true;
      }
    }
    prev = frontier;
  }
  return false;
}

/** Where the preferred LCS path first reaches the given old line, using only two rows. */
function middleColumn(a: string[], b: string[], i0: number, i1: number, j0: number, j1: number, middle: number): number {
  const width = j1 - j0 + 1;
  let row = new Uint32Array(width), below = new Uint32Array(width);
  let cross = new Uint32Array(width), belowCross = new Uint32Array(width);
  for (let i = i1 - 1; i >= i0; i--) {
    cross[width - 1] = width - 1;
    for (let j = width - 2; j >= 0; j--) {
      if (a[i] === b[j0 + j]) {
        row[j] = 1 + below[j + 1];
        cross[j] = belowCross[j + 1];
      } else if (below[j] >= row[j + 1]) {
        row[j] = below[j];
        cross[j] = belowCross[j];
      } else {
        row[j] = row[j + 1];
        cross[j] = cross[j + 1];
      }
    }
    if (i === middle) for (let j = 0; j < width; j++) cross[j] = j;
    [row, below] = [below, row];
    [cross, belowCross] = [belowCross, cross];
  }
  return j0 + belowCross[0];
}

/** Splits a large rewrite along the same LCS path without allocating the full table. */
function mapWideEdit(a: string[], b: string[], i0: number, i1: number, j0: number, j1: number, map: Uint32Array): void {
  while (i0 < i1 && j0 < j1 && a[i0] === b[j0]) map[++i0] = ++j0;
  if (i0 === i1 || j0 === j1) return;
  if (i1 - i0 === 1) {
    for (let j = j0; j < j1; j++) {
      if (a[i0] === b[j]) { map[i0 + 1] = j + 1; break; }
    }
    return;
  }
  const middle = i0 + Math.floor((i1 - i0) / 2);
  const column = middleColumn(a, b, i0, i1, j0, j1, middle);
  mapWideEdit(a, b, i0, middle, j0, column, map);
  mapWideEdit(a, b, middle, i1, column, j1, map);
}

/** Like `lineMap`, but a deleted or changed line maps to the line after the nearest line above it that was kept. */
function lineMapper(oldText: string, newText: string): (oldLine: number) => number {
  const map = lineMap(oldText, newText);
  return (n: number) => {
    for (let k = n; k >= 1; k--) {
      const m = map(k);
      if (m !== null) return k === n ? m : m + 1;
    }
    return 1;
  };
}

/** Module-level declarations equal (procedures and line numbers ignored). */
export function declarationsEqual(a: ModuleAst, b: ModuleAst): boolean {
  const pick = (m: ModuleAst) => ({
    variables: m.variables, consts: m.consts, types: m.types, enums: m.enums,
    events: m.events ?? [], implements: m.implements ?? [],
    optionExplicit: m.optionExplicit, optionBase: m.optionBase ?? null,
    optionCompareText: m.optionCompareText ?? false,
  });
  return same(pick(a), pick(b));
}

/** Procedure signatures equal (name case-insensitive; the body is ignored). */
export function signatureEqual(a: ProcDecl, b: ProcDecl): boolean {
  const pick = (p: ProcDecl) => ({
    kind: p.kind, property: p.property ?? null, name: p.name.toLowerCase(), visibility: p.visibility,
    isStatic: p.isStatic, params: p.params, returnType: p.returnType ?? null, returnsArray: p.returnsArray ?? false,
  });
  return same(pick(a), pick(b));
}

/** Block headers equal. If/Select/Do/While conditions may change; For/ForEach/With headers may not. */
export function headerEqual(a: Stmt, b: Stmt): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'for' && b.kind === 'for')
    return same([a.variable, a.from, a.to, a.step ?? null], [b.variable, b.from, b.to, b.step ?? null]);
  if (a.kind === 'forEach' && b.kind === 'forEach') return same([a.variable, a.collection], [b.variable, b.collection]);
  if (a.kind === 'with' && b.kind === 'with') return same(a.object, b.object);
  return true;
}

export type EditResult =
  | { kind: 'applied' }
  | { kind: 'compileError'; module: string; line: number; message: string }
  | { kind: 'restart'; reason: string };

/** One edited module: its new text and AST, and for each new procedure the running ProcDecl it replaces (undefined: added). */
interface ModuleEdit {
  module: ModuleScope;
  text: string;
  ast: ModuleAst;
  kept: (ProcDecl | undefined)[];
  /** Procedures on a frame of a run: their text is unchanged (else the plan is restart); only line numbers are copied. */
  running: Set<ProcDecl>;
  /** A procedure was added or removed, or a signature changed. */
  interfaceChanged: boolean;
  /** Old line to new line (set when a frame runs code of this module). */
  mapLine?: (oldLine: number) => number;
  /** Procedures on a frame of a run whose code changed: how each of their frames goes on in the new code. */
  changedRunning: RunningPlan[];
  /** Procedures whose Dim, Static or Const statements changed: what happens to their variables. */
  locals: LocalsPlan[];
}
interface EditPlan { edits: ModuleEdit[]; breakLine?: number }

const procKey = (p: ProcDecl): string => `${p.kind}|${p.property ?? ''}|${lc(p.name)}`;

/** The modules of the project as written (not the `New` instances of forms). */
const sourceModules = (rt: Runtime): ModuleScope[] => rt.moduleList.filter(m => m.key === lc(m.sourceName));

/** Decides what an edit does, changing nothing: a plan to commit, or why it cannot be applied. */
export function planEdits(rt: Runtime, changes: SourceModule[], breakLine?: number): EditPlan | Exclude<EditResult, { kind: 'applied' }> {
  const edits: ModuleEdit[] = [];
  for (const c of changes) {
    const m = rt.modules.get(lc(c.name));
    const current = rt.sources.get(lc(c.name));
    if (!m || current === undefined) return { kind: 'restart', reason: `You added the module ${c.name}.` };
    if (c.source === current) continue;
    let ast: ModuleAst;
    try {
      ast = parseModule(c.source, m.name, rt.condConsts);
    } catch (e) {
      if (e instanceof VBSyntaxError) return { kind: 'compileError', module: e.moduleName ?? m.name, line: e.line, message: e.message };
      throw e;
    }
    edits.push({ module: m, text: c.source, ast, kept: [], running: new Set(), interfaceChanged: false, changedRunning: [], locals: [] });
  }
  if (edits.length === 0) return { edits, breakLine };

  const problem = compileProblems(sourceModules(rt).map(m => ({
    name: m.name, kind: m.kind, ast: edits.find(e => e.module === m)?.ast ?? m.ast,
  })))[0];
  if (problem) return { kind: 'compileError', module: problem.module, line: problem.line, message: problem.message };

  // every frame of every run in a changed procedure is mapped into its new code (spec, Plan 5–6)
  const onFrames = new Set<ProcDecl>();
  for (const run of rt.runs) for (const f of run.frames) if (f.proc) onFrames.add(f.proc);

  for (const e of edits) {
    const oldText = rt.sources.get(e.module.key)!;
    // compare with a fresh parse of the running text: the running AST carries what the interpreter noted on it
    const old = parseModule(oldText, e.module.name, rt.condConsts);
    if (!declarationsEqual(old, e.ast)) return { kind: 'restart', reason: `You changed the declarations at the top of ${e.module.name}.` };
    if (e.module.ast.procedures.some(p => onFrames.has(p))) e.mapLine = lineMapper(oldText, e.text);
    const byKey = new Map(e.ast.procedures.map(p => [procKey(p), p]));
    const matched = new Map<ProcDecl, ProcDecl>();   // new → running
    for (let i = 0; i < old.procedures.length; i++) {
      const op = old.procedures[i], live = e.module.ast.procedures[i];
      const np = byKey.get(procKey(op));
      if (onFrames.has(live)) {
        const changed = !np || !same(op, np);
        if (!changed) e.running.add(live);
        else if (!np || !signatureEqual(op, np))
          return { kind: 'restart', reason: `${live.name} is running, so it cannot be renamed, removed or given other parameters.` };
        else {
          const rp = planRunning(rt, live, op, np, e.mapLine!, breakLine);
          if (typeof rp === 'string') return { kind: 'restart', reason: rp };
          e.changedRunning.push(rp);
        }
      }
      if (!np) { e.interfaceChanged = true; continue; }
      if (!same(localDecls(op), localDecls(np))) {
        const lp = planLocals(rt, e.module, live, op, np);
        if (typeof lp === 'string') return { kind: 'restart', reason: lp };
        if ('kind' in lp) return lp;
        e.locals.push(lp);
      }
      matched.set(np, live);
      if (!signatureEqual(op, np)) e.interfaceChanged = true;
    }
    e.kept = e.ast.procedures.map(np => matched.get(np));
    if (e.kept.includes(undefined)) e.interfaceChanged = true;
  }
  return { edits, breakLine };
}

// ---------------------------------------------------------------------------
// Local variables (Dim, Static, Const) of an edited procedure
// ---------------------------------------------------------------------------

/** What an edit does to the variables of a procedure: on each of its frames, and the Static variables it has made. */
interface LocalsPlan {
  live: ProcDecl;
  /** It runs: its kept statements noted the old types of its variables. */
  running: boolean;
  /** New locals of a frame, made in the plan. */
  adds: [Frame, LocalDecl, MadeLocal][];
  /** A variable put under a name (a frame's locals, a Static store): a Const with its new value, a retyped variable. */
  puts: [Map<string, Variable>, string, Variable][];
  /** The converted values of the retyped variables (each keeps the slot of the one it replaces). */
  values: [Variable, VBValue][];
}

/** The first declaration of each name (procedure entry skips a name made already). */
function declsByName(p: ProcDecl): Map<string, LocalDecl> {
  const out = new Map<string, LocalDecl>();
  for (const d of localDecls(p)) if (!out.has(lc(d.decl.name))) out.set(lc(d.decl.name), d);
  return out;
}

/** The parts of a declaration that make its variable (not its name or line). */
const shape = (d: LocalDecl): unknown => ({ ...(stripLines(d) as { decl: object }).decl, name: undefined, kind: d.kind });

/** A frame to evaluate new declarations on, its locals a copy (the new ones go in; the frame itself is not changed). */
const scratchFrame = (f: Frame): Frame => Object.create(f, { locals: { value: new Map(f.locals) } }) as Frame;

/** A value a scalar variable can hold and give up without counting references (no object, array or record). */
const scalarValue = (v: VBValue): boolean =>
  !(v instanceof VBArray || v instanceof VBRecord || v instanceof NothingT || isObject(v));

/**
 * Plans the variables of `live`, whose code `op` becomes `np` (spec, decisions made after review, 1): a new Dim, Static
 * or Const is made on every frame of the procedure; a removed one stays unused; a changed Const gets its new value; a
 * Dim or Static whose type changed keeps its value converted as a Let assignment converts it, on every frame and in the
 * Static stores. A string is why the program must restart; a compile error is a new declaration that cannot be made.
 */
function planLocals(rt: Runtime, module: ModuleScope, live: ProcDecl, op: ProcDecl, np: ProcDecl):
  LocalsPlan | string | Extract<EditResult, { kind: 'compileError' }> {
  const frames = [...rt.runs].flatMap(r => r.frames).filter(f => f.proc === live);
  const plan: LocalsPlan = { live, running: frames.length > 0, adds: [], puts: [], values: [] };
  const scratch = new Map(frames.map(f => [f, scratchFrame(f)]));
  const isStatic = (d: LocalDecl, p: ProcDecl) => d.kind === 'dim' && (d.decl.scope === 'static' || p.isStatic);
  const cannotConvert = (name: string) => `You changed the type of ${name}, which holds a value that cannot be converted.`;
  const make = (f: Frame, d: LocalDecl): MadeLocal | Extract<EditResult, { kind: 'compileError' }> => {
    const tmp = scratch.get(f)!;
    try {
      const made = localVariable(tmp, d);
      tmp.locals.set(lc(d.decl.name), made.v);
      return made;
    } catch (e) {
      if (e instanceof VBRuntimeError) return { kind: 'compileError', module: module.name, line: d.decl.line, message: e.message };
      throw e;
    }
  };
  const olds = declsByName(op);
  for (const [key, nd] of declsByName(np)) {
    const od = olds.get(key);
    if (od && same(shape(od), shape(nd))) continue;
    if (!od) {
      for (const f of frames) {
        const had = f.locals.get(key);
        if (had && (had === f.returnVar || np.params.some(p => lc(p.name) === key))) continue;   // a duplicate declaration
        if (!had) {
          const made = make(f, nd);
          if ('kind' in made) return made;
          plan.adds.push([f, nd, made]);
        } else if (nd.kind === 'const') {
          // a variable the code made without a Dim (no Option Explicit): now the Const
          const made = make(f, nd);
          if ('kind' in made) return made;
          plan.puts.push([f.locals, key, made.v]);
        } else if (isStatic(nd, np)) {
          return `You added a Static ${nd.decl.name}, which ${live.name} already uses without a Dim.`;
        } else {
          const r = retype([[f.locals, had]], had.type, undefined, nd.decl);
          if (r) return r;
        }
      }
      continue;
    }
    if (od.kind !== nd.kind || isStatic(od, op) !== isStatic(nd, np)) {
      // a Dim turned Static (or back, or into a Const) would change where the variable lives while it is used
      if (plan.running) return `You changed a Dim, Static or Const in ${live.name}, which is running.`;
      continue;
    }
    if (nd.kind === 'const') {
      for (const f of frames) {
        const made = make(f, nd);
        if ('kind' in made) return made;
        plan.puts.push([f.locals, key, made.v]);
      }
      continue;
    }
    // a Dim or Static whose declaration changed: its variables (a Static's: in the frames and in every store)
    const vars: [Map<string, Variable>, Variable][] = [];
    for (const f of frames) { const v = f.locals.get(key); if (v) vars.push([f.locals, v]); }
    if (isStatic(nd, np)) {
      for (const store of [rt.staticsOf(live), ...[...rt.instances].map(i => i.staticsOf(live))]) {
        const v = store?.get(key);
        if (v) vars.push([store!, v]);
      }
    }
    if (vars.length === 0) continue;
    const o = od.decl as VarDecl;
    const r = retype(vars, rt.resolveType(o.type, module), o, nd.decl);
    if (r) return r;
  }
  return plan;

  /**
   * Plans `vars` (each a variable and where it is kept), declared `o` with type `oldType` (no `o`: made without a Dim),
   * as declared `n`: the value converted into a new variable over the same slot. A string: they cannot be converted.
   */
  function retype(vars: [Map<string, Variable>, Variable][], oldType: VBTypeName, o: VarDecl | undefined, n: VarDecl): string | undefined {
    const type = rt.resolveType(n.type, module);
    const scalar = (t: VBTypeName) => typeof t === 'string' && t !== 'Object';
    if (o?.isArray || n.isArray || o?.isNew || n.isNew || !scalar(oldType) || !scalar(type)) return cannotConvert(n.name);
    const done = new Map<Variable, Variable>();
    for (const [map, v] of vars) {
      let nv = done.get(v);
      if (!nv) {
        if (v.opts.isArray || !scalarValue(v.value)) return cannotConvert(n.name);
        let value: VBValue;
        try { value = storeValue(v.value, type, n.fixedLength); } catch (e) {
          if (e instanceof VBRuntimeError) return cannotConvert(n.name);
          throw e;
        }
        nv = new Variable(n.name, type, v.ref, { ...v.opts, fixedLength: n.fixedLength });
        done.set(v, nv);
        plan.values.push([nv, value]);
      }
      plan.puts.push([map, lc(n.name), nv]);
    }
    return undefined;
  }
}

/** Applies a locals plan (after the procedure's new code is in place). */
function commitLocals(p: LocalsPlan): void {
  for (const [f, d, made] of p.adds) declareLocal(f, d, made);
  for (const [nv, value] of p.values) nv.ref.value = value;
  for (const [map, key, v] of p.puts) map.set(key, v);
  // the static types of operators (staticTypes.ts) were noted with the old variables
  if (p.running) forgetOperatorTypes(p.live.body);
}

// ---------------------------------------------------------------------------
// Running procedures: the frame stopped in break mode, callers and frames of other runs
// ---------------------------------------------------------------------------

/** A statement and the list that holds it. */
interface Place { list: Stmt[]; index: number; stmt: Stmt }

const covers = (s: Stmt, line: number): boolean => s.line <= line && line <= lastLine(s);
const covering = (list: Stmt[], line: number): Stmt[] => list.filter(s => covers(s, line));

/**
 * Where `line` is in `body`: the running block statements from the body down, then the statement on the line. A block
 * on its own header line, or on its Next / ElseIf / Case line, is the statement itself (it is not inside its body).
 */
function placesAt(body: Stmt[], line: number): Place[] {
  const out: Place[] = [];
  let list = body;
  for (;;) {
    const index = list.findIndex(s => covers(s, line));
    if (index < 0) return out;
    const stmt = list[index];
    out.push({ list, index, stmt });
    if (line === stmt.line) return out;
    const inner = innerLists(stmt).find(l => l.some(x => covers(x, line)));
    if (!inner) return out;
    list = inner;
  }
}

/** The places from `body` down to `target` (a statement, or a list: then the blocks around it), found by identity. */
function placesTo(body: Stmt[], target: Stmt | Stmt[]): Place[] | null {
  if (body === target) return [];
  for (let index = 0; index < body.length; index++) {
    const stmt = body[index];
    if (stmt === target) return [{ list: body, index, stmt }];
    for (const l of innerLists(stmt)) {
      const rest = placesTo(l, target);
      if (rest) return [{ list: body, index, stmt }, ...rest];
    }
  }
  return null;
}

/** The running block statements of a frame from the procedure body down, then its current statement last. */
export function openChain(f: Frame): Stmt[] {
  return f.proc ? placesAt(f.proc.body, f.line).map(p => p.stmt) : [];
}

/**
 * The lists of `op`, a fresh parse of the code the procedure runs (the same shape), that are at the place of `lists`: the
 * procedure body, then each a list inside the statement of the place before.
 */
function parallel(op: Stmt[], places: Place[], lists: Stmt[][]): Stmt[][] {
  const out = [op];
  for (let j = 1; j < lists.length; j++) {
    const slot = innerLists(places[j - 1].stmt).indexOf(lists[j]);
    out.push(innerLists(out[j - 1][places[j - 1].index])[slot]);
  }
  return out;
}

/** A running block of a frame and its counterpart in the new code, with the running list inside each. */
interface OpenLevel { oldBlock: Stmt; newBlock: Stmt; oldInner: Stmt[]; newInner: Stmt[] }

/** How a frame of a running procedure goes on in its new code. */
interface FramePlan {
  frame: Frame;
  levels: OpenLevel[];
  /** The innermost running list, and its counterpart in the new code. */
  list: Stmt[];
  newList: Stmt[];
  /** Running statements kept as they are (same code), each with its counterpart in the new code. */
  keep: [Stmt, Stmt][];
  /** Running blocks kept, their fields taken from their counterparts in the new code (conditions, bodies). */
  merges: [Stmt, Stmt][];
  /** The break frame only: what runs next, a statement of the new code (or a kept one), the end of `list`, or nothing. */
  jump?: Stmt | 'end';
  /** The frame's current line in the new code. */
  line: number;
}

const isBlock = (s: Stmt): boolean => innerLists(s).length > 0;

const HEAD_SKIP = new Set([...LINE_KEYS, 'body', 'elseBody']);
/** Two blocks equal but for the statements inside them (conditions, ElseIf, Case and Loop lines included). */
const sameHead = (a: Stmt, b: Stmt): boolean => {
  const head = (s: Stmt) => JSON.stringify(s, (k, v) => (HEAD_SKIP.has(k) ? undefined : v));
  return head(a) === head(b);
};

/**
 * A frame on an ElseIf or Case line of the running If or Select `o` (`line`, not the header's): it goes on through the
 * branches by position (mergeBlock keeps them by position), so a different number of branches or cases cannot be merged.
 */
const branchCountChanged = (o: Stmt, n: Stmt, line: number): boolean => line !== o.line && (
  (o.kind === 'if' && n.kind === 'if' && o.branches.length !== n.branches.length)
  || (o.kind === 'select' && n.kind === 'select' && o.cases.length !== n.cases.length));

/** The list of `nb` (the new code of the running block `ob`) that the program is in, given the old running list. */
function innerOf(ob: Stmt, nb: Stmt, oldInner: Stmt[], at: number): Stmt[] | undefined {
  if (ob.kind === 'if' && nb.kind === 'if') {
    if (ob.elseBody === oldInner) return nb.elseBody;
    return lastFrom(nb.branches, at)?.body;
  }
  if (ob.kind === 'select' && nb.kind === 'select') {
    if (ob.elseBody === oldInner) return nb.elseBody;
    return lastFrom(nb.cases, at)?.body;
  }
  return (nb as { body?: Stmt[] }).body;
}

/** The last item of `list` (statements, If branches, Cases) that starts on or before `line`. */
function lastFrom<T extends { line: number }>(list: T[], line: number): T | undefined {
  let best: T | undefined;
  for (const b of list) if (b.line <= line) best = b;
  return best;
}

/**
 * Maps the frame `f` of `live` (whose code `op` is changed to `np`) into the new code: each running block must be in
 * the new code with the same header. The break frame's current statement maps to the statement at (or the first after)
 * the mapped line in the innermost running list; any other frame is partway through a call, so the statements on its
 * line must be unchanged (a block's header, when the call is in it). A string is why the program cannot continue.
 */
function planFrame(rt: Runtime, f: Frame, live: ProcDecl, op: ProcDecl, np: ProcDecl, mapLine: (n: number) => number,
  breakLine: number | undefined): FramePlan | string {
  const name = live.name;
  const isBreak = f === rt.breakFrame;
  if (f.inHandler || f.gosubDepth > 0) return `${name} is running an error handler or a GoSub.`;
  if (f.onError === 'goto') {
    // the handler runs from a label in the procedure's own body (runHandler; On Error GoTo checks it)
    const isLabel = (s: Stmt) => s.kind === 'label' && lc(s.name) === f.handlerLabel;
    const nested = (list: Stmt[]): boolean => list.some(s => innerLists(s).some(l => l.some(isLabel) || nested(l)));
    if (!np.body.some(isLabel)) {
      return nested(np.body) ? `You moved the label of the error handler that ${name} has turned on into a block.`
        : `You removed the label of the error handler that ${name} has turned on.`;
    }
  }
  const running = (line: number) => `You changed a block that is running (line ${line}).`;

  // where the frame is: a jump chosen earlier in this break (Set Next, an earlier edit) counts as the current place
  const pending = isBreak && rt.nextJump?.frame === f ? rt.nextJump : undefined;
  let places: Place[] | null;
  let cur: Stmt | undefined;
  if (pending?.stmt) places = placesTo(live.body, pending.stmt);
  else if (pending?.end) places = placesTo(live.body, pending.end);
  else places = placesAt(live.body, f.line);
  if (!places || (places.length === 0 && !pending?.end)) return `${name} cannot go on from where it stopped after this edit.`;
  if (!pending?.end) cur = places[places.length - 1].stmt;
  const open = cur ? places.slice(0, -1) : places;
  const known = pending !== undefined;   // the current statement is known by identity (not only by its line)
  const curLine = pending?.stmt ? pending.stmt.line : f.line;
  const at = (isBreak ? breakLine : undefined) ?? mapLine(curLine);

  // the running blocks, from the procedure body down
  const lists = places.map(p => p.list);
  if (!cur) lists.push(pending!.end!);
  const opLists = parallel(op.body, places, lists);
  const levels: OpenLevel[] = [];
  let newList = np.body;
  for (let j = 0; j < open.length; j++) {
    const ob = open[j].stmt, opb = opLists[j][open[j].index];
    const oldInner = lists[j + 1];
    const nb = lastFrom(newList, at);
    if (!nb || !headerEqual(opb, nb) || (opb.kind === 'select' && nb.kind === 'select' && !same(opb.subject, nb.subject)))
      return running(nb && nb.kind === ob.kind ? nb.line : mapLine(ob.line));
    const newInner = innerOf(ob, nb, oldInner, at);
    if (!newInner) return running(nb.line);
    levels.push({ oldBlock: ob, newBlock: nb, oldInner, newInner });
    newList = newInner;
  }
  const list = levels.length ? levels[levels.length - 1].oldInner : live.body;
  const plan: FramePlan = { frame: f, levels, list, newList, keep: [], merges: [], line: at };

  if (!cur) {
    // the end of a list (an earlier edit deleted the statement the program was stopped on)
    plan.jump = newList.find(s => s.line >= at) ?? 'end';
    if (plan.jump !== 'end') plan.line = plan.jump.line;
    return plan;
  }
  const opList = opLists[open.length];
  const gOld = known ? covering(list, cur.line) : covering(list, f.line);
  const gOp = gOld.map(s => opList[list.indexOf(s)]);
  const gNew = covering(newList, at);
  const idx = Math.max(0, gOld.indexOf(cur));
  if (!isBreak) {
    // partway through a call: it carries on in these statements when the call returns
    const changed = `You changed line ${at} of ${name}, which is partway through a call.`;
    if (gNew.length === 0 || gNew.length !== gOld.length) return changed;
    for (let k = 0; k < gOld.length; k++) {
      if (same(gOp[k], gNew[k])) plan.keep.push([gOld[k], gNew[k]]);
      else if (isBlock(gOld[k]) && !innerLists(gOld[k]).some(l => covering(l, f.line).length > 0) && sameHead(gOp[k], gNew[k])
        && !branchCountChanged(gOld[k], gNew[k], f.line))
        plan.merges.push([gOld[k], gNew[k]]);   // the call is in the block's header (or an ElseIf, Case or Loop line)
      else return changed;
    }
    return plan;
  }
  if (gNew.length > 0 && gNew.length === gOld.length && gNew.every((n, k) => same(gOp[k], n))) {
    // the line the program is on is unchanged: its statements stay as they are
    plan.keep = gOld.map((o, k) => [o, gNew[k]]);
    if (known) plan.jump = cur;
    return plan;
  }
  if (!known && (gOld.length > 1 || innerLists(cur).some(l => covering(l, f.line).length > 0)))
    return `The line the program is stopped on has more than one statement (line ${at}).`;
  const m = (gNew.length === gOld.length ? gNew[idx] : gNew[0]) ?? newList.find(s => s.line > at);
  if (!m) { plan.jump = 'end'; return plan; }
  const atHeader = known || f.line === cur.line;
  const curOp = gOp[idx];
  if (isBlock(cur) && m.kind === cur.kind) {
    // a block on its own line: before it ran (its header line), or between its runs of the body (Next, Do, ElseIf, Case)
    if (!atHeader && (!headerEqual(curOp, m) || (curOp.kind === 'select' && m.kind === 'select' && !same(curOp.subject, m.subject))
      || branchCountChanged(cur, m, f.line)))
      return running(m.line);
    plan.merges.push([cur, m]);
    if (known) plan.jump = cur;
    return plan;
  }
  if (m.line < at && isBlock(m)) return `The statement the program is stopped on moved into another block (line ${at}).`;
  if (isBlock(cur) && !atHeader) return running(m.line);
  plan.jump = m;
  plan.line = m.line;
  return plan;
}

/** A running statement of the old code that stays (the interpreter runs it) in place of `neu`, its counterpart. */
interface Swap {
  old: Stmt;
  neu: Stmt;
  /** The list of the new code that holds `neu`. */
  list: Stmt[];
  /** Its fields are taken from `neu` (else it is the same code, and only its lines are taken). */
  merge: boolean;
  /** Running lists inside it (old) and their counterparts in `neu`. */
  inners: [Stmt[], Stmt[]][];
}

/** A running procedure whose code changed: every frame of it mapped, and the old statements its frames keep. */
interface RunningPlan { live: ProcDecl; np: ProcDecl; frames: FramePlan[]; swaps: Swap[] }

/** Maps every frame of `live` in every run (spec, Plan 5–6) into its new code `np`. A string: why it cannot continue. */
function planRunning(rt: Runtime, live: ProcDecl, op: ProcDecl, np: ProcDecl, mapLine: (n: number) => number,
  breakLine: number | undefined): RunningPlan | string {
  const plan: RunningPlan = { live, np, frames: [], swaps: [] };
  const byNew = new Map<Stmt, Swap>(), byOld = new Map<Stmt, Stmt>();
  const innerOld = new Map<Stmt[], Stmt[]>(), innerNew = new Map<Stmt[], Stmt[]>();
  // frames of the same procedure (recursion, two runs) may share running statements: each must map to one counterpart
  const swap = (old: Stmt, neu: Stmt, list: Stmt[], merge: boolean, inner?: [Stmt[], Stmt[]]): boolean => {
    let w = byNew.get(neu);
    if (w ? w.old !== old : byOld.has(old)) return false;
    if (!w) {
      w = { old, neu, list, merge, inners: [] };
      byNew.set(neu, w);
      byOld.set(old, neu);
      plan.swaps.push(w);
    }
    w.merge ||= merge;
    if (inner) {
      const [o, n] = inner;
      if ((innerOld.get(o) ?? n) !== n || (innerNew.get(n) ?? o) !== o) return false;
      if (!innerOld.has(o)) { innerOld.set(o, n); innerNew.set(n, o); w.inners.push(inner); }
    }
    return true;
  };
  for (const run of rt.runs) {
    for (const f of run.frames) {
      if (f.proc !== live) continue;
      const fp = planFrame(rt, f, live, op, np, mapLine, breakLine);
      if (typeof fp === 'string') return fp;
      plan.frames.push(fp);
      const ok = fp.keep.every(([o, n]) => swap(o, n, fp.newList, false))
        && fp.merges.every(([o, n]) => swap(o, n, fp.newList, true))
        && fp.levels.every((L, j) => swap(L.oldBlock, L.newBlock, j === 0 ? np.body : fp.levels[j - 1].newInner, true, [L.oldInner, L.newInner]));
      if (!ok) return `${live.name} cannot go on from where it stopped after this edit.`;
    }
  }
  return plan;
}

/**
 * Takes the code of `neu` into the running block `old`, keeping the object (the interpreter runs it). The If branches and
 * Select cases keep their array and objects (a running If or Select holds them); each running list of `inners` (old)
 * stays in place of its new counterpart. Conditions replaced are noted for a retry after an error in them.
 */
function mergeBlock(old: Stmt, neu: Stmt, inners: [Stmt[], Stmt[]][] = []): void {
  if (old.kind === 'while' && neu.kind === 'while') replacedConds.set(old.cond, neu.cond);
  if (old.kind === 'do' && neu.kind === 'do' && old.test && neu.test) replacedConds.set(old.test.expr, neu.test.expr);
  if (old.kind === 'if' && neu.kind === 'if') old.branches.forEach((b, k) => { if (neu.branches[k]) replacedConds.set(b.cond, neu.branches[k].cond); });
  const assign = (o: Record<string, unknown>, n: Record<string, unknown>) => {
    for (const k of Object.keys(o)) if (!(k in n)) delete o[k];
    for (const k of Object.keys(n)) {
      const ov = o[k], nv = n[k];
      if ((k === 'branches' || k === 'cases') && Array.isArray(ov) && Array.isArray(nv)) {
        const items = nv.map((x, i) => { if (ov[i]) { assign(ov[i], x); return ov[i]; } return x; });
        ov.splice(0, ov.length, ...items);
      } else o[k] = nv;
    }
  };
  assign(old as unknown as Record<string, unknown>, neu as unknown as Record<string, unknown>);
  const o = old as unknown as { body?: Stmt[]; elseBody?: Stmt[]; branches?: { body: Stmt[] }[]; cases?: { body: Stmt[] }[] };
  for (const [oldInner, newInner] of inners) {
    if (o.body === newInner) o.body = oldInner;
    if (o.elseBody === newInner) o.elseBody = oldInner;
    for (const b of [...(o.branches ?? []), ...(o.cases ?? [])]) if (b.body === newInner) b.body = oldInner;
  }
}

/** Puts the new code into a running procedure, keeping the statement lists and statements its frames are running. */
function commitRunning(rt: Runtime, p: RunningPlan): void {
  const { live, np } = p;
  forgetCaches(live);   // before the lists change: the label caches are keyed by them
  for (const w of p.swaps) w.list[w.list.indexOf(w.neu)] = w.old;
  for (const w of p.swaps) {
    if (w.merge) mergeBlock(w.old, w.neu, w.inners);
    else copyLines(w.old, w.neu);
  }
  // each running list (the frames' execBlocks hold it) takes the new code; execBlock finds its place again
  for (const w of p.swaps) for (const [o, n] of w.inners) o.splice(0, o.length, ...n);
  live.body.splice(0, live.body.length, ...np.body);
  const target = live as unknown as Record<string, unknown>;
  for (const k of Object.keys(target)) if (!(k in np)) delete target[k];
  Object.assign(live, { ...np, body: live.body });
  const kept = new Map(p.swaps.map(w => [w.neu, w.old]));
  for (const fp of p.frames) {
    // only the break frame jumps
    if (fp.jump === 'end') rt.nextJump = { frame: fp.frame, end: fp.list };
    else if (fp.jump) rt.nextJump = { frame: fp.frame, stmt: rt.skipStepAt = kept.get(fp.jump) ?? fp.jump };
    fp.frame.line = fp.line;
  }
}

/** Copies the line fields of `src` into `dst`, two ASTs of the same code (a running procedure whose text moved). */
function copyLines(dst: unknown, src: unknown): void {
  if (typeof dst !== 'object' || dst === null || typeof src !== 'object' || src === null) return;
  const d = dst as Record<string, unknown>, s = src as Record<string, unknown>;
  for (const k of Object.keys(s)) {
    if (LINE_KEYS.has(k)) d[k] = s[k];
    else copyLines(d[k], s[k]);
  }
}

/** Forgets the static types noted on operator nodes (staticTypes.ts): a function's return type may have changed. */
function forgetOperatorTypes(x: unknown): void {
  if (typeof x !== 'object' || x === null) return;
  if (Array.isArray(x)) { for (const y of x) forgetOperatorTypes(y); return; }
  const o = x as Record<string, unknown>;
  if (o.kind === 'binary' || o.kind === 'unary') { o.st = undefined; o.chk = 2; o.lo = -Infinity; o.hi = Infinity; }
  for (const k in o) forgetOperatorTypes(o[k]);
}

/** The procedure maps of a scope over `ast`, keeping the ProcRef and PropRef objects of the procedures it had. */
function remapProcs(m: ModuleScope, ast: ModuleAst): void {
  const refs = new Map<ProcDecl, ProcRef>();
  for (const r of m.procs.values()) refs.set(r.proc, r);
  for (const pr of m.props.values()) for (const r of [pr.get, pr.let, pr.set]) if (r) refs.set(r.proc, r);
  const oldProps = new Map(m.props);
  m.procs.clear();
  m.props.clear();
  for (const p of ast.procedures) {
    const k = lc(p.name);
    const ref = refs.get(p) ?? new ProcRef(m, p);
    if (!p.property) { m.procs.set(k, ref); continue; }
    let pr = m.props.get(k);
    if (!pr) {
      pr = oldProps.get(k) ?? new PropRef(m, p.name);
      pr.get = pr.let = pr.set = undefined;
      m.props.set(k, pr);
    }
    pr[p.property] = ref;
  }
}

/** Applies a plan: every scope over an edited module (its `New` form instances too) runs the new code from the next call. */
export function commitEdits(rt: Runtime, plan: EditPlan): void {
  if (plan.edits.length === 0) return;
  let interfaceChanged = false;
  for (const e of plan.edits) {
    e.ast.procedures = e.ast.procedures.map((np, i) => {
      const live = e.kept[i];
      if (!live) return np;
      if (e.running.has(live)) { copyLines(live, np); return live; }
      const rp = e.changedRunning.find(r => r.live === live);
      if (rp) { commitRunning(rt, rp); return live; }
      // keep the ProcDecl object: its Static variables are keyed by it
      forgetCaches(live);
      const target = live as unknown as Record<string, unknown>;
      for (const k of Object.keys(target)) if (!(k in np)) delete target[k];
      Object.assign(live, np);
      return live;
    });
    for (const lp of e.locals) commitLocals(lp);
    // frames in procedures that only moved: their lines follow (the stopped frame: the code window's line when given)
    for (const run of rt.runs) {
      for (const f of run.frames) {
        if (!f.proc || !e.running.has(f.proc)) continue;
        f.line = f === rt.breakFrame && plan.breakLine !== undefined ? plan.breakLine : e.mapLine!(f.line);
      }
    }
    for (const m of rt.moduleList) {
      if (lc(m.sourceName) !== e.module.key) continue;
      m.ast = e.ast;
      remapProcs(m, e.ast);
    }
    rt.sources.set(e.module.key, e.text);
    interfaceChanged ||= e.interfaceChanged;
  }
  if (plan.edits.some(e => e.module.kind === 'module')) {
    // Public procedures of the standard modules, first one wins (GlobalScope.addModule)
    const g = rt.globals;
    g.procs.clear();
    g.props.clear();
    for (const m of sourceModules(rt)) {
      if (m.kind !== 'module') continue;
      for (const [k, p] of m.procs) if (p.proc.visibility === 'public' && !g.procs.has(k)) g.procs.set(k, p);
      for (const [k, p] of m.props) if (p.isPublic && !g.props.has(k)) g.props.set(k, p);
    }
  }
  if (interfaceChanged) for (const m of sourceModules(rt)) forgetOperatorTypes(m.ast.procedures);
  rt.editGen++;
}
