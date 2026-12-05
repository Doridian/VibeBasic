// SoundFX (VBSOUND.OCX, VibeBasic's own sound generator) at run time. A sound is a name from the Sounds list ("coin|coin", one
// per line, plus what Define adds) or a recipe written in place ("laser:pitch=1.4"); audio/synth.ts renders it once and it is
// cached. The session's AudioOut plays it (silent but timed without a sound device). At most MaxVoices play at once: the oldest
// stops first. Done(Name) is raised when a sound finishes by itself, not when it is stopped. Music is a sound text that starts
// with "notes:" (audio/notes.ts); PlayNotes plays one under the name "music".
import { isNotes } from '../../audio/notes';
import { closest, PRESET_NAMES } from '../../audio/recipe';
import type { AudioOut, Voice } from '../../audio/output';
import { renderSound } from '../../audio/sound';
import { encodeWav } from '../../audio/wav';
import { VBRuntimeError } from '../../lang/errors';
import { Empty, Missing, VBRef, toBool, toNumber, toStr, type VBValue } from '../../lang/values';
import type { RichControl, RichHost } from './richControl';

export interface SoundHost extends RichHost {
  audio(): AudioOut;
  saveBytes(path: string, bytes: Uint8Array): Promise<void>;
}

/** Rendered sounds by recipe, shared by every SoundFX of the run (a few MB at most: a song of a minute is 10 MB). */
const CACHE_MAX = 64;
const cache = new Map<string, Float32Array>();

/** The samples of a recipe; a VB error 5 that names the problem when it is wrong. */
export function samplesOf(recipe: string): Float32Array {
  const key = recipe.trim().toLowerCase().replace(/\s+/g, '');
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }   // most recently used last
  const { samples: s, error } = renderSound(recipe);
  if (!s) throw new VBRuntimeError(5, `Invalid procedure call or argument: ${error}`);
  cache.set(key, s);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return s;
}

/** The named sounds of a Sounds list: "name|recipe" lines (blank lines and lines without a name are skipped). */
export function soundsOf(lines: unknown): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of Array.isArray(lines) ? lines : []) {
    if (typeof line !== 'string') continue;
    const i = line.indexOf('|');
    const name = (i < 0 ? '' : line.slice(0, i)).trim();
    const recipe = (i < 0 ? line : line.slice(i + 1)).trim();
    if (name && recipe) m.set(name.toLowerCase(), recipe);
  }
  return m;
}

const given = (v: VBValue | undefined): v is VBValue => v !== undefined && v !== Missing;

interface Playing { key: string; name: string; voice: Voice; level: number }

export class SoundControl implements RichControl {
  private named: Map<string, string>;
  private playing: Playing[] = [];

  constructor(private h: SoundHost) {
    this.named = soundsOf(h.props.Sounds);
  }

  /** The recipe of a sound name or a recipe; error 5 when it is neither. */
  private recipeOf(sound: string): string {
    const s = sound.trim();
    const named = this.named.get(s.toLowerCase());
    if (named) return named;
    if (s.includes(':') || PRESET_NAMES.includes(s.toLowerCase())) return s;
    const names = [...this.named.keys()];
    const near = closest(s.toLowerCase(), [...names, ...PRESET_NAMES]);
    throw new VBRuntimeError(5, `Invalid procedure call or argument: no sound named "${s}" in ${this.h.name}.Sounds, and it is not a preset`
      + (near ? `. Did you mean "${near}"?` : ` (presets: ${PRESET_NAMES.join(', ')}).`));
  }

  /** The control's own level: Volume (0 to 100) and Mute. */
  private master(volume = this.h.props.Volume, mute = this.h.props.Mute): number {
    return mute === true ? 0 : Math.max(0, Math.min(100, Number(volume ?? 100))) / 100;
  }

  /** Starts a sound; `as` is the name Stop, IsPlaying and Done use (PlayNotes: "music"), otherwise the sound itself. */
  private start(sound: VBValue, volume: VBValue | undefined, pan: VBValue | undefined, loop: boolean, as?: string): VBValue {
    const text = toStr(sound);
    const samples = samplesOf(as === undefined ? this.recipeOf(text) : text);
    const name = as ?? text;
    const level = given(volume) ? Math.max(0, Math.min(100, toNumber(volume))) / 100 : 1;
    const max = Math.max(1, Math.min(32, Number(this.h.props.MaxVoices) || 8));
    while (this.playing.length >= max) this.playing.shift()!.voice.stop();
    const entry: Playing = { key: name.trim().toLowerCase(), name, level, voice: null! };
    entry.voice = this.h.audio().play(samples, { volume: level * this.master(), pan: given(pan) ? toNumber(pan) : 0, loop }, () => {
      this.playing = this.playing.filter(p => p !== entry);
      void this.h.raise('Done', [new VBRef(name)]);
    });
    this.playing.push(entry);
    return Empty;
  }

  private stop(sound: VBValue | undefined): void {
    const key = given(sound) && toStr(sound).trim() ? toStr(sound).trim().toLowerCase() : null;
    for (const p of this.playing) if (key === null || p.key === key) p.voice.stop();
    this.playing = this.playing.filter(p => key !== null && p.key !== key);
  }

  call(name: string, args: VBValue[]): VBValue | Promise<VBValue> | undefined {
    switch (name.toLowerCase()) {
      case 'play':
      case 'playloop':
        if (!given(args[0])) throw new VBRuntimeError(449);
        return this.start(args[0], args[1], name.toLowerCase() === 'play' ? args[2] : undefined, name.toLowerCase() === 'playloop');
      case 'playnotes': {
        if (!given(args[0])) throw new VBRuntimeError(449);
        const notes = toStr(args[0]);
        this.stop('music');   // one song at a time
        return this.start(isNotes(notes) ? notes : `notes:${notes}`, args[1], undefined, given(args[2]) && toBool(args[2]), 'music');
      }
      case 'stop':
        this.stop(args[0]);
        return Empty;
      case 'isplaying': {
        const key = given(args[0]) ? toStr(args[0]).trim().toLowerCase() : null;
        return this.playing.some(p => key === null || p.key === key);
      }
      case 'define': {
        if (!given(args[0]) || !given(args[1])) throw new VBRuntimeError(449);
        const n = toStr(args[0]).trim();
        if (!n || n.includes('|') || n.includes(':')) throw new VBRuntimeError(5, `Invalid procedure call or argument: "${n}" cannot be a sound name (no | or :).`);
        const recipe = toStr(args[1]).trim();
        samplesOf(recipe);   // checked now, not at the first Play
        this.named.set(n.toLowerCase(), recipe);
        return Empty;
      }
      case 'savewav': {
        if (!given(args[0]) || !given(args[1])) throw new VBRuntimeError(449);
        const bytes = encodeWav(samplesOf(this.recipeOf(toStr(args[0]))));
        return this.h.saveBytes(toStr(args[1]), bytes).then(() => Empty);
      }
      default: return undefined;
    }
  }

  set(name: string, value: VBValue): boolean {
    // Volume and Mute apply to the sounds already playing too; the ControlObject stores the property itself
    if (name === 'Volume' || name === 'Mute') {
      const m = name === 'Volume' ? this.master(toNumber(value), this.h.props.Mute) : this.master(this.h.props.Volume, toBool(value));
      for (const p of this.playing) p.voice.setVolume(p.level * m);
    }
    return false;
  }

  dispose(): void {
    for (const p of this.playing) p.voice.stop();
    this.playing = [];
  }
}
