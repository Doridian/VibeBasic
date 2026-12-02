// @vitest-environment jsdom
// Edit and Continue in the IDE: editing in break mode, applying on F5 / Immediate, compile errors, the restart dialog.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { openCodeWindow, type CodeWindow } from '../../src/ide/codeWindow';
import { createImmediateWindow } from '../../src/ide/immediate';
import { IdeState } from '../../src/ide/ideState';
import { RunController } from '../../src/ide/runController';
import { newControl, newForm, newProject } from '../../src/model/controls';
import { InlineFormHost } from '../../src/run/inlineFormHost';
import { compileErrorBox, restartDialog } from '../../src/ui98/dialogs';

vi.mock('../../src/ui98/dialogs', async orig => {
  const real = await orig<typeof import('../../src/ui98/dialogs')>();
  return { ...real, compileErrorBox: vi.fn(async () => 'ok' as const), restartDialog: vi.fn(async () => 'undo' as const) };
});
const box = vi.mocked(compileErrorBox);
const restartBox = vi.mocked(restartDialog);
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => rect as DOMRect;

const tick = () => new Promise(r => setTimeout(r, 0));
async function until(cond: () => boolean): Promise<void> { for (let i = 0; i < 300 && !cond(); i++) await tick(); }

let ide: IdeState, rc: RunController, container: HTMLElement, immHost: HTMLElement, mdi: HTMLElement;
let wins: Map<string, CodeWindow>;
const imm = () => immHost.querySelector('textarea')!;
const formId = () => ide.project.forms[0].id;
const viewOf = (w: CodeWindow) => (w as CodeWindow & { view: EditorView }).view;

function setup(code: string, moduleCode?: string): void {
  const p = newProject();
  p.forms = [newForm('Form1', code)];
  p.startupForm = 'Form1';
  const c = newControl(p.forms[0], 'CommandButton', { left: 120, top: 120 }, null);
  c.name = 'Command1';
  p.forms[0].controls.push(c);
  if (moduleCode !== undefined) p.modules.push({ id: 'm1', name: 'Module1', code: moduleCode });
  ide = new IdeState(p);
  document.body.innerHTML = '';
  container = document.body.appendChild(document.createElement('div'));
  immHost = document.body.appendChild(document.createElement('div'));
  mdi = document.body.appendChild(document.createElement('div'));
  wins = new Map();
  const immediate = createImmediateWindow(immHost, () => rc.session, () => ide.project, { beforeCommand: () => rc.applyEdits() });
  rc = new RunController(ide, () => {
    const h = new InlineFormHost(container);
    h.runtimeErrorBox = async () => 'debug';
    return h;
  }, id => {
    const w = openCodeWindow(ide, id, { mdiHost: mdi });
    wins.set(id, w);
    return w;
  }, { immediate, doc: document });
}
const clickButton = () => container.querySelector<HTMLElement>('[data-control-id] button')!.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
function typeLine(text: string): void {
  const ta = imm();
  ta.value += text;
  ta.selectionStart = ta.selectionEnd = ta.value.length;
  ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}
/** Types over the first `from` in the code window (as the user would), through the editor. */
function edit(w: CodeWindow, from: string, to: string): void {
  const v = viewOf(w);
  const i = v.state.doc.toString().indexOf(from);
  if (i < 0) throw new Error(`not in the code: ${from}`);
  v.dispatch({ changes: { from: i, to: i + from.length, insert: to } });
}
async function startAndBreak(): Promise<CodeWindow> {
  await rc.start(false);
  clickButton();
  await until(() => ide.mode === 'break');
  expect(ide.mode).toBe('break');
  return wins.get(formId())!;
}

const CLICK = ['Private Sub Command1_Click()', '    Stop', '    Debug.Print "old"', 'End Sub', ''].join('\n');

beforeEach(() => { box.mockClear(); restartBox.mockClear(); restartBox.mockImplementation(async () => 'undo'); });
afterEach(async () => { rc?.end(); await tick(); });

test('in break mode the code window can be edited; in run mode it cannot', async () => {
  setup(CLICK);
  await rc.start(false);
  const w = openCodeWindow(ide, formId(), { mdiHost: mdi });
  expect(viewOf(w).state.readOnly).toBe(true);
  clickButton();
  await until(() => ide.mode === 'break');
  expect(viewOf(w).state.readOnly).toBe(false);
  await rc.start(false);
  await until(() => ide.mode === 'run');
  expect(viewOf(w).state.readOnly).toBe(true);
});

test('F5 in break mode applies the edit and continues', async () => {
  setup(CLICK);
  const w = await startAndBreak();
  edit(w, '"old"', '"new"');
  expect(ide.project.forms[0].code).toContain('"new"');
  await rc.start(false);
  await until(() => imm().value.includes('new'));
  expect(imm().value).toContain('new');
  expect(imm().value).not.toContain('old');
  expect(ide.mode).toBe('run');
});

test('a compile error in break mode shows the error and stays in break', async () => {
  setup(CLICK);
  const w = await startAndBreak();
  edit(w, 'Debug.Print "old"', 'Debug.Print (');
  await rc.start(false);
  expect(box).toHaveBeenCalledTimes(1);
  expect(ide.mode).toBe('break');
  expect(w.win.el.querySelector('.cm-vb-error')?.textContent).toContain('Debug.Print (');
  expect(w.getCursorLine()).toBe(3);
  edit(w, 'Debug.Print (', 'Debug.Print "fixed"');
  await rc.start(false);
  await until(() => imm().value.includes('fixed'));
  expect(imm().value).toContain('fixed');
});

test('the restart dialog: Undo the edit puts the code back and stays in break', async () => {
  setup(CLICK);
  const w = await startAndBreak();
  w.toggleBreakpoint(3);
  edit(w, 'Private Sub', 'Dim g As Integer\nPrivate Sub');
  edit(w, '"old"', '"new"');
  const setBps = vi.spyOn(rc.session!, 'setBreakpoints');
  await rc.start(false);
  expect(restartBox).toHaveBeenCalledTimes(1);
  expect(String(restartBox.mock.calls[0][1])).toMatch(/declarations/i);
  expect(ide.mode).toBe('break');
  expect(ide.project.forms[0].code).toBe(CLICK);
  expect(w.getSource()).toBe(CLICK);
  expect(setBps.mock.calls.at(-1)).toEqual(['Form1', [3]]);   // the breakpoint went back with its line
  await rc.start(false);   // F5 now runs the program's own code, and stops on the breakpoint at its line
  await until(() => ide.mode === 'run');
  await until(() => ide.mode === 'break');
  expect(w.win.el.querySelector('.cm-line.cm-vb-break')!.textContent).toBe('    Debug.Print "old"');
  await rc.start(false);
  await until(() => imm().value.includes('old'));
  expect(imm().value).toContain('old');
});

test('the restart dialog: Restart runs the program again with the new code', async () => {
  setup(['Private Sub Form_Load()', '    Debug.Print "load1"', 'End Sub', CLICK].join('\n'));
  const w = await startAndBreak();
  const first = rc.session;
  restartBox.mockImplementation(async () => 'restart');
  edit(w, 'Private Sub Form_Load', 'Dim g As Integer\nPrivate Sub Form_Load');
  edit(w, '"load1"', '"load2"');
  await rc.start(false);
  expect(restartBox).toHaveBeenCalledTimes(1);
  await until(() => imm().value.includes('load2'));
  expect(imm().value).toContain('load2');
  expect(ide.mode).toBe('run');
  expect(rc.session).not.toBe(first);
  expect(rc.session?.program.sourceOf('Form1')).toContain('"load2"');
});

test('breakpoints follow their lines after an applied edit', async () => {
  setup(['Private Sub Command1_Click()', '    Stop', '    a = 1', '    b = 2', 'End Sub', ''].join('\n'));
  const w = await startAndBreak();
  w.toggleBreakpoint(4);   // b = 2, sent to the program as line 4
  const v = viewOf(w);
  v.dispatch({ changes: { from: v.state.doc.line(2).from, insert: '    Debug.Print "x"\n' } });   // a line above the yellow one
  expect(w.getBreakLine()).toBe(3);   // the yellow line follows its statement
  expect(w.breakpointLines()).toEqual([5]);
  await rc.start(false);
  await until(() => ide.mode === 'run');
  await until(() => ide.mode === 'break');
  expect(w.win.el.querySelector('.cm-line.cm-vb-break')!.textContent).toBe('    b = 2');
  expect(imm().value).not.toContain('x');
});

test('End after an edit keeps the edited code for the next run', async () => {
  setup(CLICK);
  const w = await startAndBreak();
  edit(w, '"old"', '"new"');
  rc.end();
  expect(ide.mode).toBe('design');
  expect(ide.project.forms[0].code).toContain('"new"');
  await startAndBreak();
  await rc.start(false);
  await until(() => imm().value.includes('new'));
  expect(imm().value).toContain('new');
  expect(imm().value).not.toContain('old');
});

test('an Immediate command after an edit calls the edited procedure', async () => {
  setup(CLICK, ['Function F()', '    F = 1', 'End Function', ''].join('\n'));
  await startAndBreak();
  const m = openCodeWindow(ide, 'm1', { mdiHost: mdi });
  edit(m, 'F = 1', 'F = 2');
  typeLine('? F()');
  await until(() => /\b2\b/.test(imm().value));
  expect(imm().value).toMatch(/^ ?2 ?$/m);
  expect(rc.session?.program.sourceOf('Module1')).toContain('F = 2');
  expect(ide.mode).toBe('break');
});

test('a closed and reopened break window gets the yellow line back, and edits there are tracked', async () => {
  setup(CLICK);
  const w = await startAndBreak();
  expect(w.getBreakLine()).toBe(2);
  w.win.close();
  expect(w.getBreakLine()).toBeNull();   // a closed window has no yellow line
  const w2 = openCodeWindow(ide, formId(), { mdiHost: mdi });
  expect(w2).not.toBe(w);
  expect(w2.getBreakLine()).toBe(2);
  const v = viewOf(w2);
  v.dispatch({ changes: { from: v.state.doc.line(2).from, insert: '    Debug.Print "x"\n' } });   // above the Stop
  expect(w2.getBreakLine()).toBe(3);
  await rc.start(false);
  await until(() => imm().value.includes('old'));
  expect(imm().value).toContain('old');
  expect(imm().value).not.toContain('x');   // the inserted line is above the place the program goes on from
  expect(ide.mode).toBe('run');
  expect(w2.getBreakLine()).toBeNull();
});

test('Undo the edit puts the yellow line back on the line the program is stopped on', async () => {
  const code = ['Private Sub Command1_Click()', '    Stop', '    Debug.Print "a"', '    Debug.Print "b"', 'End Sub', ''].join('\n');
  setup(code);
  const w = await startAndBreak();
  await rc.setNextStatement('Form1', 3);   // stopped on line 3 (Debug.Print "a")
  await until(() => ide.mode === 'break' && w.getBreakLine() === 3);
  expect(w.getBreakLine()).toBe(3);
  const v = viewOf(w);
  v.dispatch({ changes: { from: v.state.doc.line(3).from, to: v.state.doc.line(4).from } });   // delete the yellow line
  edit(w, 'Private Sub', 'Dim g As Integer\nPrivate Sub');   // a module-level Dim: the restart dialog
  await rc.start(false);
  expect(restartBox).toHaveBeenCalledTimes(1);
  expect(ide.mode).toBe('break');
  expect(w.getSource()).toBe(code);
  expect(w.getBreakLine()).toBe(3);
  edit(w, '"b"', '"B"');
  await rc.start(false);
  await until(() => imm().value.includes('B'));
  expect(imm().value).toMatch(/^a$/m);   // "a" is not skipped
  expect(imm().value).toContain('B');
});

test('an event procedure added in break mode fires on a form that is already shown', async () => {
  setup(CLICK);
  const c2 = newControl(ide.project.forms[0], 'CommandButton', { left: 1800, top: 120 }, null);
  c2.name = 'Command2';
  ide.project.forms[0].controls.push(c2);
  const w = await startAndBreak();
  const v = viewOf(w);
  v.dispatch({ changes: { from: v.state.doc.length, insert: 'Private Sub Command2_Click()\n    Debug.Print "two"\nEnd Sub\n' } });
  await rc.start(false);
  await until(() => imm().value.includes('old'));
  expect(ide.mode).toBe('run');
  const buttons = container.querySelectorAll<HTMLElement>('[data-control-id] button');
  expect(buttons.length).toBe(2);
  buttons[1].dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
  await until(() => imm().value.includes('two'));
  expect(imm().value).toContain('two');
});
