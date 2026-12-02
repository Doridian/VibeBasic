// @vitest-environment jsdom
// Parameter Info and Quick Info in the code window: the signature with the current parameter in bold, the explanation below,
// the tip that follows the cursor and closes; the hover and Ctrl+Shift+I; the Auto Quick Info option; Ask AI keeps Ctrl+I;
// the break-mode data tip wins where it has a value. A real code window.
import { beforeEach, expect, test, vi } from 'vitest';
import { completionStatus } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { openCodeWindow, registerCodeActions, type CodeEnv, type CodeWindow } from '../../../src/ide/codeWindow';
import { IdeState } from '../../../src/ide/ideState';
import type { IdeActions } from '../../../src/ide/menus';
import { BUILTIN_TYPES, builtin } from '../../../src/ide/intellisense/catalog';
import { quickInfoHover } from '../../../src/ide/intellisense/tips';
import { addControlsCmd } from '../../../src/model/commands';
import { newControl } from '../../../src/model/controls';

// jsdom has no layout; CodeMirror measures through Range rects
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => rect as DOMRect;

let ide: IdeState, host: HTMLElement, cw: CodeWindow, view: EditorView;
const form = () => ide.project.forms[0];
const open = (env: CodeEnv = { mdiHost: host }) => {
  cw = openCodeWindow(ide, form().id, env);
  view = (cw as unknown as { view: EditorView }).view;
};
const set = (text: string, cursor = text.length) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: cursor } });
/** Types text one character at a time, as the keyboard does. */
const type = (text: string) => {
  for (const ch of text) {
    const pos = view.state.selection.main.head;
    view.dispatch({ changes: { from: pos, insert: ch }, selection: { anchor: pos + 1 }, userEvent: 'input.type' });
  }
};
const mac = /Mac/.test(navigator.platform);
const key = (k: string, mods: { mod?: boolean; shift?: boolean } = {}) => {
  const ev = new KeyboardEvent('keydown', {
    key: k, keyCode: /^[a-z]$/i.test(k) ? k.toUpperCase().charCodeAt(0) : 0, bubbles: true, cancelable: true,
    ctrlKey: !!mods.mod && !mac, metaKey: !!mods.mod && mac, shiftKey: !!mods.shift,
  });
  view.contentDOM.dispatchEvent(ev);
  return ev;
};
const ctrlShiftI = () => key('I', { mod: true, shift: true });
const paramTip = () => view.dom.querySelector('.cm-vb-paraminfo');
const bold = () => paramTip()?.querySelector('b')?.textContent ?? null;
const quickTip = () => view.dom.querySelector('.cm-vb-quickinfo');
/** The text of the hover Quick Info at the first `word` after `after` in the document, or null. */
const hover = (word: string, after = 0): string | null => {
  const pos = view.state.doc.toString().indexOf(word, after) + 1;
  const tip = quickInfoHover(view, pos);
  return tip ? (tip.create(view).dom.textContent ?? '') : null;
};
const SUB = 'Private Sub Command1_Click()\n  ';

beforeEach(() => {
  document.body.innerHTML = '';
  host = document.body.appendChild(document.createElement('div'));
  ide = new IdeState();
  ide.stack.execute(addControlsCmd(form().id, [newControl(form(), 'CommandButton', { left: 0, top: 0 }, null)]));
  open();
});

test('MsgBox( shows the signature with Prompt in bold; a comma moves the bold to Buttons', () => {
  set(SUB);
  type('MsgBox(');
  expect(paramTip()?.textContent).toContain('MsgBox(Prompt, [Buttons As VbMsgBoxStyle = vbOKOnly], [Title], [HelpFile], [Context]) As VbMsgBoxResult');
  expect(paramTip()?.textContent).toContain(builtin('MsgBox')!.info);
  expect(bold()).toBe('Prompt');
  type('"Hi", ');
  expect(bold()).toBe('[Buttons As VbMsgBoxStyle = vbOKOnly]');
  // the tip follows the cursor: back into the first argument, the bold goes back to Prompt
  view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf('Hi') } });
  expect(bold()).toBe('Prompt');
});

test('a statement call without parentheses shows Parameter Info after the space', () => {
  set(SUB);
  type('MsgBox ');
  expect(bold()).toBe('Prompt');
  type('"Hi", vbYesNo, ');
  expect(bold()).toBe('[Title]');
  // Print takes one list: every comma stays on OutputList
  set(SUB);
  type('Debug.Print 1, 2, ');
  expect(bold()).toBe('[OutputList]');
  set(SUB);
  type('Print #1, a, b, ');
  expect(paramTip()?.textContent).toContain('Print #FileNumber, [OutputList]');
  expect(bold()).toBe('OutputList');
  // past the last parameter of any other call, the signature shows with nothing in bold
  set(SUB);
  type('Kill "a", ');
  expect(paramTip()?.textContent).toContain('Kill PathName');
  expect(bold()).toBeNull();
  // statements whose arguments are separated by words: the bold follows the words, not the commas
  set(SUB);
  type('Open "a.txt" ');
  expect(bold()).toBe('PathName');
  type('For ');
  expect(bold()).toBe('Mode');
  type('Binary Access ');
  expect(bold()).toBe('Access');
  type('Read Write Lock ');
  expect(bold()).toBeNull();
  type('Write As ');
  expect(bold()).toBe('FileNumber');
  type('#1 Len = ');
  expect(bold()).toBe('RecLen');
  set(SUB);
  type('Open "x As y, For" ');
  expect(bold()).toBe('PathName');                   // words inside a string are no clauses
  set(SUB);
  type('Name "a" ');
  expect(bold()).toBe('OldPathName');
  type('As ');
  expect(bold()).toBe('NewPathName');
  set(SUB + 'Dim s As String\n  ');
  type('LSet s ');
  expect(bold()).toBe('StringVar');
  type('= ');
  expect(bold()).toBe('String');
  set(SUB + 'Dim s As String\n  ');
  type('RSet s = ');
  expect(bold()).toBe('String');
  // a word that is no call opens nothing
  set(SUB + 'Dim x As Integer\n  ');
  type('x ');
  expect(paramTip()).toBeNull();
});

test("the project's own Sub shows its parameters", () => {
  set('Private Sub Greet(ByVal Who As String, Optional Times As Integer)\nEnd Sub\n' + SUB);
  type('Greet ');
  expect(paramTip()?.textContent).toContain('Greet(');
  expect(bold()).toBe('Who As String');               // ByRef and ByVal are not shown, as in VB6 for an implicit ByRef
  type('"Ann", ');
  expect(bold()).toBe('[Times As Integer]');
  expect(paramTip()?.textContent).toContain('A Sub of your project.');
});

test('Parameter Info ignores commas inside strings and nested calls', () => {
  set(SUB);
  type('MsgBox("a, b", Len(');
  // inside the nested call the tip shows that call
  expect(paramTip()?.textContent).toContain('Len(');
  type('"x, y"), ');
  expect(paramTip()?.textContent).toContain('MsgBox(');
  expect(bold()).toBe('[Title]');
  // an array element inside the call keeps the call's tip
  set(SUB + 'Dim a(3) As String\n  ');
  type('MsgBox(a(1');
  expect(bold()).toBe('Prompt');
});

test('Escape and ) close it; Ctrl+Shift+I shows it again inside a call', () => {
  set(SUB);
  type('MsgBox("a"');
  expect(paramTip()).not.toBeNull();
  key('Escape');
  expect(paramTip()).toBeNull();
  const ev = ctrlShiftI();
  expect(ev.defaultPrevented).toBe(true);
  expect(bold()).toBe('Prompt');
  type(')');
  expect(paramTip()).toBeNull();
  // with the constant list open too, one Escape closes both the tip and the list
  set(SUB);
  type('MsgBox "Hi", ');
  expect(paramTip()).not.toBeNull();
  expect(completionStatus(view.state)).not.toBeNull();
  key('Escape');
  expect(paramTip()).toBeNull();
  expect(completionStatus(view.state)).toBeNull();
  // the end of the statement closes it too: another line, or a `:` that starts the next statement
  set(SUB);
  type('MsgBox("a", ');
  expect(paramTip()).not.toBeNull();
  view.dispatch({ selection: { anchor: 0 } });
  expect(paramTip()).toBeNull();
  set(SUB);
  type('MsgBox "a", ');
  expect(paramTip()).not.toBeNull();
  type(': ');
  expect(paramTip()).toBeNull();
  type('Kill ');
  expect(paramTip()?.textContent).toContain('Kill PathName');
});

test('hovering a variable shows its type and where it is declared; a built-in shows its explanation', () => {
  set(SUB + 'Dim Count As Integer\n  Count = Len("abc")\n  Command1.SetFocus\nEnd Sub');
  const code = view.state.doc.toString();
  const use = code.indexOf('Count =');
  const v = hover('Count', use);
  expect(v).toContain('Count As Integer');
  expect(v).toContain('line 2');
  const len = hover('Len');
  expect(len).toContain('Len(');
  expect(len).toContain(builtin('Len')!.info);
  expect(hover('SetFocus')).toContain('SetFocus');
  expect(hover('Command1_Click')).toContain('Sub Command1_Click()');
  // a constant shows its value and explanation; nothing inside a string
  set(SUB + 'MsgBox "abc", vbYesNo\nEnd Sub');
  expect(hover('vbYesNo')).toContain('vbYesNo = 4');
  expect(hover('abc')).toBeNull();
  // after As a name is a type, not the function of the same name
  set(SUB + 'Dim s As String\n  Dim d As Date\n  Dim c As New Collection\nEnd Sub');
  expect(hover('String')).toContain(BUILTIN_TYPES.find(e => e.name === 'String')!.info);
  expect(hover('String')).not.toContain(builtin('String')!.info);
  expect(hover('Date')).toContain(BUILTIN_TYPES.find(e => e.name === 'Date')!.info);
  expect(hover('Date')).not.toContain(builtin('Date')!.info);
  expect(hover('Collection')).toContain('Collection');
});

test('Ctrl+Shift+I outside a call shows Quick Info for the word at the cursor', () => {
  const code = SUB + 'Dim Count As Integer\n  Count = 1\nEnd Sub';
  set(code, code.indexOf('Count = 1') + 2);
  ctrlShiftI();
  expect(paramTip()).toBeNull();
  expect(quickTip()?.textContent).toContain('Count As Integer');
  key('Escape');
  expect(quickTip()).toBeNull();
  // the Edit menu's Quick Info does the same
  const actions = {} as IdeActions;
  registerCodeActions(ide, actions, { mdiHost: host });
  ide.setActiveView({ kind: 'code', itemId: form().id });
  actions.quickInfo();
  expect(quickTip()?.textContent).toContain('Count As Integer');
  view.dispatch({ selection: { anchor: 0 } });
  expect(quickTip()).toBeNull();
});

test('Auto Quick Info off: no Parameter Info while typing, no hover; Ctrl+Shift+I still works', () => {
  ide.setOptions({ autoQuickInfo: false });
  set(SUB);
  type('MsgBox(');
  expect(paramTip()).toBeNull();
  expect(hover('MsgBox')).toBeNull();
  ctrlShiftI();
  expect(bold()).toBe('Prompt');
  // once shown it follows the commas
  type('"a", ');
  expect(bold()).toBe('[Buttons As VbMsgBoxStyle = vbOKOnly]');
});

test('Ctrl+I still opens Ask AI', () => {
  const askAi = vi.fn();
  registerCodeActions(ide, { askAi } as unknown as IdeActions, { mdiHost: host, actions: { askAi } as unknown as IdeActions });
  set(SUB);
  const ev = key('i', { mod: true });
  expect(askAi).toHaveBeenCalledTimes(1);
  expect(ev.defaultPrevented).toBe(true);
  type('MsgBox(');
  key('Escape');
  ctrlShiftI();
  expect(askAi).toHaveBeenCalledTimes(1);
  expect(paramTip()).not.toBeNull();
});

test('in break mode the data tip with a value wins over Quick Info', () => {
  document.body.innerHTML = '';
  host = document.body.appendChild(document.createElement('div'));
  ide = new IdeState();
  open({ mdiHost: host, dataTip: (_m, expr) => (expr === 'Count' ? 'Count = 3' : null) });
  set(SUB + 'Dim Count As Integer\n  Count = Len("abc")\nEnd Sub');
  const use = view.state.doc.toString().indexOf('Count =');
  expect(hover('Count', use)).toContain('Count As Integer');   // design mode: no value, Quick Info
  ide.setMode('break');
  expect(hover('Count', use)).toBeNull();                     // the data tip shows Count = 3
  expect(hover('Len')).toContain('Len(');                     // no value for Len: Quick Info
  ide.setMode('run');
  expect(hover('Len')).toBeNull();
});
