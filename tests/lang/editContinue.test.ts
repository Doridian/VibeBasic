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

test('a change to a caller on the stack means restart (for now)', async () => {
  const old = src('Sub Main()', '  Foo', '  Debug.Print "main"', 'End Sub', 'Sub Foo()', '  Stop', 'End Sub');
  const { host, result } = await editAtBreak(mod1(old), p => p.applyEdits(mod1(old.replace('"main"', '"main2"'))));
  expect(result).toEqual({ kind: 'restart', reason: 'The procedure Main is running.' });
  expect(host.lines()).toEqual(['main']);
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

test('a changed Dim in the stopped procedure means restart (for now)', async () => {
  const old = src('Sub Main()', '  Dim a As Integer', '  Stop', '  Debug.Print a', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('As Integer', 'As Long'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'You changed a Dim, Static or Const in Main, which is running.' });
  expect(host.lines()).toEqual([' 0 ']);
});

test('an edit to a procedure running its error handler means restart', async () => {
  const old = src('Sub Main()', '  On Error GoTo h', '  Error 5', '  Exit Sub', 'h:', '  Stop', '  Debug.Print "h"', '  Resume Next', 'End Sub');
  let r: EditResult | undefined;
  const { host } = await debugRun(mod1(old), p => { r = p.applyEdits(mod1(old.replace('"h"', '"h2"'))); });
  expect(r).toEqual({ kind: 'restart', reason: 'Main is running its error handler or a GoSub.' });
  expect(host.lines()).toEqual(['h']);
});
