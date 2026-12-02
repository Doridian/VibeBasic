// @vitest-environment jsdom
// The lists in the code window: List Members, List Constants, the types after As and Complete Word, each option with its
// explanation; the Auto List Members option and the keys. A real code window; the sources run through a CompletionContext.
import { beforeEach, expect, test } from 'vitest';
import { CompletionContext, completionStatus, currentCompletions, type Completion, type CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { openCodeWindow, type CodeWindow } from '../../../src/ide/codeWindow';
import { IdeState } from '../../../src/ide/ideState';
import { constantGroup } from '../../../src/ide/intellisense/catalog';
import { intellisenseSources, showList } from '../../../src/ide/intellisense/sources';
import { ProjectIndex } from '../../../src/ide/intellisense/symbols';
import { addControlsCmd } from '../../../src/model/commands';
import { newControl, newForm } from '../../../src/model/controls';
import type { FormDef } from '../../../src/model/types';

// jsdom has no layout; CodeMirror measures through Range rects
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => rect as DOMRect;

let ide: IdeState, host: HTMLElement, cw: CodeWindow, view: EditorView;
const form = () => ide.project.forms[0];
const addCtl = (f: FormDef, type: 'CommandButton' | 'TextBox') => {
  const d = newControl(f, type, { left: 0, top: 0 }, null);
  ide.stack.execute(addControlsCmd(f.id, [d]));
  return d;
};
const set = (text: string) => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: text.length } });
/** Types text one character at a time, as the keyboard does. */
const type = (text: string) => {
  for (const ch of text) {
    const pos = view.state.selection.main.head;
    view.dispatch({ changes: { from: pos, insert: ch }, selection: { anchor: pos + 1 }, userEvent: 'input.type' });
  }
};
// the list opens 100 ms after typing stops, and takes Enter 75 ms after it opened
const settle = () => new Promise(r => setTimeout(r, 250));
const key = (k: string, mods: { ctrl?: boolean; alt?: boolean } = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, bubbles: true, cancelable: true });
  view.contentDOM.dispatchEvent(ev);
  return ev;
};
/** The options the sources give at the cursor (explicit: Ctrl+J / Ctrl+Space). */
const run = (explicit = false): Completion[] => {
  const ix = new ProjectIndex(() => ide.project);
  const sources = intellisenseSources({ ix, moduleName: () => form().name, options: () => ide.options });
  const ctx = new CompletionContext(view.state, view.state.selection.main.head, explicit, view);
  return sources.map(s => s(ctx) as CompletionResult | null).filter(r => r !== null).flatMap(r => r!.options);
};
const labels = (explicit = false) => run(explicit).map(o => o.label);
const info = (o: Completion | undefined) => String(o?.info ?? '');
const shown = () => currentCompletions(view.state).map(c => c.label);

beforeEach(() => {
  document.body.innerHTML = '';
  host = document.body.appendChild(document.createElement('div'));
  ide = new IdeState();
  addCtl(form(), 'CommandButton'); addCtl(form(), 'TextBox');
  cw = openCodeWindow(ide, form().id, { mdiHost: host });
  view = (cw as unknown as { view: EditorView }).view;
});

test('Text1. lists the TextBox members, and the selected one shows its explanation', async () => {
  set('Private Sub Command1_Click()\n  Text1.');
  const opts = run();
  expect(opts.map(o => o.label)).toEqual(expect.arrayContaining(['Text', 'SelStart', 'SetFocus']));
  expect(opts.map(o => o.label)).not.toContain('Change');            // events are not members to write after a dot
  for (const o of opts) expect(info(o), o.label).not.toBe('');
  expect(opts.find(o => o.label === 'SetFocus')!.type).toBe('method');
  expect(opts.find(o => o.label === 'Text')!.type).toBe('property');
  // typed in the window, the list opens by itself and shows the selected option's explanation beside it
  set('Private Sub Command1_Click()\n  ');
  type('Text1.');
  await settle();
  expect(shown()).toEqual(opts.map(o => o.label));
  const first = currentCompletions(view.state)[0];
  expect(view.dom.querySelector('.cm-completionInfo')?.textContent).toBe(info(first));
});

test('Form2.Text1. lists the TextBox members of the other form', () => {
  const f2 = newForm('Form2');
  ide.project.forms.push(f2);
  addCtl(f2, 'TextBox');
  set('Private Sub Command1_Click()\n  Form2.Text1.Se');
  expect(labels()).toEqual(['SelLength', 'SelStart', 'SelText', 'SetFocus']);
  set('Private Sub Command1_Click()\n  Form2.');
  expect(labels()).toContain('Text1');
  expect(labels()).not.toContain('Command1');                         // that one is on Form1
  set('Private Sub Command1_Click()\n  With Form2.Text1\n    .Se');      // a leading dot inside With
  expect(labels()).toEqual(['SelLength', 'SelStart', 'SelText', 'SetFocus']);
});

test('a local Dim Text1 As String shadows the control: no list', () => {
  set('Private Sub Command1_Click()\n  Dim Text1 As String\n  Text1.');
  expect(labels()).toEqual([]);
  expect(labels(true)).toEqual([]);                                    // Ctrl+J neither: no guess, no word list after a dot
});

test('Me.WindowState = lists vbNormal, vbMinimized, vbMaximized with explanations', () => {
  set('Private Sub Command1_Click()\n  Me.WindowState = ');
  const opts = run();
  expect(opts.map(o => o.label)).toEqual(['vbNormal', 'vbMinimized', 'vbMaximized']);
  expect(info(opts[0])).toMatch(/neither minimized nor maximized/);
  expect(info(opts[0])).toMatch(/= 0/);
  expect(info(opts[2])).toMatch(/= 2/);
  expect(opts[0].type).toBe('constant');
  set('Private Sub Command1_Click()\n  If Me.WindowState <> vbM');
  expect(labels()).toEqual(['vbMinimized', 'vbMaximized']);
  set('Private Sub Command1_Click()\n  Me.WindowState = vbNormal ');   // the value is written: no list
  expect(labels()).toEqual([]);
  set('Private Sub Command1_Click()\n  Me.Caption = ');                // not a property with fixed values
  expect(labels()).toEqual([]);
});

test('MsgBox "Hi", lists the MsgBox button constants', () => {
  const buttons = constantGroup('msgbox-buttons')!.constants.map(c => c.name);
  set('Private Sub Command1_Click()\n  MsgBox "Hi", ');
  expect(labels()).toEqual(buttons);
  set('Private Sub Command1_Click()\n  x = MsgBox("Hi", vbYesNo + ');   // flags are added together
  expect(labels()).toEqual(buttons);
  set('Private Sub Command1_Click()\n  MsgBox "Hi", vbOKOnly ');
  expect(labels()).toEqual([]);
  set('Private Sub Command1_Click()\n  MsgBox ');                       // Prompt takes no constants
  expect(labels()).toEqual([]);
});

test("Dim x As lists the built-in types, the project's classes, forms, Types and Enums, and the object types", () => {
  ide.project.modules.push({ id: 'c1', name: 'Class1', code: 'Public Name As String', kind: 'class' });
  ide.project.modules.push({ id: 'm1', name: 'Module1', code: 'Public Type Pt\n  X As Long\nEnd Type\nPublic Enum Colour\n  Red\nEnd Enum' });
  set('Private Sub Command1_Click()\n  Dim x As ');
  const all = labels();
  expect(all).toEqual(expect.arrayContaining(['Integer', 'String', 'Variant', 'Class1', 'Form1', 'Pt', 'Colour', 'Collection', 'Dictionary', 'Recordset', 'TextStream']));
  expect(all).not.toContain('MsgBox');
  expect(all).not.toContain('DAORecordset');                           // not a name code can write
  expect(all.length).toBe(new Set(all.map(n => n.toLowerCase())).size);
  set('Private Sub Command1_Click()\n  Dim x As Co');
  expect(labels()).toEqual(['Collection', 'Colour', 'Command', 'Connection']);
  // after New only what New can make
  set('Private Sub Command1_Click()\n  Dim x As New ');
  expect(labels()).toEqual(expect.arrayContaining(['Class1', 'Form1', 'Collection', 'Recordset']));
  expect(labels()).not.toContain('Integer');
  expect(labels()).not.toContain('Pt');
  expect(labels()).not.toContain('TextStream');
});

test('Ctrl+Space completes words in scope, built-ins and keywords', async () => {
  set('Dim counter As Long\nPrivate Sub Command1_Click()\n  Dim total As Long\n  co');
  expect(labels()).toEqual([]);                                        // Complete Word never opens by itself
  key(' ', { ctrl: true });
  await settle();
  const words = shown();
  expect(words).toEqual(expect.arrayContaining(['counter', 'Command1', 'Cos', 'Const']));
  for (const w of words) expect(w.toLowerCase().startsWith('co'), w).toBe(true);
  for (const c of currentCompletions(view.state)) expect(info(c), c.label).not.toBe('');
  // the statements written with a space or # are offered as their first word
  set('Private Sub Command1_Click()\n  ');
  showList(view);                                                      // Ctrl+Space where nothing is typed: every word
  const all = labels(true);
  expect(all.filter(w => /[\s#=]/.test(w))).toEqual([]);
  expect(all.filter(w => w === 'Print')).toEqual(['Print']);
  expect(all).toEqual(expect.arrayContaining(['Write', 'Select', 'On', 'Option', 'Mid', 'App', 'Err']));
  expect(all.length).toBe(new Set(all.map(n => n.toLowerCase())).size);
});

test('Auto List Members off: no list after a dot; Ctrl+J still shows it', async () => {
  ide.setOptions({ autoListMembers: false });
  set('Private Sub Command1_Click()\n  ');
  type('Text1.');
  await settle();
  expect(completionStatus(view.state)).toBeNull();
  set('Private Sub Command1_Click()\n  Me.WindowState = ');
  expect(labels()).toEqual([]);
  expect(labels(true)).toEqual(['vbNormal', 'vbMinimized', 'vbMaximized']);
  set('Private Sub Command1_Click()\n  Text1.');
  key('j', { ctrl: true });
  await settle();
  expect(shown()).toEqual(expect.arrayContaining(['Text', 'SetFocus']));
  type('Se');                                                          // the list stays and follows the typing
  await settle();
  expect(shown()).toEqual(['SelLength', 'SelStart', 'SelText', 'SetFocus']);
});

test('Enter after a fully typed member inserts a newline', async () => {
  set('Private Sub Command1_Click()\n  ');
  type('Text1.Text');
  await settle();
  key('Enter');
  expect(view.state.doc.lines).toBe(3);
  expect(view.state.doc.line(2).text).toBe('  Text1.Text');
  // a part of a name: Enter chooses from the open list
  set('Private Sub Command1_Click()\n  ');
  type('Text1.SetF');
  await settle();
  expect(shown()).toEqual(['SetFocus']);
  key('Enter');
  expect(view.state.doc.line(2).text).toBe('  Text1.SetFocus');
  expect(view.state.doc.lines).toBe(2);
  // a constant typed in full, though a longer one with the same start comes first in its group: Enter keeps it
  set('Private Sub Command1_Click()\n  ');
  type('MsgBox "Hi", vbYesNo');
  await settle();
  expect(shown()[0]).toBe('vbYesNo');
  key('Enter');
  expect(view.state.doc.line(2).text).toBe('  MsgBox "Hi", vbYesNo');
  expect(view.state.doc.lines).toBe(3);
});

test('Escape closes the list; space and ( do not accept a suggestion', async () => {
  set('Private Sub Command1_Click()\n  ');
  type('Text1.Se');
  await settle();
  expect(completionStatus(view.state)).toBe('active');
  key('Escape');
  expect(completionStatus(view.state)).toBeNull();
  set('Private Sub Command1_Click()\n  ');
  type('Text1.Se');
  await settle();
  type(' ');
  expect(view.state.doc.line(2).text).toBe('  Text1.Se ');
  set('Private Sub Command1_Click()\n  ');
  type('Text1.SetF');
  await settle();
  type('(');
  expect(view.state.doc.line(2).text).toBe('  Text1.SetF(');
  await settle();
  expect(completionStatus(view.state)).toBeNull();
});

test(', ) and = do not accept a suggestion; Tab accepts from an open list and indents without one', async () => {
  for (const ch of [',', ')', '=']) {
    set('Private Sub Command1_Click()\n  ');
    type('Text1.Se');
    await settle();
    expect(completionStatus(view.state), ch).toBe('active');
    type(ch);
    expect(view.state.doc.line(2).text).toBe(`  Text1.Se${ch}`);
  }
  set('Private Sub Command1_Click()\n  ');
  type('Text1.SetF');
  await settle();
  key('Tab');
  expect(view.state.doc.line(2).text).toBe('  Text1.SetFocus');
  await settle();
  expect(completionStatus(view.state)).toBeNull();
  key('Tab');                                                          // no list: Tab indents to the next stop
  expect(view.state.doc.line(2).text).toBe('  Text1.SetFocus    ');
});

test('no list opens by itself inside a string or a comment', async () => {
  for (const text of ['x = "Text1.', "x = 1 ' Text1.", 'Rem Me.WindowState = ', 'MsgBox "Hi, ']) {
    set('Private Sub Command1_Click()\n  ');
    type(text);
    await settle();
    expect(completionStatus(view.state), text).toBeNull();
  }
});

test('Enter on a list that opened by itself with nothing typed is a newline; after an arrow key it chooses', async () => {
  set('Private Sub Command1_Click()\n  ');
  type('Me.Show ');
  await settle();
  key('Enter');
  expect(view.state.doc.lines).toBe(3);
  expect(view.state.doc.line(2).text).toBe('  Me.Show');
  set('Private Sub Command1_Click()\n  ');
  type('MsgBox "Hi", ');
  await settle();
  expect(completionStatus(view.state)).toBe('active');
  key('ArrowDown');
  const chosen = shown()[1];
  key('Enter');
  expect(view.state.doc.line(2).text).toBe(`  MsgBox "Hi", ${chosen}`);
  expect(view.state.doc.lines).toBe(2);
  // Tab still accepts the selected option
  set('Private Sub Command1_Click()\n  ');
  type('MsgBox "Hi", ');
  await settle();
  key('Tab');
  expect(view.state.doc.line(2).text).toBe(`  MsgBox "Hi", ${shown()[0] ?? 'vbOKOnly'}`);
});

test('Me. lists the controls and form members; Me.Text1.SetF completes; a control array answers by its index', () => {
  set('Private Sub Command1_Click()\n  Me.');
  expect(labels()).toEqual(expect.arrayContaining(['Text1', 'Caption', 'Show']));
  set('Private Sub Command1_Click()\n  Me.Text1.SetF');
  expect(labels()).toEqual(['SetFocus']);
  for (const index of [0, 1]) {
    const d = newControl(form(), 'CommandButton', { left: 0, top: 0 }, null);
    d.name = 'Cmd'; d.index = index;
    ide.stack.execute(addControlsCmd(form().id, [d]));
  }
  set('Private Sub Command1_Click()\n  Cmd(0).Cap');
  expect(labels()).toEqual(['Caption']);
});

test('global objects list their members: Screen, Clipboard, Forms, Controls', () => {
  set('Private Sub Command1_Click()\n  Screen.Active');
  expect(labels()).toEqual(['ActiveControl', 'ActiveForm']);
  set('Private Sub Command1_Click()\n  Clipboard.');
  expect(labels()).toEqual(['Clear', 'GetFormat', 'GetText', 'SetText']);
  set('Private Sub Command1_Click()\n  n = Forms.C');
  expect(labels()).toEqual(['Count']);
  set('Private Sub Command1_Click()\n  Controls.');
  expect(labels()).toEqual(['Count', 'Item']);
});

test('no list inside a string, after an unknown object, or in a comment', () => {
  set('Private Sub Command1_Click()\n  x = "Text1.');
  expect(labels()).toEqual([]);
  set('Private Sub Command1_Click()\n  Foo.');
  expect(labels()).toEqual([]);
  set("Private Sub Command1_Click()\n  x = 1 ' Text1.");
  expect(labels()).toEqual([]);
});

test('members of a class variable (class modules): Public ones only', () => {
  ide.project.modules.push({ id: 'k', name: 'Worker', kind: 'class', code: 'Public Name As String\nPublic Sub Go()\nEnd Sub\nPrivate Sub Hidden()\nEnd Sub\nPublic Property Get Total() As Long\nEnd Property' } as never);
  set('Private Sub Command1_Click()\n  Dim w As Worker\n  w.');
  expect(labels()).toEqual(['Go', 'Name', 'Total']);
});
