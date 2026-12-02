import { describe, expect, test } from 'vitest';
import { calleeEntry, membersOf, typeOfChain } from '../../../src/ide/intellisense/resolve';
import { ProjectIndex } from '../../../src/ide/intellisense/symbols';
import type { Project } from '../../../src/model/types';

const FORM1 = `Option Explicit
Private Type Pt
  X As Long
  Name As String
  Inner As Pt2
End Type
Private Type Pt2
  Z As Integer
End Type
Public Enum Color
  Red = 1
  Blue
End Enum
Private mText1 As String
Private Sub Go(ByVal n As Long)
  Dim rs As Recordset
  Dim rs2 As ADODB.Recordset
  Dim v As Variant
  Dim o As Object
  Dim p As Pt
  Dim c As Class1
  Dim col As New Collection
  Dim Text2 As String
  Dim arr(3) As Pt
  Dim i As Integer
End Sub
Public Function Twice(x As Integer) As Integer
  Twice = x * 2
End Function
`;
const CLASS1 = `Public Name As String
Private secret As Long
Public Sub Run(a As Long)
End Sub
Public Function Total() As Double
End Function
Public Property Get Size() As Long
End Property
Public Property Let Size(v As Long)
End Property
Private Sub Hidden()
End Sub
`;
const CLASS3 = `Public Property Let Solo(v As Long)
End Property
Public Property Let Idx(i As Long, v As Long)
End Property
`;
const GO = FORM1.split('\n').findIndex(l => l.includes('Dim i As')) + 1;

function ix(): ProjectIndex {
  const p = {
    name: 'P', title: 'P', startupForm: 'Form1', assets: {}, iconAsset: null, components: [],
    forms: [
      { id: 'f', name: 'Form1', props: {}, code: FORM1, controls: [
        { id: '1', type: 'TextBox', name: 'Text1', index: null, parentId: null, props: {} },
        { id: '2', type: 'TextBox', name: 'Text2', index: null, parentId: null, props: {} },
        { id: '3', type: 'OptionButton', name: 'Option1', index: 0, parentId: null, props: {} },
        { id: '4', type: 'OptionButton', name: 'Option1', index: 1, parentId: null, props: {} },
        { id: '5', type: 'Data', name: 'Data1', index: null, parentId: null, props: {} },
        { id: '6', type: 'Image', name: 'Image1', index: null, parentId: null, props: {} },
      ] },
      { id: 'g', name: 'Form2', props: {}, code: '', controls: [
        { id: '7', type: 'TextBox', name: 'Text1', index: null, parentId: null, props: {} },
      ] },
    ],
    modules: [{ id: 'm', name: 'Mod1', code: 'Public Sub Hello(s As String)\nEnd Sub\n' }, { id: 'c', name: 'Class1', kind: 'class', code: CLASS1 }, { id: 'd', name: 'Class3', kind: 'class', code: CLASS3 }],
  } as unknown as Project;
  return new ProjectIndex(() => p);
}
const t = (chain: string[], mod = 'Form1', line = GO) => typeOfChain(ix(), mod, line, chain);
const names = (chain: string[], mod = 'Form1') => { const x = ix(); const r = typeOfChain(x, mod, GO, chain); return r ? membersOf(x, r).map(e => e.name) : null; };

describe('typeOfChain', () => {
  test('rs.Fields("x"). resolves to Field', () => {
    expect(t(['rs'])).toEqual({ kind: 'object', name: 'Recordset' });
    expect(t(['rs', 'Fields("x")'])).toEqual({ kind: 'object', name: 'Field' });
    expect(t(['rs', 'Fields', 'Item("x")'])).toEqual({ kind: 'object', name: 'Field' });
  });
  test('controls, forms and objects', () => {
    expect(t(['Form2', 'Text1'])).toEqual({ kind: 'control', type: 'TextBox' });
    expect(t(['Me', 'Text1'])).toEqual({ kind: 'control', type: 'TextBox' });
    expect(t(['Data1', 'Recordset'])).toEqual({ kind: 'object', name: 'DAORecordset' });
    expect(t(['rs2'])).toEqual({ kind: 'object', name: 'Recordset' });
    expect(t(['Err'])).toEqual({ kind: 'object', name: 'ErrObject' });
    expect(t(['LoadPicture("a.bmp")'])).toEqual({ kind: 'object', name: 'Picture' });
    expect(t(['Image1', 'Picture'])).toEqual({ kind: 'object', name: 'Picture' });
    expect(t(['col'])).toEqual({ kind: 'object', name: 'Collection' });
  });
  test('a Variant or Object variable, unknown names and unknown steps give null', () => {
    expect(t(['v'])).toBeNull();
    expect(t(['o'])).toBeNull();
    expect(t(['nothing'])).toBeNull();
    expect(t(['Text1', 'Nope'])).toBeNull();
    expect(t(['Text1', 'Text'])).toBeNull();
    expect(t(['Err', 'Number', 'x'])).toBeNull();
    expect(t(['Text1', 'Font', 'Bold'])).toBeNull();
  });
  test('a control array needs an index', () => {
    expect(t(['Option1'])).toBeNull();
    expect(t(['Option1(0)'])).toEqual({ kind: 'control', type: 'OptionButton' });
    expect(t(['Me', 'Option1'])).toBeNull();
    expect(t(['Me', 'Option1(1)'])).toEqual({ kind: 'control', type: 'OptionButton' });
  });
  test('a local or module variable shadows a control', () => {
    expect(t(['Text2'])).toEqual({ kind: 'scalar', name: 'String' });
    expect(t(['Text2'], 'Form1', 1)).toEqual({ kind: 'control', type: 'TextBox' });
    expect(t(['Form1', 'Text2'])).toEqual({ kind: 'control', type: 'TextBox' });
  });
  test('UDT, class, enum and function results', () => {
    expect(t(['p'])).toEqual({ kind: 'udt', module: 'Form1', name: 'Pt' });
    expect(t(['p', 'Inner'])).toEqual({ kind: 'udt', module: 'Form1', name: 'Pt2' });
    expect(t(['p', 'X'])).toEqual({ kind: 'scalar', name: 'Long' });
    expect(t(['arr'])).toBeNull();
    expect(t(['arr(1)'])).toEqual({ kind: 'udt', module: 'Form1', name: 'Pt' });
    expect(t(['c'])).toEqual({ kind: 'class', name: 'Class1' });
    expect(t(['Color'])).toEqual({ kind: 'enum', name: 'Color' });
    expect(t(['Twice(2)'])).toEqual({ kind: 'scalar', name: 'Integer' });
    expect(t(['Me'], 'Mod1', 1)).toBeNull();
    expect(t(['Me'], 'Class1', 1)).toEqual({ kind: 'class', name: 'Class1' });
  });
});

describe('membersOf', () => {
  test('a UDT lists its fields, a class its Public members', () => {
    expect(names(['p'])).toEqual(['X', 'Name', 'Inner']);
    expect(names(['c'])).toEqual(['Name', 'Run', 'Total', 'Size']);
    expect(names(['Color'])).toEqual(['Red', 'Blue']);
  });
  test('a form lists controls, Form members and the form-level objects; no events, no scalars', () => {
    const n = names(['Me'])!;
    for (const x of ['Text1', 'Option1', 'Caption', 'Show', 'ActiveControl', 'Controls', 'Count']) expect(n).toContain(x);
    expect(n).not.toContain('Load');
    expect(n.filter(x => x === 'Name')).toHaveLength(1);
    expect(names(['Form2'])!).toContain('Text1');
    expect(names(['Text2'])).toEqual([]);
  });
  test('a control and an object list their members without events', () => {
    const n = names(['Text1'])!;
    expect(n).toContain('Text');
    expect(n).not.toContain('Change');
    expect(names(['rs', 'Fields("x")'])).toContain('Value');
  });
});

describe('calleeEntry', () => {
  const c = (callee: string[], mod = 'Form1') => calleeEntry(ix(), mod, GO, callee);
  test('built-ins, statements and spaced statements', () => {
    expect(c(['MsgBox'])!.kind).toBe('function');
    expect(c(['Mid'])!.kind).toBe('function');
    expect(c(['Mid ='])!.kind).toBe('statement');
    expect(c(['Print #'])!.name).toBe('Print #');
    expect(c(['Name'])!.kind).toBe('statement');
    expect(c(['Nope'])).toBeNull();
  });
  test('the project procedures win, with their signature', () => {
    const e = c(['Twice'])!;
    expect(e.signature!.map(p => p.name)).toEqual(['x']);
    expect(e.returns).toBe('Integer');
    expect(c(['Hello'])!.signature![0].name).toBe('s');
  });
  test('a user symbol of the same name hides the built-in', () => expect(c(['Text2'])).toBeNull());
  test('members: a member chain is never the statement', () => {
    expect(c(['rs', 'Close'])!.kind).toBe('method');
    expect(c(['Me', 'Name'])).toBeNull();
    expect(c(['Printer', 'Line'])!.kind).toBe('method');
    expect(c(['Debug', 'Print'])!.name).toBe('Print');
    expect(c(['Me', 'Show'])!.kind).toBe('method');
    expect(c(['c', 'Run'])!.signature![0].name).toBe('a');
    expect(c(['v', 'Foo'])).toBeNull();
  });
  test('a form calls its own methods without Me', () => {
    expect(c(['Show'])!.kind).toBe('method');
    expect(c(['Show'], 'Mod1')).toBeNull();
  });
});

describe('fix round 1', () => {
  test('Me.Controls lists no members that are not its own', () => {
    expect(t(['Me', 'Controls'])).toEqual({ kind: 'object', name: 'Controls' });
    expect(names(['Me', 'Controls'])).toEqual(['Count', 'Item']);
    expect(names(['Me'])).toContain('Controls');
  });
  test('in a form, its members are written without Me (Controls.Count); in a module they are not', () => {
    expect(t(['Controls'])).toEqual({ kind: 'object', name: 'Controls' });
    expect(t(['Controls'], 'Mod1')).toBeNull();
  });
  test('a control that is not an array takes no index', () => {
    expect(t(['Text1(0)'])).toBeNull();
    expect(t(['Me', 'Text1(0)'])).toBeNull();
    expect(t(['Text1'])).toEqual({ kind: 'control', type: 'TextBox' });
  });
  test('a write-only class property has no call form', () => {
    const x = ix();
    const e = membersOf(x, { kind: 'class', name: 'Class3' });
    expect(e.find(m => m.name === 'Solo')!.signature).toBeUndefined();
    expect(e.find(m => m.name === 'Idx')!.signature!.map(p => p.name)).toEqual(['i']);
  });
});
