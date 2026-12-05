// @vitest-environment jsdom
// The thinking budget: a request that thinks past it with no answer is stopped, and asked once to answer from where its
// thinking ended (live 2026-12-05: a fix round at xhigh thought 496,631 tokens for 17 minutes and never answered).
import { afterEach, expect, test, vi } from 'vitest';
import {
  AI_OVERTHOUGHT, CHARS_PER_TOKEN, CONTINUE_THINKING, THINKING_KEEP, THOUGHT_LONG_LABEL, WRAP_UP_NOW, askAi, continueMessages, thinkingBudget,
} from '../../src/ai/askDialog';
import { AI_CUT_OFF } from '../../src/ai/sse';
import { aiLogEntries, clearAiLog } from '../../src/ai/aiLog';
import type { AiChatOptions } from '../../src/ai/sse';
import type { ChatMessage } from '../../src/ai/types';
import type { Backend } from '../../src/backend/backend';
import { IdeState } from '../../src/ide/ideState';
import { newControl, newProject } from '../../src/model/controls';

type Call = { msgs: ChatMessage[]; level: unknown; opts: AiChatOptions; resolve: (t: string) => void; reject: (e: Error) => void };
const fakeBackend = (settings: Record<string, unknown>) => {
  const calls: Call[] = [];
  const b = {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', apiKey: '', formPicture: 'off', thinking: 'low', maxTokens: 1000000, ...settings }),
    saveSettings: async () => {},
    aiListModels: async () => [],
    aiChat: vi.fn((_u: string, _k: string, _m: string, msgs: ChatMessage[], level: unknown, opts: AiChatOptions) =>
      new Promise<string>((resolve, reject) => {
        opts.signal?.addEventListener('abort', () => reject(new Error('cancelled')));
        calls.push({ msgs, level, opts, resolve, reject });
      })),
  } as unknown as Backend;
  return { b, calls };
};
const btn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === label);
const text = () => [...document.querySelectorAll('.dlg98')].map(d => d.textContent).join('|');
async function start(b: Backend) {
  const s = new IdeState(newProject());
  const f = s.project.forms[0];
  f.controls.push(newControl(f, 'CommandButton', { left: 100, top: 100 }, null));
  s.setActiveView({ kind: 'designer', formId: f.id });
  const p = askAi(s, b, { codeWindowFor: () => null });
  await vi.waitFor(() => expect(document.querySelector('.ai-prompt')).toBeTruthy());
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = 'Make the button say Go';
  btn('Ask AI')!.click();
  return { s, p };
}
const OPS = '{"ops":[{"op":"set","name":"Command1","props":{"Caption":"Go"}}]}';
/** Thinking that does not repeat itself (the loop watch would catch that first), `chars` long. */
const fresh = (chars: number, from = 0) => {
  let out = '', i = from;
  while (out.length < chars) out += `Step ${i++}: consider case ${(i * 7919) % 100003} against rule ${(i * 104729) % 9973}. `;
  return out;
};
afterEach(() => { document.body.innerHTML = ''; clearAiLog(); vi.restoreAllMocks(); });

test('thinkingBudget: by level, and at most 3/4 of the output cap', () => {
  expect(thinkingBudget('low', 1000000)).toBe(16000);
  expect(thinkingBudget('xhigh', 1000000)).toBe(96000);
  expect(thinkingBudget(undefined, 1000000)).toBe(64000);
  expect(thinkingBudget('xhigh', 65536)).toBe(49152);
});

test('continueMessages: the end of the thinking goes back with the request to answer from there', () => {
  const base: ChatMessage[] = [{ role: 'user', content: 'q' }];
  const long = `START ${fresh(THINKING_KEEP * 2)} THE END`;
  const m = continueMessages(base, long);
  expect(m.slice(0, 1)).toEqual(base);
  const last = m[1].content as string;
  expect(last.startsWith(CONTINUE_THINKING)).toBe(true);
  expect(last).toContain('THE END');
  expect(last).not.toContain('START');
  expect(last.length).toBeLessThan(CONTINUE_THINKING.length + THINKING_KEEP + 100);
  expect(continueMessages(base, '  ')[1].content).toBe(WRAP_UP_NOW);
});

test('thinking past the budget stops the request, and the next one answers from where the thinking ended', async () => {
  const { b, calls } = fakeBackend({ model: 'budget-ok', serverKind: 'vllm' });
  const { s, p } = await start(b);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  const budgetChars = thinkingBudget('low', calls[0].opts.maxTokens) * CHARS_PER_TOKEN;
  // under the budget: still running
  calls[0].opts.onDelta!('reasoning', fresh(budgetChars - 1000));
  expect(calls[0].opts.signal!.aborted).toBe(false);
  calls[0].opts.onDelta!('reasoning', `${fresh(2000, 99999)} SO THE CAPTION IS GO`);
  expect(calls[0].opts.signal!.aborted).toBe(true);
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(text()).toContain(THOUGHT_LONG_LABEL);
  expect(calls[1].level).toBe('low');
  expect(calls[1].msgs.slice(0, -1)).toEqual(calls[0].msgs);
  const ask = calls[1].msgs.at(-1)!.content as string;
  expect(ask.startsWith(CONTINUE_THINKING)).toBe(true);
  expect(ask).toContain('SO THE CAPTION IS GO');
  // logged as an error with the budget, not as cancelled
  const stopped = aiLogEntries()[1];
  expect(stopped.status).toBe('error');
  expect(stopped.error).toContain('thinking budget');
  expect(aiLogEntries()[0].mode).toBe('wrapup');
  calls[1].resolve(OPS);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  btn('OK')!.click();
  await p;
  expect(s.project.forms[0].controls[0].props.Caption).toBe('Go');
});

test('an answer already started is not stopped by the budget', async () => {
  const { b, calls } = fakeBackend({ model: 'budget-answer', serverKind: 'vllm' });
  const { p } = await start(b);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  const budgetChars = thinkingBudget('low', calls[0].opts.maxTokens) * CHARS_PER_TOKEN;
  calls[0].opts.onDelta!('content', '{"ops":');
  calls[0].opts.onDelta!('reasoning', fresh(budgetChars + 1000));
  expect(calls[0].opts.signal!.aborted).toBe(false);
  calls[0].resolve(OPS);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  btn('Cancel')!.click();
  await p;
});

test('a request the server cuts off while still thinking also goes on from the end of its thinking', async () => {
  const { b, calls } = fakeBackend({ model: 'budget-cut', serverKind: 'vllm' });
  const { p } = await start(b);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  calls[0].opts.onDelta!('reasoning', 'Short thought ending in BUTTON GO.');
  calls[0].opts.onResponse!({ finishReason: 'length' });
  calls[0].reject(new Error(AI_CUT_OFF));
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls[1].msgs.at(-1)!.content as string).toContain('BUTTON GO.');
  calls[1].resolve(OPS);
  await vi.waitFor(() => expect(text()).toContain('AI Suggestion'));
  btn('Cancel')!.click();
  await p;
});

test('when the request after it also thinks past its budget, the user is told, with no third request', async () => {
  const { b, calls } = fakeBackend({ model: 'budget-twice', serverKind: 'vllm' });
  const { p } = await start(b);
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  calls[0].opts.onDelta!('reasoning', fresh(thinkingBudget('low', calls[0].opts.maxTokens) * CHARS_PER_TOKEN + 10));
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  calls[1].opts.onDelta!('reasoning', fresh(thinkingBudget('low', calls[1].opts.maxTokens) * CHARS_PER_TOKEN + 10, 5000));
  await vi.waitFor(() => expect(text()).toContain(AI_OVERTHOUGHT));
  expect(calls).toHaveLength(2);
  btn('OK')?.click();
  for (const x of [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].filter(x => /Cancel|Close/.test(x.textContent ?? ''))) x.click();
  await Promise.race([p, new Promise(r => setTimeout(r, 50))]);
});
