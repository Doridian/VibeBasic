// The sound designer's "Describe with AI": a small request that turns a description ("a heavy door slamming") into a few sound
// recipes to listen to. Short enough for a local model with a 4k context: the system prompt is the recipe language only, and the
// answer is a little JSON array. A wrong recipe gets one repair round with the parser's messages (repairSoundRequest).
import { KEYS, parseRecipe, PRESETS } from '../audio/recipe';
import { stripThinking } from './clean';
import type { TextMessage } from './types';

export const SOUND_VARIANTS = 3;

const SYSTEM = [
  'You design short sound effects for a game. Each sound is a recipe: a preset, then optionally a colon and settings separated by commas.',
  `Presets: ${Object.entries(PRESETS).map(([n, p]) => `${n} (${p.about})`).join(', ')}.`,
  `Settings: ${KEYS.map(k => `${k.key} (${k.help}${k.field === 'wave' || k.field === 'steps' ? '' : `, ${k.min} to ${k.max}`})`).join(', ')}.`,
  'Examples: "coin", "laser:pitch=0.7,slide=-36", "explosion:length=1.4,lowpass=600", "tone:wave=sine,freq=660,length=0.15,arp=12".',
  'Start from the closest preset and change only what the description needs. pitch above 1 is higher and smaller, below 1 deeper and bigger.',
  'Answer with ONLY a JSON array, no prose: [{"name": "door", "recipe": "explosion:pitch=0.5,length=0.6,lowpass=900"}].',
  'name: one short lower-case word (letters and digits). Make each variant clearly different.',
].join('\n');

/** The request for `count` variants of the sound `description` (the name is a hint for the names). */
export function buildSoundRequest(description: string, count = SOUND_VARIANTS, name?: string): TextMessage[] {
  const hint = name?.trim() ? ` Name them ${name.trim()}1, ${name.trim()}2 ...` : '';
  return [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Make ${count} variants of this sound: ${description.trim()}.${hint}` }];
}

export interface SoundIdea { name: string; recipe: string; warnings: string[] }
export interface SoundReply { sounds: SoundIdea[]; problems: string[] }

/** The JSON of a reply: a ```json fence, else the outermost [ ] (or { } holding a "sounds" array). */
function jsonOf(reply: string): unknown {
  const text = stripThinking(reply);
  const fence = /```(?:json)?\s*\n([\s\S]*?)```/i.exec(text);
  if (fence) return JSON.parse(fence[1]);
  const a = text.indexOf('['), b = text.lastIndexOf(']');
  if (a >= 0 && b > a) return JSON.parse(text.slice(a, b + 1));
  const c = text.indexOf('{'), d = text.lastIndexOf('}');
  if (c >= 0 && d > c) return JSON.parse(text.slice(c, d + 1));
  throw new Error('no JSON');
}

const cleanName = (v: unknown, i: number): string => {
  const n = typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  return /^[a-z]/.test(n) ? n.slice(0, 24) : `sound${i + 1}`;
};

/** The sounds of a reply, each recipe checked by the parser; problems are what the repair round is told. */
export function parseSoundReply(reply: string): SoundReply {
  let json: unknown;
  try { json = jsonOf(reply); } catch {
    return { sounds: [], problems: ['The answer was not a JSON array. Answer with only [{"name": "...", "recipe": "..."}].'] };
  }
  const list = Array.isArray(json) ? json : (json && typeof json === 'object' && Array.isArray((json as { sounds?: unknown }).sounds)) ? (json as { sounds: unknown[] }).sounds : [json];
  const sounds: SoundIdea[] = [], problems: string[] = [];
  const used = new Set<string>();
  list.forEach((item, i) => {
    const o = (item && typeof item === 'object' ? item : { recipe: item }) as { name?: unknown; recipe?: unknown };
    const recipe = typeof o.recipe === 'string' ? o.recipe.trim() : '';
    if (!recipe) { problems.push(`Item ${i + 1} has no "recipe" string.`); return; }
    const r = parseRecipe(recipe);
    if (!r.spec) { problems.push(`"${recipe}": ${r.errors[0]}`); return; }
    let name = cleanName(o.name, i);
    for (let k = 2; used.has(name); k++) name = `${cleanName(o.name, i)}${k}`;
    used.add(name);
    sounds.push({ name, recipe, warnings: r.warnings });
  });
  if (!sounds.length && !problems.length) problems.push('The answer had no sounds.');
  return { sounds, problems };
}

/** The repair round: the conversation so far, the reply, and what was wrong with it. */
export function repairSoundRequest(first: TextMessage[], reply: string, problems: string[]): TextMessage[] {
  return [...first, { role: 'assistant', content: stripThinking(reply) },
    { role: 'user', content: `Fix these and answer with the whole JSON array again:\n${problems.map(p => `- ${p}`).join('\n')}` }];
}
