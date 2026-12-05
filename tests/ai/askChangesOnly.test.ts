// @vitest-environment jsdom
// Form mode: a check-and-fix round and a review correction answer with only the changes to the answer they fix, joined to it
// here, instead of the whole answer again (live 2026-12-05: four rounds resent ~17,600 characters each, 311 of 418 seconds).
import { afterEach, expect, test, vi } from 'vitest';
import { askAi } from '../../src/ai/askDialog';
import { FORM_CHANGES_ONLY, joinFormOps, parseFormOps } from '../../src/ai/formMode';
import type { ChatMessage } from '../../src/ai/types';
import type { Backend } from '../../src/backend/backend';
import { IdeState } from '../../src/ide/ideState';
import { newControl, newProject } from '../../src/model/controls';

const fakeBackend = (replies: string[], settings: Record<string, unknown> = {}) => {
  let i = 0;
  return {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'changes-only', apiKey: '', formPicture: 'off', ...settings }),
    saveSettings: async () => {},
    aiListModels: async () => [],
    aiChat: vi.fn(async () => replies[Math.min(i++, replies.length - 1)]),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
};
const btn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === label);
const text = () => [...document.querySelectorAll('.dlg98')].map(d => d.textContent).join('|');
function ide() {
  const s = new IdeState(newProject());
  const f = s.project.forms[0];
  f.controls.push(newControl(f, 'CommandButton', { left: 100, top: 100 }, null));
  f.code = 'Private Sub Command1_Click()\n    MsgBox "old"\nEnd Sub';
  s.setActiveView({ kind: 'designer', formId: f.id });
  return s;
}
async function ask(s: IdeState, b: Backend, effort?: string) {
  const p = askAi(s, b, { codeWindowFor: () => null });
  await vi.waitFor(() => expect(btn('Ask AI')).toBeTruthy());
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = 'Add a Go button that greets';
  if (effort) (document.querySelector('.ai-effort') as HTMLSelectElement).value = effort;
  btn('Ask AI')!.click();
  // in an object: an async function returning the promise itself would wait for the whole conversation
  return { p };
}
const lastSent = (b: { aiChat: ReturnType<typeof vi.fn> }, call: number) => (b.aiChat.mock.calls[call][3] as ChatMessage[]).at(-1)!.content as string;
afterEach(() => { document.body.innerHTML = ''; });

const json = (o: unknown) => JSON.stringify(o);
const ADDS = [
  { op: 'add', type: 'CommandButton', name: 'cmdGo', props: { Caption: 'Go', Left: 120, Top: 960, Width: 1215, Height: 375 } },
  { op: 'add', type: 'Label', name: 'lblOut', props: { Caption: 'Out', Left: 120, Top: 1560, Width: 2400, Height: 255 } },
];
const HELPER = 'Private Sub Form_Click()\n    lblOut.Caption = "Form"\nEnd Sub';
/** A first answer whose cmdGo_Click does not compile (an If without End If): one check-and-fix round follows. */
const FIRST = json({ ops: ADDS, code: `Private Sub cmdGo_Click()\n    If True Then\n    lblOut.Caption = "Hi"\nEnd Sub\n\n${HELPER}` });
const FIXED_PROC = 'Private Sub cmdGo_Click()\n    lblOut.Caption = "Hi"\nEnd Sub';

test('a check-and-fix round asks for only the changes, and they are joined to the answer they fix', async () => {
  const s = ide();
  // only the fixed procedure, and a change to a control the first answer added
  const changes = json({ ops: [{ op: 'set', name: 'lblOut', props: { Caption: 'Ready' } }], code: FIXED_PROC });
  const b = fakeBackend([FIRST, changes]);
  const { p } = await ask(s, b);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(2);
  const complaint = lastSent(b, 1);
  expect(complaint).toMatch(/^Your answer has these problems:\n- /);
  expect(complaint).toContain(`Fix them. ${FORM_CHANGES_ONLY}`);
  expect(complaint).not.toContain('answer again in exactly the same format');
  // the preview shows the whole result: the first answer's controls with the change
  expect(text()).toContain('Add CommandButton cmdGo');
  expect(text()).toContain('Add Label lblOut');
  btn('OK')!.click();
  await p;
  const f = s.project.forms[0];
  expect(f.controls.map(c => c.name).sort()).toEqual(['Command1', 'cmdGo', 'lblOut']);
  expect(f.controls.find(c => c.name === 'lblOut')!.props.Caption).toBe('Ready');
  // the fixed procedure replaced the broken one; the procedure the round left out is kept, and so is the form's own code
  expect(f.code).toContain(FIXED_PROC);
  expect(f.code).not.toContain('If True Then');
  expect(f.code).toContain(HELPER);
  expect(f.code).toContain('MsgBox "old"');
});

test('a fix round that sends the whole answer again is read as a whole answer: no second copy of the controls', async () => {
  const s = ide();
  const whole = json({ ops: ADDS, code: `${FIXED_PROC}\n\n${HELPER}` });
  const b = fakeBackend([FIRST, whole]);
  const { p } = await ask(s, b);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  btn('OK')!.click();
  await p;
  const f = s.project.forms[0];
  expect(f.controls.map(c => c.name).sort()).toEqual(['Command1', 'cmdGo', 'lblOut']);
  expect(f.code).toContain(FIXED_PROC);
  expect(f.code).toContain(HELPER);
});

test('a fix round whose ops only fit the form itself is read as a whole answer', async () => {
  const s = ide();
  // the first answer deletes Command1; the round sends that delete again with the fix
  const first = json({ ops: [{ op: 'delete', name: 'Command1' }, ...ADDS], code: `Private Sub cmdGo_Click()\n    If True Then\nEnd Sub` });
  const whole = json({ ops: [{ op: 'delete', name: 'Command1' }, ...ADDS], code: FIXED_PROC });
  const b = fakeBackend([first, whole]);
  const { p } = await ask(s, b);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(text()).not.toContain('missing control');
  btn('OK')!.click();
  await p;
  expect(s.project.forms[0].controls.map(c => c.name).sort()).toEqual(['cmdGo', 'lblOut']);
});

test('a review correction in form mode also asks for only the changes, and joins them', async () => {
  const s = ide();
  const clean = json({ ops: ADDS, code: `${FIXED_PROC}\n\n${HELPER}` });
  const correction = json({ ops: [{ op: 'set', name: 'cmdGo', props: { Caption: '&Go' } }] });
  const b = fakeBackend([clean, correction, 'OK']);
  const { p } = await ask(s, b, 'thorough');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  const review = (b.aiChat.mock.calls as unknown[][]).map(c => (c[3] as ChatMessage[]).at(-1)!.content as string).find(m => m.startsWith('Before I use your answer'))!;
  expect(review).toContain(`Otherwise answer with the corrections. ${FORM_CHANGES_ONLY}`);
  expect(review).not.toContain('complete corrected result');
  btn('OK')!.click();
  await p;
  const f = s.project.forms[0];
  expect(f.controls.find(c => c.name === 'cmdGo')!.props.Caption).toBe('&Go');
  expect(f.code).toContain(FIXED_PROC);
});

test('joinFormOps: ops in order, code kept when the changes leave it out, and an added procedure stays added', () => {
  const form = ide().project.forms[0];
  const previous = parseFormOps(json({ ops: ADDS, code: `${FIXED_PROC}\n\n${HELPER}` }), form);
  if (!previous.ok) throw new Error('previous');
  const base = { ...form, controls: [...form.controls], code: previous.code! };
  const opsOnly = parseFormOps(json({ ops: [{ op: 'set', name: 'Command1', props: { Caption: 'Stop' } }] }), base);
  if (!opsOnly.ok) throw new Error('opsOnly');
  const joined = joinFormOps(previous, opsOnly);
  expect(joined.ops.map(o => o.op)).toEqual(['add', 'add', 'set']);
  expect(joined.code).toBe(previous.code);
  expect(joined.codeText).toBe(previous.codeText);
  expect(joined.codeChanges).toEqual(previous.codeChanges);

  const changed = parseFormOps(json({ ops: [], code: 'Private Sub cmdGo_Click()\n    lblOut.Caption = "Bye"\nEnd Sub' }), base);
  if (!changed.ok) throw new Error('changed');
  const withCode = joinFormOps(previous, changed);
  expect(withCode.code).toContain('"Bye"');
  expect(withCode.code).toContain(HELPER);
  expect(withCode.codeText).toContain('"Bye"');
  expect(withCode.codeText).toContain(HELPER);
  expect(withCode.codeChanges!.find(c => c.name === 'cmdGo_Click')!.kind).toBe('added');
});
