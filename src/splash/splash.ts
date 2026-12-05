// The splash window (splash.html): the version as VB6 showed it, major.minor ("0.10" for 0.10.0), and a 1998-style
// progress bar. The splash cannot know how far the IDE has got, so the bar fills on a clock, quickly at first and then
// slower and slower, never quite to the end (the main window closes the splash once the IDE is up), as the splash
// screens of the time did. The cubes, ball and sparkles are CSS animations in splash.html.
export const splashVersion = (version: string): string => version.split('.').slice(0, 2).join('.');

/** Blocks in the bar. */
export const SEGMENTS = 16;
/** How fast the bar fills: about two thirds after this many milliseconds. */
const PACE_MS = 1600;

/** The blocks shown `ms` after the splash opened: never all of them. */
export const blocksAt = (ms: number, segments = SEGMENTS): number =>
  Math.min(segments - 1, Math.floor(segments * (1 - Math.exp(-Math.max(0, ms) / PACE_MS))));

const STEPS = ['Loading the forms designer...', 'Loading the Toolbox...', 'Loading IntelliSense...', 'Starting the AI assistant...', 'Opening the IDE...'];
/** The status line for `blocks` of `segments` blocks. */
export const statusAt = (blocks: number, segments = SEGMENTS): string =>
  STEPS[Math.min(STEPS.length - 1, Math.floor((blocks / segments) * STEPS.length))];

if (typeof document !== 'undefined') {
  const version = document.getElementById('version');
  if (version) version.textContent = splashVersion(__APP_VERSION__);
  const bar = document.getElementById('progress');
  const status = document.getElementById('status');
  if (bar) {
    const ns = 'http://www.w3.org/2000/svg';
    const blocks: SVGRectElement[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(253 + i * 12.6));
      r.setAttribute('y', '319');
      r.setAttribute('width', '10');
      r.setAttribute('height', '12');
      r.setAttribute('class', 'seg');
      bar.appendChild(r);
      blocks.push(r);
    }
    const t0 = performance.now();
    let shown = -1;
    const tick = () => {
      const n = blocksAt(performance.now() - t0);
      if (n !== shown) {
        shown = n;
        blocks.forEach((b, i) => b.classList.toggle('on', i < n));
        if (status) status.textContent = statusAt(n);
      }
      if (n < SEGMENTS - 1) setTimeout(tick, 80);
    };
    tick();
  }
}
