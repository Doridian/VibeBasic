import { describe, expect, test } from 'vitest';
import { BUILTINS, CANONICAL_NAMES, CONSTANTS } from '../../../src/lang/builtins';
import { CONTROL_TYPES } from '../../../src/model/controls';
import type { ControlType } from '../../../src/model/types';
import { homeGroupIds, unclaimedConstants } from '../../../src/ide/intellisense/catalog/constants';
import { BUILTIN_TYPES, KEYWORDS, allBuiltins, allConstants, builtin, constantGroup, constantGroupOfProperty, signatureText } from '../../../src/ide/intellisense/catalog';

describe('the catalogue of built-in functions and statements', () => {
  test('every built-in the interpreter has is in the catalogue, with an explanation of at most 100 characters', () => {
    for (const key of BUILTINS.keys()) {
      const e = builtin(key);
      expect(e, key).toBeDefined();
      expect(e!.info.length, key).toBeGreaterThan(0);
      expect(e!.info.length, `${key}: ${e!.info}`).toBeLessThanOrEqual(100);
    }
    for (const e of [...allBuiltins(), ...KEYWORDS, ...BUILTIN_TYPES]) {
      expect(e.info.length, `${e.name}: ${e.info}`).toBeLessThanOrEqual(100);
    }
  });

  test('signatures agree with the interpreter: parameter names (params.ts) and argument counts', () => {
    for (const [key, b] of BUILTINS) {
      const sig = builtin(key)!.signature ?? [];
      const required = sig.filter(p => !p.optional && !p.paramArray).length;
      expect(required, `${key} required arguments`).toBe(b.minArgs);
      if (sig.some(p => p.paramArray)) expect(b.maxArgs, `${key} ParamArray`).toBeGreaterThan(sig.length - 1);
      else expect(sig.length, `${key} all arguments`).toBe(b.maxArgs);
      // InputBox names HelpFile and Context in params.ts but the interpreter takes at most five arguments, so only the first five are listed
      if (b.params) expect(sig.map(p => p.name.toLowerCase()), `${key} names`).toEqual(b.params.slice(0, sig.length).map(n => n.toLowerCase()));
    }
  });

  test('the statements the parser accepts are catalogued', () => {
    const names = ['MsgBox', 'Open', 'Close', 'Print #', 'Write #', 'Input #', 'Line Input #', 'Get', 'Put', 'Seek #', 'Kill',
      'FileCopy', 'Name', 'MkDir', 'RmDir', 'ChDir', 'ChDrive', 'ReDim', 'Erase', 'Load', 'Unload', 'Randomize', 'Beep',
      'On Error', 'Resume', 'Exit', 'End', 'Stop', 'Dim', 'Const', 'Static', 'Set', 'Call', 'Error', 'Print', 'Line', 'Circle'];
    for (const n of names) {
      const e = builtin(n);
      expect(e, n).toBeDefined();
      expect(e!.info, n).not.toBe('');
      expect(signatureText(e!).toLowerCase(), n).toContain(n.split(' ')[0].toLowerCase());
    }
    expect(signatureText(builtin('Open')!)).toBe('Open PathName For Mode [Access Access] [Shared | Lock Read | Write] As [#]FileNumber [Len = RecLen]');
    expect(signatureText(builtin('Kill')!)).toBe('Kill PathName');
  });

  test('lookup ignores case, and the function Seek is not the statement', () => {
    expect(builtin('msgbox')).toBe(builtin('MsgBox'));
    expect(builtin('Seek')!.kind).toBe('function');
    expect(builtin('Seek #')!.kind).toBe('statement');
    expect(builtin('NoSuchThing')).toBeUndefined();
  });

  test('the Mid statement is found as "Mid =", and Mid is still the function', () => {
    expect(signatureText(builtin('Mid =')!)).toBe('Mid(StringVar, Start, [Length]) = String');
    expect(builtin('Mid =')!.kind).toBe('statement');
    expect(builtin('Mid')!.kind).toBe('function');
  });

  test('signatureText writes VB6 style', () => {
    expect(signatureText(builtin('Mid')!)).toBe('Mid(String, Start, [Length]) As String');
    expect(signatureText(builtin('MsgBox')!)).toMatch(/^MsgBox\(Prompt, \[Buttons As VbMsgBoxStyle = vbOKOnly\], \[Title\]/);
    expect(signatureText(builtin('Now')!)).toBe('Now() As Date');
    expect(signatureText(builtin('Choose')!)).toBe('Choose(Index, Choice1, [ParamArray Choices]) As Variant');
    expect(signatureText(builtin('Erl')!)).toBe('Erl As Long');
  });

  test('the constant group ids are the ones the later tasks define', () => {
    const groups = new Set<string>();
    for (const e of allBuiltins()) for (const p of e.signature ?? []) if (p.constants) groups.add(p.constants);
    expect([...groups].sort()).toEqual(['compare', 'date-format', 'day-of-week', 'file-attributes', 'first-week', 'msgbox-buttons', 'strconv']);
  });

  test('every keyword the parser accepts is offered, and the types are the twelve', () => {
    for (const w of ['If', 'Then', 'Dim', 'ByVal', 'Preserve', 'WithEvents', 'Nothing']) expect(KEYWORDS.some(k => k.name === w), w).toBe(true);
    expect(KEYWORDS.some(k => /^(declare|lib|alias)$/i.test(k.name))).toBe(false);
    expect(BUILTIN_TYPES.map(t => t.name)).toEqual(['Boolean', 'Byte', 'Integer', 'Long', 'Single', 'Double', 'Currency', 'Decimal', 'Date', 'String', 'Variant', 'Object']);
  });
});

describe('the constant groups', () => {
  test('every interpreter constant is in exactly one group, with its value and an explanation', () => {
    expect(unclaimedConstants()).toEqual([]);
    const seen = new Set<string>();
    for (const id of homeGroupIds()) {
      for (const c of constantGroup(id)!.constants) {
        const key = c.name.toLowerCase();
        expect(seen.has(key), `${c.name} is in two groups`).toBe(false);
        seen.add(key);
        expect(CANONICAL_NAMES.get(key), key).toBe(c.name);
        expect(c.kind).toBe('constant');
        expect(c.value, c.name).toBeDefined();
        expect(c.info.length, `${c.name}: ${c.info}`).toBeGreaterThan(0);
        expect(c.info.length, `${c.name}: ${c.info}`).toBeLessThanOrEqual(100);
      }
    }
    expect([...seen].sort()).toEqual([...CONSTANTS.keys()].sort());
    expect(allConstants().length).toBe(CONSTANTS.size);
    expect(constantGroup('msgbox-buttons')!.constants.find(c => c.name === 'vbYesNo')!.value).toBe('4');
    expect(constantGroup('text-chars')!.constants.find(c => c.name === 'vbCrLf')!.value).toBe('Chr(13) & Chr(10)');
    expect(constantGroup('key-code')!.constants.find(c => c.name === 'vbKeyA')!.info).toBe('The key code of A');
  });

  test('every enum-valued property has a group whose constants match its enumValues values', () => {
    let count = 0;
    for (const [type, def] of Object.entries(CONTROL_TYPES)) {
      for (const p of def.props) {
        if (!p.enumValues) continue;
        const id = constantGroupOfProperty(type as ControlType, p.name);
        expect(id, `${type}.${p.name}`).toBeDefined();
        const g = constantGroup(id!)!;
        expect(g, id).toBeDefined();
        expect(g.constants.map(c => Number(c.value)), `${type}.${p.name}`).toEqual(p.enumValues.map(e => e.value));
        for (const c of g.constants) {
          expect(c.info.length, `${c.name}`).toBeGreaterThan(0);
          expect(c.info.length, `${c.name}: ${c.info}`).toBeLessThanOrEqual(100);
          // a name must be one the interpreter accepts, with the value shown
          if (!/^-?\d+$/.test(c.name)) expect(String(CONSTANTS.get(c.name.toLowerCase())), c.name).toBe(c.value);
        }
        count++;
      }
    }
    expect(count).toBeGreaterThan(300);
    expect(constantGroupOfProperty('Form', 'windowstate')).toBe('prop:Form.WindowState');
    expect(constantGroup('prop:Form.WindowState')!.constants.map(c => c.name)).toEqual(['vbNormal', 'vbMinimized', 'vbMaximized']);
    expect(constantGroup(constantGroupOfProperty('Form', 'BorderStyle')!)!.constants.map(c => c.name))
      .toEqual(['vbBSNone', 'vbFixedSingle', 'vbSizable', 'vbFixedDialog', 'vbFixedToolWindow', 'vbSizableToolWindow']);
    expect(constantGroupOfProperty('Label', 'Alignment')).toBe('alignment');
    expect(constantGroupOfProperty('Form', 'Caption')).toBeUndefined();
    const back = constantGroup(constantGroupOfProperty('Label', 'BackStyle')!)!.constants;
    expect(back.map(c => c.name)).toEqual(['vbTransparent', 'vbOpaque']);
    const border = constantGroup(constantGroupOfProperty('Line', 'BorderStyle')!)!.constants[0];
    expect(border.name).toBe('vbTransparent');
    expect(back[0].info).not.toBe(border.info);
    expect(back[0].info).toMatch(/background/);
    expect(border.info).toMatch(/border/);
    // a value VB6 names nothing for is its number with the Properties window label
    const shortcut = constantGroup(constantGroupOfProperty('Menu', 'Shortcut')!)!.constants;
    expect([shortcut[1].name, shortcut[1].info]).toEqual(['1', 'Ctrl+A']);
  });

  test("the built-ins' constant parameters name existing groups", () => {
    let n = 0;
    for (const e of allBuiltins()) {
      for (const p of e.signature ?? []) {
        if (!p.constants) continue;
        expect(constantGroup(p.constants), `${e.name}.${p.name}`).toBeDefined();
        n++;
      }
    }
    expect(n).toBeGreaterThan(5);
  });
});
