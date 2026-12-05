import { expect, test } from 'vitest';
import { KEYS, PRESET_NAMES } from '../../src/audio/recipe';
import { buildCodeRequest, buildFormRequest } from '../../src/ai/context';
import { applyFormOpsToClone, parseFormOps } from '../../src/ai/formMode';
import { requestInstructions, type AskRequest } from '../../src/ai/requestDialog';
import { soundProblems } from '../../src/ai/soundCheck';
import { projectHasSound, SOUND_INSTRUCTION, SOUND_NOTES, soundsLikeGame } from '../../src/ai/soundNotes';
import { buildSoundRequest, parseSoundReply, repairSoundRequest } from '../../src/ai/soundPrompt';
import { defaultChoices, wizardPrompt, WIZARD_OPTIONS } from '../../src/ai/wizardDialog';
import { buildPlanRequest, withPlan } from '../../src/ai/wizardPlan';
import { newControl, newProject } from '../../src/model/controls';
import type { FormDef } from '../../src/model/types';

function formWithSound(sounds: string[] = ['coin|coin'], code = ''): { p: ReturnType<typeof newProject>; f: FormDef } {
  const p = newProject();
  const f = p.forms[0];
  f.code = code;
  const c = newControl(f, 'SoundFX', { left: 0, top: 0 }, null);
  c.props.Sounds = sounds;
  f.controls.push(c);
  return { p, f };
}

test('the sound notes name every preset and setting, and fit a small context', () => {
  for (const n of PRESET_NAMES) expect(SOUND_NOTES).toContain(`${n} (`);
  for (const k of KEYS) expect(SOUND_NOTES).toContain(`${k.key} (`);
  expect(SOUND_NOTES).toContain('"Sounds":["coin|coin"');
  expect(SOUND_NOTES.length / 3.5).toBeLessThan(1200);
});

test('the notes go with a project that has a SoundFX, or a request that asks for sound, and not otherwise', () => {
  const plain = newProject();
  expect(projectHasSound(plain)).toBe(false);
  expect(buildFormRequest(plain, plain.forms[0].id, 'x')[1].content).not.toContain('SoundFX notes:');
  expect(buildFormRequest(plain, plain.forms[0].id, 'x', { sound: true })[1].content).toContain(`SoundFX notes:\n${SOUND_NOTES}`);
  const { p, f } = formWithSound();
  expect(buildFormRequest(p, f.id, 'x')[1].content).toContain('SoundFX notes:');
  expect(buildCodeRequest(p, f.id, 1, 'x')[1].content).toContain('SoundFX notes:');
  // the system prompt only says that it exists
  expect(buildFormRequest(p, f.id, 'x')[0].content).toContain('A SoundFX (VBSOUND.OCX, invisible)');
  expect(buildFormRequest(p, f.id, 'x')[0].content).not.toContain('PlayLoop');
});

test('Ask AI\'s sound box adds the instruction', () => {
  const r: AskRequest = { prompt: 'x', scope: 'form', formPicture: null, references: [], minimal: false, preserveLayout: false, explain: false, effort: 'normal' };
  expect(requestInstructions(r)).not.toContain(SOUND_INSTRUCTION);
  expect(requestInstructions({ ...r, sound: true })).toContain(SOUND_INSTRUCTION);
});

test('the wizard: a Sound effects option, a plan rule, and the notes with a planned SoundFX', () => {
  const opt = WIZARD_OPTIONS.find(o => o.id === 'sound')!;
  expect(opt).toMatchObject({ label: 'Sound effects', on: false, instruction: SOUND_INSTRUCTION });
  const c = { ...defaultChoices(), description: 'A snake game' };
  expect(wizardPrompt(c)).not.toContain(SOUND_INSTRUCTION);
  expect(wizardPrompt({ ...c, checked: new Set([...c.checked, 'sound']) })).toContain(SOUND_INSTRUCTION);
  expect(buildPlanRequest('x')[0].content).toMatch(/one SoundFX, type "SoundFX", named Sfx1/);
  const plan = { summary: '', controls: [{ name: 'Sfx1', type: 'SoundFX', purpose: '' }], behaviour: [], tests: [] };
  expect(withPlan('build it', plan)).toContain(`SoundFX notes:\n${SOUND_NOTES}`);
  expect(withPlan('build it', { ...plan, controls: [] })).not.toContain('SoundFX notes:');
});

test('a game description, in English or Norwegian, is recognised', () => {
  for (const t of ['A space shooter', 'a Snake game', 'Lag et spill der en rakett unngår steiner', 'et plattformspill']) expect(soundsLikeGame(t), t).toBe(true);
  for (const t of ['A tip calculator', 'Gamesa sales report', 'adresseliste']) expect(soundsLikeGame(t), t).toBe(false);
});

test('form mode takes Sounds as a list and a new SoundFX lands on the form', () => {
  const p = newProject();
  const f = p.forms[0];
  const parsed = parseFormOps(JSON.stringify({ ops: [{ op: 'add', type: 'SoundFX', name: 'Sfx1', props: { Sounds: ['coin|coin', 'boom|explosion:length=1'] } }] }), f);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  const next = applyFormOpsToClone(f, parsed);
  expect(next.controls.find(c => c.type === 'SoundFX')?.props.Sounds).toEqual(['coin|coin', 'boom|explosion:length=1']);
});

test('sound checks: bad Sounds lines, unknown names and wrong recipes, with the right name', () => {
  const { f } = formWithSound(['coin|coin', 'boom|explosoin', 'nopipe']);
  const code = [
    'Private Sub Form_Load()',
    '  Sfx1.Define "zap", "laser:slide=-24"',
    '  Sfx1.Define "bad", "laser:slid=-24"',
    'End Sub',
    'Private Sub cmdGo_Click()',
    '  Sfx1.Play "coin"           \' fine',
    '  Sfx1.Play "zap"            \' defined above',
    '  Sfx1.Play "jump:pitch=1.2" \' a recipe',
    '  Sfx1.Play "con"',
    '  Sfx1.PlayLoop "alarm:repeet=2"',
    '  If Sfx1.IsPlaying("lazer") Then Sfx1.Stop',
    '  \' Sfx1.Play "commented out"',
    '  Sfx1.Play soundName',
    'End Sub',
  ].join('\n');
  const problems = soundProblems(f, code);
  expect(problems).toEqual([
    'Sfx1.Sounds line "boom|explosoin": Unknown sound preset "explosoin". Did you mean "explosion"?',
    'Sfx1.Sounds line "nopipe" needs a name and a recipe separated by |, such as "coin|coin".',
    'Sfx1.Define "bad", "laser:slid=-24": Unknown sound setting "slid". Did you mean "slide"?',
    'Sfx1.Play "con": there is no sound "con" in Sfx1.Sounds and it is not a preset. Did you mean "coin"?',
    'Sfx1.PlayLoop "alarm:repeet=2": Unknown sound setting "repeet". Did you mean "repeat"?',
    'Sfx1.IsPlaying "lazer": there is no sound "lazer" in Sfx1.Sounds and it is not a preset. Did you mean "laser"?',
  ]);
  // music: in Sounds, Play and PlayNotes
  const music = formWithSound(['theme|notes:T120 CDE', 'bad|notes:T120 CXE']).f;
  expect(soundProblems(music, 'Sfx1.PlayLoop "theme"\nSfx1.PlayNotes "T140 L8 CEG", 40, True\nSfx1.PlayNotes("O4 CHE")\nSfx1.Play "notes:Wsin C"')).toEqual([
    'Sfx1.Sounds line "bad|notes:T120 CXE": Unknown note command "X" at position 7. Use notes A to G, R (rest), T (tempo), O (octave), < >, L (length), V (volume), W (wave), N (note number), MS/MN/ML.',
    'Sfx1.PlayNotes "O4 CHE": Unknown note command "H" at position 5. Use notes A to G, R (rest), T (tempo), O (octave), < >, L (length), V (volume), W (wave), N (note number), MS/MN/ML.',
    'Sfx1.Play "notes:Wsin C": Unknown wave "sin" after W. Did you mean "sine"? Waves: square, saw, triangle, sine, noise.',
  ]);
  expect(SOUND_NOTES).toContain('PlayNotes');
  expect(soundProblems(music, 'Sfx1.Play "gameover"\nSfx1.PlayNotes "song:calm"\nSfx1.PlayNotes "chase", 40, True\nSfx1.PlayNotes "song:jaz"').filter(p => !p.includes('Sounds line'))).toEqual([
    'Sfx1.PlayNotes "song:jaz": Unknown song "jaz". Songs: arcade, calm, chase, spooky, victory.']);
  expect(SOUND_NOTES).toContain('song:arcade');
  expect(soundProblems(newProject().forms[0], 'Sfx1.Play "nothing"')).toEqual([]);   // no SoundFX: other checks report it
  // Define in the rest of the module counts (a code-mode answer with one procedure)
  expect(soundProblems(f, 'Sfx1.Play "zap2"', 'Sfx1.Define "zap2", "laser"\nSfx1.Play "zap2"').filter(p => p.includes('zap2'))).toEqual([]);
});

test('the designer request is small, its reply is checked, and a bad recipe gets a repair round', () => {
  const req = buildSoundRequest('a heavy door slamming', 3, 'door');
  expect(req[1].content).toBe('Make 3 variants of this sound: a heavy door slamming. Name them door1, door2 ...');
  expect((req[0].content.length + req[1].content.length) / 3.5).toBeLessThan(1000);
  const reply = '<think>hmm</think>```json\n[{"name":"Door Slam","recipe":"explosion:pitch=0.5,length=0.6"},{"name":"door slam","recipe":"hit:pitch=0.4"},{"name":"x","recipe":"explosoin"},{"name":"y"}]\n```';
  const r = parseSoundReply(reply);
  expect(r.sounds.map(s => [s.name, s.recipe])).toEqual([['doorslam', 'explosion:pitch=0.5,length=0.6'], ['doorslam2', 'hit:pitch=0.4']]);
  expect(r.problems).toEqual(['"explosoin": Unknown sound preset "explosoin". Did you mean "explosion"?', 'Item 4 has no "recipe" string.']);
  expect(parseSoundReply('[{"name":"a","recipe":"coin:volume=3"}]').sounds[0].warnings[0]).toMatch(/volume=3 is outside/);
  expect(parseSoundReply('{"sounds":[{"name":"a","recipe":"coin"}]}').sounds).toHaveLength(1);
  expect(parseSoundReply('sorry, no').problems[0]).toMatch(/not a JSON array/);
  const fix = repairSoundRequest(req, reply, r.problems);
  expect(fix.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  expect(fix[2].content.startsWith('```json')).toBe(true);
  expect(fix[3].content).toContain('- "explosoin"');
});
