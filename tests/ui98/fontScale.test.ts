import { afterEach, expect, test } from 'vitest';
import { needsSmoothFont, watchFontScale } from '../../src/ui98/fontScale';

const setRatio = (dpr: number) => Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
const smoothStyle = () => document.getElementById('w98-smooth-font');

afterEach(() => { smoothStyle()?.remove(); setRatio(1); });

test('only fractional display scales need the smooth font', () => {
  expect(needsSmoothFont(1)).toBe(false);
  expect(needsSmoothFont(2)).toBe(false);
  expect(needsSmoothFont(1.25)).toBe(true);
  expect(needsSmoothFont(1.5)).toBe(true);
  expect(needsSmoothFont(1.75)).toBe(true);
});

test('at 150 % the pixel font is pointed at Tahoma, once', () => {
  setRatio(1.5);
  watchFontScale(window);
  watchFontScale(window);
  expect(document.querySelectorAll('#w98-smooth-font')).toHaveLength(1);
  expect(smoothStyle()!.textContent).toContain('Tahoma');
});

test('at 100 % the pixel font stays', () => {
  setRatio(1);
  watchFontScale(window);
  expect(smoothStyle()).toBeNull();
});
