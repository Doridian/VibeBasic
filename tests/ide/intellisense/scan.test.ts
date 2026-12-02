import { describe, expect, test } from 'vitest';
import { asTypeContext, assignContext, callContext, memberContext, wordContext, withTarget } from '../../../src/ide/intellisense/scan';

/** The text with `|` marking the cursor; gives the text without it and the position. */
const at = (marked: string): [string, number] => [marked.replace('|', ''), marked.indexOf('|')];

describe('memberContext', () => {
  test('reads chains with arguments', () =>
    expect(memberContext('x = rs.Fields("a.b").Va', 23)).toEqual({ chain: ['rs', 'Fields("a.b")'], prefix: 'Va', from: 21, withLeading: false }));
  test('a bare dot and a single name', () => {
    expect(memberContext('Text1.', 6)).toEqual({ chain: ['Text1'], prefix: '', from: 6, withLeading: false });
    expect(memberContext('Me.Cap', 6)).toEqual({ chain: ['Me'], prefix: 'Cap', from: 3, withLeading: false });
  });
  test('a leading dot inside a With block is relative', () => {
    const [t, p] = at('Sub A()\n  With Text1\n    .Fo|\n  End With\nEnd Sub');
    expect(memberContext(t, p)).toEqual({ chain: [], prefix: 'Fo', from: p - 2, withLeading: true });
    const [t2, p2] = at('Sub A()\n  With rs\n    x = .Fields("a").|\n  End With\nEnd Sub');
    expect(memberContext(t2, p2)).toEqual({ chain: ['Fields("a")'], prefix: '', from: p2, withLeading: true });
  });
  test('a leading dot outside a With block gives nothing', () => expect(memberContext('x = .Fo', 7)).toBeNull());
  test('nothing inside strings or comments', () => {
    expect(memberContext('x = "a.b', 8)).toBeNull();
    expect(memberContext("x = 1 'a.b", 10)).toBeNull();
    expect(memberContext('Rem a.b', 7)).toBeNull();
  });
  test('numbers, bang members and a continuation line', () => {
    expect(memberContext('x = 3.', 6)).toBeNull();
    expect(memberContext('x = rs!Name.', 12)).toBeNull();
    const [t, p] = at('x = rs.Fields( _\n  "a").Va|');
    expect(memberContext(t, p)!.chain.map(c => c.replace(/\s+/g, ' '))).toEqual(['rs', 'Fields( "a")']);
  });
});

describe('callContext', () => {
  test('counts arguments outside strings and nested calls', () => expect(callContext('MsgBox Left("a,b", 2), ', 23)!.argIndex).toBe(1));
  test('a parenthesised call', () => {
    expect(callContext('x = Mid(s, 2, ', 14)).toEqual({ callee: ['Mid'], argIndex: 2, paren: true, openPos: 7 });
    expect(callContext('x = Mid(s, (a + b), ', 20)!.argIndex).toBe(2);
    expect(callContext('x = Mid(s, Len(a', 16)!.callee).toEqual(['Len']);
  });
  test('a statement call and its member callee', () => {
    expect(callContext('MsgBox ', 7)).toEqual({ callee: ['MsgBox'], argIndex: 0, paren: false, openPos: 6 });
    expect(callContext('rs.Find "a", ', 13)!.callee).toEqual(['rs', 'Find']);
    expect(callContext('If x Then MsgBox "a", ', 22)!.callee).toEqual(['MsgBox']);
    expect(callContext('a = 1: MsgBox "a", ', 19)!.argIndex).toBe(1);
  });
  test('across a line continuation', () => {
    const [t, p] = at('MsgBox "a", _\n    vbYesNo|');
    expect(callContext(t, p)!.argIndex).toBe(1);
  });
  test('not a call: assignment, a bare word, a string, a comment', () => {
    expect(callContext('x = 1, ', 7)).toBeNull();
    expect(callContext('MsgBox', 6)).toBeNull();
    expect(callContext('x = 1 ', 6)).toBeNull();
    expect(callContext('x = Foo("a, b', 13)).toBeNull();
    expect(callContext("MsgBox 1 ' a, ", 15)).toBeNull();
    expect(callContext('If (a ', 6)).toBeNull();
  });
  test('the spaced statements', () => {
    expect(callContext('Print #1, "a", ', 15)!.callee).toEqual(['Print #']);
    expect(callContext('Line Input #1, ', 15)!.callee).toEqual(['Line Input #']);
    expect(callContext('Print "a", ', 11)!.callee).toEqual(['Print']);
  });
  test('inside a With, the callee gets the With target', () => {
    const [t, p] = at('Sub A()\n  With rs\n    .Find "a", |\n  End With\nEnd Sub');
    expect(callContext(t, p)!.callee).toEqual(['rs', 'Find']);
  });
});

describe('withTarget', () => {
  test('finds the open With, nested', () => {
    const [t, p] = at('Sub A()\n  With Form1.Text1\n    With .Font\n      x = |\n    End With\n  End With\nEnd Sub');
    expect(withTarget(t, p)).toEqual(['Form1', 'Text1', 'Font']);
  });
  test('after End With the outer one is current; none after both', () => {
    const [t, p] = at('Sub A()\n  With a\n    With .b\n    End With\n    |\n  End With\nEnd Sub');
    expect(withTarget(t, p)).toEqual(['a']);
    const [t2, p2] = at('Sub A()\n  With a\n  End With\n  |\nEnd Sub');
    expect(withTarget(t2, p2)).toBeNull();
  });
  test('does not leak from an earlier procedure', () => {
    const [t, p] = at('Sub A()\n  With a\nEnd Sub\nSub B()\n  |\nEnd Sub');
    expect(withTarget(t, p)).toBeNull();
  });
  test('arguments stay in a segment; a commented With does not count', () => {
    const [t, p] = at("Sub A()\n  With rs.Fields(\"x\")\n  ' With q\n    |\n  End With\nEnd Sub");
    expect(withTarget(t, p)).toEqual(['rs', 'Fields("x")']);
  });
});

describe('asTypeContext, assignContext, wordContext', () => {
  test('after As', () => {
    expect(asTypeContext('Dim x As Str', 12)).toEqual({ prefix: 'Str', from: 9 });
    expect(asTypeContext('Dim x As New ', 13)).toEqual({ prefix: '', from: 13 });
    expect(asTypeContext('Open f For Input As ', 20)).toBeNull();
    expect(asTypeContext('Dim x As ADODB.Rec', 18)).toBeNull();
    expect(asTypeContext('x = "As Str', 11)).toBeNull();
  });
  test('after = or <>', () => {
    expect(assignContext('Text1.Alignment = vb', 20)).toEqual({ target: ['Text1', 'Alignment'], prefix: 'vb', from: 18 });
    expect(assignContext('If x.Style <> ', 14)).toEqual({ target: ['x', 'Style'], prefix: '', from: 14 });
    expect(assignContext('If x.Style <= ', 14)).toBeNull();
    expect(assignContext('x = a.Va', 8)).toBeNull();
    expect(assignContext('x = "a = ', 9)).toBeNull();
    const [t, p] = at('Sub A()\n  With Text1\n    .Alignment = |\n  End With\nEnd Sub');
    expect(assignContext(t, p)!.target).toEqual(['Text1', 'Alignment']);
  });
  test('the word', () => {
    expect(wordContext('x = MsgB', 8)).toEqual({ prefix: 'MsgB', from: 4 });
    expect(wordContext('x = ', 4)).toEqual({ prefix: '', from: 4 });
    expect(wordContext('x = a.Va', 8)).toBeNull();
    expect(wordContext('x = 12', 6)).toBeNull();
    expect(wordContext('x = "ab', 7)).toBeNull();
    expect(wordContext("x = 1 ' ab", 10)).toBeNull();
  });
});

describe('fix round 1', () => {
  test('a single-line If takes the statement after the last Else', () => {
    const a = callContext('If ok Then Beep Else MsgBox "No", ', 34)!;
    expect(a.callee).toEqual(['MsgBox']);
    expect(a.argIndex).toBe(1);
    expect(callContext('If ok Then Text1.SetFocus Else MsgBox "No", ', 43)!.callee).toEqual(['MsgBox']);
    expect(callContext('If ok Then Beep Else Text1.Move 1, ', 35)!.callee).toEqual(['Text1', 'Move']);
  });
  test('drawing statements count coordinates and the dash as arguments', () => {
    const idx = (t: string) => callContext(t, t.length)!.argIndex;
    expect(idx('Line (0, 0)-(10, ')).toBe(3);
    expect(idx('Line (0, 0)-(10, 10), ')).toBe(4);
    expect(idx('Line (0, 0)-(10, 10), , ')).toBe(5);
    expect(idx('Line Step(0, 0)-Step(1, ')).toBe(3);
    expect(idx('Line -(5, ')).toBe(3);
    expect(idx('Circle (x, y), r, ')).toBe(3);
    expect(idx('PSet (1, ')).toBe(1);
    expect(idx('PSet Step (1, 2), ')).toBe(2);
    expect(idx('Printer.Line (0, 0)-(')).toBe(2);
    expect(idx('Scale (0, 0)-(100, ')).toBe(3);
    expect(idx('Circle (Sqr(2), ')).toBe(1);
    expect(callContext('Circle (Sqr(2, ', 15)!.callee).toEqual(['Sqr']);
    expect(callContext('Line Input #1, ', 15)!.callee).toEqual(['Line Input #']);
  });
  test('declarations are not calls', () => {
    expect(callContext('Dim a(1, ', 9)).toBeNull();
    expect(callContext('ReDim Preserve a(1, ', 20)).toBeNull();
    expect(callContext('Private Sub Foo(a, ', 19)).toBeNull();
  });
  test('As after Open or Name, even after a colon or Then, is no type position', () => {
    expect(asTypeContext('Name a As b', 11)).toBeNull();
    expect(asTypeContext('Dim x: Open f For Input As ', 27)).toBeNull();
    expect(asTypeContext('If a Then Open f For Input As ', 30)).toBeNull();
    expect(asTypeContext('Open f For Input: Dim x As Str', 30)).toEqual({ prefix: 'Str', from: 27 });
  });
  test('round 2: a Type field named Name or Open; a minus after a parenthesised operand', () => {
    expect(asTypeContext('  Name As Str', 13)).toEqual({ prefix: 'Str', from: 10 });
    expect(asTypeContext('  Open As Str', 13)).toEqual({ prefix: 'Str', from: 10 });
    expect(asTypeContext('Name a As b', 11)).toBeNull();
    expect(asTypeContext('Open f For Input As ', 20)).toBeNull();
    expect(callContext('Circle (x, y), (r) - 1, ', 24)!.argIndex).toBe(3);
  });
});
