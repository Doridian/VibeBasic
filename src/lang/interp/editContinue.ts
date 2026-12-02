// Edit and Continue: matching edited code with the running code (pure helpers), and applying it in break mode (plan, then
// commit, so nothing is half-applied).
import type { ModuleAst, ProcDecl, Stmt } from '../ast';
import { compileProblems } from '../compileCheck';
import { VBSyntaxError } from '../errors';
import { parseModule } from '../parser';
import { forgetCaches } from './exec';
import type { Runtime, SourceModule } from './program';
import { ProcRef, PropRef, lc, type ModuleScope } from './scope';

const LINE_KEYS = new Set(['line', 'endLine', 'nextLine', 'col']);

/** A deep copy of an AST value without line/column fields, so comparisons ignore positions. */
export function stripLines(x: unknown): unknown {
  return JSON.parse(JSON.stringify(x, (k, v) => (LINE_KEYS.has(k) ? undefined : v)));
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(stripLines(a)) === JSON.stringify(stripLines(b));

/** Maps a 1-based old line to the new line, or null when it was deleted (LCS over lines, trailing whitespace ignored). */
export function lineMap(oldText: string, newText: string): (oldLine: number) => number | null {
  const a = oldText.split(/\r?\n/).map(s => s.trimEnd());
  const b = newText.split(/\r?\n/).map(s => s.trimEnd());
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const map = new Map<number, number>();
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { map.set(i + 1, j + 1); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return (oldLine: number) => map.get(oldLine) ?? null;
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
}
interface EditPlan { edits: ModuleEdit[] }

const procKey = (p: ProcDecl): string => `${p.kind}|${p.property ?? ''}|${lc(p.name)}`;

/** The modules of the project as written (not the `New` instances of forms). */
const sourceModules = (rt: Runtime): ModuleScope[] => rt.moduleList.filter(m => m.key === lc(m.sourceName));

/** Decides what an edit does, changing nothing: a plan to commit, or why it cannot be applied. */
export function planEdits(rt: Runtime, changes: SourceModule[], _breakLine?: number): EditPlan | Exclude<EditResult, { kind: 'applied' }> {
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
    edits.push({ module: m, text: c.source, ast, kept: [], running: new Set(), interfaceChanged: false });
  }
  if (edits.length === 0) return { edits };

  const problem = compileProblems(sourceModules(rt).map(m => ({
    name: m.name, kind: m.kind, ast: edits.find(e => e.module === m)?.ast ?? m.ast,
  })))[0];
  if (problem) return { kind: 'compileError', module: problem.module, line: problem.line, message: problem.message };

  const onFrames = new Set<ProcDecl>();
  for (const run of rt.runs) for (const f of run.frames) if (f.proc) onFrames.add(f.proc);

  for (const e of edits) {
    // compare with a fresh parse of the running text: the running AST carries what the interpreter noted on it
    const old = parseModule(rt.sources.get(e.module.key)!, e.module.name, rt.condConsts);
    if (!declarationsEqual(old, e.ast)) return { kind: 'restart', reason: `You changed the declarations at the top of ${e.module.name}.` };
    const byKey = new Map(e.ast.procedures.map(p => [procKey(p), p]));
    const matched = new Map<ProcDecl, ProcDecl>();   // new → running
    for (let i = 0; i < old.procedures.length; i++) {
      const op = old.procedures[i], live = e.module.ast.procedures[i];
      const np = byKey.get(procKey(op));
      if (onFrames.has(live)) {
        if (!np || !same(op, np)) return { kind: 'restart', reason: `The procedure ${live.name} is running.` };
        e.running.add(live);
      }
      if (!np) { e.interfaceChanged = true; continue; }
      matched.set(np, live);
      if (!signatureEqual(op, np)) e.interfaceChanged = true;
    }
    e.kept = e.ast.procedures.map(np => matched.get(np));
    if (e.kept.includes(undefined)) e.interfaceChanged = true;
  }
  return { edits };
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
      // keep the ProcDecl object: its Static variables are keyed by it
      forgetCaches(live);
      const target = live as unknown as Record<string, unknown>;
      for (const k of Object.keys(target)) if (!(k in np)) delete target[k];
      Object.assign(live, np);
      return live;
    });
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
