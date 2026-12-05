import { expect, test } from 'vitest';
import { mutateSpec, parseRecipe, presetSpec, PRESET_NAMES, randomRecipe, recipePreset, recipeSpec, specRecipe } from '../../src/audio/recipe';
import { seededRandom } from '../../src/audio/synth';

test('a preset with no tweaks writes as its bare name, and every preset round-trips', () => {
  for (const p of PRESET_NAMES) {
    expect(specRecipe(p, presetSpec(p))).toBe(p);
    expect({ ...recipeSpec(p), seed: 0 }).toEqual({ ...presetSpec(p), seed: 0 });   // the default seed is the hash of the text
  }
  expect(presetSpec('nonsense')).toEqual(presetSpec('tone'));
});

test('specRecipe writes only what differs, frequency as pitch, and keeps a seed', () => {
  const s = { ...presetSpec('jump'), freq: presetSpec('jump').freq * 1.5, length: 0.4, wave: 'sine' as const };
  const text = specRecipe('jump', s, 7);
  expect(text).toBe('jump:pitch=1.5,wave=sine,length=0.4,seed=7');
  const back = recipeSpec(text);
  expect(back.freq).toBeCloseTo(s.freq, 3);
  expect([back.length, back.wave, back.seed]).toEqual([0.4, 'sine', 7]);
  // far outside the pitch range: written as freq
  expect(specRecipe('tone', { ...presetSpec('tone'), freq: 5000 })).toMatch(/freq=5000/);
});

test('recipePreset names the starting preset, or nothing', () => {
  expect(recipePreset('Laser:slide=-24')).toBe('laser');
  expect(recipePreset('coin')).toBe('coin');
  expect(recipePreset('lazer')).toBe('');
  expect(recipePreset('')).toBe('');
});

test('mutateSpec stays in range and is deterministic with a seeded random', () => {
  const base = presetSpec('laser');
  for (let i = 0; i < 50; i++) {
    const m = mutateSpec(base, seededRandom(i), 1);
    expect(parseRecipe(specRecipe('laser', m)).errors).toEqual([]);
    expect(m.freq).toBeGreaterThanOrEqual(20);
    expect(m.freq).toBeLessThanOrEqual(8000);
  }
  expect(mutateSpec(base, seededRandom(3))).toEqual(mutateSpec(base, seededRandom(3)));
  expect(base).toEqual(presetSpec('laser'));   // not changed in place
});

test('randomRecipe always makes a valid recipe', () => {
  const rnd = seededRandom(42);
  for (let i = 0; i < 100; i++) {
    const r = parseRecipe(randomRecipe(rnd));
    expect(r.errors).toEqual([]);
    expect(r.spec).not.toBeNull();
  }
});

test('common words name presets: game over is lose, score is coin, plurals and spacing do not matter', async () => {
  const { presetOf, PRESET_ALIASES, PRESETS, parseRecipe: parse, recipePreset: rp } = await import('../../src/audio/recipe');
  expect(['gameover', 'Game Over', 'game_over', 'score', 'Coins', 'explode', 'fire', 'victory', 'damage', 'levelup', 'warning', 'laser', 'nothing'].map(presetOf))
    .toEqual(['lose', 'lose', 'lose', 'coin', 'coin', 'explosion', 'shoot', 'win', 'hurt', 'powerup', 'alarm', 'laser', '']);
  for (const [w, p] of Object.entries(PRESET_ALIASES)) { expect(PRESETS[p], w).toBeDefined(); expect(PRESETS[w], `${w} is a preset and an alias`).toBeUndefined(); }
  expect(parse('gameover:pitch=0.8').errors).toEqual([]);
  expect(rp('Explode:length=1')).toBe('explosion');
  expect(parse('expode').errors[0]).toMatch(/Did you mean "explosion"/);
});
