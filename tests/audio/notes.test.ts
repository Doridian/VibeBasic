import { expect, test } from 'vitest';
import { isNotes, MAX_SONG_SECONDS, parseNotes, renderNotes } from '../../src/audio/notes';
import { checkSound, renderSound } from '../../src/audio/sound';
import { SAMPLE_RATE } from '../../src/audio/synth';

const song = (text: string) => { const r = parseNotes(text); expect(r.errors).toEqual([]); return r.song!; };

test('notes: pitch from octave and accidentals, A4 is 440 Hz', () => {
  const s = song('O4 A C C# D- > C < B N58');
  expect(s.notes.map(n => Math.round(n.freq * 10) / 10)).toEqual([440, 261.6, 277.2, 277.2, 523.3, 493.9, 440]);
});

test('lengths: tempo, L, a length per note, dots, rests and articulation', () => {
  const s = song('T120 L4 C C8 C. R2 ML C1 MS C');
  expect(s.notes.map(n => n.start)).toEqual([0, 0.5, 0.75, 2.5, 4.5]);
  expect(s.notes.map(n => n.length)).toEqual([0.5 * 7 / 8, 0.25 * 7 / 8, 0.75 * 7 / 8, 2, 0.5 * 3 / 4]);
  expect(s.length).toBe(5);
  expect(song('T60 C..').length).toBe(1.75);
});

test('volume, wave, bar lines, case and the notes: prefix', () => {
  const s = song('notes: v40 wsine c | Wnoise V100 d');
  expect(s.notes.map(n => [n.volume, n.wave])).toEqual([[40, 'sine'], [100, 'noise']]);
  expect(isNotes(' Notes : C')).toBe(true);
  expect(isNotes('coin')).toBe(false);
});

test('wrong letters are errors that say what is allowed; numbers out of range are clamped', () => {
  expect(parseNotes('C H D').errors[0]).toMatch(/^Unknown note command "H" at position 3\. Use notes A to G/);
  expect(parseNotes('Wsin C').errors[0]).toBe('Unknown wave "sin" after W. Did you mean "sine"? Waves: square, saw, triangle, sine, noise.');
  expect(parseNotes('T C').errors[0]).toBe('"T" needs a number, such as T120.');
  expect(parseNotes('MX C').errors[0]).toMatch(/MS \(staccato\)/);
  expect(parseNotes('T120 O4').errors[0]).toMatch(/There are no notes/);
  const r = parseNotes('T400 O9 V150 C');
  expect(r.song).not.toBeNull();
  expect(r.warnings).toEqual(['T400 is outside 32 to 255; T255 was used.', 'O9 is outside 0 to 7; O7 was used.', 'V150 is outside 0 to 100; V100 was used.']);
});

test('a song is cut at the longest length, with a warning', () => {
  const r = parseNotes('T60 L1 ' + 'C'.repeat(20));
  expect(r.song!.length).toBe(MAX_SONG_SECONDS);
  expect(r.warnings[0]).toMatch(/longer than 60 seconds/);
});

test('rendering: as long as the song, within -1 to 1, deterministic', () => {
  const a = renderNotes('T120 L8 CEG>C', 8000);
  expect(a.length).toBe(Math.ceil((1 + 0.05) * 8000));
  expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(1);
  expect(Math.max(...a.map(Math.abs))).toBeGreaterThan(0.1);
  expect(renderNotes('T120 L8 CEG>C', 8000)).toEqual(a);
  expect(() => renderNotes('X')).toThrow(/Unknown note command/);
});

test('checkSound and renderSound take a recipe or music', () => {
  expect(checkSound('coin').ok).toBe(true);
  expect(checkSound('notes:CDE').ok).toBe(true);
  expect(checkSound('notes:CHE').errors[0]).toMatch(/"H"/);
  expect(checkSound('lazer').errors[0]).toMatch(/Did you mean "laser"/);
  expect(renderSound('notes:T120 C', SAMPLE_RATE).samples!.length).toBe(Math.ceil(0.55 * SAMPLE_RATE));
  expect(renderSound('notes:', SAMPLE_RATE)).toEqual({ samples: null, error: expect.stringMatching(/no notes/) });
});

test('win and lose are tunes; pitch transposes them, length stretches them, repeat plays them again', async () => {
  const { PRESETS, presetSpec } = await import('../../src/audio/recipe');
  for (const p of ['win', 'lose']) {
    const r = parseNotes(PRESETS[p].notes!);
    expect(r.errors, p).toEqual([]);
    expect(r.song!.length, p).toBeCloseTo(presetSpec(p).length, 9);   // the preset's length is the tune's
  }
  const rate = 8000;
  const win = renderSound('win', rate).samples!;
  expect(win.length).toBe(Math.ceil((1.2 + 0.05) * rate));
  expect(renderSound('win:length=2.4', rate).samples!.length).toBe(Math.ceil((2.4 + 0.05) * rate));
  expect(renderSound('lose:repeat=2', rate).samples!.length).toBe(Math.round(1.75 * rate) + Math.ceil((1.75 + 0.05) * rate));
  expect(renderSound('win:pitch=2', rate).samples).not.toEqual(win);
  const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  expect(peak(renderSound('win:volume=0.4', rate).samples!)).toBeLessThan(peak(win));
  // the first note of win is C5: count the zero crossings of its first 0.08 s (square wave, 523 Hz: about 84)
  const head = win.slice(0, Math.round(0.08 * rate));
  let crossings = 0;
  for (let i = 1; i < head.length; i++) if ((head[i - 1] < 0) !== (head[i] < 0)) crossings++;
  expect(Math.abs(crossings - 2 * 523 * 0.08)).toBeLessThan(12);
});
