import { test, expect } from 'vitest';
import { parseModule } from '../../src/lang/parser';
import { lineMap, declarationsEqual, signatureEqual, headerEqual, type EditResult } from '../../src/lang/interp/editContinue';
import { Program, type SourceModule } from '../../src/lang/interp/program';
import { TestHost, TEST_OPTIONS } from './testHost';

test('lineMap follows inserted and deleted lines', () => {
  const m = lineMap('a\nb\nc\nd', 'a\nX\nb\nd');
  expect([1, 2, 3, 4].map(m)).toEqual([1, 3, null, 4]);
});
test('declarationsEqual ignores procedures and line numbers', () => {
  const a = parseModule('Dim x As Integer\nSub A()\nEnd Sub', 'M');
  const b = parseModule('\nDim x As Integer\nSub A()\n  Beep\nEnd Sub', 'M');
  expect(declarationsEqual(a, b)).toBe(true);
  expect(declarationsEqual(a, parseModule('Dim x As Long', 'M'))).toBe(false);
});
test('signatureEqual sees a changed parameter', () => {
  const p = (s: string) => parseModule(s, 'M').procedures[0];
  expect(signatureEqual(p('Sub A(x As Long)\nEnd Sub'), p('Sub a(x As Long)\n Beep\nEnd Sub'))).toBe(true);
  expect(signatureEqual(p('Sub A(x As Long)\nEnd Sub'), p('Sub A(ByVal x As Long)\nEnd Sub'))).toBe(false);
});
test('headerEqual: a For bound change is a different header, an If condition is not', () => {
  const s = (src: string) => parseModule(`Sub A()\n${src}\nEnd Sub`, 'M').procedures[0].body[0];
  expect(headerEqual(s('For i = 1 To 10\nNext'), s('For i = 1 To 20\nNext'))).toBe(false);
  expect(headerEqual(s('If x Then\nEnd If'), s('If y Then\nEnd If'))).toBe(true);
});

const src = (...l: string[]) => l.join('\n');

/** Runs `entry` of `modules`; at the first break `edit` (given the program) runs, then the program continues. */
async function editAtBreak(modules: SourceModule[], edit: (p: Program) => EditResult | void, entry = ['Module1', 'Main'], before?: (p: Program) => void) {
  const host = new TestHost();
  const prog = new Program(modules, host, TEST_OPTIONS);
  let result: EditResult | void = undefined;
  let breaks = 0;
  host.breakHook = () => { if (breaks++ === 0) result = edit(prog); return 'continue'; };
  before?.(prog);
  await prog.runEvent(entry[0], entry[1]);
  return { prog, host, result: result as EditResult | void };
}

const FOO_OLD = src('Sub Main()', '  Foo', '  Stop', '  Foo', 'End Sub', 'Sub Foo()', '  Debug.Print "old"', 'End Sub');
const mod1 = (source: string): SourceModule[] => [{ name: 'Module1', kind: 'module', source }];


test('continuing uses edited argument names in statements and nested calls', async () => {
  const old = src('Sub Main()', '  Stop', '  Show a:="one", b:="two"',
    '  Debug.Print Pair(a:="first", b:="second")', 'End Sub',
    'Sub Show(ByVal a As String, ByVal b As String)', '  Debug.Print a & "|" & b', 'End Sub',
    'Function Pair(ByVal a As String, ByVal b As String) As String', '  Pair = a & "|" & b', 'End Function');
  const updated = old.replace('Show a:="one", b:="two"', 'Show b:="one", a:="two"')
    .replace('Pair(a:="first", b:="second")', 'Pair(b:="first", a:="second")');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(updated)));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['two|one', 'second|first']);
});

test('preserves the earlier matching line when the edited module repeats it in the suffix', () => {
  const m = lineMap('start\nchange\nrepeat', 'start\nreplacement\nrepeat\nrepeat');
  expect([1, 2, 3].map(m)).toEqual([1, null, 3]);
});

test('applies a local edit and keeps break positions in a large module', async () => {
  const old = src('Sub Main()', '  Stop', '  Debug.Print "old"', '  Stop', 'End Sub',
    ...Array.from({ length: 6000 }, (_, i) => "' Comment " + i));
  const updated = old.replace('"old"', '"new"');
  const stopped: number[] = [];
  let result: EditResult | undefined;
  const { host } = await debugRun(mod1(old), (p, n) => {
    stopped.push(p.debug.context()!.line);
    if (n === 1) result = p.applyEdits(mod1(updated));
  });
  expect(result).toEqual({ kind: 'applied' });
  expect(stopped).toEqual([2, 4]);
  expect(host.lines()).toEqual(['new']);
});

test('applies distant one-line edits in a large module while keeping repeated stopped lines', async () => {
  const old = src('Sub Main()', '  Stop', '  Debug.Print "old"', '  Debug.Print "repeat"', '  Stop', 'End Sub',
    ...Array.from({ length: 6000 }, (_, i) => "' Comment " + i), "' end");
  const updated = old.replace('"old"', '"new"\n  Debug.Print "repeat"').replace("' end", "' changed end");
  const stopped: number[] = [];
  let result: EditResult | undefined;
  const { host } = await debugRun(mod1(old), (p, n) => {
    stopped.push(p.debug.context()!.line);
    if (n === 1) result = p.applyEdits(mod1(updated));
  });
  expect(result).toEqual({ kind: 'applied' });
  expect(stopped).toEqual([2, 6]);
  expect(host.lines()).toEqual(['new', 'repeat', 'repeat']);
});

test('large rewrites keep the same earlier match for repeated lines', () => {
  const removed = Array.from({ length: 140 }, (_, i) => 'removed ' + i);
  const inserted = Array.from({ length: 140 }, (_, i) => 'inserted ' + i);
  const m = lineMap(src('start', ...removed, 'repeat', 'repeat', 'finish'),
    src('start', ...inserted, 'repeat', 'other', 'repeat', 'repeat', 'finish'));
  expect([1, 2, 142, 143, 144].map(m)).toEqual([1, null, 142, 144, 146]);
});

test('an edited procedure that is not running is used from its next call', async () => {
  const { host, result } = await editAtBreak(mod1(FOO_OLD), p => p.applyEdits(mod1(FOO_OLD.replace('"old"', '"new"'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['old', 'new']);
});

test('a compile error applies nothing', async () => {
  const bad = FOO_OLD.replace('Sub Foo()\n  Debug.Print "old"\nEnd Sub', 'Sub Foo(\nEnd Sub');
  const { host, result } = await editAtBreak(mod1(FOO_OLD), p => p.applyEdits(mod1(bad)));
  expect(result).toMatchObject({ kind: 'compileError', module: 'Module1', line: 6 });
  expect(host.lines()).toEqual(['old', 'old']);
});

test('a changed module variable means restart', async () => {
  const old = 'Dim n As Integer\n' + FOO_OLD;
  const edited = 'Dim n As Long\n' + FOO_OLD.replace('"old"', '"new"');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(edited)));
  expect(result).toEqual({ kind: 'restart', reason: 'You changed the declarations at the top of Module1.' });
  expect(host.lines()).toEqual(['old', 'old']);
});

test('a Static variable keeps its value across an edit', async () => {
  const old = src('Sub Main()', '  Foo', '  Stop', '  Foo', 'End Sub', 'Sub Foo()', '  Static c', '  c = c + 1', '  Debug.Print c', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('Debug.Print c', 'Debug.Print "n" & c'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual([' 1 ', 'n2']);
});

test('an added procedure can be called after the edit', async () => {
  const old = src('Sub Main()', '  Stop', '  CallBar', 'End Sub', 'Sub CallBar()', 'End Sub');
  const edited = src('Sub Main()', '  Stop', '  CallBar', 'End Sub', 'Sub CallBar()', '  Bar 2', 'End Sub', 'Sub Bar(n)', '  Debug.Print "bar"; n', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(edited)));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['bar 2 ']);
});

test('text equal to the running source changes nothing', async () => {
  let gen = -1;
  const { host, result } = await editAtBreak(mod1(FOO_OLD), p => {
    const r = p.applyEdits(mod1(FOO_OLD));
    gen = (p as unknown as { rt: { editGen: number } }).rt.editGen;
    return r;
  });
  expect(result).toEqual({ kind: 'applied' });
  expect(gen).toBe(0);
  expect(host.lines()).toEqual(['old', 'old']);
});

test('objects of an edited class use the new method', async () => {
  const cls = src('Public Sub Hi()', '  Debug.Print "hi old"', 'End Sub');
  const main = src('Sub Main()', '  Dim o As Class1', '  Set o = New Class1', '  o.Hi', '  Stop', '  o.Hi', '  Dim o2 As New Class1', '  o2.Hi', 'End Sub');
  const modules: SourceModule[] = [{ name: 'Module1', kind: 'module', source: main }, { name: 'Class1', kind: 'class', source: cls }];
  const { host, result } = await editAtBreak(modules, p => p.applyEdits([{ name: 'Class1', kind: 'class', source: cls.replace('hi old', 'hi new') }]));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['hi old', 'hi new', 'hi new']);
});

test('both New instances of a form use the new code', async () => {
  const form = src('Public Sub Hello()', '  Debug.Print "hello old"', 'End Sub', 'Public Sub Pause()', '  Stop', 'End Sub');
  const modules: SourceModule[] = [{ name: 'Form1', kind: 'form', source: form }];
  const { prog, host, result } = await editAtBreak(modules,
    p => p.applyEdits([{ name: 'Form1', kind: 'form', source: form.replace('hello old', 'hello new') }]),
    ['Form1', 'Pause'],
    p => { p.addFormInstance('Form1', 'Form1_2'); p.addFormInstance('Form1', 'Form1_3'); });
  expect(result).toEqual({ kind: 'applied' });
  await prog.runEvent('Form1_2', 'Hello');
  await prog.runEvent('Form1_3', 'Hello');
  prog.addFormInstance('Form1', 'Form1_4');   // made after the edit
  await prog.runEvent('Form1_4', 'Hello');
  expect(host.lines()).toEqual(['hello new', 'hello new', 'hello new']);
});

test('a running procedure below an edit reports its new line numbers', async () => {
  const old = src('Sub Foo()', '  Debug.Print "a"', 'End Sub', 'Sub Main()', '  Stop', '  Foo', '  Stop', 'End Sub');
  const host = new TestHost();
  const prog = new Program(mod1(old), host, TEST_OPTIONS);
  const lines: number[] = [];
  host.breakHook = info => {
    lines.push(info.at.line);
    if (lines.length === 1) prog.applyEdits(mod1(old.replace('"a"', '"a"\n  Debug.Print "b"')));
    return 'continue';
  };
  await prog.runEvent('Module1', 'Main');
  expect(lines).toEqual([5, 8]);
  expect(host.lines()).toEqual(['a', 'b']);
});

/** Runs `entry` of `modules`, calling `hook` at every break (n counts from 1) and answering 'continue' (ends at the 21st). */
async function debugRun(modules: SourceModule[], hook: (p: Program, n: number) => void, before?: (p: Program, h: TestHost) => void, entry = ['Module1', 'Main']) {
  const host = new TestHost();
  const prog = new Program(modules, host, TEST_OPTIONS);
  let n = 0;
  host.breakHook = () => {
    if (++n > 20) prog.end();   // a test that loops on an error ends
    else hook(prog, n);
    return 'continue';
  };
  before?.(prog, host);
  await prog.runEvent(entry[0], entry[1]);
  return { prog, host, breaks: n };
}

test('an error stop, the line fixed, continue runs the fixed line with the locals kept', async () => {
  const old = src('Sub Main()', '  a = 5', '  b = 0', '  Debug.Print a / b', '  Debug.Print "end"', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('a / b', 'a / 1'))); }, (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['[Error 11 at Module1:4] Division by zero', ' 5 ', 'end']);
});

for (const mode of ['over', 'into'] as const) {
  test(`Step ${mode === 'over' ? 'Over' : 'Into'} after fixing the error line runs the fixed line`, async () => {
    const old = src('Sub Main()', '  a = 5', '  b = 0', '  Debug.Print a / b', '  Debug.Print "end"', 'End Sub');
    const stops: string[] = [];
    let out: TestHost;
    const { host } = await debugRun(mod1(old), (p, n) => {
      stops.push(`${p.debug.context()!.line} ${out.lines().length}`);
      if (n === 1) { p.applyEdits(mod1(old.replace('a / b', 'a / 1'))); p.step(mode); }
    }, (_p, h) => { out = h; h.errorChoice = 'debug'; });
    // the second stop is on the line after the fixed one, which has run (error line + its output)
    expect(stops).toEqual(['4 1', '5 2']);
    expect(host.lines()).toEqual(['[Error 11 at Module1:4] Division by zero', ' 5 ', 'end']);
  });
}

const LOOP = src('Sub Main()', '  For i = 1 To 3', '    Debug.Print i', '  Next', '  Debug.Print "done"', 'End Sub');

test('an edit inside a running For loop keeps the counter', async () => {
  let r: EditResult | undefined;
  const { host, breaks } = await debugRun(mod1(LOOP), (p, n) => { if (n === 1) r = p.applyEdits(mod1(LOOP.replace('Print i', 'Print i * 10'))); },
    p => p.setBreakpoints('Module1', [3]));
  expect(r).toEqual({ kind: 'applied' });
  expect(breaks).toBe(3);
  expect(host.lines()).toEqual([' 10 ', ' 20 ', ' 30 ', 'done']);
});

test('stopped on the Next line, an edit in the loop body lets the loop go on', async () => {
  let r: EditResult | undefined;
  const lines: number[] = [];
  const { host } = await debugRun(mod1(LOOP), (p, n) => {
    lines.push(p.debug.context()!.line);
    if (n === 1) p.step('into');
    if (n === 2) { p.setBreakpoints('Module1', []); r = p.applyEdits(mod1(LOOP.replace('Print i', 'Print "n" & i'))); }
  }, p => p.setBreakpoints('Module1', [3]));
  expect(lines).toEqual([3, 4]);
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual([' 1 ', 'n2', 'n3', 'done']);
});

test('a changed For bound in a running loop means restart', async () => {
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(LOOP), (p, n) => { if (n === 1) r = p.applyEdits(mod1(LOOP.replace('To 3', 'To 5'))); },
    p => p.setBreakpoints('Module1', [3]));
  expect(r).toEqual({ kind: 'restart', reason: 'You changed a block that is running (line 2).' });
  expect(host.lines()).toEqual([' 1 ', ' 2 ', ' 3 ', 'done']);
});

test('an error in a Loop Until condition, fixed, runs the new test', async () => {
  const old = src('Sub Main()', '  d = 0', '  Do', '    n = n + 1', '  Loop Until n / d > 2', '  Debug.Print n', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('n / d', 'n / 1'))); }, (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['[Error 11 at Module1:3] Division by zero', ' 3 ']);
});

test('F5 after an edit does not stop again on the same line', async () => {
  const old = src('Sub Main()', '  a = 1', '  Debug.Print a', '  Debug.Print "x"', 'End Sub');
  let r: EditResult | undefined;
  const { host, breaks } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('Print a', 'Print a + 1'))); },
    p => p.setBreakpoints('Module1', [3]));
  expect(r).toEqual({ kind: 'applied' });
  expect(breaks).toBe(1);
  expect(host.lines()).toEqual([' 2 ', 'x']);
});

const AB = src('Sub Main()', '  For i = 1 To 2', '    Debug.Print "a" & i', '    Debug.Print "b" & i', '  Next', '  Debug.Print "done"', 'End Sub');

test('deleting the line the program is stopped on goes on with the next line in that block', async () => {
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(AB), (p, n) => {
    if (n === 1) { p.setBreakpoints('Module1', []); r = p.applyEdits(mod1(AB.replace('    Debug.Print "a" & i\n', ''))); }
  }, p => p.setBreakpoints('Module1', [3]));
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['b1', 'b2', 'done']);
});

test('deleting the last line of a loop body the program is stopped on goes on with the loop', async () => {
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(AB), (p, n) => {
    if (n === 1) { p.setBreakpoints('Module1', []); r = p.applyEdits(mod1(AB.replace('    Debug.Print "b" & i\n', ''))); }
  }, p => p.setBreakpoints('Module1', [4]));
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['a1', 'a2', 'done']);
});

test('a second edit in the same break starts from the place the first one chose', async () => {
  // the first edit deletes the last line of the loop body the program is stopped on (it goes on at the loop's end)
  const e1 = AB.replace('    Debug.Print "b" & i\n', '');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(AB), (p, n) => {
    if (n === 1) { p.setBreakpoints('Module1', []); p.applyEdits(mod1(e1)); r = p.applyEdits(mod1(e1.replace('"done"', '"done2"'))); }
  }, p => p.setBreakpoints('Module1', [4]));
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['a1', 'a2', 'done2']);
});

test('an edit above the stop line keeps the place (breakLine given)', async () => {
  // the line diff alone would match the old Stop with the inserted one
  const old = src('Sub Main()', '  Stop', '  Debug.Print "z"', '  Stop', 'End Sub');
  const edited = src('Sub Main()', '  Stop', '  Debug.Print "y"', '  Stop', '  Debug.Print "z"', '  Stop', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), (p, n) => { if (n === 1) r = p.applyEdits(mod1(edited), 4); });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['z']);
});

test('a Dim turned Static in the stopped procedure means restart', async () => {
  const old = src('Sub Main()', '  Dim a As Integer', '  Stop', '  Debug.Print a', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('Dim a', 'Static a'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'You changed a Dim, Static or Const in Main, which is running.' });
  expect(host.lines()).toEqual([' 0 ']);
});

test('Overflow fixed by changing Integer to Long continues', async () => {
  const old = src('Sub Main()', '  Dim n As Integer', '  n = 32000', '  n = n + 1000', '  Debug.Print n', 'End Sub');
  let r: EditResult | undefined;
  const { host, breaks } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('As Integer', 'As Long'))); },
    (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(breaks).toBe(1);
  expect(host.lines()).toEqual(['[Error 6 at Module1:4] Overflow', ' 33000 ']);
});

test('Variable not defined fixed by adding a Dim continues', async () => {
  const old = src('Option Explicit', 'Sub Main()', '  Dim i As Long', '  i = 7', '  total = i * 2', '  Debug.Print total; TypeName(total)', 'End Sub');
  let r: EditResult | undefined;
  const { host, breaks } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('  Dim i As Long', '  Dim i As Long\n  Dim total As Long'))); },
    (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(breaks).toBe(1);
  expect(host.lines()).toEqual(['[Error 0 at Module1:5] Compile error: Variable not defined', ' 14 Long']);
});

test('a new Const and Static in the stopped procedure are there after the edit', async () => {
  const old = src('Sub Main()', '  Stop', '  Debug.Print "x"', 'End Sub');
  const edited = src('Sub Main()', '  Const K = 3', '  Const K2 As Long = K * 2', '  Static s As String', '  Stop', '  Debug.Print K2; "[" & s & "]"', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(edited), 5); });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual([' 6 []']);
});

test('a new Const whose value fails is a compile error, and nothing is applied', async () => {
  const old = src('Sub Main()', '  Stop', '  Debug.Print "x"', 'End Sub');
  const edited = src('Sub Main()', '  Dim t As Long', '  Const K As Integer = 40000', '  Stop', '  Debug.Print "y"', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(edited), 4); });
  expect(r).toMatchObject({ kind: 'compileError', module: 'Module1', line: 3 });
  expect(host.lines()).toEqual(['x']);
});

test('a Const added for a name the code made without a Dim replaces it', async () => {
  const old = src('Sub Main()', '  x = K', '  Stop', '  Debug.Print K; x', 'End Sub');
  const edited = src('Sub Main()', '  Const K = 5', '  x = K', '  Stop', '  Debug.Print K; x', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(edited), 4); });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual([' 5 ']);   // x took K's value (Empty) before the edit
});

test('a Dim added for a name the code made without a Dim converts it', async () => {
  const old = src('Sub Main()', '  t = 30000', '  Stop', '  t = t + 10000', '  Debug.Print t; TypeName(t)', 'End Sub');
  const edited = old.replace('Sub Main()', 'Sub Main()\n  Dim t As Integer');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), (p, n) => { if (n === 1) r = p.applyEdits(mod1(edited), 4); }, (_p, h) => { h.errorChoice = 'end'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['[Error 6 at Module1:5] Overflow']);
});

test('changing a local array to a scalar means restart', async () => {
  const old = src('Sub Main()', '  Dim a(3) As Integer', '  Stop', '  Debug.Print UBound(a)', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('a(3)', 'a').replace('UBound(a)', 'a'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'You changed the type of a, which holds a value that cannot be converted.' });
  expect(host.lines()).toEqual([' 3 ']);
});

test('a String holding "abc" changed to Long means restart', async () => {
  const old = src('Sub Main()', '  Dim s As String', '  s = "abc"', '  Stop', '  Debug.Print s', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('As String', 'As Long'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'You changed the type of s, which holds a value that cannot be converted.' });
  expect(host.lines()).toEqual(['abc']);
});

test('a retyped Static of a procedure that is not running keeps its value converted', async () => {
  const old = src('Sub Main()', '  Foo', '  Stop', '  Foo', 'End Sub', 'Sub Foo()', '  Static c As Integer', '  c = c + 32767', '  Debug.Print c', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('As Integer', 'As Long'))); });
  expect(r).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual([' 32767 ', ' 65534 ']);
});

test('a Static of a procedure that is not running changed to an array means restart', async () => {
  const old = src('Sub Main()', '  Foo', '  Stop', '  Foo', 'End Sub', 'Sub Foo()', '  Static c As Integer', '  c = c + 1', 'End Sub');
  let r: EditResult | undefined;
  await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('Static c As Integer', 'Static c(2) As Integer').replace('c = c + 1', 'c(0) = 1'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'You changed the type of c, which holds a value that cannot be converted.' });
});

test('an edit to a procedure running its error handler means restart', async () => {
  const old = src('Sub Main()', '  On Error GoTo h', '  Error 5', '  Exit Sub', 'h:', '  Stop', '  Debug.Print "h"', '  Resume Next', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('"h"', '"h2"'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'Main is running an error handler or a GoSub.' });
  expect(host.lines()).toEqual(['h']);
});

// ---------------------------------------------------------------------------
// Callers on the stack, other runs, error handlers and GoSub (Task 5)
// ---------------------------------------------------------------------------

const CALLER = src('Sub Main()', '  Foo 1', '  Debug.Print "after"', 'End Sub', 'Sub Foo(n)', '  Stop', 'End Sub');

test('an edit in a caller lets it carry on in its new code after the return', async () => {
  const { host, result } = await editAtBreak(mod1(CALLER), p => p.applyEdits(mod1(CALLER.replace('"after"', '"AFTER"'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['AFTER']);
});

test('changing the caller line that is partway through the call means restart', async () => {
  const { host, result } = await editAtBreak(mod1(CALLER), p => p.applyEdits(mod1(CALLER.replace('Foo 1', 'Foo 2'))));
  expect(result).toEqual({ kind: 'restart', reason: 'You changed line 2 of Main, which is partway through a call.' });
  expect(host.lines()).toEqual(['after']);
});

test('a procedure in an error handler means restart when it is edited', async () => {
  const old = src('Sub Main()', '  On Error GoTo h', '  Error 5', '  Exit Sub', 'h:', '  Foo', '  Debug.Print "h"', 'End Sub', 'Sub Foo()', '  Stop', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('"h"', '"h2"'))));
  expect(result).toEqual({ kind: 'restart', reason: 'Main is running an error handler or a GoSub.' });
  expect(host.lines()).toEqual(['h']);
});

test('an edit to a procedure running a GoSub means restart', async () => {
  const old = src('Sub Main()', '  GoSub s', '  Debug.Print "back"', '  Exit Sub', 's:', '  Stop', '  Debug.Print "s"', '  Return', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('"s"', '"s2"'))));
  expect(result).toEqual({ kind: 'restart', reason: 'Main is running an error handler or a GoSub.' });
  expect(host.lines()).toEqual(['s', 'back']);
});

test('renaming a running procedure means restart', async () => {
  const { host, result } = await editAtBreak(mod1(CALLER), p => p.applyEdits(mod1(CALLER.replace('Sub Main()', 'Sub Main2()'))));
  expect(result).toEqual({ kind: 'restart', reason: 'Main is running, so it cannot be renamed, removed or given other parameters.' });
  expect(host.lines()).toEqual(['after']);
});

test('a recursive procedure on several frames carries on in its new code on each', async () => {
  const old = src('Sub Main()', '  R 2', 'End Sub', 'Sub R(n)', '  If n > 0 Then', '    R n - 1', '    Debug.Print "after"; n',
    '  Else', '    Stop', '  End If', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('"after"', '"AFTER"'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['AFTER 1 ', 'AFTER 2 ']);
});

test('moving the label of an active error handler into a block means restart', async () => {
  const old = src('Sub Main()', '  On Error GoTo h', '  Stop', '  Exit Sub', 'h:', '  Debug.Print "h"', 'End Sub');
  const { result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('h:\n  Debug.Print "h"', 'If True Then\nh:\n  Debug.Print "h"\nEnd If'))));
  expect(result).toEqual({ kind: 'restart', reason: 'You moved the label of the error handler that Main has turned on into a block.' });
});

/** `First` waits in a MsgBox (held until `release`) while `Second` hits Stop; `edit` runs at that break. */
async function twoRuns(source: string, edit: (p: Program) => EditResult) {
  const host = new TestHost();
  const prog = new Program(mod1(source), host, TEST_OPTIONS);
  let release!: () => void;
  const held = new Promise<number>(r => { release = () => r(1); });
  let asked!: () => void;
  const waiting = new Promise<void>(r => { asked = r; });
  host.msgBox = async (prompt: string) => { host.output.push(`[MsgBox] ${prompt}`); asked(); return held; };
  let result: EditResult | undefined;
  host.breakHook = () => { result = edit(prog); release(); return 'continue'; };
  const first = prog.runEvent('Module1', 'First');
  await waiting;
  await prog.runEvent('Module1', 'Second');
  await first;
  return { host, result };
}

const TWO = src('Sub First()', '  For i = 1 To 1', '    MsgBox "wait"', '  Next', '  Debug.Print "first done"', 'End Sub',
  'Sub Second()', '  Stop', '  Debug.Print "second"', 'End Sub');

test('a frame in another suspended run is checked too', async () => {
  const { host, result } = await twoRuns(TWO, p => p.applyEdits(mod1(TWO.replace('To 1', 'To 2'))));
  expect(result).toEqual({ kind: 'restart', reason: 'You changed a block that is running (line 2).' });
  expect(host.lines()).toEqual(['[MsgBox] wait', 'second', 'first done']);
});

test('a procedure of another suspended run carries on in its new code', async () => {
  const { host, result } = await twoRuns(TWO, p => p.applyEdits(mod1(TWO.replace('"first done"', '"FIRST DONE"'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['[MsgBox] wait', 'second', 'FIRST DONE']);
});

test('a caller partway through a call in a block header carries on in the edited block', async () => {
  const old = src('Sub Main()', '  If Check() Then', '    Debug.Print "yes"', '  End If', 'End Sub', 'Function Check()', '  Stop', '  Check = True', 'End Function');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('"yes"', '"YES"'))));
  expect(result).toEqual({ kind: 'applied' });
  expect(host.lines()).toEqual(['YES']);
});

test('stopped on an ElseIf line, an edit that changes the number of branches means restart', async () => {
  const old = src('Sub Main()', '  d = 0', '  If d = 1 Then', '    Debug.Print "one"', '  ElseIf d = 2 Then', '    Debug.Print "two"',
    '  ElseIf 1 / d > 0 Then', '    Debug.Print "div"', '  End If', '  Debug.Print "done"', 'End Sub');
  const edited = src('Sub Main()', '  d = 0', '  If d = 1 Then', '    Debug.Print "one"', '  ElseIf 1 / 1 > 0 Then', '    Debug.Print "div"', '  End If',
    '  Debug.Print "done"', 'End Sub');
  let r: EditResult | undefined;
  const lines: number[] = [];
  await debugRun(mod1(old), (p, n) => {
    lines.push(p.debug.context()!.line);
    if (n === 1) { r = p.applyEdits(mod1(edited)); p.end(); }
  }, (_p, h) => { h.errorChoice = 'debug'; });
  expect(lines).toEqual([7]);
  expect(r).toEqual({ kind: 'restart', reason: 'You changed a block that is running (line 3).' });
});

test('stopped on a Case line, an edit that changes the number of cases means restart', async () => {
  const old = src('Sub Main()', '  d = 0', '  Select Case 1', '    Case 2', '      Debug.Print "two"', '    Case 1 / d', '      Debug.Print "div"',
    '  End Select', 'End Sub');
  const edited = src('Sub Main()', '  d = 0', '  Select Case 1', '    Case 1 / 1', '      Debug.Print "div"', '  End Select', 'End Sub');
  let r: EditResult | undefined;
  await debugRun(mod1(old), (p, n) => { if (n === 1) { r = p.applyEdits(mod1(edited)); p.end(); } }, (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toMatchObject({ kind: 'restart' });
});

test('an error again in an edited While condition reports the condition\'s new line', async () => {
  const old = src('Sub Main()', '  d = 0', '  While 1 / d > 0', '    d = d - 1', '  Wend', 'End Sub');
  const edited = src('Sub Main()', '  d = 0', '  Debug.Print "x"', '  While 2 / d > 0', '    d = d - 1', '  Wend', 'End Sub');
  let r: EditResult | undefined;
  const lines: number[] = [];
  await debugRun(mod1(old), (p, n) => {
    lines.push(p.debug.context()!.line);
    if (n === 1) r = p.applyEdits(mod1(edited), 4);
    else p.end();
  }, (_p, h) => { h.errorChoice = 'debug'; });
  expect(r).toEqual({ kind: 'applied' });
  expect(lines).toEqual([3, 4]);
});
