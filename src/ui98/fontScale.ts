/**
 * The "Pixelated MS Sans Serif" font (98.css) is drawn for whole device pixels. At a display scale that is not a whole
 * number (125 % or 150 % in Windows, common on 4K screens) every fourth or second pixel row and column is doubled and the
 * text gets uneven strokes that are hard to read. There the font's name is pointed at Tahoma (the font of VB6's own dialogs
 * from Windows 2000 on), drawn smooth by the system; at 100 % and 200 % the pixel font stays.
 *
 * A later @font-face with the same family, weight and style wins over the earlier one in 98.css, so every place that names
 * the pixel font (the theme, the controls, a form's MS Sans Serif) follows without being touched.
 */

const STYLE_ID = 'w98-smooth-font';
const FAMILY = '"Pixelated MS Sans Serif"';
const SMOOTH_CSS =
  `@font-face { font-family: ${FAMILY}; font-style: normal; font-weight: 400; src: local("Tahoma"), local("Segoe UI"); }\n`
  + `@font-face { font-family: ${FAMILY}; font-style: normal; font-weight: 700; src: local("Tahoma Bold"), local("Tahoma-Bold"), local("Segoe UI Bold"); }\n`
  + 'html, body, body * { -webkit-font-smoothing: auto !important; }\n';

/** True when the pixel font would be scaled by a fraction (1.25, 1.5, 1.75 ...). */
export function needsSmoothFont(dpr: number): boolean {
  return Math.abs(dpr - Math.round(dpr)) > 0.01;
}

function apply(doc: Document, dpr: number): void {
  const existing = doc.getElementById(STYLE_ID);
  if (needsSmoothFont(dpr)) {
    if (existing) return;
    const s = doc.createElement('style');
    s.id = STYLE_ID;
    s.textContent = SMOOTH_CSS;
    doc.head.appendChild(s);   // last in the head: after theme.css, so its @font-face wins
  } else {
    existing?.remove();
  }
}

/** Picks the font for the current display scale and again when the window moves to a screen with another scale. */
export function watchFontScale(win: Window = window): void {
  const update = (): void => {
    apply(win.document, win.devicePixelRatio || 1);
    // a (resolution) query matches only the current ratio: it changes once the ratio does
    const mq = win.matchMedia?.(`(resolution: ${win.devicePixelRatio || 1}dppx)`);
    mq?.addEventListener('change', update, { once: true });
  };
  update();
}
