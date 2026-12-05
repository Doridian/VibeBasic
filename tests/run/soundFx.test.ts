// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SilentOut, WebAudioOut, type AudioOut, type PlayOptions } from '../../src/audio/output';
import { SAMPLE_RATE } from '../../src/audio/synth';
import { VBRuntimeError } from '../../src/lang/errors';
import { Empty, type VBValue } from '../../src/lang/values';
import { newControl, newForm, newProject } from '../../src/model/controls';
import type { Project, PropValue } from '../../src/model/types';
import { InlineFormHost } from '../../src/run/inlineFormHost';
import { samplesOf, SoundControl, soundsOf } from '../../src/run/objects/soundControl';
import { RunSession } from '../../src/run/session';

// --- the control on its own, with an output that records what it is asked to play ------------------------------------

interface Played { samples: Float32Array; o: PlayOptions; end: () => void; stopped: boolean; volume: number }

function fakeOut() {
  const played: Played[] = [];
  const out: AudioOut = {
    play(samples, o, onEnd) {
      const p: Played = { samples, o, end: onEnd, stopped: false, volume: o.volume };
      played.push(p);
      return { stop: () => { p.stopped = true; }, setVolume: v => { p.volume = v; } };
    },
    close() {},
  };
  return { out, played };
}

function control(props: Record<string, PropValue> = {}) {
  const { out, played } = fakeOut();
  const raised: [string, VBValue[]][] = [];
  const saved: [string, Uint8Array][] = [];
  const p: Record<string, PropValue> = { Sounds: [], Volume: 100, Mute: false, MaxVoices: 8, ...props };
  const c = new SoundControl({
    props: p, name: 'Sfx1',
    raise: async (event, args) => { raised.push([event, args.map(a => a.value)]); },
    send: () => {},
    openMedia: () => Promise.reject(new VBRuntimeError(53)),
    audio: () => out,
    saveBytes: async (path, bytes) => { saved.push([path, bytes]); },
  });
  const call = (name: string, ...args: VBValue[]) => c.call(name.toLowerCase(), args);
  return { c, call, played, raised, saved, props: p };
}

const vbError = (fn: () => unknown): VBRuntimeError => {
  try { fn(); } catch (e) { if (e instanceof VBRuntimeError) return e; throw e; }
  throw new Error('no error');
};

describe('SoundFX control', () => {
  test('the Sounds list: name|recipe lines, names case-insensitive, bad lines skipped', () => {
    const m = soundsOf(['Coin|coin', ' boom | explosion:length=1 ', '', 'no name', '|laser']);
    expect([...m]).toEqual([['coin', 'coin'], ['boom', 'explosion:length=1']]);
  });

  test('Play takes a name from Sounds, a preset or a recipe; the same recipe is rendered once', () => {
    const t = control({ Sounds: ['boom|explosion:length=0.5'] });
    t.call('Play', 'BOOM');
    t.call('Play', 'coin');
    t.call('Play', 'laser:pitch=0.5');
    expect(t.played.map(p => p.samples.length)).toEqual([SAMPLE_RATE / 2, samplesOf('coin').length, samplesOf('laser:pitch=0.5').length]);
    expect(samplesOf('Laser : pitch=0.5')).toBe(samplesOf('laser:pitch=0.5'));
  });

  test('volume, pan and the control\'s Volume and Mute set the level, also of sounds already playing', () => {
    const t = control({ Volume: 50 });
    t.call('Play', 'coin', 40, -1);
    expect(t.played[0].o).toEqual({ volume: 0.2, pan: -1, loop: false });
    expect(t.c.set('Volume', 100)).toBe(false);   // the ControlObject stores the property
    expect(t.played[0].volume).toBeCloseTo(0.4);
    t.props.Volume = 100;
    t.c.set('Mute', true);
    expect(t.played[0].volume).toBe(0);
  });

  test('Done is raised with the name when a sound ends by itself; IsPlaying and Stop', () => {
    const t = control({ Sounds: ['ding|coin'] });
    t.call('Play', 'ding');
    t.call('PlayLoop', 'alarm');
    expect(t.played[1].o.loop).toBe(true);
    expect([t.call('IsPlaying'), t.call('IsPlaying', 'Ding'), t.call('IsPlaying', 'laser')]).toEqual([true, true, false]);
    t.played[0].end();
    expect(t.raised).toEqual([['Done', ['ding']]]);
    expect(t.call('IsPlaying', 'ding')).toBe(false);
    t.call('Stop', 'alarm');
    expect(t.played[1].stopped).toBe(true);
    expect(t.call('IsPlaying')).toBe(false);
    t.call('Play', 'coin'); t.call('Play', 'jump');
    t.call('Stop');
    expect(t.played.slice(2).map(p => p.stopped)).toEqual([true, true]);
    expect(t.raised).toHaveLength(1);
  });

  test('MaxVoices: the oldest sound stops first', () => {
    const t = control({ MaxVoices: 2 });
    for (const s of ['coin', 'jump', 'laser']) t.call('Play', s);
    expect(t.played.map(p => p.stopped)).toEqual([true, false, false]);
  });

  test('PlayNotes plays music as "music", one song at a time; music works in Sounds and Play too', () => {
    const t = control({ Sounds: ['theme|notes:T120 L8 CEGE'] });
    t.call('PlayNotes', 'T120 C', 50, true);
    expect(t.played[0].o).toEqual({ volume: 0.5, pan: 0, loop: true });
    expect(t.played[0].samples).toBe(samplesOf('notes:T120 C'));
    expect(t.call('IsPlaying', 'music')).toBe(true);
    t.call('PlayNotes', 'notes:T120 D');   // the prefix may be given; the first song stops
    expect([t.played[0].stopped, t.played[1].o.loop]).toEqual([true, false]);
    t.call('Stop', 'music');
    expect(t.call('IsPlaying')).toBe(false);
    t.call('PlayLoop', 'theme');
    expect(t.played[2].samples).toBe(samplesOf('notes:T120 L8 CEGE'));
    t.call('PlayNotes', 'C');
    t.played[3].end();
    expect(t.raised).toEqual([['Done', ['music']]]);
    expect(vbError(() => t.call('PlayNotes', 'C H')).description).toMatch(/Unknown note command "H"/);
    // a ready-made song, bare or as song:, and common words for presets
    t.call('PlayNotes', 'arcade', 40, true);
    expect(t.played.at(-1)!.samples).toBe(samplesOf('song:arcade'));
    t.call('Play', 'gameover');
    expect(t.played.at(-1)!.samples).toEqual(samplesOf('lose'));
    expect(vbError(() => t.call('Play', 'song:jazz')).description).toMatch(/Unknown song "jazz"/);
  });

  test('Define adds or changes a named sound and checks its recipe at once', () => {
    const t = control({ Sounds: ['zap|laser'] });
    expect(t.call('Define', 'zap', 'laser:slide=-24')).toBe(Empty);
    t.call('Play', 'zap');
    expect(t.played[0].samples).toBe(samplesOf('laser:slide=-24'));
    expect(vbError(() => t.call('Define', 'x', 'lazer')).description).toMatch(/Unknown sound preset "lazer".*Did you mean "laser"/);
    expect(vbError(() => t.call('Define', 'a|b', 'coin')).number).toBe(5);
  });

  test('an unknown sound or a wrong recipe is error 5 that names the fix', () => {
    const t = control({ Sounds: ['explode|explosion'] });
    const e = vbError(() => t.call('Play', 'exploed'));
    expect(e.number).toBe(5);
    expect(e.description).toMatch(/no sound named "exploed" in Sfx1\.Sounds.*Did you mean "explode"/);
    expect(vbError(() => t.call('Play', 'coin:pich=2')).description).toMatch(/Did you mean "pitch"/);
    expect(vbError(() => t.call('Play')).number).toBe(449);
  });

  test('SaveWav writes a WAV file of a sound', async () => {
    const t = control({ Sounds: ['ding|coin'] });
    await t.call('SaveWav', 'ding', 'ding.wav');
    expect(t.saved[0][0]).toBe('ding.wav');
    expect(t.saved[0][1].length).toBe(44 + samplesOf('coin').length * 2);
  });

  test('dispose stops every sound', () => {
    const t = control();
    t.call('PlayLoop', 'alarm');
    t.c.dispose();
    expect(t.played[0].stopped).toBe(true);
  });
});

describe('audio outputs', () => {
  test('SilentOut ends a sound after its length, never a loop or a stopped one', () => {
    vi.useFakeTimers();
    try {
      const out = new SilentOut();
      const ends: string[] = [];
      out.play(new Float32Array(SAMPLE_RATE / 10), { volume: 1, pan: 0, loop: false }, () => ends.push('a'));
      out.play(new Float32Array(SAMPLE_RATE / 10), { volume: 1, pan: 0, loop: true }, () => ends.push('loop'));
      out.play(new Float32Array(SAMPLE_RATE / 10), { volume: 1, pan: 0, loop: false }, () => ends.push('b')).stop();
      vi.advanceTimersByTime(99);
      expect(ends).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(ends).toEqual(['a']);
      out.play(new Float32Array(SAMPLE_RATE), { volume: 1, pan: 0, loop: false }, () => ends.push('c'));
      out.close();
      vi.advanceTimersByTime(2000);
      expect(ends).toEqual(['a']);
    } finally { vi.useRealTimers(); }
  });

  test('WebAudioOut: a buffer per sample array, volume, pan, onEnd only when it ends by itself', () => {
    const nodes: Record<string, unknown>[] = [];
    const node = (kind: string, extra: Record<string, unknown> = {}) => {
      const n: Record<string, unknown> = { kind, connect: (x: unknown) => x, disconnect: () => {}, ...extra };
      nodes.push(n);
      return n;
    };
    let buffers = 0;
    const ctx = {
      state: 'running', destination: node('dest'),
      createBuffer: () => { buffers++; return { getChannelData: () => new Float32Array(10) }; },
      createBufferSource: () => node('src', { start: vi.fn(), stop: vi.fn(function (this: { onended?: () => void }) { this.onended?.(); }) }),
      createGain: () => node('gain', { gain: { value: 1 } }),
      createStereoPanner: () => node('pan', { pan: { value: 0 } }),
    } as unknown as AudioContext;
    const out = new WebAudioOut(ctx);
    const s = new Float32Array(10);
    const ends: number[] = [];
    const v1 = out.play(s, { volume: 0.5, pan: 0.5, loop: false }, () => ends.push(1));
    out.play(s, { volume: 1, pan: 0, loop: true }, () => ends.push(2));
    expect(buffers).toBe(1);
    expect(nodes.filter(n => n.kind === 'pan')).toHaveLength(1);
    const [src1, src2] = nodes.filter(n => n.kind === 'src') as { onended: () => void; loop: boolean }[];
    expect(src2.loop).toBe(true);
    v1.setVolume(0.25);
    expect((nodes.find(n => n.kind === 'gain') as { gain: { value: number } }).gain.value).toBe(0.25);
    src1.onended();
    expect(ends).toEqual([1]);
    v1.stop();
    out.close();
    expect(ends).toEqual([1]);
  });
});

// --- in a running program (jsdom has no AudioContext: the silent output keeps time) -----------------------------------

let container: HTMLElement;
let session: RunSession | undefined;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); });
afterEach(() => { if (session && session.state !== 'ended') session.end(); session = undefined; document.body.innerHTML = ''; });
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));

async function run(code: string, ms: number, sounds: string[] = []) {
  const p: Project = newProject();
  p.forms = [newForm('Form1', code)];
  p.startupForm = 'Form1';
  const c = newControl(p.forms[0], 'SoundFX', { left: 0, top: 0 }, null);
  c.props.Sounds = sounds;
  p.forms[0].controls.push(c);
  p.components = [...p.components, 'VBSOUND.OCX'];
  const out: string[] = [];
  session = new RunSession(p, new InlineFormHost(container), {
    debugPrint: t => { out.push(t); }, onBreak: async () => 'end', onEnded: () => {},
    readFile: async () => { throw new VBRuntimeError(53); }, appPath: '/app',
  }, 'ide');
  await session.start();
  for (let i = 0; i < 20; i++) await wait();
  await wait(ms);
  return out;
}

describe('SoundFX in a program', () => {
  test('Play, IsPlaying as a function, Done when it ends, and errors a program can catch', async () => {
    const out = await run([
      'Private Sub Form_Load()',
      '  Sfx1.Play "blip"',
      '  Debug.Print "playing "; Sfx1.IsPlaying("blip")',
      '  Sfx1.Define "zap", "laser:length=0.05"',
      '  On Error Resume Next',
      '  Sfx1.Play "lazer"',
      '  Debug.Print Err.Number; " "; Err.Description',
      'End Sub',
      'Private Sub Sfx1_Done(ByVal Name As String)',
      '  Debug.Print "done "; Name',
      '  If Name = "blip" Then Sfx1.Play "zap"',
      'End Sub', '',
    ].join('\n'), 250);
    expect(out[0]).toBe('playing True');
    expect(out[1]).toMatch(/^ 5 .*Did you mean "laser"/);
    expect(out.slice(2)).toEqual(['done blip', 'done zap']);
  });

  test('a SoundFX does not show at run time', async () => {
    await run('', 0, ['coin|coin']);
    const icon = container.querySelector('[data-control-id] svg')?.closest<HTMLElement>('[data-control-id]');
  expect(icon?.style.display ?? 'none').toBe('none');
  });
});

describe('a silent session', () => {
  test('makes no AudioContext: SoundFX keeps time on the silent output and Beep does nothing', async () => {
    const made = vi.fn();
    vi.stubGlobal('AudioContext', class { constructor() { made(); } });
    try {
      const p: Project = newProject();
      p.forms = [newForm('Form1', 'Private Sub Form_Load()\n  Beep\n  Sfx1.Play "blip"\nEnd Sub\nPrivate Sub Sfx1_Done(ByVal Name As String)\n  Debug.Print "done "; Name\nEnd Sub\n')];
      p.startupForm = 'Form1';
      p.forms[0].controls.push(newControl(p.forms[0], 'SoundFX', { left: 0, top: 0 }, null));
      const out: string[] = [];
      session = new RunSession(p, new InlineFormHost(container), {
        debugPrint: t => { out.push(t); }, onBreak: async () => 'end', onEnded: () => {},
        readFile: async () => { throw new VBRuntimeError(53); }, appPath: '/app', silent: true,
      }, 'ide');
      await session.start();
      await wait(200);
      expect(made).not.toHaveBeenCalled();
      expect(out).toEqual(['done blip']);
    } finally { vi.unstubAllGlobals(); }
  });
});
