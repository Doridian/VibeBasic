// A small 1998-style animation for the AI waiting dialog (in the spirit of the Win98 "Copying files" dialog): a pixel-art
// robot at a Win98 desktop whose face shows what is happening (waiting for the server, thinking, writing, stalled, wrapping
// up), files that fly to a monitor and look like what is being generated (form, code, plan, text), and a taskbar that names
// it. The monitor types at the pace of the stream: it advances on tokens, not on time. Inline SVG, no images; the scene is
// laid out for the height the dialog gives it, and driven by one timer that `dispose` stops.

export type AiPhase = 'thinking' | 'writing';
/** What the answer being written is, for the flying files and the monitor. */
export type AiWork = 'form' | 'code' | 'plan' | 'text';

const TICK_MS = 90;
const W = 260, MIN_H = 96, MAX_H = 220;
const BORDER = 2;                               // the sunken edge around the scene
const BAR = 14;                                 // the taskbar
const SHEETS = 4;
const SHEET_STEP = 0.06;                        // how far a flying file gets per tick (0 to 1)
const SHEET_GAP = 4;                            // ticks between two launches
const STALL_TICKS = 30;                         // no tokens for this long: the robot looks at the clock
const SCREEN_W = 60, SCREEN_H = 40;
const FONT = `font-family="Tahoma,'MS Sans Serif',Arial,sans-serif" font-size="8"`;

const rect = (x: number, y: number, w: number, hh: number, fill: string, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${fill}" ${extra}/>`;
/** A raised Win98 button face. */
const raised = (x: number, y: number, w: number, hh: number) =>
  rect(x, y, w, hh, '#000') + rect(x, y, w - 1, hh - 1, '#fff') + rect(x + 1, y + 1, w - 2, hh - 2, '#808080') + rect(x + 1, y + 1, w - 3, hh - 3, '#c0c0c0');
/** A sunken Win98 field. */
const sunken = (x: number, y: number, w: number, hh: number, fill: string) =>
  rect(x, y, w, hh, '#fff') + rect(x, y, w - 1, hh - 1, '#808080') + rect(x + 1, y + 1, w - 2, hh - 2, fill);

interface Geo { h: number; ground: number; hx: number; hy: number; mx: number; my: number; cloudX: number; cloudY: number }
/** Where things stand in a scene `h` pixels high: robot and monitor sit on the taskbar, the sky above them takes the rest. */
function geometry(h: number): Geo {
  const ground = h - BAR, hy = ground - 56;
  return { h, ground, hx: 14, hy, mx: W - 80, my: ground - 66, cloudX: 72, cloudY: Math.max(3, hy - 30) };
}

/** The robot, drawn from the top left corner of its head. */
function robotMarkup(): string {
  let leds = '';
  for (let i = 0; i < 4; i++) leds += rect(10 + i * 6, 45, 4, 4, '#404040', 'class="ai-led"');
  const torso = rect(14, 34, 12, 3, '#000') + rect(15, 34, 10, 3, '#808080')
    + rect(-4, 37, 48, 19, '#000') + rect(-3, 38, 46, 18, '#c0c0c0') + rect(-3, 38, 46, 1, '#fff') + rect(-3, 38, 1, 18, '#fff') + rect(42, 38, 1, 18, '#808080')
    + rect(7, 43, 26, 8, '#000') + leds;
  const eye = (x: number) => rect(x, 8, 12, 12, '#000') + rect(x + 1, 9, 10, 10, '#fff')
    + rect(x + 4, 12, 4, 4, '#000080', 'class="ai-pupil"') + rect(x + 1, 9, 10, 0, '#808080', 'class="ai-lid"');
  const head = rect(-4, 11, 4, 12, '#000') + rect(-3, 12, 3, 10, '#808080') + rect(40, 11, 4, 12, '#000') + rect(40, 12, 3, 10, '#808080')
    + rect(19, -7, 2, 7, '#000') + rect(16, -13, 8, 7, '#000') + rect(17, -12, 6, 5, '#808000', 'class="ai-bulb"') + rect(18, -11, 2, 1, '#fff')
    // radio waves beside the antenna while the server is being reached
    + rect(12, -12, 1, 5, '#fff', 'class="ai-wave"') + rect(27, -12, 1, 5, '#fff', 'class="ai-wave"')
    + rect(9, -14, 1, 9, '#fff', 'class="ai-wave"') + rect(30, -14, 1, 9, '#fff', 'class="ai-wave"')
    + rect(0, 0, 40, 34, '#000') + rect(1, 1, 38, 32, '#c0c0c0') + rect(1, 1, 38, 1, '#fff') + rect(1, 1, 1, 32, '#fff') + rect(38, 1, 1, 32, '#808080') + rect(1, 32, 38, 1, '#808080')
    + eye(6) + eye(22)
    + rect(6, 4, 12, 2, '#000', 'class="ai-brow"') + rect(22, 4, 12, 2, '#000', 'class="ai-brow"')
    + rect(12, 25, 16, 2, '#000', 'class="ai-mouth"')
    + `<g class="ai-zig" opacity="0">${rect(12, 26, 4, 2, '#000')}${rect(16, 24, 4, 2, '#000')}${rect(20, 26, 4, 2, '#000')}${rect(24, 24, 4, 2, '#000')}</g>`
    + rect(-9, 4, 2, 3, '#00ffff', 'class="ai-sweat" opacity="0"') + rect(47, 4, 2, 3, '#00ffff', 'class="ai-sweat" opacity="0"');
  return torso + `<g class="ai-head">${head}</g>`;
}

/** The monitor, drawn from its top left corner; the screen is a group of SCREEN_W x SCREEN_H at (6, 6). */
function monitorMarkup(): string {
  return rect(0, 0, 72, 56, '#000') + rect(1, 1, 70, 54, '#c0c0c0') + rect(1, 1, 70, 1, '#fff') + rect(1, 1, 1, 54, '#fff') + rect(70, 1, 1, 54, '#808080') + rect(1, 54, 70, 1, '#808080')
    + rect(5, 5, 62, 42, '#fff') + rect(5, 5, 61, 41, '#808080') + rect(6, 6, SCREEN_W, SCREEN_H, '#000')
    + '<g class="ai-screen" transform="translate(6 6)"></g>'
    + rect(8, 50, 6, 2, '#808080') + rect(16, 50, 6, 2, '#808080') + rect(60, 50, 4, 2, '#008000', 'class="ai-power"')
    + rect(28, 56, 16, 4, '#808080') + rect(16, 60, 40, 5, '#000') + rect(17, 61, 38, 3, '#c0c0c0');
}

/** A flying file, 16 x 15 at most: a tiny form window, or a sheet of code, checklist or text. */
function sheetArt(kind: AiWork): string {
  if (kind === 'form') {
    return rect(0, 0, 16, 13, '#000') + rect(1, 1, 14, 11, '#c0c0c0') + rect(1, 1, 14, 3, '#000080') + rect(12, 2, 2, 1, '#c0c0c0')
      + rect(3, 6, 7, 2, '#fff') + rect(9, 9, 5, 2, '#808080');
  }
  let lines = '';
  if (kind === 'code') lines = rect(2, 3, 6, 1, '#000080') + rect(4, 5, 5, 1, '#000') + rect(4, 7, 6, 1, '#008000') + rect(4, 9, 3, 1, '#000') + rect(2, 11, 5, 1, '#000080');
  else if (kind === 'plan') for (let i = 0; i < 3; i++) lines += rect(2, 3 + i * 4, 2, 2, '#008000') + rect(5, 3 + i * 4, 5, 1, '#000');
  else for (let i = 0; i < 5; i++) lines += rect(2, 3 + i * 2, [8, 8, 6, 8, 4][i], 1, '#000');
  return rect(0, 0, 12, 15, '#000') + rect(1, 1, 10, 13, '#fff') + lines;
}

const LINE_W = [26, 34, 22, 40, 30, 14, 36, 24, 42, 18];
const LINE_INDENT = [0, 6, 6, 12, 12, 6, 6, 0, 0, 6];
const LINE_COLOR = ['#000080', '#000', '#008000', '#000', '#000', '#000080', '#000', '#000080', '#008000', '#000'];
const PER_LINE = 6;                             // steps it takes to type one line
/** The controls that appear on the monitor's form, one by one: [x, y, w, h, markup]. */
const CONTROLS: [number, number, number, number, string][] = [
  [4, 11, 16, 2, rect(4, 11, 16, 2, '#000')],
  [24, 9, 30, 7, sunken(24, 9, 30, 7, '#fff')],
  [4, 21, 12, 2, rect(4, 21, 12, 2, '#000')],
  [24, 19, 30, 7, sunken(24, 19, 30, 7, '#fff')],
  [4, 30, 5, 5, rect(4, 30, 5, 5, '#000') + rect(5, 31, 3, 3, '#fff') + rect(11, 32, 9, 2, '#000')],
  [25, 30, 14, 8, raised(25, 30, 14, 8)],
  [42, 30, 14, 8, raised(42, 30, 14, 8)],
];

/** What the monitor shows: a prompt (`work` null), or the answer so far as `step` tokens of a form, code, a plan or text. */
function screenArt(work: AiWork | null, step: number, tick: number, thinking: boolean): string {
  if (!work) {
    let out = rect(4, 4, 2, 2, '#00ff00') + rect(6, 6, 2, 2, '#00ff00') + rect(8, 8, 2, 2, '#00ff00') + rect(6, 10, 2, 2, '#00ff00') + rect(4, 12, 2, 2, '#00ff00');
    if (tick % 8 < 4) out += rect(12, 12, 6, 2, '#00ff00');
    if (thinking) for (let i = 0; i < 3; i++) out += rect(12 + i * 6, 22, 3, 3, Math.floor(tick / 3) % 4 > i ? '#00ff00' : '#004000');
    return out;
  }
  if (work === 'form') {
    const shown = Math.min(CONTROLS.length, Math.floor(step / 5) % (CONTROLS.length + 3) + 1);
    let out = rect(0, 0, SCREEN_W, SCREEN_H, '#c0c0c0') + rect(0, 0, SCREEN_W, 7, '#000080') + rect(2, 2, 14, 2, '#fff') + rect(53, 1, 5, 5, '#c0c0c0');
    for (let i = 0; i < shown; i++) out += `<g class="ai-line">${CONTROLS[i][4]}</g>`;
    // the newest control is selected, as in the form designer
    const [x, y, w, hh] = CONTROLS[shown - 1];
    for (const [cx, cy] of [[x - 2, y - 2], [x + w, y - 2], [x - 2, y + hh], [x + w, y + hh]]) out += rect(cx, cy, 2, 2, '#000080');
    return out;
  }
  const n = Math.floor(step / PER_LINE), part = ((step % PER_LINE) + 1) / PER_LINE;
  const pitch = work === 'plan' ? 9 : 5, rows = work === 'plan' ? 4 : 7;
  const first = Math.max(0, n - rows + 1);
  let out = rect(0, 0, SCREEN_W, SCREEN_H, '#fff');
  for (let i = first; i <= n; i++) {
    const k = i % LINE_W.length, y = (work === 'plan' ? 6 : 3) + (i - first) * pitch;
    const x = work === 'plan' ? 13 : 3 + (work === 'code' ? LINE_INDENT[k] : 0);
    const full = work === 'text' ? LINE_W[k] + 8 : LINE_W[k];
    const w = i < n ? full : Math.max(2, Math.round(full * part));
    if (work === 'plan') out += rect(4, y - 2, 6, 6, '#000') + rect(5, y - 1, 4, 4, '#fff') + (i < n ? rect(6, y, 2, 2, '#008000') : '');
    out += rect(x, y, w, 2, work === 'code' ? LINE_COLOR[k] : '#000', 'class="ai-line"');
    if (i === n && tick % 4 < 3) out += rect(x + w + 1, y - 1, 2, 4, '#000');
  }
  return out;
}

/** The Start button's face and label, raised or held down. */
function startFace(down: boolean): string {
  const d = down ? 1 : 0;
  const face = down ? rect(2, 3, 36, 10, '#fff') + rect(2, 3, 35, 9, '#000') + rect(3, 4, 34, 8, '#808080') + rect(4, 5, 33, 7, '#c0c0c0') : raised(2, 3, 36, 10);
  return face + rect(5 + d, 5 + d, 2, 2, '#ff0000') + rect(8 + d, 5 + d, 2, 2, '#008000') + rect(5 + d, 8 + d, 2, 2, '#0000ff') + rect(8 + d, 8 + d, 2, 2, '#ffff00')
    + `<text x="${13 + d}" y="${11 + d}" ${FONT} font-weight="bold" fill="#000">Start</text>`;
}

/** An entry of the Start menu: one with `sub` opens a submenu (an empty one says so), `sep` draws a line above it. */
interface MenuItem { label: string; sub?: MenuItem[]; sep?: boolean; off?: boolean }
const leaves = (...labels: string[]): MenuItem[] => labels.map(label => ({ label }));
const EMPTY_MENU: MenuItem[] = [{ label: '(Empty)', off: true }];
const START_MENU: MenuItem[] = [
  { label: 'Programs', sub: [
    { label: 'Accessories', sub: [{ label: 'Games', sub: leaves('FreeCell', 'Hearts', 'Minesweeper', 'Solitaire') }, ...leaves('Calculator', 'Notepad', 'Paint')] },
    { label: 'StartUp', sub: [] },
    ...leaves('Internet Explorer', 'MS-DOS Prompt', 'VibeBasic', 'Windows Explorer'),
  ] },
  { label: 'Favorites', sub: [{ label: 'Channels', sub: [] }, { label: 'Links', sub: [] }, ...leaves('My Documents')] },
  { label: 'Documents', sub: leaves('My Documents', 'Form1.frm', 'Project1.vbp', 'Readme.txt') },
  { label: 'Settings', sub: leaves('Control Panel', 'Printers', 'Taskbar & Start Menu...', 'Folder Options...') },
  { label: 'Find', sub: leaves('Files or Folders...', 'Computer...', 'On the Internet...', 'People...') },
  ...leaves('Help', 'Run...'),
  { label: 'Shut Down...', sep: true },
];
const ROW = 9, SEP = 3, BANNER = 10;

const INK: Record<string, string> = {
  k: '#000', w: '#fff', g: '#808080', s: '#c0c0c0', r: '#ff0000', m: '#800000', y: '#ffff00', o: '#808000',
  b: '#000080', B: '#0000ff', n: '#008000', G: '#00ff00', c: '#00ffff', t: '#008080',
};
/** Pixel art from rows of ink letters ('.' leaves a pixel open), one rect per run of a colour. */
function pixels(x: number, y: number, art: string): string {
  let out = '';
  art.split(' ').forEach((row, r) => {
    for (let c = 0; c < row.length;) {
      let end = c + 1;
      while (end < row.length && row[end] === row[c]) end++;
      if (row[c] !== '.') out += rect(x + c, y + r, end - c, 1, INK[row[c]]);
      c = end;
    }
  });
  return out;
}
const GROUP_ICON = '.kkk.... kyyykkk. kyyyyyyk kykkkkkk kykbbbbk kykwwwwk kkkwwwwk ..kkkkkk';
const DOCS_ICON = '..kkkk.. .kkwwkk. kykwwkkk kykkkkyk kyyyyyyk kyyyyyyk kkkkkkkk';
/** The 8 x 8 icons of the Start menu, by label; an entry without one gets a plain folder or window. */
const MENU_ICONS: Record<string, string> = {
  'Programs': GROUP_ICON, 'Accessories': GROUP_ICON, 'Games': GROUP_ICON, 'StartUp': GROUP_ICON,
  'Favorites': '.kkk.... kyyykkk. kyyyByyk kyBBBBBk kyyBBByk kyByyByk kkkkkkkk',
  'Documents': DOCS_ICON, 'My Documents': DOCS_ICON,
  'Settings': '..k.k... .kkgkk.. kkgggkk. .kgwgk.. kkgggkk. .kkgkk.. ..k.k...',
  'Find': '.kkk.... kcwck... kwcck... kccck... .kkkk... ....kk.. .....kk. ......kk',
  'Help': 'kkkkkkk. kmyyyyyk kmybbyyk kmyyybyk kmyybyyk kmyyyyyk kmyybyyk kkkkkkk.',
  'Run...': 'kkkkkkkk kbbbbbbk kssssssk kswwwwsk kswwwwsk kssssssk kkkkkkkk',
  'Shut Down...': 'kkkkkkkk kssssssk ksttttsk kstyytsk ksttttsk kssssssk kkkkkkkk .kkkkkk.',
  'Internet Explorer': '..BBBB.. .BB..BB. BB....BB BBBBBBBB BB...... .BB..BB. ..BBBB..',
  'MS-DOS Prompt': 'kkkkkkkk kbbbbbwk kkkkkkkk kwkkkkkk kkwkkkkk kwkkwwkk kkkkkkkk',
  'VibeBasic': 'kkkkkkkk kbbbbbbk kssssssk krrssBBk krrssBBk kssyyssk kssyyssk kkkkkkkk',
  'Windows Explorer': '.kkk.... kyyykkk. kyyyyyyk kyykkkyk kykcckyk kykcckkk kkkkkkk. ......kk',
  'Calculator': 'kkkkkkk. kwwwwwk. ksssssk. kskskrk. ksssssk. kskskrk. kkkkkkk.',
  'Notepad': '.k.k.k.. kkkkkkk. kwwwwwk. kwbbbwk. kwwwwwk. kwbbbwk. kwwwwwk. kkkkkkk.',
  'Paint': '......kk .....kyk ....kyk. ...ksk.. ..krk... .krrk... .krk.... .kk.....',
  'FreeCell': 'kkkkkkkk kwwwwwwk kwwrrwwk kwrrrrwk kwrrrrwk kwwrrwwk kwwwwwwk kkkkkkkk',
  'Hearts': '........ .rr..rr. rwrrrrrr rrrrrrrr .rrrrrr. ..rrrr.. ...rr...',
  'Minesweeper': 'k..k..k. .kkkkk.. .kwkkk.. kkkkkkk. .kkkkk.. .kkkkk.. k..k..k.',
  'Solitaire': 'kkkkkkkk kwwwwwwk kwwkkwwk kwkkkkwk kwkkkkwk kwwkkwwk kwkkkkwk kkkkkkkk',
  'Form1.frm': 'kkkkkkkk kbbbbbbk kssssssk kswwwssk kssssssk ksssggsk kkkkkkkk',
  'Project1.vbp': 'kkkkkk.. kwwwwkk. kwrrwwk. kwrrwwk. kwwBBwk. kwwBBwk. kwwwwwk. kkkkkkk.',
  'Readme.txt': 'kkkkk... kwwwkk.. kwwwwk.. kwkkwk.. kwwwwk.. kwkkwk.. kwwwwk.. kkkkkk..',
  'Control Panel': 'kkkkkkkk kbbbbbbk kssssssk ksrsssBk ksrsnsBk ksssnssk kkkkkkkk',
  'Printers': '..kkkk.. ..kwwk.. .kkwwkk. kssssssk ksssssGk kkkkkkkk .kwwwwk. .kkkkkk.',
  'Taskbar & Start Menu...': 'kkkkkkkk kttttttk kttttttk kttttttk kssssssk krsggssk kkkkkkkk',
  'Folder Options...': '.kkk.... kyyykkk. kyyyyyrk kyyyyrrk kryyrryk kyrrryyk kkkrkkkk',
  'Files or Folders...': 'kkkkk... kwwwkk.. kwwkkkk. kwkcckk. kwkcck.. kwwkkkk. kkkk.kkk ......kk',
  'Computer...': '.kkkkkk. .kcccck. .kcccck. .kkkkkk. ..kkkk.. kkkkkkkk kssssGsk kkkkkkkk',
  'On the Internet...': '..kkkk.. .kBnnBk. kBnnBBBk kBBnBBnk kBBBBnnk .kBBnnk. ..kkkk..',
  'People...': '..kkkk.. ..kyyk.. ..kyyk.. ...kk... .kBBBBk. kBBBBBBk kBBBBBBk kkkkkkkk',
};

interface MenuPanel { x: number; y: number; w: number; h: number; items: MenuItem[]; prefix: number[]; hi: number }
const rowTop = (p: MenuPanel, i: number): number => p.y + 2 + i * ROW + p.items.slice(0, i + 1).filter(it => it.sep).length * SEP;
/** The open menus for `path` (the highlighted entry at each level): each submenu cascades to the right of its entry, or to
 *  the left when the scene has no room there, and is kept above the taskbar. */
function menuPanels(path: number[], ground: number): MenuPanel[] {
  const panels: MenuPanel[] = [];
  let items = START_MENU;
  for (let level = 0; ; level++) {
    const w = (level ? 0 : BANNER) + 26 + Math.ceil(Math.max(...items.map(it => it.label.length)) * 4.3);
    const h = 4 + items.length * ROW + items.filter(it => it.sep).length * SEP;
    const up = panels[level - 1];
    let x = 2, y = ground - h;
    if (up) {
      x = up.x + up.w - 3;
      if (x + w > W) x = Math.max(0, up.x - w + 3);
      y = Math.max(1, Math.min(ground - h, rowTop(up, up.hi) - 2));
    }
    panels.push({ x, y, w, h, items, prefix: path.slice(0, level), hi: path[level] ?? -1 });
    const next = items[path[level]]?.sub;
    if (!next) return panels;
    items = next.length ? next : EMPTY_MENU;
  }
}

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The Start menu as it stands open (`path` null: closed, nothing drawn), with the Start button held down under it. */
function menuMarkup(path: number[] | null, g: Geo): string {
  if (!path) return '';
  let out = `<g transform="translate(0 ${g.ground})">${startFace(true)}</g>`;
  menuPanels(path, g.ground).forEach((p, level) => {
    const left = p.x + 2 + (level ? 0 : BANNER), width = p.x + p.w - 3 - left;
    out += `<g data-ai-menu="">${raised(p.x, p.y, p.w, p.h)}`;
    if (!level) {
      out += rect(p.x + 2, p.y + 2, BANNER - 1, p.h - 5, '#000080')
        + `<text transform="translate(${p.x + 9} ${p.y + p.h - 6}) rotate(-90)" ${FONT} font-weight="bold" fill="#fff">VibeBasic<tspan font-weight="normal" fill="#c0c0c0">98</tspan></text>`;
    }
    p.items.forEach((it, i) => {
      const y = rowTop(p, i), lit = i === p.hi && !it.off;
      const ink = it.off ? '#808080' : lit ? '#fff' : '#000';
      if (it.sep) out += rect(left + 1, y - 2, width - 2, 1, '#808080') + rect(left + 1, y - 1, width - 2, 1, '#fff');
      if (lit) out += rect(left, y, width, ROW, '#000080');
      // its own icon, or a folder for a submenu and a small window for a program
      if (MENU_ICONS[it.label]) out += pixels(left + 2, y + (MENU_ICONS[it.label].length < 70 ? 1 : 0), MENU_ICONS[it.label]);
      else if (it.sub) out += rect(left + 2, y + 1, 4, 2, '#000') + rect(left + 3, y + 2, 2, 1, '#ffff00') + rect(left + 2, y + 2, 8, 6, '#000') + rect(left + 3, y + 3, 6, 4, '#ffff00');
      else if (!it.off) out += rect(left + 2, y + 1, 8, 7, '#000') + rect(left + 3, y + 2, 6, 5, '#fff') + rect(left + 3, y + 2, 6, 1, '#000080');
      out += `<text x="${left + 13}" y="${y + 7}" ${FONT} fill="${ink}">${escapeText(it.label)}</text>`;
      if (it.sub) { const ax = left + width - 6; out += rect(ax, y + 2, 1, 5, ink) + rect(ax + 1, y + 3, 1, 3, ink) + rect(ax + 2, y + 4, 1, 1, ink); }
      out += `<rect data-ai-item="${[...p.prefix, i].join('.')}"${it.sub || it.off ? '' : ' data-ai-leaf=""'} x="${left}" y="${y}" width="${width}" height="${ROW}" fill="transparent"/>`;
    });
    out += '</g>';
  });
  return out;
}

function sceneMarkup(g: Geo): string {
  let bubbles = '', sheets = '', dots = '';
  for (let i = 0; i < 3; i++) bubbles += `<rect class="ai-bubble" width="${2 + i}" height="${2 + i}" fill="#fff" stroke="#000" stroke-width="1" opacity="0"/>`;
  for (let i = 0; i < SHEETS; i++) sheets += '<g class="ai-sheet" opacity="0"></g>';
  for (let i = 0; i < 3; i++) dots += rect(9 + i * 10, 9, 5, 5, '#c0c0c0', 'class="ai-dot"');
  const sky = (cls: string) => `<g class="${cls}">${rect(4, 0, 10, 3, '#1a9a9a')}${rect(10, -2, 6, 2, '#1a9a9a')}${rect(0, 3, 22, 4, '#1a9a9a')}</g>`;
  const cloud = rect(2, 0, 40, 22, '#000') + rect(0, 2, 44, 18, '#000') + rect(2, 1, 40, 20, '#fff') + rect(1, 2, 42, 18, '#fff') + dots
    // the idea: a light bulb
    + `<g class="ai-idea" opacity="0">${rect(16, 2, 12, 12, '#000')}${rect(17, 3, 10, 10, '#ffff00')}${rect(19, 5, 2, 3, '#fff')}${rect(18, 14, 8, 5, '#000')}${rect(19, 14, 6, 4, '#808080')}</g>`;
  const taskbar = rect(0, 0, W, BAR, '#c0c0c0') + rect(0, 1, W, 1, '#fff')
    + startFace(false)
    + sunken(42, 3, 112, 10, '#dfdfdf') + `<text class="ai-task" x="46" y="11" ${FONT} font-weight="bold" fill="#000"></text>`
    + sunken(W - 36, 3, 34, 10, '#c0c0c0') + `<text class="ai-clock" x="${W - 19}" y="11" ${FONT} text-anchor="middle" fill="#000"></text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${g.h}" viewBox="0 0 ${W} ${g.h}" shape-rendering="crispEdges" aria-hidden="true" style="position:absolute;left:${BORDER}px;top:${BORDER}px">`
    + rect(0, 0, W, g.h, '#008080') + sky('ai-sky') + sky('ai-sky')
    + `<g class="ai-robot" transform="translate(${g.hx} ${g.hy})">${robotMarkup()}</g>`
    + `<g transform="translate(${g.mx} ${g.my})">${monitorMarkup()}</g>`
    + bubbles + `<g class="ai-cloud" transform="translate(${g.cloudX} ${g.cloudY})" opacity="0">${cloud}</g>`
    + sheets
    + `<g transform="translate(0 ${g.ground})">${taskbar}</g>`
    + '<g class="ai-menus" style="user-select:none"></g>'
    + `<rect data-ai-start="" x="2" y="${g.ground + 3}" width="36" height="10" fill="transparent"/>`
    + '</svg>';
}

const reducedMotion = (doc: Document): boolean => {
  try { return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; } catch { return false; }
};

const STILL_TICK = 5;
const TASK_LABEL: Record<AiWork, string> = { form: 'Designing the form', code: 'Writing code', plan: 'Making the plan', text: 'Writing the answer' };

export interface AiAnimation {
  el: HTMLElement;
  /** Called for every piece of the reply that streams in: the kind of piece it is. The monitor types at this pace. */
  setPhase(p: AiPhase): void;
  /** What the answer being written is (null: not known yet). */
  setWork(w: AiWork | null): void;
  /** Wrap up was pressed: the robot hurries. */
  setHurry(on: boolean): void;
  dispose(): void;
}

/** The element goes into the dialog and takes the height its row gives it; `dispose` stops the timer. */
export function createAiAnimation(doc: Document): AiAnimation {
  const el = doc.createElement('div');
  el.className = 'ai-anim';
  el.style.cssText = `position:relative;flex:0 0 ${W + 2 * BORDER}px;width:${W + 2 * BORDER}px;min-height:${MIN_H + 2 * BORDER}px;align-self:stretch;box-sizing:border-box;`
    + 'background:#008080;overflow:hidden;box-shadow:inset -1px -1px #fff,inset 1px 1px #808080,inset -2px -2px #dfdfdf,inset 2px 2px #000';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'The AI is working');

  let phase: AiPhase = 'thinking';
  let work: AiWork | null = null;
  let started = false, hurry = false;
  let tick = 0, tokens = 0, seen = 0, step = 0, idle = 0, sinceLaunch = SHEET_GAP;
  const flying: { t: number; kind: AiWork }[] = [];

  let geo = geometry(MIN_H);
  let parts!: ReturnType<typeof find>;
  const find = () => {
    const all = (sel: string) => [...el.querySelectorAll<SVGElement>(sel)];
    const one = (sel: string) => el.querySelector<SVGElement>(sel)!;
    return {
      robot: one('.ai-robot'), head: one('.ai-head'), pupils: all('.ai-pupil'), lids: all('.ai-lid'), brows: all('.ai-brow'), mouth: one('.ai-mouth'),
      zig: one('.ai-zig'), sweat: all('.ai-sweat'), bulb: one('.ai-bulb'), waves: all('.ai-wave'), leds: all('.ai-led'), bubbles: all('.ai-bubble'),
      cloud: one('.ai-cloud'), dots: all('.ai-dot'), idea: one('.ai-idea'), sheets: all('.ai-sheet'), screen: one('.ai-screen'), power: one('.ai-power'),
      sky: all('.ai-sky'), task: one('.ai-task'), clock: one('.ai-clock'), menus: one('.ai-menus'),
    };
  };
  let screenShown = '';
  // The Start menu: the highlighted entry at each level while it is open, null while it is closed.
  let menu: number[] | null = null;
  const setMenu = (next: number[] | null): void => {
    if (String(next) === String(menu)) return;
    menu = next;
    parts.menus.innerHTML = menuMarkup(menu, geo);
  };
  const build = (h: number): void => {
    geo = geometry(h);
    el.innerHTML = sceneMarkup(geo);
    parts = find();
    screenShown = '';
    parts.menus.innerHTML = menuMarkup(menu, geo);
  };
  const itemPath = (t: Element): number[] | null => t.getAttribute('data-ai-item')?.split('.').map(Number) ?? null;
  const onMouseDown = (e: MouseEvent): void => {
    const t = e.target as Element | null;
    if (!t || !el.contains(t) || !t.closest) setMenu(null);
    else if (t.hasAttribute('data-ai-start')) setMenu(menu ? null : []);
    else if (t.hasAttribute('data-ai-leaf')) setMenu(null);
    else if (itemPath(t)) setMenu(itemPath(t));
    else if (!t.closest('[data-ai-menu]')) setMenu(null);
  };
  const onMouseOver = (e: MouseEvent): void => {
    const path = menu && itemPath(e.target as Element);
    if (path) setMenu(path);
  };
  doc.addEventListener('mousedown', onMouseDown);
  el.addEventListener('mouseover', onMouseOver);

  type Mood = 'waiting' | 'thinking' | 'writing' | 'stalled' | 'hurry';
  const mood = (): Mood => (!started ? 'waiting' : hurry ? 'hurry' : idle > STALL_TICKS ? 'stalled' : phase);

  const render = (): void => {
    const p = parts, m = mood();
    const flowing = started && idle < 4;
    const idea = m === 'thinking' && tick % 60 >= 50;
    const attr = (e: Element, name: string, v: string | number) => e.setAttribute(name, String(v));
    const show = (e: Element, on: boolean) => attr(e, 'opacity', on ? 1 : 0);

    // The face: where the eyes look, the lids, the brows, the mouth.
    let dx = 0, dy = 0, lid = 0, mouth: [number, number, number, number] = [12, 25, 16, 2];
    let brows: [number, number][] = [[0, 0], [0, 0]];   // [dy, angle] of the left and right brow
    let bulb = '#808000', lit = '#ffff00', bob = 0, shake = 0;
    if (m === 'waiting') {
      dx = [-3, 0, 3, 0][Math.floor(tick / 10) % 4];
      lid = tick % 34 < 2 ? 10 : 0;
      bulb = tick % 10 < 5 ? '#ffff00' : '#808000';
    } else if (m === 'thinking') {
      [dx, dy] = idea ? [0, -1] : Math.floor(tick / 20) % 3 === 2 ? [-2, -3] : [3, -3];
      lid = !idea && tick % 22 < 2 ? 10 : 0;
      brows = idea ? [[-2, 0], [-2, 0]] : [[0, 0], [-2, -8]];
      mouth = idea ? [17, 23, 6, 5] : [14 + [0, 2, 4, 2][Math.floor(tick / 5) % 4], 25, 8, 2];
      bulb = idea ? '#ffff00' : tick % 8 < 4 ? '#00ffff' : '#00a0a0';
      lit = '#00ffff';
    } else if (m === 'writing') {
      [dx, dy] = [3, [-1, 0, 1, 0][Math.floor(tick / 4) % 4]];
      lid = tick % 30 < 2 ? 10 : 0;
      if (flowing) { mouth = [13, 24, 14, [2, 5, 3, 6][tick % 4]]; bob = Math.floor(tick / 2) % 2; }
      bulb = flowing && tick % 2 ? '#00ff00' : '#008000';
      lit = '#00ff00';
    } else if (m === 'stalled') {
      [dx, dy] = Math.floor(tick / 15) % 2 ? [0, 0] : [3, 3];   // at you, then at the clock
      lid = 4;
      brows = [[1, 0], [1, 0]];
      mouth = [15, 25, 10, 2];
      bulb = tick % 12 < 6 ? '#ffff00' : '#808000';
    } else {
      [dx, dy] = [3, tick % 2];
      brows = [[0, -12], [0, 12]];
      bulb = tick % 4 < 2 ? '#ff0000' : '#800000';
      lit = '#ff0000';
      shake = [-1, 0, 1, 0][tick % 4];
    }
    p.pupils.forEach((e, i) => { attr(e, 'x', 10 + i * 16 + dx); attr(e, 'y', 12 + dy); });
    p.lids.forEach(e => attr(e, 'height', lid));
    p.brows.forEach((e, i) => attr(e, 'transform', `translate(0 ${brows[i][0]}) rotate(${brows[i][1]} ${12 + i * 16} 5)`));
    (['x', 'y', 'width', 'height'] as const).forEach((a, i) => attr(p.mouth, a, mouth[i]));
    show(p.mouth, m !== 'hurry'); show(p.zig, m === 'hurry');
    p.sweat.forEach((e, i) => { show(e, m === 'hurry'); attr(e, 'y', 2 + ((tick * 2 + i * 9) % 22)); });
    attr(p.bulb, 'fill', bulb);
    const wave = Math.floor(tick / 3) % 3;
    p.waves.forEach((e, i) => show(e, m === 'waiting' && wave > (i < 2 ? 0 : 1)));
    attr(p.head, 'transform', `translate(${shake} ${bob})`);
    // The chest lights run back and forth in the colour of what the robot does; they stand still when nothing comes in.
    const led = [0, 1, 2, 3, 2, 1][Math.floor(tick / 2) % 6];
    p.leds.forEach((e, i) => attr(e, 'fill', m !== 'stalled' && i === led ? lit : '#404040'));

    // Thinking: small bubbles lead to a thought cloud whose dots count up; now and then an idea lights up.
    const thinking = m === 'thinking';
    const from = [geo.hx + 44, geo.hy - 4], to = [geo.cloudX - 5, geo.cloudY + 19];
    const trail = Math.floor(tick / 4) % 5;
    p.bubbles.forEach((e, i) => {
      const t = (i + 0.5) / 3;
      attr(e, 'x', Math.round(from[0] + (to[0] - from[0]) * t)); attr(e, 'y', Math.round(from[1] + (to[1] - from[1]) * t));
      show(e, thinking && i < trail);
    });
    show(p.cloud, thinking);
    show(p.idea, idea);
    p.dots.forEach((e, i) => { show(e, !idea); attr(e, 'fill', Math.floor(tick / 3) % 4 > i ? '#000080' : '#c0c0c0'); });

    // Files in flight: an arc from the robot to the monitor, as high as the sky allows.
    const x0 = geo.hx + 48, y0 = geo.hy + 12, x1 = geo.mx + 6, y1 = geo.my + 18;
    const arc = Math.max(8, Math.min(70, (y0 + y1) / 2 - 12));
    p.sheets.forEach((e, i) => {
      const s = flying[i];
      if (!s) { show(e, false); return; }
      if (e.getAttribute('data-kind') !== s.kind) { e.innerHTML = sheetArt(s.kind); e.setAttribute('data-kind', s.kind); }
      const x = Math.round(x0 + s.t * (x1 - x0)), y = Math.round(y0 + s.t * (y1 - y0) - arc * 4 * s.t * (1 - s.t));
      attr(e, 'transform', `translate(${x} ${y})`);
      show(e, true);
    });

    // The monitor: a prompt until the answer starts, then the answer so far.
    const art = screenArt(started && phase === 'writing' ? work ?? 'text' : null, step, tick, thinking);
    if (art !== screenShown) { screenShown = art; p.screen.innerHTML = art; }
    attr(p.power, 'fill', flowing && tick % 2 ? '#00ff00' : '#008000');

    p.sky.forEach((e, i) => {
      const x = Math.round((tick * (i ? 0.3 : 0.5) + i * 140) % (W + 30)) - 26;
      attr(e, 'transform', `translate(${x} ${i ? Math.max(20, Math.round(geo.ground * 0.32)) : 6})`);
    });
    const task = m === 'waiting' ? 'Dialing up...' : m === 'hurry' ? 'Wrapping up' : m === 'stalled' ? 'Waiting...' : m === 'thinking' ? 'Thinking...' : TASK_LABEL[work ?? 'text'];
    if (p.task.textContent !== task) p.task.textContent = task;
    const now = new Date();
    const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (p.clock.textContent !== clock) p.clock.textContent = clock;
  };

  /** One step of the scene: tokens that came in since the last one move the monitor on and launch a file. */
  const advance = (): void => {
    tick++;
    const fresh = tokens - seen;
    seen = tokens;
    idle = fresh > 0 ? 0 : idle + 1;
    sinceLaunch++;
    for (const s of flying) s.t += SHEET_STEP;
    while (flying.length && flying[0].t >= 1) flying.shift();
    if (fresh > 0 && phase === 'writing') {
      step += Math.min(fresh, 3);
      if (sinceLaunch >= SHEET_GAP && flying.length < SHEETS) { flying.push({ t: 0, kind: work ?? 'text' }); sinceLaunch = 0; }
    }
    render();
  };
  const setAttr = (): void => { el.dataset.phase = phase; el.classList.toggle('ai-anim-writing', phase === 'writing'); };

  let timer: ReturnType<typeof setInterval> | null = null;
  const mq = (() => { try { return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null; } catch { return null; } })();
  const stop = (): void => { if (timer !== null) { clearInterval(timer); timer = null; } };
  const sync = (): void => {
    stop();
    if (reducedMotion(doc)) { tick = STILL_TICK; render(); return; }
    timer = setInterval(advance, TICK_MS);
  };
  const onMotionChange = (): void => sync();
  mq?.addEventListener?.('change', onMotionChange);

  // The scene follows the height its row in the dialog gives it (the numbers beside it grow as the answer comes in).
  const fit = (): void => {
    const h = Math.max(MIN_H, Math.min(MAX_H, Math.floor(el.clientHeight) - 2 * BORDER));
    if (h !== geo.h) { build(h); render(); }
  };
  const Observer = doc.defaultView?.ResizeObserver;
  const observer = Observer ? new Observer(fit) : null;
  observer?.observe(el);

  build(MIN_H); setAttr(); render(); sync();
  return {
    el,
    setPhase(p) {
      started = true; tokens++;
      if (p !== phase) { phase = p; setAttr(); }
      render();
    },
    setWork(w) { if (w !== work) { work = w; render(); } },
    setHurry(on) { if (on !== hurry) { hurry = on; render(); } },
    dispose() { stop(); observer?.disconnect(); mq?.removeEventListener?.('change', onMotionChange); doc.removeEventListener('mousedown', onMouseDown); },
  };
}
