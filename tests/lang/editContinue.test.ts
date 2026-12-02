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

test('a change to a running procedure means restart (for now)', async () => {
  const { host, result } = await editAtBreak(mod1(FOO_OLD), p => p.applyEdits(mod1(FOO_OLD.replace('  Foo\nEnd Sub', '  Foo\n  Foo\nEnd Sub').replace('"old"', '"new"'))));
  expect(result).toEqual({ kind: 'restart', reason: 'The procedure Main is running.' });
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
