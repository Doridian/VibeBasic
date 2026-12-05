// What the AI is told about SoundFX (VBSOUND.OCX, the sound generator): sent with the project context when a form has one, with
// the wizard build when its plan has one, and with an Ask AI request that asks for sound effects. Not in the system prompt (its
// budget): that only says SoundFX exists. The preset and setting lists come from audio/recipe.ts, so they cannot drift from it.
import { SONGS } from '../audio/notes';
import { KEYS, PRESETS } from '../audio/recipe';
import type { Project } from '../model/types';

const presets = Object.entries(PRESETS).map(([name, p]) => `${name} (${p.about})`).join(', ');
const songs = Object.entries(SONGS).map(([name, s]) => `${name} (${s.about})`).join(', ');
const settings = KEYS.map(k => `${k.key} (${k.help}, ${k.field === 'wave' || k.field === 'steps' ? 'text' : `${k.min} to ${k.max}`})`).join(', ');

export const SOUND_NOTES = (
  'A SoundFX (VBSOUND.OCX) is VibeBasic\'s sound generator, invisible at run time: it makes sound effects from short recipe strings, so no sound files are needed.'
  + ' Use it for every sound effect: never Beep, an MMControl, a MediaPlayer or .wav files for them. One SoundFX per form is enough (Sfx1); it plays several sounds at once.'
  + ' Its Sounds property (design time) names the sounds, one "name|recipe" per line; in form-mode props give it as a list: "Sounds":["coin|coin","boom|explosion:length=1"].'
  + ' Code: Sfx1.Play "coin" (a name from Sounds, a preset, or a recipe), Sfx1.Play "jump", 50 (volume 0-100), Sfx1.Play "laser", 100, -1 (pan -1 left to 1 right);'
  + ' Sfx1.PlayLoop "alarm" plays until Sfx1.Stop "alarm"; Sfx1.Stop stops all; Sfx1.IsPlaying("alarm"); Sfx1.Define "zap", "laser:slide=-24" adds a sound at run time;'
  + ' Sfx1.SaveWav "coin", App.Path & "\\coin.wav". Properties Volume (0-100), Mute, MaxVoices. Event Sfx1_Done(ByVal Name As String) when a sound has finished.'
  + ' A recipe is a preset, optionally followed by a colon and settings separated by commas: "coin", "laser:pitch=1.5", "explosion:length=1.2,lowpass=800", "tone:freq=440,wave=sine,length=0.2".'
  + ` Presets: ${presets}. Common words work as presets too: gameover, score, fire, explode, victory, damage, levelup, warning.`
  + ` Settings: ${settings}.`
  + ' Change only one or two settings of the closest preset; pitch above 1 is higher, below 1 deeper. Times are seconds.'
  + ' Play a sound in the event where the thing happens (a Collision, a button Click, a point scored), not in a loop every Tick; keep effects short (under a second).'
  + ` Music: use a ready-made song: Sfx1.PlayNotes "song:arcade", 40, True (volume 30-50 for background music, loop) plays it as "music" (Sfx1.Stop "music"). Songs: ${songs}.`
  + ' Or write notes: Sfx1.PlayNotes "T140 O4 L8 CDEC EFG4", 60;'
  + ' a Sounds line or Play can hold music too: "theme|song:calm", "jingle|notes:T120 L8 CEGE". Notes A-G, # or -, a length (C4, C8, C. dotted), R rest,'
  + ' T tempo 32-255, O octave 0-7, < > octave down/up, L default length 1-64, V volume 0-100, W wave (Wsine), MS/ML staccato/legato.'
  + ' A wrong preset or setting name is run-time error 5 that names the right one.'
).trim();

/** The instruction an Ask AI request or the wizard adds when sound effects are wanted. */
export const SOUND_INSTRUCTION = 'Add sound effects with a SoundFX control named Sfx1 (add it to the form if it is missing): name the sounds in its Sounds list and play them where things happen (a hit, a point, a click, game over), following the SoundFX notes.';

/** Whether a form of the project has a SoundFX. */
export const projectHasSound = (p: Pick<Project, 'forms'>): boolean => p.forms.some(f => f.controls.some(c => c.type === 'SoundFX'));

/** A description of a game or animation, in English or Norwegian: sound effects are worth offering. */
export const soundsLikeGame = (text: string): boolean =>
  /\b(game|games|arcade|shooter|platformer|snake|pong|breakout|asteroids?|spill|spillet|skytespill|plattformspill)\b/i.test(text);
