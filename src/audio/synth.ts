// The sound-effect synthesizer: turns a SoundSpec (recipe.ts) into mono samples. Pure and deterministic (no Web Audio), so
// the same recipe always gives the same samples and tests can check them; the run session plays the result through its
// AudioContext and SaveWav writes it with wav.ts.
import { parseRecipe, RecipeError, type SoundSpec } from './recipe';

export const SAMPLE_RATE = 44100;

/** Full-scale waves are loud; this leaves room for filters and several sounds at once. */
const MASTER = 0.6;
/** Every pass fades in and out over at least this long, so there is never a click. */
const MIN_FADE = 0.002;
/** Noise changes value this many times per period of its frequency. */
const NOISE_STEPS = 16;

/** A small seeded random generator (mulberry32): numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The volume envelope at `t` seconds into a pass of `len` seconds: attack, decay to the sustain level, hold, release. */
export function envelope(s: SoundSpec, t: number, len: number): number {
  let attack = Math.max(s.attack, MIN_FADE), decay = s.decay, release = Math.max(s.release, MIN_FADE);
  const sum = attack + decay + release;
  if (sum > len) { const k = len / sum; attack *= k; decay *= k; release *= k; }
  if (t < attack) return t / attack;
  if (t < attack + decay) return 1 - (1 - s.sustain) * ((t - attack) / decay);
  const level = s.sustain;
  const relStart = len - release;
  if (t < relStart) return level;
  return Math.max(0, level * (1 - (t - relStart) / release));
}

/** The pitch offset in semitones at the fraction `u` (0 to 1) of a pass, `t` seconds in. */
function semitones(s: SoundSpec, u: number, t: number): number {
  let st = s.slide * u;
  if (s.steps.length) st += s.steps[Math.min(s.steps.length - 1, Math.floor(u * s.steps.length))];
  else if (s.arp && u >= s.arpAt) st += s.arp;
  if (s.vibrato) st += s.vibrato * Math.sin(2 * Math.PI * s.vibratoRate * t);
  return st;
}

/** The samples of a sound, at SAMPLE_RATE (or `rate`), between -1 and 1. */
export function renderSpec(s: SoundSpec, rate = SAMPLE_RATE): Float32Array {
  const passN = Math.max(1, Math.round(s.length * rate));
  const out = new Float32Array(passN * s.repeat);
  const random = seededRandom(s.seed);
  const noise = new Float32Array(NOISE_STEPS);
  const refill = () => { for (let i = 0; i < NOISE_STEPS; i++) noise[i] = random() * 2 - 1; };
  refill();
  const lpOn = s.lowpass < 20000, hpOn = s.highpass > 20;
  const lpA = 1 - Math.exp(-2 * Math.PI * Math.min(s.lowpass, rate / 2) / rate);
  const hpA = 1 - Math.exp(-2 * Math.PI * Math.min(s.highpass, rate / 2) / rate);
  const levels = s.crush > 0 ? Math.max(2, Math.round(2 ** (16 - 14 * s.crush))) : 0;
  const hold = s.crush > 0 ? 1 + Math.floor(s.crush * 8) : 1;
  let phase = 0, lp = 0, hpLow = 0, held = 0;
  for (let i = 0; i < out.length; i++) {
    const k = i % passN;
    const t = k / rate;
    const f = Math.max(20, Math.min(rate / 2, s.freq * 2 ** (semitones(s, k / passN, t) / 12)));
    phase += f / rate;
    if (phase >= 1) { phase -= Math.floor(phase); if (s.wave === 'noise') refill(); }
    let x: number;
    switch (s.wave) {
      case 'square': x = phase < s.duty ? 1 : -1; break;
      case 'saw': x = 2 * phase - 1; break;
      case 'triangle': x = 1 - 4 * Math.abs(phase - 0.5); break;
      case 'sine': x = Math.sin(2 * Math.PI * phase); break;
      default: x = noise[Math.min(NOISE_STEPS - 1, Math.floor(phase * NOISE_STEPS))];
    }
    if (lpOn) { lp += lpA * (x - lp); x = lp; }
    if (hpOn) { hpLow += hpA * (x - hpLow); x -= hpLow; }
    if (levels) {
      if (i % hold === 0) held = Math.round(x * levels / 2) / (levels / 2);
      x = held;
    }
    const y = x * envelope(s, t, s.length) * s.volume * MASTER;
    out[i] = y > 1 ? 1 : y < -1 ? -1 : y;
  }
  return out;
}

/** The samples of a recipe; throws a RecipeError naming the first problem. */
export function renderRecipe(text: string, rate = SAMPLE_RATE): Float32Array {
  const r = parseRecipe(text);
  if (!r.spec) throw new RecipeError(r.errors[0]);
  return renderSpec(r.spec, rate);
}
