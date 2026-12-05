// @vitest-environment jsdom
// Compacting the rounds: a long history of check-and-fix and review rounds is sent as the first question, the whole answer
// so far, and a short note of what the rounds fixed (the server keeps no prompt cache, so every round resent them all).
import { afterEach, expect, test, vi } from 'vitest';
import { COMPACT_AT_CHARS, askAi, compactRounds } from '../../src/ai/askDialog';
import { formOpsText, parseFormOps } from '../../src/ai/formMode';
import type { ChatMessage } from '../../src/ai/types';
import type { Backend } from '../../src/backend/backend';
import { IdeState } from '../../src/ide/ideState';
import { newControl, newProject } from '../../src/model/controls';

afterEach(() => { document.body.innerHTML = ''; });

const SYS: ChatMessage = { role: 'system', content: 'system prompt' };
const Q: ChatMessage = { role: 'user', content: 'Make a game' };
const big = (tag: string) => `${tag} ${'x'.repeat(COMPACT_AT_CHARS / 2)}`;
const complaint = (...p: string[]): ChatMessage => ({ role: 'user', content: `Your answer has these problems:\n${p.map(x => `- ${x}`).join('\n')}\nFix them.` });

test('compactRounds: a short history goes as it is', () => {
  const convo: ChatMessage[] = [SYS, Q, { role: 'assistant', content: 'A1' }, complaint('p1'), { role: 'assistant', content: 'A2' }];
  const req: ChatMessage = { role: 'user', content: 'next' };
  expect(compactRounds(convo, req, 'WHOLE', 1e9)).toEqual([...convo, req]);
  // a single answer is never replaced, even when forced
  expect(compactRounds([SYS, Q, { role: 'assistant', content: 'A1' }], req, 'WHOLE', 1e9, true)).toEqual([SYS, Q, { role: 'assistant', content: 'A1' }, req]);
});

test('compactRounds: a long history becomes the first question, the whole answer, and the request with what the rounds fixed', () => {
  const convo: ChatMessage[] = [SYS, Q, { role: 'assistant', content: big('A1') }, complaint('lblScore overlaps Game1', 'cmdGo_Click: If without End If'),
    { role: 'assistant', content: big('A2') }, { role: 'user', content: 'Change your last answer: make it blue\nAnswer with the complete result again.' },
    { role: 'assistant', content: 'A3' }];
  const req = complaint('Game1 is cut off');
  const out = compactRounds(convo, req, 'WHOLE', 1e9);
  expect(out.slice(0, 3)).toEqual([SYS, Q, { role: 'assistant', content: 'WHOLE' }]);
  expect(out).toHaveLength(4);
  const last = out[3].content as string;
  expect(last).toContain('fixed: lblScore overlaps Game1');
  expect(last).toContain('fixed: cmdGo_Click: If without End If');
  expect(last).toContain('asked: make it blue');
  expect(last.endsWith(req.content as string)).toBe(true);
  expect(JSON.stringify(out)).not.toContain('A1 ');
});

test('formOpsText writes a parsed answer back in the answer format, without empty fields', () => {
  const s = new IdeState(newProject());
  const f = s.project.forms[0];
  const text = JSON.stringify({ ops: [{ op: 'add', type: 'CommandButton', name: 'cmdGo', props: { Caption: 'Go' } }],
    code: 'Private Sub cmdGo_Click()\n    MsgBox "Hi"\nEnd Sub' });
  const parsed = parseFormOps(text, f);
  if (!parsed.ok) throw new Error('parse');
  const back = JSON.parse(formOpsText(parsed));
  expect(back.ops).toEqual([{ op: 'add', type: 'CommandButton', name: 'cmdGo', props: { Caption: 'Go' } }]);
  expect(back.code).toContain('MsgBox "Hi"');
  const again = parseFormOps(formOpsText(parsed), f);
  expect(again.ok && again.ops).toEqual(parsed.ops);
});

// a Change... after a changes-only fix round starts from the whole answer, not from the pieces
const fakeBackend = (replies: string[]) => {
  let i = 0;
  return {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'compact', apiKey: '', formPicture: 'off' }),
    saveSettings: async () => {},
    aiListModels: async () => [],
    aiChat: vi.fn(async () => replies[Math.min(i++, replies.length - 1)]),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
};
const buttons = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].filter(b => b.textContent === label);
const text = () => [...document.querySelectorAll('.dlg98')].map(d => d.textContent).join('|');
const ADDS = [{ op: 'add', type: 'CommandButton', name: 'cmdGo', props: { Caption: 'Go', Left: 120, Top: 960, Width: 1215, Height: 375 } },
  { op: 'add', type: 'Label', name: 'lblOut', props: { Caption: 'Out', Left: 120, Top: 1560, Width: 2400, Height: 255 } }];
const FIXED = 'Private Sub cmdGo_Click()\n    lblOut.Caption = "Hi"\nEnd Sub';

test('Change... after a changes-only fix round sends the whole answer so far as the one answer', async () => {
  const s = new IdeState(newProject());
  const f = s.project.forms[0];
  f.controls.push(newControl(f, 'CommandButton', { left: 100, top: 100 }, null));
  s.setActiveView({ kind: 'designer', formId: f.id });
  const first = JSON.stringify({ ops: ADDS, code: 'Private Sub cmdGo_Click()\n    If True Then\nEnd Sub' });
  const changes = JSON.stringify({ ops: [{ op: 'set', name: 'lblOut', props: { Caption: 'Ready' } }], code: FIXED });
  const changed = JSON.stringify({ ops: [...ADDS, { op: 'set', name: 'lblOut', props: { Caption: 'Blue' } }], code: FIXED });
  const b = fakeBackend([first, changes, changed]);
  const p = askAi(s, b, { codeWindowFor: () => null });
  await vi.waitFor(() => expect(buttons('Ask AI')[0]).toBeTruthy());
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = 'Add a Go button that greets';
  buttons('Ask AI')[0].click();
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  buttons('Change...')[0].click();
  await vi.waitFor(() => expect(document.querySelector('.ai-change')).toBeTruthy());
  (document.querySelector('.ai-change') as HTMLInputElement).value = 'make the label say Blue';
  buttons('OK').at(-1)!.click();
  await vi.waitFor(() => expect(b.aiChat).toHaveBeenCalledTimes(3));
  const sent = b.aiChat.mock.calls[2][3] as ChatMessage[];
  const firstSent = b.aiChat.mock.calls[0][3] as ChatMessage[];
  expect(sent.slice(0, firstSent.length)).toEqual(firstSent);
  expect(sent).toHaveLength(firstSent.length + 2);
  const whole = JSON.parse(sent.at(-2)!.content as string);
  // the first answer's adds and the fix round's set (the checks may add a set that makes a text fit)
  expect(whole.ops.slice(0, 2).map((o: { name: string }) => o.name)).toEqual(['cmdGo', 'lblOut']);
  expect(whole.ops).toContainEqual({ op: 'set', name: 'lblOut', props: { Caption: 'Ready' } });
  expect(whole.code).toContain('lblOut.Caption = "Hi"');
  expect(whole.code).not.toContain('If True Then');
  const ask = sent.at(-1)!.content as string;
  expect(ask).toContain('make the label say Blue');
  expect(ask).toContain('Earlier rounds');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  buttons('Cancel')[0]?.click();
  await Promise.race([p, new Promise(r => setTimeout(r, 50))]);
});
