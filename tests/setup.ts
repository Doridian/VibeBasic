// Every test file starts on a Mac (the jsdom user agent names the OS the tests run on); a test of another platform sets it
// with setPlatform and puts it back.
import { setPlatform } from '../src/platform';

setPlatform('mac', false);

// A code window (CodeMirror) that loses focus when a test clears the page updates itself 10 ms later. On a slow CI runner
// that timer could fire after the file's jsdom window is gone ("this.win.requestAnimationFrame is not a function"), so each
// file waits a little at its end, while the window still exists.
afterAll(async () => {
  if (typeof document === 'undefined') return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  await new Promise(r => setTimeout(r, 30));
});
