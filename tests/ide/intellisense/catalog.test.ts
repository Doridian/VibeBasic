import { describe, expect, test } from 'vitest';
import { BUILTINS, CANONICAL_NAMES, CONSTANTS } from '../../../src/lang/builtins';
import { CONTROL_TYPES } from '../../../src/model/controls';
import type { ControlType } from '../../../src/model/types';
import { homeGroupIds, unclaimedConstants } from '../../../src/ide/intellisense/catalog/constants';
import { BUILTIN_TYPES, KEYWORDS, allBuiltins, allConstants, allObjectTypes, builtin, constantGroup, constantGroupOfProperty, controlMembers, globalObject, objectType, signatureText } from '../../../src/ide/intellisense/catalog';
import { COLLECTION_MEMBERS } from '../../../src/lang/builtins/collection';
import { ERR_MEMBERS, ErrObject } from '../../../src/lang/builtins/err';
import { DICTIONARY_MEMBERS, FILE_MEMBERS, FILE_SYSTEM_OBJECT_MEMBERS, FOLDER_MEMBERS, FS_ITEMS_MEMBERS, TEXT_STREAM_MEMBERS, VBDictionary } from '../../../src/lang/builtins/scripting';
import { APP_MEMBERS, AppObject, PICTURE_MEMBERS, PictureObject, SCREEN_MEMBERS, ScreenObject } from '../../../src/run/objects/appObjects';
import { CLIPBOARD_MEMBERS, OBJECT_LIST_MEMBERS } from '../../../src/run/objects/globalObjects';
import { PRINTER_MEMBERS } from '../../../src/run/objects/printerObject';
import { ADO_RECORDSET_MEMBERS, DAO_RECORDSET_MEMBERS, FIELDS_MEMBERS, FIELD_MEMBERS } from '../../../src/run/data/recordset';
import { ADO_CONNECTION_MEMBERS, COMMAND_MEMBERS, DATABASE_MEMBERS, PARAMETERS_MEMBERS, PARAMETER_MEMBERS } from '../../../src/run/data/dbObjects';
import { describeProperty } from '../../../src/ide/propertyInfo';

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

describe('the catalogue of objects and control members', () => {
  const names = (type: string): string[] => objectType(type)!.members.map(m => m.name.toLowerCase()).filter(n => !n.startsWith('_')).sort();
  const same = (list: readonly string[]): string[] => list.map(n => n.toLowerCase()).filter(n => !n.startsWith('_')).sort();

  test("each object's catalogued members equal the members its run time implements", () => {
    const runtime: Record<string, readonly string[]> = {
      Collection: COLLECTION_MEMBERS, Dictionary: DICTIONARY_MEMBERS, FileSystemObject: FILE_SYSTEM_OBJECT_MEMBERS, File: FILE_MEMBERS,
      Folder: FOLDER_MEMBERS, Files: FS_ITEMS_MEMBERS, Folders: FS_ITEMS_MEMBERS, TextStream: TEXT_STREAM_MEMBERS,
      Connection: ADO_CONNECTION_MEMBERS, Recordset: ADO_RECORDSET_MEMBERS, DAORecordset: DAO_RECORDSET_MEMBERS, Database: DATABASE_MEMBERS,
      Command: COMMAND_MEMBERS, Parameter: PARAMETER_MEMBERS, Parameters: PARAMETERS_MEMBERS, Field: FIELD_MEMBERS, Fields: FIELDS_MEMBERS,
      ErrObject: ERR_MEMBERS, App: APP_MEMBERS, Screen: SCREEN_MEMBERS, Clipboard: CLIPBOARD_MEMBERS, Printer: PRINTER_MEMBERS,
      Printers: OBJECT_LIST_MEMBERS, Forms: OBJECT_LIST_MEMBERS, Picture: PICTURE_MEMBERS,
    };
    for (const [type, list] of Object.entries(runtime)) expect(names(type), type).toEqual(same(list));
    // Debug has no object at run time: the parser takes Debug.Print and Debug.Assert
    expect(names('Debug')).toEqual(['assert', 'print']);
    expect(allObjectTypes().map(t => t.name).sort()).toEqual([...Object.keys(runtime), 'Debug'].sort());
  });

  test('the member lists the run time exports are the members its objects answer', () => {
    const app = new AppObject({ title: 'T', path: '', exeName: 'x' });
    for (const n of APP_MEMBERS) expect(app.hasMember(n), n).toBe(true);
    expect(app.hasMember('nothere')).toBe(false);
    const screen = new ScreenObject();
    for (const n of SCREEN_MEMBERS) expect(screen.hasMember(n), n).toBe(true);
    const err = new ErrObject();
    for (const n of ERR_MEMBERS) expect(err.hasMember(n) || ['clear', 'raise'].includes(n), n).toBe(true);
    for (const n of PICTURE_MEMBERS) expect(new PictureObject(null).hasMember(n), n).toBe(true);
    const dict = new VBDictionary();
    for (const n of ['item', 'count', 'comparemode', 'key']) expect(dict.hasMember(n), n).toBe(true);
    for (const n of FIELD_MEMBERS) expect(n.length).toBeGreaterThan(0);
  });

  test('every control type\'s run-time properties, methods and events have an explanation', () => {
    for (const [type, def] of Object.entries(CONTROL_TYPES)) {
      const members = controlMembers(type as ControlType);
      for (const p of def.props.filter(p => p.runtime !== 'none')) {
        const e = members.find(m => m.kind === 'property' && m.name === p.name);
        expect(e, `${type}.${p.name}`).toBeDefined();
        expect(e!.info.length, `${type}.${p.name}`).toBeGreaterThan(0);
        expect(describeProperty(p.name).length, `${p.name}: ${e!.info}`).toBeLessThanOrEqual(130);
      }
      expect(members.filter(m => m.kind === 'method').map(m => m.name), type).toEqual(def.methods.map(m => m.name));
      expect(members.filter(m => m.kind === 'event').map(m => m.name), type).toEqual(def.events.map(m => m.name));
      for (const e of members) {
        expect(e.info.length, `${type}.${e.name}`).toBeGreaterThan(0);
        if (e.kind !== 'property') expect(e.info.length, `${type}.${e.name}: ${e.info}`).toBeLessThanOrEqual(100);
        for (const p of e.signature ?? []) if (p.constants) expect(constantGroup(p.constants), `${type}.${e.name}.${p.name}`).toBeDefined();
      }
    }
    const show = controlMembers('Form').find(m => m.name === 'Show')!;
    expect(signatureText(show)).toBe('Show([Modal], [OwnerForm])');
    expect(show.signature![0].constants).toBe('form-show');
    expect(signatureText(controlMembers('TextBox').find(m => m.name === 'KeyDown')!)).toBe('KeyDown(KeyCode As Integer, Shift As Integer)');
    expect(controlMembers('Form').find(m => m.name === 'Move')!.signature!.map(p => p.name)).toEqual(['Left', 'Top', 'Width', 'Height']);
  });

  test("every explanation of an object member is at most 100 characters, and each parameter group and type exists", () => {
    const plain = new Set(['String', 'Long', 'Single', 'Boolean', 'Date', 'Variant', 'Integer']);
    for (const t of allObjectTypes()) {
      expect(t.info.length, t.name).toBeLessThanOrEqual(100);
      if (t.defaultMember) expect(t.members.some(m => m.name === t.defaultMember), `${t.name} default`).toBe(true);
      for (const m of t.members) {
        expect(m.info.length, `${t.name}.${m.name}`).toBeGreaterThan(0);
        expect(m.info.length, `${t.name}.${m.name}: ${m.info}`).toBeLessThanOrEqual(100);
        if (m.returns) expect(plain.has(m.returns) || objectType(m.returns), `${t.name}.${m.name} returns ${m.returns}`).toBeTruthy();
        for (const p of m.signature ?? []) if (p.constants) expect(constantGroup(p.constants), `${t.name}.${m.name}.${p.name}`).toBeDefined();
      }
    }
  });

  test("Recordset.Fields returns Fields and Fields' default member returns Field", () => {
    const rs = objectType('Recordset')!;
    expect(rs.members.find(m => m.name === 'Fields')!.returns).toBe('Fields');
    expect(objectType('DAORecordset')!.members.find(m => m.name === 'Fields')!.returns).toBe('Fields');
    const fields = objectType('Fields')!;
    expect(fields.defaultMember).toBe('Item');
    expect(fields.members.find(m => m.name === fields.defaultMember)!.returns).toBe('Field');
    expect(objectType('Field')!.defaultMember).toBe('Value');
    expect(objectType('Parameters')!.members.find(m => m.name === 'Item')!.returns).toBe('Parameter');
    expect(objectType('FileSystemObject')!.members.find(m => m.name === 'GetFile')!.returns).toBe('File');
    expect(objectType('Folder')!.members.find(m => m.name === 'Files')!.returns).toBe('Files');
    expect(objectType('Files')!.members.find(m => m.name === 'Item')!.returns).toBe('File');
  });

  test("the Data control's Recordset is the DAO one; an Adodc's and an ADODB.Recordset's are ADO", () => {
    expect(controlMembers('Data').find(e => e.name === 'Recordset')?.returns).toBe('DAORecordset');
    expect(controlMembers('Data').find(e => e.name === 'Database')?.returns).toBe('Database');
    expect(controlMembers('Adodc').find(e => e.name === 'Recordset')?.returns).toBe('Recordset');
    expect(objectType('ADODB.Recordset')).toBe(objectType('Recordset'));
    expect(objectType('Recordset')!.members.some(m => m.name === 'Open')).toBe(true);
    expect(objectType('DAORecordset')!.members.some(m => m.name === 'Open')).toBe(false);
    expect(objectType('DAORecordset')!.members.some(m => m.name === 'FindFirst')).toBe(true);
    expect(controlMembers('PictureBox').find(e => e.name === 'Picture')?.returns).toBe('Picture');
  });

  test('names code uses find the types: aliases and the global objects', () => {
    expect(objectType('Scripting.Dictionary')).toBe(objectType('dictionary'));
    expect(objectType('Scripting.FileSystemObject')?.name).toBe('FileSystemObject');
    expect(objectType('Nothing')).toBeUndefined();
    expect(globalObject('Err')).toBe('ErrObject');
    expect(globalObject('APP')).toBe('App');
    expect(globalObject('x')).toBeUndefined();
    for (const g of ['err', 'app', 'screen', 'clipboard', 'printer', 'printers', 'forms', 'debug']) expect(objectType(globalObject(g)!), g).toBeDefined();
    expect(builtin('Err')!.returns).toBe('ErrObject');
    expect(builtin('LoadPicture')!.returns).toBe('Picture');
    expect(objectType('Picture')).toBeDefined();
  });
});
