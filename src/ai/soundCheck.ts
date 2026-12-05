// Checks of the sounds in an AI answer: the Sounds lines of each SoundFX on the form, and the sound names and recipes the code passes
// to its Play, PlayLoop, PlayNotes, IsPlaying, Stop, SaveWav and Define as string literals. A wrong one would be run-time error 5, so it goes
// back to the model as a problem (with the closest valid name) instead. Sound names made at run time (variables) are not checked.
import { closest, PRESET_NAMES } from '../audio/recipe';
import { checkSound } from '../audio/sound';
import { soundsOf } from '../run/objects/soundControl';
import type { FormDef } from '../model/types';

/** Code without comments and with each string kept (VB has no escapes but ""). */
const codeLines = (code: string): string[] =>
  code.split(/\r\n|\n|\r/).map(line => {
    let inStr = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') inStr = !inStr;
      else if (line[i] === '\'' && !inStr) return line.slice(0, i);
    }
    return line;
  });

const PLAY = /\b([A-Za-z]\w*)\s*\.\s*(Play|PlayLoop|IsPlaying|Stop|SaveWav)\b\s*\(?\s*"([^"]*)"/gi;
const NOTES = /\b([A-Za-z]\w*)\s*\.\s*PlayNotes\b\s*\(?\s*"([^"]*)"/gi;
const DEFINE = /\b([A-Za-z]\w*)\s*\.\s*Define\b\s*\(?\s*"([^"]*)"\s*,\s*"([^"]*)"/gi;

/** The problems of the sounds of `form` (null: a module) and of `code`; `allCode` (default `code`) is where Define is looked for. */
export function soundProblems(form: FormDef | null, code: string, allCode = code): string[] {
  const sfx = (form?.controls ?? []).filter(c => c.type === 'SoundFX');
  if (!sfx.length) return [];
  const out: string[] = [];
  const named = new Map<string, Set<string>>();   // control (lower case) -> its sound names (lower case)
  for (const c of sfx) {
    const names = new Set<string>();
    for (const line of Array.isArray(c.props.Sounds) ? c.props.Sounds as string[] : []) {
      if (typeof line !== 'string' || !line.trim()) continue;
      if (!line.includes('|')) { out.push(`${c.name}.Sounds line "${line}" needs a name and a recipe separated by |, such as "coin|coin".`); continue; }
      const r = checkSound(line.slice(line.indexOf('|') + 1));
      if (!r.ok) out.push(`${c.name}.Sounds line "${line}": ${r.errors[0]}`);
    }
    for (const n of soundsOf(c.props.Sounds).keys()) names.add(n);
    named.set(c.name.toLowerCase(), names);
  }
  for (const line of codeLines(allCode)) {
    for (const m of line.matchAll(DEFINE)) named.get(m[1].toLowerCase())?.add(m[2].trim().toLowerCase());
  }
  const seen = new Set<string>();
  const report = (m: string) => { if (!seen.has(m)) { seen.add(m); out.push(m); } };
  for (const line of codeLines(code)) {
    for (const m of line.matchAll(DEFINE)) {
      if (!named.has(m[1].toLowerCase())) continue;
      const r = checkSound(m[3]);
      if (!r.ok) report(`${m[1]}.Define "${m[2]}", "${m[3]}": ${r.errors[0]}`);
    }
    for (const m of line.matchAll(NOTES)) {
      if (!named.has(m[1].toLowerCase())) continue;
      const r = checkSound(`notes:${m[2].replace(/^\s*notes\s*:/i, '')}`);
      if (!r.ok) report(`${m[1]}.PlayNotes "${m[2]}": ${r.errors[0]}`);
    }
    for (const m of line.matchAll(PLAY)) {
      const names = named.get(m[1].toLowerCase());
      const s = m[3].trim();
      if (!names || !s || names.has(s.toLowerCase())) continue;
      const call = `${m[1]}.${m[2]} "${m[3]}"`;
      if (s.includes(':') || PRESET_NAMES.includes(s.toLowerCase())) {
        const r = checkSound(s);
        if (!r.ok) report(`${call}: ${r.errors[0]}`);
        continue;
      }
      const near = closest(s.toLowerCase(), [...names, ...PRESET_NAMES]);
      report(`${call}: there is no sound "${s}" in ${m[1]}.Sounds and it is not a preset${near ? `. Did you mean "${near}"?` : `; add "${s}|<recipe>" to ${m[1]}.Sounds or use a preset (${PRESET_NAMES.join(', ')}).`}`);
    }
  }
  return out;
}
