import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { splashVersion } from '../src/splash/splash';

test('the splash shows the version as major.minor', () => {
  expect(splashVersion('0.10.0')).toBe('0.10');
  expect(splashVersion('1.2.13')).toBe('1.2');
  expect(splashVersion('2')).toBe('2');
});

test('splash.html: the version slot and its script, and it is built (vite input)', () => {
  const html = readFileSync('splash.html', 'utf8');
  expect(html).toContain('id="version"');
  expect(html).toContain('src="/src/splash/splash.ts"');
  expect(readFileSync('vite.config.ts', 'utf8')).toContain("splash: 'splash.html'");
});

test('the progress bar fills fast, then slower, and never quite to the end', async () => {
  const { blocksAt, statusAt, SEGMENTS } = await import('../src/splash/splash');
  expect(blocksAt(0)).toBe(0);
  expect(blocksAt(500)).toBeGreaterThan(2);
  expect(blocksAt(1600)).toBe(Math.floor(SEGMENTS * (1 - Math.exp(-1))));
  expect(blocksAt(60_000)).toBe(SEGMENTS - 1);
  for (let ms = 0; ms < 10_000; ms += 100) expect(blocksAt(ms + 100)).toBeGreaterThanOrEqual(blocksAt(ms));
  expect(statusAt(0)).toBe('Loading the forms designer...');
  expect(statusAt(SEGMENTS - 1)).toBe('Opening the IDE...');
});

test('splash.html: the cubes, ball and sparkles animate, and stand still for reduced motion', () => {
  const html = readFileSync('splash.html', 'utf8');
  for (const c of ['cube cube1', 'cube cube2', 'cube cube3', 'class="ball"', 'class="spark"', 'id="progress"', 'id="status"']) expect(html).toContain(c);
  expect(html).toContain('prefers-reduced-motion');
});
