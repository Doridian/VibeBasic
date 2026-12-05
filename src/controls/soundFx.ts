// SoundFX renderer (VBSOUND.OCX, VibeBasic's own sound generator). Invisible at run time; in the designer a speaker icon, like the
// Timer. The sounds are played by the run session (run/objects/soundControl.ts), not by the window.
import type { Ctx, Renderer } from './render';

const SPEAKER_SVG = '<svg viewBox="0 0 32 32" width="32" height="32" xmlns="http://www.w3.org/2000/svg">'
  + '<path d="M4.5 12.5h5l7-6v19l-7-6h-5z" fill="#c0c0c0" stroke="#000" stroke-width="1.2"/>'
  + '<rect x="4.5" y="12.5" width="5" height="7" fill="#808080"/>'
  + '<path d="M20 12.5c1.6 2 1.6 5 0 7M23 10c3 3.5 3 8.5 0 12M26 7.5c4.3 5 4.3 12 0 17" stroke="#000080" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
  + '</svg>';

export function soundFxIcon(c: Ctx): Renderer {
  return { build() { c.el.innerHTML = SPEAKER_SVG; }, patch() { /* the icon is fixed */ } };
}
