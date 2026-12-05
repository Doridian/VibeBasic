import { expect, test } from 'vitest';
import { PRESET_NAMES, recipeSpec } from '../../src/audio/recipe';
import { envelope, renderRecipe, renderSpec, SAMPLE_RATE } from '../../src/audio/synth';
import { encodeWav } from '../../src/audio/wav';

const peak = (a: Float32Array): number => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const rms = (a: Float32Array): number => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

test.each(PRESET_NAMES)('preset %s renders a short, audible, clean sound', name => {
  const s = renderRecipe(name);
  const seconds = s.length / SAMPLE_RATE;
  expect(seconds).toBeGreaterThanOrEqual(0.02);
  expect(seconds).toBeLessThanOrEqual(3);
  expect(s.every(Number.isFinite)).toBe(true);
  expect(peak(s)).toBeLessThanOrEqual(1);
  expect(rms(s)).toBeGreaterThan(0.01);
  // it ends in silence: no click at the end
  expect(Math.abs(s[s.length - 1])).toBeLessThan(0.02);
});

test('the same recipe gives the same samples; the seed changes noise only', () => {
  expect(renderRecipe('explosion')).toEqual(renderRecipe('explosion'));
  expect(renderRecipe('explosion:seed=1')).not.toEqual(renderRecipe('explosion:seed=2'));
  expect(renderRecipe('coin:seed=1')).toEqual(renderRecipe('coin:seed=2'));
});

test('length and repeat set the number of samples', () => {
  expect(renderRecipe('tone:length=0.5').length).toBe(SAMPLE_RATE / 2);
  expect(renderRecipe('tone:length=0.1,repeat=3').length).toBe(Math.round(0.1 * SAMPLE_RATE) * 3);
});

test('pitch changes the frequency: twice the pitch, about twice the zero crossings', () => {
  const crossings = (a: Float32Array) => { let n = 0; for (let i = 1; i < a.length; i++) if ((a[i - 1] < 0) !== (a[i] < 0)) n++; return n; };
  const low = crossings(renderRecipe('tone:freq=200,length=0.5'));
  const high = crossings(renderRecipe('tone:freq=200,pitch=2,length=0.5'));
  expect(low).toBeGreaterThan(180);
  expect(high / low).toBeCloseTo(2, 1);
});

test('volume scales the sound, and volume 0 is silent', () => {
  expect(peak(renderRecipe('tone:volume=0'))).toBe(0);
  expect(peak(renderRecipe('tone:volume=0.4')) / peak(renderRecipe('tone:volume=0.8'))).toBeCloseTo(0.5, 2);
});

test('a lowpass filter takes the edge off a square wave', () => {
  expect(rms(renderRecipe('tone:wave=square,freq=2000,lowpass=300'))).toBeLessThan(rms(renderRecipe('tone:wave=square,freq=2000')) * 0.5);
});

test('crush keeps the sound in range and changes it', () => {
  const s = renderRecipe('tone:crush=1');
  expect(peak(s)).toBeLessThanOrEqual(1);
  expect(s).not.toEqual(renderRecipe('tone'));
});

test('the envelope rises, holds and fades to zero', () => {
  const s = recipeSpec('tone:attack=0.1,decay=0.1,sustain=0.5,release=0.1,length=1');
  expect(envelope(s, 0, 1)).toBe(0);
  expect(envelope(s, 0.1, 1)).toBeCloseTo(1);
  expect(envelope(s, 0.5, 1)).toBeCloseTo(0.5);
  expect(envelope(s, 1, 1)).toBeCloseTo(0);
  // too long for the sound: scaled down, still reaches the end at zero
  const short = recipeSpec('tone:attack=1,release=1,length=0.2');
  expect(envelope(short, 0.2, 0.2)).toBeCloseTo(0);
});

test('renderSpec works at another sample rate', () => {
  expect(renderSpec(recipeSpec('tone:length=1'), 8000).length).toBe(8000);
});

test('encodeWav writes a 16-bit mono PCM file', () => {
  const wav = encodeWav(new Float32Array([0, 1, -1, 2, 0.5]), 22050);
  const v = new DataView(wav.buffer);
  const text = (at: number, n: number) => String.fromCharCode(...wav.slice(at, at + n));
  expect(wav.length).toBe(44 + 10);
  expect(text(0, 4)).toBe('RIFF');
  expect(v.getUint32(4, true)).toBe(36 + 10);
  expect(text(8, 8)).toBe('WAVEfmt ');
  expect(v.getUint32(16, true)).toBe(16);
  expect(v.getUint16(20, true)).toBe(1);
  expect(v.getUint16(22, true)).toBe(1);
  expect(v.getUint32(24, true)).toBe(22050);
  expect(v.getUint32(28, true)).toBe(44100);
  expect(v.getUint16(32, true)).toBe(2);
  expect(v.getUint16(34, true)).toBe(16);
  expect(text(36, 4)).toBe('data');
  expect(v.getUint32(40, true)).toBe(10);
  expect([0, 1, 2, 3, 4].map(i => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767, 16384]);
});
