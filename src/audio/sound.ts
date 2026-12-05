// A sound text is a recipe ("laser:slide=-24", recipe.ts) or music ("notes:T140 CEG", notes.ts). These two helpers take either,
// so the SoundFX control, the AI checks and the sound designer need not tell them apart.
import { isNotes, parseNotes, renderSong } from './notes';
import { parseRecipe } from './recipe';
import { renderSpec, SAMPLE_RATE } from './synth';

export interface SoundCheck { ok: boolean; errors: string[]; warnings: string[] }

/** Whether a sound text can be played, and what is wrong or was changed. */
export function checkSound(text: string): SoundCheck {
  if (isNotes(text)) { const r = parseNotes(text); return { ok: !!r.song, errors: r.errors, warnings: r.warnings }; }
  const r = parseRecipe(text);
  return { ok: !!r.spec, errors: r.errors, warnings: r.warnings };
}

/** The samples of a sound text, or the first problem when it cannot be played. */
export function renderSound(text: string, rate = SAMPLE_RATE): { samples: Float32Array | null; error: string } {
  if (isNotes(text)) {
    const r = parseNotes(text);
    return r.song ? { samples: renderSong(r.song, rate), error: '' } : { samples: null, error: r.errors[0] };
  }
  const r = parseRecipe(text);
  return r.spec ? { samples: renderSpec(r.spec, rate), error: '' } : { samples: null, error: r.errors[0] };
}
