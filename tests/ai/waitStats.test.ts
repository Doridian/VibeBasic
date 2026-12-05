import { expect, test } from 'vitest';
import { hostKind, hostLabel, pingOnce, STATS_ROWS, statsPanel, StreamStats } from '../../src/ai/waitStats';

test('hostKind tells this PC, the LAN and the internet apart', () => {
  expect(hostKind('http://localhost:11434/v1')).toBe('this PC');
  expect(hostKind('http://127.0.0.1:8000/v1')).toBe('this PC');
  expect(hostKind('http://192.168.1.50:8000/v1')).toBe('LAN');
  expect(hostKind('http://10.0.0.7/v1')).toBe('LAN');
  expect(hostKind('http://172.20.1.1/v1')).toBe('LAN');
  expect(hostKind('http://aipc.local:8000/v1')).toBe('LAN');
  expect(hostKind('http://aipc:8000/v1')).toBe('LAN');
  expect(hostKind('https://api.openai.com/v1')).toBe('internet');
  expect(hostKind('http://172.40.1.1/v1')).toBe('internet');
  expect(hostLabel('http://192.168.1.50:8000/v1')).toBe('192.168.1.50:8000');
});

test('StreamStats: phase, first token, speed and tokens; exact counts once the server sends them', () => {
  const s = new StreamStats(0);
  const info = { baseUrl: 'http://192.168.1.50:8000/v1', maxTokens: 1000 };
  expect(Object.fromEntries(s.lines(1000, info))).toMatchObject({ 'Now:': 'Waiting for the first token', 'Speed:': '-', 'Server:': '192.168.1.50:8000 (LAN)' });
  s.add('reasoning', 2000);
  for (let i = 0; i < 49; i++) s.add('reasoning', 2500);
  for (let i = 0; i < 50; i++) s.add('content', 3000);
  const live = Object.fromEntries(s.lines(4000, info, 2.4));
  expect(live['Now:']).toBe('Writing the answer');
  expect(live['Time:']).toBe('4.0 s (first token after 2.0 s)');
  expect(live['Speed:']).toBe('≈ 50.0 tokens/s');
  expect(live['Tokens:']).toBe('≈ 50 thinking, 50 answer');
  expect(live['Budget:']).toBe('10 % of 1,000 used');
  expect(live['Server:']).toBe('192.168.1.50:8000 (LAN) · ping 2 ms');
  s.usage = { promptTokens: 1200, completionTokens: 120, cachedTokens: 800, reasoningTokens: 60 };
  const done = Object.fromEntries(s.lines(4000, info));
  expect(done['Tokens:']).toBe('120 (60 thinking)');
  expect(done['Speed:']).toBe('60.0 tokens/s');
  expect(done['Prompt:']).toBe('1,200 tokens (800 cached)');
});

test('pingOnce measures one round trip per key, and a failed probe gives null', async () => {
  let calls = 0;
  const probe = async () => { calls++; };
  expect(typeof await pingOnce('a', probe)).toBe('number');
  await pingOnce('a', probe);
  expect(calls).toBe(1);
  expect(await pingOnce('b', () => Promise.reject(new Error('down')))).toBeNull();
  expect(await pingOnce('c', () => { throw new Error('no such method'); })).toBeNull();
});

// The panel is as tall as STATS_ROWS from the start: rows that came later made it, the animation beside it and the dialog grow
test('the panel has room for every row it can show, and keeps one height while rows come and go', () => {
  const s = new StreamStats(0);
  s.add('content', 1000);
  s.usage = { promptTokens: 1200, completionTokens: 300, reasoningTokens: 100, cachedTokens: 0 };
  const all = s.lines(2000, { baseUrl: 'http://192.168.1.50:8000/v1', maxTokens: 1000 }, 3, { sofar: '12 lines', at: 'code' });
  expect(all).toHaveLength(STATS_ROWS);
  const panel = statsPanel();
  const height = panel.el.style.height;
  expect(height).toMatch(/^\d+px$/);
  expect(parseInt(height, 10)).toBeGreaterThanOrEqual(STATS_ROWS * 13);
  panel.update(all.slice(0, 4));
  panel.update(all);
  expect(panel.el.style.height).toBe(height);
});
