import { test, expect } from 'vitest';
import { parseModule } from '../../src/lang/parser';
import { lineMap, declarationsEqual, signatureEqual, headerEqual } from '../../src/lang/interp/editContinue';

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
