// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { askAiAboutError } from '../../src/ai/askDialog';
import type { Backend } from '../../src/backend/backend';
import { openCodeWindow, type CodeWindow } from '../../src/ide/codeWindow';
import { IdeState } from '../../src/ide/ideState';
import { RunController } from '../../src/ide/runController';
import { newForm, newProject } from '../../src/model/controls';
import { InlineFormHost } from '../../src/run/inlineFormHost';
import { restartDialog } from '../../src/ui98/dialogs';

vi.mock('../../src/ui98/dialogs', async orig => {
  const real = await orig<typeof import('../../src/ui98/dialogs')>();
  return { ...real, restartDialog: vi.fn(async () => 'undo' as const) };
});
const restartBox = vi.mocked(restartDialog);
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} };
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => rect as DOMRect;
afterEach(() => { document.body.innerHTML = ''; restartBox.mockClear(); });

/** Runs `original` into its run-time error, answers Ask AI with `reply` and presses OK; returns the pieces. */
async function askFix(original: string, reply: string) {
  const p = newProject();
  p.forms = [newForm('Form1', original)];
  p.startupForm = 'Form1';
  const ide = new IdeState(p);
  const mdi = document.body.appendChild(document.createElement('div'));
  const layer = document.body.appendChild(document.createElement('div'));
  const backend = {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '' }),
    saveSettings: async () => {},
    aiChat: vi.fn(async () => `\`\`\`vb\n${reply}\n\`\`\``),
  } as unknown as Backend;
  const wins = new Map<string, CodeWindow>();
  const openCode = (id: string) => { const w = wins.get(id) ?? openCodeWindow(ide, id, { mdiHost: mdi }); wins.set(id, w); return w; };
  const end = vi.fn();
  let flow: Promise<void> | undefined;
  const rc: RunController = new RunController(ide, () => {
    const h = new InlineFormHost(layer);
    h.runtimeErrorBox = async () => 'ai';
    return h;
  }, openCode, {
    doc: document,
    onAskAi: fix => { flow = askAiAboutError(ide, backend, fix, { openCode, end: async () => { end(); await rc.endAndWait(); }, continueAfterFix: () => rc.start(false) }, document); },
  });
  void rc.start(false);
  const btn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === label);
  await vi.waitFor(() => expect(btn('OK')).toBeTruthy());
  expect(ide.mode).toBe('break');
  btn('OK')!.click();
  await flow;
  return { ide, rc, p, end };
}

test('Ask AI on a run-time error applies the fix and the program carries on', async () => {
  const original = 'Private Sub Form_Load()\n    Dim x As Double\n    x = 1 / 0\n    Caption = "carried on"\nEnd Sub';
  const fixed = original.replace('1 / 0', '1 / 2');
  const { ide, rc, p, end } = await askFix(original, fixed);
  expect(end).not.toHaveBeenCalled();
  expect(p.forms[0].code).toBe(fixed);
  expect(ide.mode).toBe('run');   // the form is up: the program was not ended
  expect(rc.session).not.toBeNull();
  rc.end();
});

test('an AI fix that cannot continue shows the restart dialog; Undo takes the fix back', async () => {
  const original = 'Private Sub Form_Load()\n    Work\nEnd Sub\n\nSub Work()\n    Dim x As Double\n    x = 1 / 0\nEnd Sub';
  const fixed = 'Sub Work(Optional a As Integer)\n    Dim x As Double\n    x = 1 / 2\nEnd Sub';
  const { ide, rc, p } = await askFix(original, fixed);
  expect(restartBox).toHaveBeenCalled();
  expect(p.forms[0].code).toBe(original);
  expect(ide.mode).toBe('break');
  rc.end();
});
