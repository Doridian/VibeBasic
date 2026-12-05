import { expect, test } from 'vitest';
import { addComponentsCmd, componentOf, loadedComponents, toolboxTools } from '../../src/model/components';
import { CONTROL_TYPES, getPropDef, newControl, newProject } from '../../src/model/controls';
import { parseProject, serializeProject } from '../../src/model/serialize';
import { describeProperty } from '../../src/ide/propertyInfo';
import { TOOLBOX_ICONS } from '../../src/ide/icons/toolboxIcons';

test('SoundFX is an invisible control of VBSOUND.OCX with its defaults', () => {
  const t = CONTROL_TYPES.SoundFX;
  expect(componentOf('SoundFX')).toBe('VBSOUND.OCX');
  expect(t.invisibleAtRuntime).toBe(true);
  expect([t.namePrefix, t.defaultEvent, t.defaultMember]).toEqual(['Sfx', 'Done', null]);
  expect(getPropDef('SoundFX', 'Sounds')?.kind).toBe('list');
  expect(getPropDef('SoundFX', 'Volume')?.default).toBe(100);
  expect(getPropDef('SoundFX', 'Mute')?.default).toBe(false);
  expect(getPropDef('SoundFX', 'MaxVoices')?.default).toBe(8);
  expect(getPropDef('SoundFX', 'Width')).toBeUndefined();
  expect(t.methods.map(m => m.name)).toEqual(['Play', 'PlayLoop', 'PlayNotes', 'Stop', 'IsPlaying', 'Define', 'SaveWav']);
  expect(describeProperty('Sounds')).toMatch(/name\|recipe/);
  expect(TOOLBOX_ICONS.SoundFX).toMatch(/^<svg/);
});

test('the Toolbox shows SoundFX only with its component checked, and adding one checks the component', () => {
  const p = newProject();
  expect(toolboxTools(p.components)).not.toContain('SoundFX');
  expect(toolboxTools([...p.components, 'VBSOUND.OCX'])).toContain('SoundFX');
  const cmd = addComponentsCmd(p, ['SoundFX'])!;
  cmd.do(p);
  expect(p.components).toContain('VBSOUND.OCX');
  cmd.undo(p);
  expect(p.components).not.toContain('VBSOUND.OCX');
});

test('a SoundFX and its Sounds survive saving and loading, and keep the component checked', () => {
  const p = newProject();
  const f = p.forms[0];
  const c = newControl(f, 'SoundFX', { left: 120, top: 120 }, null);
  c.props.Sounds = ['coin|coin', 'boom|explosion:length=1'];
  f.controls.push(c);
  const back = parseProject(serializeProject(p));
  const c2 = back.forms[0].controls.find(x => x.type === 'SoundFX')!;
  expect(c2.name).toBe('Sfx1');
  expect(c2.props.Sounds).toEqual(['coin|coin', 'boom|explosion:length=1']);
  expect(loadedComponents([], back)).toEqual(['VBSOUND.OCX']);
});
