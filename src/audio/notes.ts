// Music for the SoundFX control: a small note language in the style of QBasic's PLAY, written after "notes:" wherever a recipe
// goes (`Sfx1.PlayLoop "notes:T140 L8 CEG>C"`) or given to PlayNotes. parseNotes turns it into timed notes and renderNotes into
// samples, each note rendered by synth.ts. Like recipes, the parser is strict about letters (an unknown command is an error
// that says what is allowed) and forgiving about numbers (out of range is clamped with a warning), as small models write it.
//
//   T n  tempo, quarter notes a minute (32 to 255, start 120)     O n  octave (0 to 7, start 4); < and > go down and up one
//   L n  note length: 1 whole, 2 half, 4 quarter ... 64 (start 4) V n  volume (0 to 100, start 80)
//   A-G  a note, then # or + (sharp) or - (flat), a length, dots  R n or P n  a rest, with a length and dots
//   N n  note number 1 to 84 (N0 is a rest)                       W name  wave: square, saw, triangle, sine, noise
//   MS MN ML  staccato, normal, legato                            spaces and | (bar lines) are ignored
import { closest, presetSpec, WAVES, type SoundSpec, type Wave } from './recipe';
import { renderSpec, SAMPLE_RATE } from './synth';

/** The longest song: anything after it is cut with a warning. */
export const MAX_SONG_SECONDS = 60;

export interface Note { start: number; length: number; freq: number; wave: Wave; volume: number }
export interface Song { notes: Note[]; length: number }
export interface ParsedNotes { song: Song | null; errors: string[]; warnings: string[] }

const PREFIX = /^\s*notes\s*:/i;
/** Whether a sound text is music ("notes:..."), not a recipe. */
export const isNotes = (text: string): boolean => PREFIX.test(String(text ?? ''));

/**
 * Ready-made music, so a model that cannot write a melody need not: `PlayNotes "song:arcade", 40, True`, or "song:calm" in Sounds
 * or Play. The loops end on a full bar, so they loop without a stumble.
 */
export const SONGS: Readonly<Record<string, { about: string; notes: string }>> = {
  arcade: { about: 'cheerful, bouncy game music (loop)', notes: 'T150 L8 V60 O4 CEGECEGO5C | O3AO4CECO3AO4CEC | O3FAO4CO3A GBO4DO3B | O4CEGO5C4.R4' },
  calm: { about: 'slow, peaceful (menus, puzzles; loop)', notes: 'T90 L4 V60 Wsine O4 EGAG | EDC2 | DEGE | D2.R4' },
  chase: { about: 'fast and tense (danger, a timer running out; loop)', notes: 'T170 L16 V50 O3 EEO4EO3E EEO4EO3E GGO4GO3G F#F#O4F#O3F# | EEO4EO3E EEO4EO3E AAO4AO3A GGO4GO3G' },
  spooky: { about: 'slow and eerie (night, a haunted house; loop)', notes: 'T70 L4 V60 Wtriangle O3 AO4CED# | DCO3BG# | A2E2 | A1' },
  victory: { about: 'a short fanfare when the game is won (not a loop)', notes: 'T140 L8 V70 O4 GGGO5C2 O4AB O5C2.' },
};
export const SONG_NAMES: readonly string[] = Object.keys(SONGS);

const SONG = /^\s*song\s*:\s*(.*)$/i;
/** Whether a sound text is a ready-made song ("song:arcade"). */
export const isSong = (text: string): boolean => SONG.test(String(text ?? ''));

/** The notes of "song:name" (or a bare song name), or an error that names the songs. */
export function songNotes(text: string): { notes: string | null; error: string } {
  const m = SONG.exec(String(text ?? ''));
  const name = (m ? m[1] : String(text ?? '')).trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (SONGS[name]) return { notes: SONGS[name].notes, error: '' };
  const near = closest(name, SONG_NAMES);
  return { notes: null, error: `Unknown song "${name}".${near ? ` Did you mean "${near}"?` : ''} Songs: ${SONG_NAMES.join(', ')}.` };
}

const OFFSET: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const COMMANDS = 'notes A to G, R (rest), T (tempo), O (octave), < >, L (length), V (volume), W (wave), N (note number), MS/MN/ML';

/** Parses a note text, with or without its "notes:" prefix. */
export function parseNotes(text: string): ParsedNotes {
  const src = String(text ?? '').replace(PREFIX, '');
  const errors: string[] = [], warnings: string[] = [];
  let tempo = 120, octave = 4, len = 4, volume = 80, wave: Wave = 'square', art = 7 / 8;
  let t = 0, i = 0, cut = false;
  const notes: Note[] = [];

  const number = (): number | null => {
    const m = /^\d+/.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const ranged = (cmd: string, v: number, min: number, max: number): number => {
    if (v >= min && v <= max) return v;
    const c = Math.max(min, Math.min(max, v));
    warnings.push(`${cmd}${v} is outside ${min} to ${max}; ${cmd}${c} was used.`);
    return c;
  };
  const needed = (cmd: string, example: string, min: number, max: number): number | null => {
    const v = number();
    if (v === null) { errors.push(`"${cmd}" needs a number, such as ${example}.`); return null; }
    return ranged(cmd, v, min, max);
  };
  /** The seconds of a note or rest: its length number (or L) and dots. */
  const duration = (): number => {
    const n = number();
    const l = n === null ? len : ranged('length ', n, 1, 64);
    let d = (4 / l) * (60 / tempo), add = d / 2;
    while (src[i] === '.') { d += add; add /= 2; i++; }
    return d;
  };
  const add = (semis: number | null, d: number) => {
    if (cut) return;
    if (t + d > MAX_SONG_SECONDS + 1e-9) {
      cut = true;
      warnings.push(`The song is longer than ${MAX_SONG_SECONDS} seconds; the rest was cut.`);
      return;
    }
    if (semis !== null) {
      const s = Math.max(0, Math.min(95, semis));
      notes.push({ start: t, length: d * art, freq: 440 * 2 ** ((s - 57) / 12), wave, volume });
    }
    t += d;
  };

  while (i < src.length && errors.length < 3) {
    const at = i;
    const ch = src[i++].toUpperCase();
    if (/[\s|,;]/.test(ch)) continue;
    if (ch in OFFSET) {
      let semis = octave * 12 + OFFSET[ch];
      if (src[i] === '#' || src[i] === '+') { semis++; i++; } else if (src[i] === '-') { semis--; i++; }
      add(semis, duration());
    } else if (ch === 'R' || ch === 'P') add(null, duration());
    else if (ch === 'N') {
      const n = needed('N', 'N40', 0, 84);
      if (n !== null) add(n === 0 ? null : n - 1, duration());
    } else if (ch === 'T') { const v = needed('T', 'T120', 32, 255); if (v !== null) tempo = v; }
    else if (ch === 'O') { const v = needed('O', 'O4', 0, 7); if (v !== null) octave = v; }
    else if (ch === 'L') { const v = needed('L', 'L8', 1, 64); if (v !== null) len = v; }
    else if (ch === 'V') { const v = needed('V', 'V80', 0, 100); if (v !== null) volume = v; }
    else if (ch === '<') { if (octave > 0) octave--; else warnings.push('< below octave 0 was left out.'); }
    else if (ch === '>') { if (octave < 7) octave++; else warnings.push('> above octave 7 was left out.'); }
    else if (ch === 'W') {
      const m = /^[a-z]+/i.exec(src.slice(i));
      const w = m?.[0].toLowerCase() ?? '';
      i += w.length;
      if ((WAVES as readonly string[]).includes(w)) wave = w as Wave;
      else {
        const near = closest(w, WAVES);
        errors.push(w ? `Unknown wave "${w}" after W.${near ? ` Did you mean "${near}"?` : ''} Waves: ${WAVES.join(', ')}.` : `"W" needs a wave name, such as Wsine (${WAVES.join(', ')}).`);
      }
    } else if (ch === 'M') {
      const k = (src[i++] ?? '').toUpperCase();
      if (k === 'S') art = 3 / 4;
      else if (k === 'N') art = 7 / 8;
      else if (k === 'L') art = 1;
      else if (k !== 'B' && k !== 'F') errors.push(`Unknown "M${k}" at position ${at + 1}: use MS (staccato), MN (normal) or ML (legato).`);
    } else errors.push(`Unknown note command "${src[at]}" at position ${at + 1}. Use ${COMMANDS}.`);
  }
  if (!errors.length && !notes.length) errors.push('There are no notes: write notes A to G, such as "notes:T120 L8 CDEC".');
  return { song: errors.length ? null : { notes, length: t }, errors, warnings };
}

/** The samples of a song: each note an envelope-shaped tone of its wave, added together; `voice` sets the tone of every note
 *  (vibrato, duty, filters, crush). */
export function renderSong(song: Song, rate = SAMPLE_RATE, voice: Partial<SoundSpec> = {}): Float32Array {
  const tail = 0.05;
  const out = new Float32Array(Math.max(1, Math.ceil((song.length + tail) * rate)));
  const base = presetSpec('tone');
  song.notes.forEach((n, k) => {
    const spec = { ...base, ...voice, wave: n.wave, freq: n.freq, length: Math.max(0.02, n.length), slide: 0, steps: [], arp: 0, vibrato: voice.vibrato ?? 0,
      attack: 0.005, decay: Math.min(0.08, n.length / 4), sustain: 0.6, release: Math.min(0.06, n.length / 3), repeat: 1, volume: n.volume / 100, seed: k + 1 };
    const s = renderSpec(spec, rate);
    const at = Math.round(n.start * rate);
    for (let j = 0; j < s.length && at + j < out.length; j++) out[at + j] += s[j];
  });
  for (let j = 0; j < out.length; j++) out[j] = Math.max(-1, Math.min(1, out[j]));
  return out;
}

/**
 * The samples of a tune preset (win, lose) played as the recipe `spec` says: its frequency against the preset's transposes the
 * tune, its length stretches it, wave and volume replace the notes', repeat plays it again, and vibrato, duty, the filters and
 * crush shape every note.
 */
export function renderTune(tune: string, spec: SoundSpec, preset: SoundSpec, rate = SAMPLE_RATE): Float32Array {
  const song = parseNotes(tune).song;
  if (!song) throw new Error(`The tune "${tune}" is wrong.`);
  const ratio = spec.freq / preset.freq, scale = spec.length / song.length, level = preset.volume ? spec.volume / preset.volume : 1;
  const one = renderSong({
    length: song.length * scale,
    notes: song.notes.map(n => ({ start: n.start * scale, length: n.length * scale, freq: Math.max(20, Math.min(8000, n.freq * ratio)), wave: spec.wave, volume: Math.min(100, n.volume * level) })),
  }, rate, { duty: spec.duty, vibrato: spec.vibrato, vibratoRate: spec.vibratoRate, lowpass: spec.lowpass, highpass: spec.highpass, crush: spec.crush });
  if (spec.repeat <= 1) return one;
  const pass = Math.round(song.length * scale * rate), out = new Float32Array(pass * (spec.repeat - 1) + one.length);
  for (let k = 0; k < spec.repeat; k++) for (let j = 0; j < one.length; j++) out[k * pass + j] = Math.max(-1, Math.min(1, out[k * pass + j] + one[j]));
  return out;
}

/** The samples of a note text; throws an Error with the first problem when it is wrong. */
export function renderNotes(text: string, rate = SAMPLE_RATE): Float32Array {
  const r = parseNotes(text);
  if (!r.song) throw new Error(r.errors[0]);
  return renderSong(r.song, rate);
}
