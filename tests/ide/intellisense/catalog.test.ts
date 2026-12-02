import { describe, expect, test } from 'vitest';
import { BUILTINS } from '../../../src/lang/builtins';
import { BUILTIN_TYPES, KEYWORDS, allBuiltins, builtin, signatureText } from '../../../src/ide/intellisense/catalog';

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
