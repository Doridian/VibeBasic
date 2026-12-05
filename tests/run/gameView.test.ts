// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { VBRuntimeError } from '../../src/lang/errors';
import { Empty, VBRef, type VBValue } from '../../src/lang/values';
import { newControl, newForm, newProject } from '../../src/model/controls';
import { KIND, decodeFrame, parseLook, textBox } from '../../src/model/game';
import type { Project, PropValue } from '../../src/model/types';
import { GameControl, SpriteObject, frameList } from '../../src/run/objects/gameControl';
import { InlineFormHost } from '../../src/run/inlineFormHost';
import { RunSession } from '../../src/run/session';

// --- the engine on its own: a fake host, the clock and the ticks driven by hand ----------------------------------------

function engine(props: Record<string, PropValue> = {}) {
  let clock = 1000;
  const raised: [string, VBValue[]][] = [];
  const sent: Record<string, PropValue>[] = [];
  const handlers: Record<string, (args: VBValue[]) => void> = {};
  const p: Record<string, PropValue> = { Running: true, FrameRate: 60, ScreenWidth: 0, ScreenHeight: 0, WorldWidth: 0, WorldHeight: 0, ...props };
  const g = new GameControl({
    props: p, name: 'Game1',
    raise: async (event, args) => { const v = args.map(a => a.value); raised.push([event, v]); handlers[event]?.(v); },
    send: x => { sent.push(x); },
    openMedia: () => Promise.reject(new VBRuntimeError(53)),
    loadPicture: async () => { throw new VBRuntimeError(53); },
    resolveAsset: () => null,
    imageSize: async () => [64, 32],
    sizePx: () => ({ w: 480, h: 360 }),
    now: () => clock,
    schedule: () => () => {},
  });
  const call = (name: string, ...args: VBValue[]) => g.call(name.toLowerCase(), args) as VBValue | Promise<VBValue>;
  const add = async (...args: VBValue[]) => (await call('AddSprite', ...args)) as SpriteObject;
  const step = async (ms = 1000 / 60) => { clock += ms; await g.tick(); };
  const lastFrame = () => decodeFrame([...sent].reverse().find(x => 'GameFrame' in x)?.GameFrame)!;
  g.start();
  return { g, call, add, step, raised, sent, handlers, lastFrame, props: p };
}

describe('GameView looks', () => {
  test('shapes, text, emoji and picture files', () => {
    expect(parseLook('rect:40x20:red')).toMatchObject({ kind: KIND.rect, w: 40, h: 20, color: 'red' });
    expect(parseLook('box:10')).toMatchObject({ kind: KIND.rect, w: 10, h: 10, color: 'white' });
    expect(parseLook('circle:16:#ff0')).toMatchObject({ kind: KIND.ellipse, w: 32, h: 32, color: '#ff0' });
    expect(parseLook('ellipse:40x10:blue')).toMatchObject({ kind: KIND.ellipse, w: 40, h: 10 });
    expect(parseLook('text:Score:20:yellow')).toMatchObject({ kind: KIND.text, text: 'Score', size: 20, color: 'yellow' });
    expect(parseLook('🚀')).toMatchObject({ kind: KIND.text, text: '🚀', size: 32 });
    expect(parseLook('img\\ship.png')).toMatchObject({ kind: KIND.image, file: 'img\\ship.png' });
    expect(parseLook('rect:40x20:notacolour!')).toMatchObject({ color: 'white' });
    expect(parseLook('circle:8:255')).toMatchObject({ color: '#ff0000' });   // "circle:8:" & RGB(255, 0, 0)
    expect(parseLook('box:8:&HFF0000&')).toMatchObject({ color: '#0000ff' });
    expect(textBox('AB', 10)).toEqual([12, 12]);
  });

  test('frame lists', () => {
    expect(frameList('0-3', 0)).toEqual([0, 1, 2, 3]);
    expect(frameList('3-1', 0)).toEqual([3, 2, 1]);
    expect(frameList('0,1,2,1', 0)).toEqual([0, 1, 2, 1]);
    expect(frameList('5', 4)).toEqual([1]);
    expect(frameList('x', 0)).toEqual([]);
  });
});

describe('GameView engine', () => {
  test('stopped: what the program draws or moves afterwards is still sent (a "Game over"), and only when it changed', async () => {
    const e = engine();
    await e.add('p', 'box:10', 10, 10);
    await e.step();
    e.call('Stop');
    const n = e.sent.length;
    e.g.emitIfChanged();
    expect(e.sent.length).toBe(n);   // nothing changed
    e.call('DrawText', 100, 100, 'Game over', 'red', 40);
    e.g.emitIfChanged();
    expect(e.sent.length).toBe(n + 1);
    expect(e.lastFrame().d).toEqual([['t', 100, 100, 'Game over', 'red', 40]]);
    e.g.emitIfChanged();
    expect(e.sent.length).toBe(n + 1);
  });

  test('sprites move by velocity and acceleration; the frame carries them in layer order', async () => {
    const e = engine();
    const a = await e.add('ball', 'circle:10:red', 100, 100);
    const b = await e.add('wall', 'rect:20x200:gray', 400, 100);
    a.setMember('VX', [], 120);
    a.setMember('AY', [], 600);
    b.setMember('Layer', [], -1);
    await e.step(100);
    expect(a.getMember('X', [])).toBeCloseTo(112);
    expect(a.getMember('VY', [])).toBeCloseTo(60);
    expect(a.getMember('Y', [])).toBeCloseTo(106);
    const f = e.lastFrame();
    expect(f.s.map(s => s[0])).toEqual([2, 1]);   // the wall (layer -1) is drawn first
    expect(f.scr).toEqual([480, 360]);
    expect(f.s[1].slice(0, 6)).toEqual([1, KIND.ellipse, 112, 106, 20, 20]);
  });

  test('Tick gets DeltaTime (at most 0.1 s); the draw list is the last tick\'s', async () => {
    const e = engine();
    e.handlers.Tick = () => { void e.call('DrawText', 10, 20, 'Hi', 'yellow'); };
    await e.step(16);
    await e.step(500);
    const ticks = e.raised.filter(r => r[0] === 'Tick').map(r => r[1][0] as number);
    expect(ticks[0]).toBeCloseTo(0.016);
    expect(ticks[1]).toBe(0.1);
    expect(e.lastFrame().d).toEqual([['t', 10, 20, 'Hi', 'yellow', 16]]);
  });

  test('Collision is raised once when two sprites start to overlap (older sprite first); circles collide as circles', async () => {
    const e = engine();
    const p = await e.add('player', 'circle:10', 0, 0);
    await e.add('rock', 'circle:10', 30, 0);
    await e.add('corner', 'rect:10x10', 15, 15);   // touches neither circle's round edge yet: its box would
    p.setMember('VX', [], 600);
    await e.step(10);   // x 6: 24 apart, radii sum 20 -> no
    expect(e.raised.filter(r => r[0] === 'Collision')).toEqual([]);
    await e.step(10);   // x 12: 18 apart -> collides
    await e.step(10);   // still overlapping: no second event
    const hits = e.raised.filter(r => r[0] === 'Collision').map(r => r[1].map(v => (v as SpriteObject).getMember('Name', [])));
    expect(hits).toEqual([['player', 'rock']]);
  });

  test('MoveTo travels at its speed and raises Arrived; Remove takes a sprite out of the frame', async () => {
    const e = engine();
    const s = await e.add('unit', 'box:10', 0, 0);
    s.callMethod('MoveTo', [100, 0, 500]);
    expect(s.getMember('Moving', [])).toBe(true);
    await e.step(100);
    expect(s.getMember('X', [])).toBeCloseTo(50);
    await e.step(100);
    expect(s.getMember('X', [])).toBe(100);
    expect(e.raised.some(r => r[0] === 'Arrived')).toBe(true);
    s.callMethod('Remove', []);
    await e.step();
    expect(e.lastFrame().s).toEqual([]);
    expect(s.getMember('Removed', [])).toBe(true);
  });

  test('keys: KeyDown while held, KeyPressed and KeyReleased for one tick; blur lets go of every key', async () => {
    const e = engine();
    const key = (code: number, down: number) => e.g.applyState({ UserAction: JSON.stringify({ verb: 'key', code, down, shift: 0 }) });
    key(37, 1);
    expect(e.call('KeyDown', 37)).toBe(true);
    expect(e.call('KeyPressed', 37)).toBe(true);
    await e.step();
    expect(e.call('KeyPressed', 37)).toBe(false);
    expect(e.call('KeyDown', 37)).toBe(true);
    key(37, 0);
    expect(e.call('KeyReleased', 37)).toBe(true);
    key(32, 1);
    e.g.applyState({ UserAction: JSON.stringify({ verb: 'blur' }) });
    expect(e.call('KeyDown', 32)).toBe(false);
    expect(e.raised.filter(r => r[0] === 'KeyDown').map(r => r[1][0])).toEqual([37, 32]);
  });

  test('camera: Follow centres on a sprite inside the world; mouse positions are world positions', async () => {
    const e = engine({ WorldWidth: 1000, WorldHeight: 360 });
    const p = await e.add('hero', 'box:10', 600, 200);
    await e.call('Follow', p);
    await e.step();
    expect(e.lastFrame().cam).toEqual([360, 0, 1]);
    p.setMember('X', [], 950);
    await e.step();
    expect(e.lastFrame().cam[0]).toBe(520);   // clamped to the world's right edge
    e.g.applyState({ UserAction: JSON.stringify({ verb: 'mouse', kind: 'down', button: 1, shift: 0, x: 10, y: 20 }) });
    expect(e.g.get('MouseX')).toBe(530);
    expect(e.g.get('MouseButton')).toBe(1);
    expect(e.raised.find(r => r[0] === 'MouseDown')![1]).toEqual([1, 0, 530, 20]);
  });

  test('a fixed logical screen; queries Sprite, Sprites, Count, Touching, SpriteAt, Nearest', async () => {
    const e = engine({ ScreenWidth: 320 });
    expect(e.g.screen()).toEqual([320, 240]);
    await e.add('rock', 'box:10', 10, 10);
    const r2 = await e.add('rock', 'box:10', 100, 10);
    const p = await e.add('player', 'box:10', 104, 12);
    r2.setMember('Tag', [], 'enemy');
    expect(e.call('Count', 'rock')).toBe(2);
    expect(e.call('Count', 'ENEMY')).toBe(1);
    expect(e.call('Count')).toBe(3);
    expect((e.call('Sprite', 'player') as SpriteObject).s).toBe(p.s);
    expect(e.call('Sprite', 'nobody')).toMatchObject({ kind: 'nothing' });
    expect((e.call('Touching', p, 'rock') as SpriteObject).s).toBe(r2.s);
    expect((e.call('SpriteAt', 11, 11) as SpriteObject).getMember('X', [])).toBe(10);
    expect((e.call('Nearest', 'rock', 0, 0) as SpriteObject).getMember('X', [])).toBe(10);
    expect(e.call('Nearest', 'rock', 0, 0, 5)).toMatchObject({ kind: 'nothing' });
    await e.call('Remove', 'rock');
    expect(e.call('Count')).toBe(1);
  });

  test('sprite members: edges, Speed / Direction, own properties, a missing one is error 438', async () => {
    const e = engine();
    const s = await e.add('ship', 'rect:40x20', 100, 100);
    expect([s.getMember('Left', []), s.getMember('Top', []), s.getMember('Right', []), s.getMember('Bottom', [])]).toEqual([80, 90, 120, 110]);
    s.setMember('Scale', [], 2);
    expect(s.getMember('Width', [])).toBe(80);
    s.setMember('Left', [], 0);
    expect(s.getMember('X', [])).toBe(40);
    s.setMember('Angle', [], 90);
    s.setMember('Speed', [], 50);   // no velocity yet: along Angle
    expect(s.getMember('VY', [])).toBeCloseTo(50);
    s.setMember('Direction', [], 180);
    expect(s.getMember('VX', [])).toBeCloseTo(-50);
    s.setMember('Health', [], 3);
    expect(s.getMember('Health', [])).toBe(3);
    expect(() => s.getMember('Ammo', [])).toThrow(/438|Ammo/);
    expect(s.callMethod('DistanceTo', [40, 130])).toBe(30);
    expect(s.callMethod('AngleTo', [40, 0])).toBe(270);
  });

  test('Stop holds the loop; ticks while the last Tick still runs are skipped', async () => {
    const e = engine();
    let release!: () => void;
    e.handlers.Tick = () => {};
    const slow = new Promise<void>(r => { release = r; });
    let first = true;
    const raise = (e.g as unknown as { h: { raise: (n: string, a: VBRef[]) => Promise<void> } }).h;
    const orig = raise.raise;
    raise.raise = async (n, a) => { if (n === 'Tick' && first) { first = false; await slow; } return orig(n, a); };
    const t1 = e.step();
    await e.step();   // skipped: the first is still running
    release();
    await t1;
    expect(e.raised.filter(r => r[0] === 'Tick').length).toBe(1);
    e.call('Stop');
    expect(e.g.get('Running')).toBe(false);
    await e.step();
    expect(e.raised.filter(r => r[0] === 'Tick').length).toBe(1);
    expect(Empty).toBe(Empty);
  });
});

// --- in a running program --------------------------------------------------------------------------------------------

let container: HTMLElement;
let session: RunSession | undefined;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); });
afterEach(() => { if (session && session.state !== 'ended') session.end(); session = undefined; document.body.innerHTML = ''; });
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));

async function run(code: string, ms: number, props: Record<string, PropValue> = {}) {
  const p: Project = newProject();
  p.forms = [newForm('Form1', code)];
  p.startupForm = 'Form1';
  const c = newControl(p.forms[0], 'GameView', { left: 0, top: 0, width: 4800, height: 3600 }, null);
  c.name = 'Game1'; Object.assign(c.props, props);
  p.forms[0].controls.push(c);
  const out: string[] = [];
  session = new RunSession(p, new InlineFormHost(container), {
    debugPrint: t => { out.push(t); }, onBreak: async () => 'end', onEnded: () => {},
    readFile: async () => { throw new VBRuntimeError(53); }, appPath: '/app',
  }, 'ide');
  await session.start();
  for (let i = 0; i < 20; i++) await wait();
  await wait(ms);
  return { out, el: container.querySelector<HTMLElement>(`[data-control-id="${c.id}"]`)! };
}

describe('GameView in a program', () => {
  test('VB code: AddSprite returns a Sprite, Tick moves it, Collision names both, Sprites() works with For Each', async () => {
    const r = await run([
      'Dim Ticks As Long, P As Sprite',
      'Private Sub Form_Load()',
      '  Set P = Game1.AddSprite("player", "circle:10:yellow", 50, 50)',
      '  P.VX = 600',
      '  Game1.AddSprite "rock", "🪨", 120, 50',
      '  Dim s',
      '  For Each s In Game1.Sprites()',
      '    Debug.Print s.Name; " "; s.Width',
      '  Next',
      '  For Each s In Game1.Sprites("nothing here")',
      '    Debug.Print "never"',
      '  Next',
      'End Sub',
      'Private Sub Game1_Tick(ByVal DeltaTime As Single)',
      '  Ticks = Ticks + 1',
      '  If Ticks = 3 Then Debug.Print "ticking"',
      'End Sub',
      'Private Sub Game1_Collision(ByVal A As Object, ByVal B As Object)',
      '  If B = "rock" Then Debug.Print A.Name; " hit "; B.Name: B.Remove',
      'End Sub', '',
    ].join('\n'), 400);
    expect(r.out.slice(0, 2)).toEqual(['player  20 ', 'rock  38.4 ']);
    expect(r.out).toContain('ticking');
    expect(r.out).toContain('player hit rock');
    expect(r.el.querySelector('canvas.game-canvas')).not.toBeNull();
  });

  test('one click on the canvas is one MouseDown, in the pixels of the game (not the twips of the window as well)', async () => {
    const r = await run([
      'Private Sub Game1_MouseDown(Button As Integer, Shift As Integer, X As Single, Y As Single)',
      '  Debug.Print "down"; Button; X; Y',
      'End Sub', '',
    ].join('\n'), 50);
    const canvas = r.el.querySelector('canvas')!;
    for (const type of ['mousedown', 'mouseup']) canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 30, clientY: 40 }));
    await wait(100);
    expect(r.out).toEqual(['down 1  30  40 ']);
  });

  test('the keys of the window reach KeyDown', async () => {
    const r = await run([
      'Private Sub Game1_Tick(ByVal DeltaTime As Single)',
      '  Static Done As Boolean',
      '  If Game1.KeyDown(vbKeyLeft) And Not Done Then Debug.Print "left": Done = True',
      'End Sub', '',
    ].join('\n'), 50);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 37 } as KeyboardEventInit));
    await wait(150);
    expect(r.out).toEqual(['left']);
  });
});
