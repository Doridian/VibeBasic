// A sound text is a recipe ("laser:slide=-24", recipe.ts; the win and lose presets are tunes) or music ("notes:T140 CEG", notes.ts). These two helpers take either,
// so the SoundFX control, the AI checks and the sound designer need not tell them apart.
import { isNotes, isSong, parseNotes, renderSong, renderTune, SONGS, songNotes } from './notes';
import { parseRecipe, PRESETS, presetSpec, recipePreset } from './recipe';
import { renderSpec, SAMPLE_RATE } from './synth';

export interface SoundCheck { ok: boolean; errors: string[]; warnings: string[] }

/** Whether a sound text is music: notes ("notes:...") or a ready-made song ("song:arcade"). */
export const isMusic = (text: string): boolean => isNotes(text) || isSong(text);

/** The sound text PlayNotes plays: a song as "song:name" (also a bare song name), anything else as "notes:...". */
export function playNotesText(arg: string): string {
  const t = String(arg ?? '').trim();
  if (isMusic(t)) return t;
  return SONGS[t.toLowerCase().replace(/[\s_-]+/g, '')] ? `song:${t}` : `notes:${t}`;
}

/** Whether a sound text can be played, and what is wrong or was changed. */
export function checkSound(text: string): SoundCheck {
  if (isSong(text)) { const s = songNotes(text); return { ok: !!s.notes, errors: s.notes ? [] : [s.error], warnings: [] }; }
  if (isNotes(text)) { const r = parseNotes(text); return { ok: !!r.song, errors: r.errors, warnings: r.warnings }; }
  const r = parseRecipe(text);
  return { ok: !!r.spec, errors: r.errors, warnings: r.warnings };
}

/** The samples of a sound text, or the first problem when it cannot be played. */
export function renderSound(text: string, rate = SAMPLE_RATE): { samples: Float32Array | null; error: string } {
  if (isSong(text)) {
    const s = songNotes(text);
    return s.notes ? renderSound(`notes:${s.notes}`, rate) : { samples: null, error: s.error };
  }
  if (isNotes(text)) {
    const r = parseNotes(text);
    return r.song ? { samples: renderSong(r.song, rate), error: '' } : { samples: null, error: r.errors[0] };
  }
  const r = parseRecipe(text);
  if (!r.spec) return { samples: null, error: r.errors[0] };
  const preset = recipePreset(text), tune = preset ? PRESETS[preset].notes : undefined;   // win and lose are tunes
  return { samples: tune ? renderTune(tune, r.spec, presetSpec(preset), rate) : renderSpec(r.spec, rate), error: '' };
}
