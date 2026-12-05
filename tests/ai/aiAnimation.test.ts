// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { createAiAnimation } from '../../src/ai/aiAnimation';
import { answerProgress, workKind } from '../../src/ai/progress';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('gives an element with an SVG in thinking phase, and setPhase flips the attribute and class', () => {
  const a = createAiAnimation(document);
  expect(a.el.querySelector('svg')?.getAttribute('shape-rendering')).toBe('crispEdges');
  expect(a.el.dataset.phase).toBe('thinking');
  a.setPhase('writing');
  expect(a.el.dataset.phase).toBe('writing');
  expect(a.el.classList.contains('ai-anim-writing')).toBe(true);
  a.setPhase('thinking');
  expect(a.el.classList.contains('ai-anim-writing')).toBe(false);
  a.dispose();
});

test('writing types on the monitor at the pace of the tokens and flies files; thinking shows the prompt; dispose stops the timer', () => {
  vi.useFakeTimers();
  const a = createAiAnimation(document);
  const lines = () => a.el.querySelectorAll('.ai-screen .ai-line').length;
  const sheet = () => a.el.querySelector('.ai-sheet')!;
  const task = () => a.el.querySelector('.ai-task')!.textContent;
  expect(lines()).toBe(0);
  expect(task()).toBe('Dialing up...');
  expect(vi.getTimerCount()).toBe(1);
  a.setWork('code');
  a.setPhase('writing');
  expect(lines()).toBe(1);
  expect(task()).toBe('Writing code');
  vi.advanceTimersByTime(90);
  expect(sheet().getAttribute('opacity')).toBe('1');
  expect(sheet().getAttribute('data-kind')).toBe('code');
  const before = sheet().getAttribute('transform');
  vi.advanceTimersByTime(90 * 3);
  expect(sheet().getAttribute('transform')).not.toBe(before);
  // no more tokens: the monitor stands still
  expect(lines()).toBe(1);
  for (let i = 0; i < 12; i++) { a.setPhase('writing'); vi.advanceTimersByTime(90); }
  expect(lines()).toBeGreaterThan(1);
  a.setPhase('thinking');
  expect(lines()).toBe(0);
  expect(task()).toBe('Thinking...');
  a.dispose();
  expect(vi.getTimerCount()).toBe(0);
});

test('the face follows what happens: stalled without tokens, hurried after Wrap up', () => {
  vi.useFakeTimers();
  const a = createAiAnimation(document);
  const task = () => a.el.querySelector('.ai-task')!.textContent;
  const zig = () => a.el.querySelector('.ai-zig')!.getAttribute('opacity');
  a.setPhase('writing');
  vi.advanceTimersByTime(90 * 40);
  expect(task()).toBe('Waiting...');
  a.setPhase('writing');
  vi.advanceTimersByTime(90);
  expect(task()).toBe('Writing the answer');
  expect(zig()).toBe('0');
  a.setHurry(true);
  expect(task()).toBe('Wrapping up');
  expect(zig()).toBe('1');
  a.dispose();
});

test('the flying files are what the answer is at: form, code, plan or text', () => {
  expect(workKind(null)).toBeNull();
  expect(workKind(answerProgress('{"ops":[{"op":"add","type":"Timer"'))).toBe('form');
  expect(workKind(answerProgress('{"ops":[{"op":"add"}],"code":"Private Sub A()\\nEnd'))).toBe('code');
  expect(workKind(answerProgress('{"summary":"A calculator","controls":[{"name":"a"'))).toBe('plan');
  expect(workKind(answerProgress('Private Sub Form_Load()\nEnd Sub\n'))).toBe('code');
  expect(workKind(answerProgress('The Timer fires every second and'))).toBe('text');
});

test('the Start button opens a menu whose submenus cascade, and a program or a click elsewhere closes it', () => {
  const a = createAiAnimation(document);
  document.body.append(a.el);
  const fire = (type: string, sel: string) => a.el.querySelector(sel)!.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  const panels = () => a.el.querySelectorAll('[data-ai-menu]').length;
  const labels = () => [...a.el.querySelectorAll('[data-ai-menu]:last-child text')].map(t => t.textContent);
  expect(panels()).toBe(0);
  fire('mouseover', '[data-ai-start]');
  expect(panels()).toBe(0);
  fire('mousedown', '[data-ai-start]');
  expect(panels()).toBe(1);
  fire('mouseover', '[data-ai-item="0"]');
  expect(panels()).toBe(2);
  fire('mouseover', '[data-ai-item="0.0"]');
  fire('mousedown', '[data-ai-item="0.0.0"]');
  expect(panels()).toBe(4);
  expect(labels()).toContain('Minesweeper');
  // every menu stays inside the scene
  for (const r of a.el.querySelectorAll('[data-ai-menu] > rect:first-child')) {
    expect(Number(r.getAttribute('x'))).toBeGreaterThanOrEqual(0);
    expect(Number(r.getAttribute('x')) + Number(r.getAttribute('width'))).toBeLessThanOrEqual(260);
    expect(Number(r.getAttribute('y'))).toBeGreaterThanOrEqual(0);
  }
  fire('mouseover', '[data-ai-item="0.1"]');
  expect(panels()).toBe(3);
  expect(labels()).toEqual(['(Empty)']);
  fire('mousedown', '[data-ai-item="0.1.0"]');
  expect(panels()).toBe(3);
  fire('mouseover', '[data-ai-item="5"]');
  expect(panels()).toBe(1);
  fire('mousedown', '[data-ai-item="5"]');
  expect(panels()).toBe(0);
  fire('mousedown', '[data-ai-start]');
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  expect(panels()).toBe(0);
  a.dispose();
  a.el.remove();
});

test('prefers-reduced-motion gives a still picture without a timer', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
  const a = createAiAnimation(document);
  expect(vi.getTimerCount()).toBe(0);
  a.dispose();
});
