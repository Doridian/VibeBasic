import { expect, test } from 'vitest';
import { closest, parseRecipe, PRESET_NAMES, RecipeError, recipeSpec } from '../../src/audio/recipe';

test('a preset alone is a recipe; tweaks change it', () => {
  const coin = recipeSpec('coin');
  expect(coin.wave).toBe('square');
  const high = recipeSpec('coin:pitch=2');
  expect(high.freq).toBeCloseTo(coin.freq * 2);
  const laser = recipeSpec('laser: length=0.4 , slide=-12; wave=sine');
  expect(laser).toMatchObject({ length: 0.4, slide: -12, wave: 'sine' });
});

test('names and preset are case-insensitive, and common other spellings are understood', () => {
  expect(recipeSpec('LASER:Pitch=1.5,LEN=0.3').length).toBe(0.3);
  expect(recipeSpec('tone:frequency=220,waveform=sawtooth,vol=0.5')).toMatchObject({ freq: 220, wave: 'saw', volume: 0.5 });
  expect(recipeSpec('tone:vibrato_rate=8').vibratoRate).toBe(8);
});

test('numbers may carry units', () => {
  expect(recipeSpec('tone:length=300ms').length).toBeCloseTo(0.3);
  expect(recipeSpec('tone:length=0.5s').length).toBe(0.5);
  expect(recipeSpec('tone:freq=2kHz').freq).toBe(2000);
  expect(recipeSpec('tone:pitch=2x').freq).toBe(880);
});

test('an unknown preset or setting names the closest valid one', () => {
  const r = parseRecipe('lazer');
  expect(r.spec).toBeNull();
  expect(r.errors[0]).toMatch(/Unknown sound preset "lazer".*Did you mean "laser"/);
  expect(parseRecipe('coin:pich=2').errors[0]).toMatch(/Did you mean "pitch"/);
  expect(parseRecipe('tone:wave=sqare').errors[0]).toMatch(/Did you mean "square"/);
  expect(parseRecipe('rocketengine').errors[0]).toMatch(/Presets: coin, /);
});

test('bad numbers and missing values explain the fix', () => {
  expect(parseRecipe('coin:pitch=high').errors[0]).toMatch(/pitch needs a number.*such as pitch=/);
  expect(parseRecipe('coin:pitch').errors[0]).toMatch(/needs a value/);
  expect(parseRecipe('coin:length=3 bananas').errors[0]).toMatch(/length needs a number/);
  expect(parseRecipe('').errors[0]).toMatch(/empty/);
  expect(parseRecipe('freq=440').errors[0]).toMatch(/starts with a preset/);
});

test('out-of-range numbers are clamped with a warning', () => {
  const r = parseRecipe('coin:volume=5,repeat=2.6');
  expect(r.spec).toMatchObject({ volume: 1, repeat: 3 });
  expect(r.warnings[0]).toMatch(/volume=5 is outside 0 to 1; 1 was used/);
  const long = parseRecipe('tone:length=3,repeat=16');
  expect(long.spec!.repeat).toBe(2);
  expect(long.warnings.at(-1)).toMatch(/longer than 6 seconds/);
});

test('steps are semitones separated by /', () => {
  expect(recipeSpec('win:steps=0/3/7').steps).toEqual([0, 3, 7]);
  expect(recipeSpec('win:steps=0 5 9').steps).toEqual([0, 5, 9]);
  expect(parseRecipe('win:steps=a/b').errors[0]).toMatch(/steps=0\/4\/7\/12/);
});

test('the noise seed follows the recipe text unless given, and spacing does not change it', () => {
  expect(recipeSpec('explosion').seed).toBe(recipeSpec('Explosion').seed);
  expect(recipeSpec('explosion:length=0.5').seed).toBe(recipeSpec('explosion: length = 0.5').seed);
  expect(recipeSpec('explosion').seed).not.toBe(recipeSpec('explosion:length=0.5').seed);
  expect(recipeSpec('explosion:seed=42').seed).toBe(42);
});

test('recipeSpec throws a RecipeError with the first problem', () => {
  expect(() => recipeSpec('nope')).toThrow(RecipeError);
});

test('closest only suggests near names', () => {
  expect(closest('expolsion', PRESET_NAMES)).toBe('explosion');
  expect(closest('pow', PRESET_NAMES)).toBe('powerup');
  expect(closest('zzzzzz', PRESET_NAMES)).toBeNull();
});
