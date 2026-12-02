// Pure helpers for Edit and Continue: matching edited code with the running code.
import type { ModuleAst, ProcDecl, Stmt } from '../ast';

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
