// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { askAi } from '../../src/ai/askDialog';
import { EFFORT_PROFILES, isReviewOk, REVIEW_REQUEST, withEffort } from '../../src/ai/effortLevels';
import { lastPower } from '../../src/ai/requestDialog';
import { defaultChoices } from '../../src/ai/wizardDialog';
import type { Backend } from '../../src/backend/backend';
import { IdeState } from '../../src/ide/ideState';
import { newControl, newProject } from '../../src/model/controls';

const fakeBackend = (replies: string[]) => {
  let i = 0;
  return {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '', thinking: 'medium', maxTokens: 65536 }),
    saveSettings: async () => {},
    aiListModels: async () => [],
    aiChat: vi.fn(async () => replies[Math.min(i++, replies.length - 1)]),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
};
const btn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === label);
const click = (label: string) => btn(label)!.click();
const text = () => [...document.querySelectorAll('.dlg98')].map(d => d.textContent).join('|');
async function enterPrompt(t: string, effort: string) {
  await vi.waitFor(() => expect(btn('Ask AI')).toBeTruthy());
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = t;
  (document.querySelector('.ai-effort') as HTMLSelectElement).value = effort;
  click('Ask AI');
}
const codeWin = (src: string) => {
  const w = { src, getSource: () => w.src, getCursorLine: () => 1, applyChange: vi.fn((a: number, b: number, t: string) => { w.src = w.src.slice(0, a) + t + w.src.slice(b); }) };
  return w;
};
function ide(view: 'code' | 'designer') {
  const s = new IdeState(newProject());
  const f = s.project.forms[0];
  f.code = 'Private Sub Command1_Click()\nEnd Sub';
  f.controls.push(newControl(f, 'CommandButton', { left: 100, top: 100 }, null));
  s.setActiveView(view === 'code' ? { kind: 'code', itemId: f.id } : { kind: 'designer', formId: f.id });
  return s;
}
afterEach(() => { document.body.innerHTML = ''; lastPower.effort = 'normal'; lastPower.thinking = ''; lastPower.maxTokens = ''; });

const candidate = (label: string, ...missing: string[]) =>
  `\`\`\`vb\nPrivate Sub Command1_Click()\n    MsgBox "${label}"\n${missing.map(m => `    ${m}`).join('\n')}\nEnd Sub\n\`\`\``;
const lastUser = (b: { aiChat: ReturnType<typeof vi.fn> }, call: number) => {
  const messages = b.aiChat.mock.calls[call][3] as { role: string; content: unknown }[];
  const m = messages[messages.length - 1];
  return typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
};

test('withEffort sets the thinking level and the least output budget; a picked level wins', () => {
  const s = { thinking: 'medium' as const, maxTokens: 65536 };
  expect(withEffort(s, undefined)).toEqual({ thinking: 'medium', maxTokens: 65536, effort: 'normal' });
  expect(withEffort(s, 'quick')).toMatchObject({ thinking: 'low', maxTokens: 65536 });
  expect(withEffort(s, 'thorough')).toMatchObject({ thinking: 'xhigh', maxTokens: 131072, effort: 'thorough' });
  expect(withEffort({ ...s, maxTokens: 524288 }, 'thorough').maxTokens).toBe(524288);
  expect(withEffort(s, 'max', 'high')).toMatchObject({ thinking: 'high', maxTokens: 262144 });
  expect(EFFORT_PROFILES.normal).toMatchObject({ repairRounds: 1, reviewRounds: 0, runFixRounds: 3 });
});

test('isReviewOk takes OK alone, nothing more', () => {
  for (const t of ['OK', 'ok.', ' **OK** ', 'OK!']) expect(isReviewOk(t)).toBe(true);
  for (const t of ['OK, but', 'Not OK', '```vb\nOK\n```']) expect(isReviewOk(t)).toBe(false);
});

test('Normal keeps one repair round and no review', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  const b = fakeBackend([candidate('A', 'MissingOne', 'MissingTwo'), candidate('B', 'MissingOne'), candidate('C')]);
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'normal');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "B"');
  click('Cancel');
  await p;
});

test('Thorough repairs in rounds while they get better, then reviews the clean answer', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  const b = fakeBackend([candidate('A', 'MissingOne', 'MissingTwo', 'MissingThree'), candidate('B', 'MissingOne', 'MissingTwo'), candidate('C', 'MissingOne'), candidate('D'), 'OK']);
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'thorough');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(5);
  // every request thinks xhigh with room for it (follow-ups too)
  for (const call of b.aiChat.mock.calls) { expect(call[4]).toBe('xhigh'); expect(call[5].maxTokens).toBeGreaterThanOrEqual(131072); }
  expect(lastUser(b, 1)).toContain('Your answer has these problems');
  expect(lastUser(b, 4)).toBe(REVIEW_REQUEST);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "D"');
  expect(text()).toContain('no changes needed');
  click('OK');
  await p;
  expect(w.src).toContain('MsgBox "D"');
});

test('Thorough stops repairing when a round gets no better, and skips the review while problems remain', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  const b = fakeBackend([candidate('A', 'MissingOne'), candidate('B', 'MissingOne', 'MissingTwo'), candidate('C')]);
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'thorough');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "A"');
  click('Cancel');
  await p;
});

test('A review that corrects the answer is taken; one that brings problems is not', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  const b = fakeBackend([candidate('First'), candidate('Corrected')]);
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'thorough');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "Corrected"');
  expect(text()).toContain('reviewed its answer and corrected it');
  click('Cancel');
  await p;

  document.body.innerHTML = '';
  const b2 = fakeBackend([candidate('First'), candidate('Worse', 'MissingOne')]);
  const p2 = askAi(ide('code'), b2, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'thorough');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b2.aiChat).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "First"');
  click('Cancel');
  await p2;
});

test('The AI Wizard passes its Effort: form mode reviews without the structured output', async () => {
  const s = ide('designer');
  const reply = JSON.stringify({ ops: [{ op: 'form', props: { Caption: 'Tips' } }] });
  const b = fakeBackend([reply, reply, reply, 'OK']);
  const p = askAi(s, b, { codeWindowFor: () => null }, document, { prompt: async () => 'A tip calculator', effort: () => 'max' });
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(4);   // three answers at once (Maximum), then the review
  expect(b.aiChat.mock.calls[0][4]).toBe('xhigh');
  expect(b.aiChat.mock.calls[0][5].maxTokens).toBeGreaterThanOrEqual(262144);
  const review = b.aiChat.mock.calls[3][5];
  expect(review.responseFormat).toBeUndefined();
  expect(review.structuredOutputs).toBeUndefined();
  click('Cancel');
  await p;
  expect(defaultChoices().effort).toBe('normal');
});

test('Maximum writes three answers at once and goes on with the one the checks like best', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  const byCall = [candidate('Two', 'MissingOne', 'MissingTwo'), candidate('Clean'), 'I am not sure what you mean.', 'OK'];
  let i = 0;
  const b = fakeBackend([]);
  b.aiChat.mockImplementation(async () => byCall[i++] ?? 'OK');
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'max');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(b.aiChat).toHaveBeenCalledTimes(4);   // three at once, then the review of the clean one
  expect(lastUser(b, 3)).toBe(REVIEW_REQUEST);
  expect(document.querySelector('.ai-after')?.textContent).toContain('MsgBox "Clean"');
  expect(text()).toContain('The best of 3 answers written at once was taken');
  click('Cancel');
  await p;
});

test('Maximum goes on with the answers that came when one of the three fails', async () => {
  const w = codeWin('Private Sub Command1_Click()\nEnd Sub');
  let i = 0;
  const b = fakeBackend([]);
  b.aiChat.mockImplementation(async () => {
    const n = i++;
    if (n === 1) throw new Error('The AI server answered 400 Bad Request: nope');
    return n < 3 ? candidate(`Answer${n}`) : 'OK';
  });
  const p = askAi(ide('code'), b, { codeWindowFor: () => w as any });
  await enterPrompt('update the click handler', 'max');
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  expect(text()).toContain('The best of 2 answers written at once was taken');
  expect(text()).toContain('1 of 3 failed');
  click('Cancel');
  await p;
});

test('Thorough in form mode shows the model a picture of its proposal in the review', async () => {
  const { formPictures } = await import('../../src/ai/askDialog');
  const render = formPictures.render;
  formPictures.render = async () => 'data:image/png;base64,AAAA';
  try {
    const s = ide('designer');
    const reply = JSON.stringify({ ops: [{ op: 'form', props: { Caption: 'Tips' } }] });
    let i = 0;
    const b = {
      loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '', thinking: 'medium', vision: true }),
      saveSettings: async () => {}, aiListModels: async () => [],
      aiChat: vi.fn(async () => [reply, 'OK'][Math.min(i++, 1)]),
    } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
    const p = askAi(s, b, { codeWindowFor: () => null }, document, { prompt: async () => 'A tip calculator', effort: () => 'thorough' });
    await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
    expect(b.aiChat).toHaveBeenCalledTimes(2);
    const review = b.aiChat.mock.calls[1][3] as { content: unknown }[];
    const last = review[review.length - 1].content as { type: string; text?: string }[];
    expect(Array.isArray(last)).toBe(true);
    expect(last.some(x => x.type === 'image_url')).toBe(true);
    const said = last.map(x => x.text ?? '').join('');
    // the layout checks passed before any review: it is told so, and only asked whether it looks as asked
    expect(said).toContain('VibeBasic has already checked the layout');
    expect(said).not.toContain('- nothing overlaps or is cut off');
    expect(said).toContain('check that it looks as asked');
    click('Cancel');
    await p;
  } finally { formPictures.render = render; }
});
