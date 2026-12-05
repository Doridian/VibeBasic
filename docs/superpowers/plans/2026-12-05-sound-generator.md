# Sound Generator (SoundFX) Implementation Plan

**Goal:** A sound generator module that a local AI can use reliably to give games and programs sound effects and short jingles, without any sound files. It is chosen like GameView: as a component in Project > Components, and as a choice in the AI Wizard and Ask AI.

**Core idea:** The AI never writes audio maths. It writes a short **sound recipe** string: a named preset plus a few named tweaks, such as `"coin"` or `"laser:pitch=1.4,length=0.3"`. A small synthesizer in TypeScript turns the recipe into samples. Small local models are good at picking a word from a list and changing two numbers; they are bad at oscillators and envelopes. Everything the AI may write is checked, so a wrong recipe gives a clear message instead of silence.

**Tech stack:** TypeScript, Web Audio (the run session already has an `AudioContext` for `Beep`, `src/run/session.ts:532`), Vitest. No new dependencies.

---

## Decisions

| Question | Decision | Why |
|---|---|---|
| Control, global statement or both? | A control, **SoundFX** in `VBSOUND.OCX` ("VibeBasic Sound Effects 1.0"), invisible at run time like Timer. | Same pattern as GameView: Components dialog, Toolbox, per-form sound list, IntelliSense, AI notes sent only when the project uses it. |
| How are sounds described? | Recipe strings `preset[:key=value,...]`. | One line, easy to validate, easy for a small model, readable in code. |
| Where do named sounds live? | A design-time list property `Sounds`, one `name|recipe` per line (like StatusBar Panels). Code can also `Define` at run time or play a recipe directly. | The AI's form mode already sets list properties; the user can edit them in a designer dialog. |
| Deterministic? | Yes: same recipe, same samples. Noise uses `seed=` (default from the recipe text). | Testable; a sound the user liked stays the same. |
| Music? | A small note string (`PlayNotes "T140 L8 C E G >C"`) in phase 2. | Jingles for win/lose/title screens without files. |
| Files? | `SaveWav` writes a recipe to a `.wav`; a `Sounds` line may be `name|file:boom.wav`. | Works in Make App builds and with existing MMControl code. |

---

## The recipe language

`preset[:key=value,key=value...]`, case-insensitive. Without a preset: `tone:freq=440,...`.

**Presets (about 16):** `coin`, `pickup`, `jump`, `laser`, `shoot`, `explosion`, `hit`, `hurt`, `powerup`, `powerdown`, `blip`, `click`, `select`, `step`, `bounce`, `alarm`, `win`, `lose`, `tone`.

**Tweaks (relative where possible, so the AI can't produce nonsense):**

| Key | Meaning | Range |
|---|---|---|
| `pitch` | multiply the preset's pitch | 0.25 to 4 |
| `freq` | absolute start frequency (Hz) | 20 to 8000 |
| `length` | total seconds | 0.02 to 3 |
| `slide` | pitch slide, semitones over the sound (+ up, − down) | −48 to 48 |
| `wave` | `square`, `saw`, `triangle`, `sine`, `noise` | |
| `attack`, `decay`, `release` | envelope, seconds | 0 to 2 |
| `sustain` | level the decay falls to | 0 to 1 |
| `vibrato` | depth in semitones (`vibratorate` Hz) | 0 to 12 |
| `arp` | jump in semitones at `arpat` (0–1; `coin` uses it) | −24 to 24 |
| `steps` | notes in semitones played in turn, `0/4/7/12` (`win`, `powerup`) | −36 to 36 |
| `duty` | square pulse width | 0.05 to 0.95 |
| `lowpass`, `highpass` | cut-off Hz | 20 to 20000 |
| `crush` | bit-crush, 0 off to 1 crunchy | 0 to 1 |
| `repeat` | play the core n times (alarm, machine gun) | 1 to 16 |
| `volume` | 0 to 1 | |
| `seed` | noise seed | integer |

Numbers may carry units (`300ms`, `0.3s`, `2kHz`, `1.5x`), and common other key names are understood (`len`, `vol`, `frequency`, `waveform`). Out-of-range numbers are clamped and reported as a warning; an unknown preset or key is an error with the closest valid name ("Unknown sound preset `lazer`: did you mean `laser`?").

---

## The SoundFX control (what VB code sees)

```vb
' Sounds (design time):  coin|coin
'                        boom|explosion:length=0.8
'                        jump|jump:pitch=1.2
Sfx1.Play "coin"                       ' a named sound from Sounds
Sfx1.Play "laser:pitch=0.7"           ' or a recipe directly
Sfx1.Play "jump", 0.5, -1              ' [Volume], [Pan -1..1]
Sfx1.Define "zap", "laser:slide=-24"   ' add or replace a named sound at run time
Sfx1.PlayLoop "engine"                ' until Sfx1.Stop "engine"
Sfx1.Stop                              ' every sound
If Sfx1.IsPlaying("engine") Then ...
Sfx1.PlayNotes "T150 L8 O5 C E G >C"   ' phase 2: a jingle
Sfx1.SaveWav "boom", App.Path & "\boom.wav"
' Properties: Sounds, Volume (0-100), Mute, MaxVoices (8)
' Event: Done(ByVal Name As String)
```

---

## Tasks

### Task 1: Synth core (pure, no Web Audio)
**Files:** create `src/audio/recipe.ts` (parse, presets, clamp, did-you-mean), `src/audio/synth.ts` (render to `Float32Array` at 44.1 kHz), `src/audio/wav.ts` (16-bit PCM WAV encoder). Tests in `tests/audio/`.
- [x] Parser: preset + tweaks, errors with positions and suggestions, warnings for clamping.
- [x] Synth: oscillators (square with duty, saw, triangle, sine, seeded noise), ADSR, slide, vibrato, arpeggio, one-pole low/high-pass, bit-crush, repeat, soft limiter.
- [x] Every preset renders, is between 0.02 and 3 s, has no NaN, peaks at most 1.0 and is not silent.
- [x] Same recipe twice gives identical samples; `seed` changes noise only.
- [x] WAV header checked byte by byte.

### Task 2: The SoundFX control
**Files:** `src/model/types.ts` (add `'SoundFX'`), `src/model/controls.ts` (def: `component: 'VBSOUND.OCX'`, `invisibleAtRuntime: true`, `namePrefix: 'Sfx'`, list prop `Sounds`, `Volume`, `Muted`, `MaxVoices`, event `Done`, methods above), `src/model/components.ts` (add the component after VBGAME.OCX), `src/ide/icons/toolboxIcons.ts` (a speaker icon), `src/controls/render.ts` (designer icon like Timer), `src/ide/intellisense/catalog/controls.ts` (members and explanations).
- [x] Component shows in Project > Components only with the control present (existing rule); AI-added controls check it automatically (`addComponentsCmd`).
- [x] Save/load round trip of `Sounds` (serialize tests), and a VB6 `.frm` without it still loads.

### Task 3: Playback in the run session
**Files:** `src/run/objects/soundControl.ts`, wired in `src/run/objects/controlObject.ts` like GameView; `src/run/session.ts` gets a small `audioOut` (shared `AudioContext` with Beep, master gain, voice cap with oldest-first stealing, closed at session end).
- [x] Rendered buffers cached per recipe (a game playing `coin` 60 times renders it once).
- [x] No audio device: everything is silent and never throws (as Beep today); runAndFix and tests run muted.
- [x] A bad recipe at run time raises a VB error (5, "Invalid procedure call or argument: unknown sound preset 'lazer' (did you mean 'laser'?)") so Run, Test and Fix with AI sees it.
- [x] Run, Test and Fix with AI runs the program silent (`SessionCallbacks.silent`): no sound while the AI tests it.
- [x] Works in the standalone build from Make App on Windows: a made SoundTest.exe played PlayNotes, then win from Done, and Coin on a click; WebView2 runs an AudioContext without a user gesture. (Linux WebKitGTK and macOS not checked yet.)

### Task 4: Sound designer dialog
**Files:** `src/ide/soundDesigner.ts` (+ css), opened from the `Sounds` property's `...` button and by double-click on the control.
- [x] List of named sounds; preset picker; sliders for pitch, length, slide, wave, envelope, filters; recipe text box kept in sync both ways.
- [x] Play, Randomize (a random preset variation), Mutate (small random changes), Export WAV.
- [x] A small waveform view so the user sees the sound.
- [x] **Describe with AI:** a text box ("a heavy metal door slamming") sends a one-shot request to the configured AI and gets back recipes (see Task 5), shown as 3 variants to audition before one is added. Undoable as one step.

### Task 5: AI integration
**Files:** `src/ai/context.ts`, `src/ai/wizardPlan.ts`, `src/ai/wizardDialog.ts`, `src/ai/requestDialog.ts`, `src/ai/askDialog.ts`, `src/ai/validate.ts`, new `src/ai/soundPrompt.ts`.
- [x] `SOUND_NOTES` (like `GAME_NOTES`): the recipe grammar, the preset list, the tweak table in short form, and 4 examples. Sent with the project context only when a form has a SoundFX, and with the wizard build when the plan has one. SoundFX is left out of `describeControlTypes` (`NOTES_ONLY` in context.ts): the system prompt was exactly at its 10,500-token cap, so its member line lives in `SOUND_NOTES`. One sentence in the control hints says that SoundFX exists; the budget test's cap went from 10,500 to 10,550 tokens for it.
- [x] Wizard: a new option `{ id: 'sound', label: 'Sound effects', on: false }` with the instruction "Add a SoundFX control named Sfx1, define the sounds in its Sounds list and play them where things happen (a hit, a point, game over)". Turned on by default when the description mentions a game. `PLAN_SYSTEM` gets a rule: a program with sound gets one SoundFX named Sfx1, never MMControl, Beep or files for effects.
- [x] Ask AI: a checkbox **"Add sound effects (SoundFX)"** that adds the instruction and `SOUND_NOTES` even when the form has no SoundFX yet (the answer adds it; components follow automatically). Also works from a code window: "give the game sounds".
- [x] Sound-only request (`soundPrompt.ts`) for the designer's "Describe with AI": a tiny system prompt and the answer as JSON `[{"name":"door","recipe":"explosion:pitch=0.4,length=0.6,lowpass=800"}]`; parsed with the recipe parser, one repair round on errors. Short enough for a 4k-context local model.
- [x] Validator: string literals passed to `Sfx.Play` / `Define` / `Loop` and lines of `Sounds` are parsed with the recipe parser; errors go into the existing repair loop like other validation messages. A `Play "name"` that is neither a defined sound nor a preset is flagged too.

### Task 6: Music (phase 2)
**Files:** `src/audio/notes.ts`, `PlayNotes` on the control.
- [x] A small note language: `T` tempo, `O` octave, `<` `>`, `L` length, notes `A-G` with `#`/`-` and length, `R` rest, `V` volume, `W` wave. Same strict parser with good errors.
- [x] Presets `win` and `lose` are tunes in the note language (`PRESETS[...].notes`); pitch transposes them, length stretches them, and wave, volume, repeat, vibrato, duty and the filters apply.
- [x] Music works wherever a recipe does (`notes:...` in Sounds, Play, PlayLoop, Define, SaveWav), the AI notes teach it, the answer checks catch wrong notes, and the sound designer shows and plays it.

### Task 8: Easier for small models
- [x] Preset aliases: plain words (gameover, score, fire, explode ...) name presets (`PRESET_ALIASES`, `presetOf`), and did-you-mean goes through them (`closestPreset`).
- [x] Ready-made songs (`SONGS`: arcade, calm, chase, spooky, victory) as `song:name` wherever a sound goes, and as a bare name in PlayNotes; the AI notes list them first.
- [ ] Next ideas: never stop a game on a wrong sound name (play the closest, warn in Immediate); skip a Play of the same sound within ~50 ms; a full worked example in the notes; an eval with a real local model.

### Task 7: Docs and examples
- [x] README: SoundFX in the Controls list and the AI section; a screenshot of the sound designer.
- [x] The GameView demo (`src/dev/gameDemo.ts`) and the rocket game example get sounds.
- [x] A wizard example "Space shooter with sound".
- [x] CHANGELOG entry.

---

## Review focus
1. A recipe that a 7B model is likely to write slightly wrong (`Lazer`, `pitch=2.0x`, `length=300ms`) gives an error that names the fix.
2. 60 `Play` calls a second from a Tick do not stutter or pile up (cache, voice cap).
3. No sound device, or a muted run under Run, Test and Fix: nothing throws.
4. The system prompt size does not grow for projects without SoundFX.

## Order
Tasks 1 → 2 → 3 give a working control that code can use. Task 5 (AI) needs only 1–3; Task 4 (designer) can be done in parallel with 5. Task 6 is optional.
