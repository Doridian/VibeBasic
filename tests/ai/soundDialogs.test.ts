// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { showRequestDialog } from '../../src/ai/requestDialog';
import { SOUND_INSTRUCTION } from '../../src/ai/soundNotes';
import { wizardDialog } from '../../src/ai/wizardDialog';
import { newControl, newProject } from '../../src/model/controls';

const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === text)!;
const checkbox = (label: string) => {
  const el = [...document.querySelectorAll('label')].find(l => l.textContent === label)!;
  return document.getElementById(el.htmlFor) as HTMLInputElement;
};
const options = (codeMode: boolean, withSfx: boolean) => {
  const f = newProject().forms[0];
  if (withSfx) f.controls.push(newControl(f, 'SoundFX', { left: 0, top: 0 }, null));
  return { itemName: 'Form1', form: f, codeMode, vision: false, formPictureDefault: false, backend: {} as never, renderFormPicture: vi.fn(async () => null) };
};
afterEach(() => { document.body.innerHTML = ''; });

test('Ask AI: "Add sound effects" on a form, or in code when the form has a SoundFX', async () => {
  let p = showRequestDialog(document, options(false, false));
  const box = checkbox('Add sound effects (SoundFX)');
  expect([box.checked, box.disabled]).toEqual([false, false]);
  box.click();
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = 'Make it a game';
  button('Ask AI').click();
  expect(await p).toMatchObject({ sound: true });

  p = showRequestDialog(document, options(true, false));
  expect(checkbox('Add sound effects (SoundFX)').disabled).toBe(true);
  button('Cancel').click(); await p;

  p = showRequestDialog(document, options(true, true));
  expect(checkbox('Add sound effects (SoundFX)').disabled).toBe(false);
  (document.querySelector('.ai-prompt') as HTMLTextAreaElement).value = 'x';
  button('Ask AI').click();
  expect((await p)?.sound).toBeUndefined();
});

test('the wizard ticks Sound effects for a game, until the user decides', async () => {
  const r = wizardDialog(document);
  const desc = document.querySelector<HTMLTextAreaElement>('.aiw-desc')!;
  const type = (t: string) => { desc.value = t; desc.dispatchEvent(new Event('input', { bubbles: true })); };
  const sound = checkbox('Sound effects');
  type('A tip calculator');
  expect(sound.checked).toBe(false);
  type('A snake game');
  expect(sound.checked).toBe(true);
  expect(document.querySelector('.aiw-preview')!.textContent).toContain(SOUND_INSTRUCTION);
  sound.click();   // unticked by hand: stays off
  type('A snake game with levels');
  expect(sound.checked).toBe(false);
  button('Cancel').click();
  await r;
});

test('the wizard example "Space shooter with sound" ticks Sound effects', async () => {
  vi.resetModules();   // a first wizard of the session: no remembered choices
  const { EXAMPLES, wizardDialog } = await import('../../src/ai/wizardDialog');
  const r = wizardDialog(document);
  const select = [...document.querySelectorAll<HTMLSelectElement>('.dlg98 select')].find(s => [...s.options].some(o => o.text === 'Space shooter with sound'))!;
  select.value = String(EXAMPLES.findIndex(e => e.label === 'Space shooter with sound'));
  select.dispatchEvent(new Event('change'));
  expect(checkbox('Sound effects').checked).toBe(true);
  button('Cancel').click();
  await r;
});
