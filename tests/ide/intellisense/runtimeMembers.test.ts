// @vitest-environment jsdom
// The member lists the run-time files export are what the live objects answer: every listed name is accepted (never error 438,
// "object doesn't support this"), and a name outside the list is refused. The catalogue is compared with these lists in catalog.test.ts.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Backend } from '../../../src/backend/backend';
import { newControl, newForm, newProject, CONTROL_TYPES } from '../../../src/model/controls';
import type { ControlDef, ControlType } from '../../../src/model/types';
import { Program } from '../../../src/lang/interp/program';
import { VBRuntimeError } from '../../../src/lang/errors';
import { Nothing } from '../../../src/lang/values';
import { COLLECTION_MEMBERS, VBCollection } from '../../../src/lang/builtins/collection';
import { ERR_MEMBERS, ErrObject } from '../../../src/lang/builtins/err';
import { DICTIONARY_MEMBERS, FILE_MEMBERS, FILE_SYSTEM_OBJECT_MEMBERS, FOLDER_MEMBERS, FS_ITEMS_MEMBERS, TEXT_STREAM_MEMBERS, VBDictionary } from '../../../src/lang/builtins/scripting';
import { APP_MEMBERS, AppObject, PICTURE_MEMBERS, PictureObject, SCREEN_MEMBERS, ScreenObject } from '../../../src/run/objects/appObjects';
import { CLIPBOARD_MEMBERS, ClipboardObject, OBJECT_LIST_MEMBERS, ObjectList } from '../../../src/run/objects/globalObjects';
import { PRINTER_MEMBERS, PrinterObject } from '../../../src/run/objects/printerObject';
import { ControlObject } from '../../../src/run/objects/controlObject';
import { PatchQueue } from '../../../src/run/patchQueue';
import { ADO_RECORDSET_MEMBERS, DAO_RECORDSET_MEMBERS, FIELDS_MEMBERS, FIELD_MEMBERS } from '../../../src/run/data/recordset';
import { ADO_CONNECTION_MEMBERS, COMMAND_MEMBERS, DATABASE_MEMBERS, PARAMETERS_MEMBERS, PARAMETER_MEMBERS } from '../../../src/run/data/dbObjects';
import { InlineFormHost } from '../../../src/run/inlineFormHost';
import { RunSession } from '../../../src/run/session';
import { TestHost } from '../../lang/testHost';
import { FakeDb } from '../../run/fakeDb';

const BOGUS = 'ZzNoSuchMember';
/** Members that end or destroy the object come last, so the others still find it whole. */
const LAST = new Set(['close', 'delete', 'deletefile', 'deletefolder', 'removeall', 'clear', 'cancel']);
const ordered = (list: readonly string[]): string[] => [...list.filter(n => !LAST.has(n)), ...list.filter(n => LAST.has(n))];

/** The error number of calling a member of a directly built object (0: none). */
function errorOf(o: { getMember(n: string, a: never[]): unknown; callMethod(n: string, a: never[]): unknown }, name: string): number {
  for (const f of [() => o.getMember(name, []), () => o.callMethod(name, [])]) {
    try { void Promise.resolve(f()).catch(() => {}); return 0; } catch (e) { if (e instanceof VBRuntimeError && e.number === 438) continue; return e instanceof VBRuntimeError ? e.number : -1; }
  }
  return 438;
}

describe('objects built directly', () => {
  const direct = (o: Parameters<typeof errorOf>[0], list: readonly string[]) => {
    for (const n of ordered(list)) expect(errorOf(o, n), n).not.toBe(438);
    expect(errorOf(o, BOGUS), BOGUS).toBe(438);
  };

  test('Collection, Dictionary, Clipboard', () => {
    direct(new VBCollection(), COLLECTION_MEMBERS);
    direct(new VBDictionary(), DICTIONARY_MEMBERS);
    direct(new ClipboardObject(() => undefined), CLIPBOARD_MEMBERS);
    for (const n of ['getdata', 'setdata']) expect(errorOf(new ClipboardObject(() => undefined), n), n).toBe(438);
  });

  test('App, Screen, Err, Picture, Forms / Printers lists, Printer', () => {
    const app = new AppObject({ title: 'T', path: '', exeName: 'x' });
    for (const n of APP_MEMBERS) expect(app.hasMember(n) || n === 'logevent', n).toBe(true);
    expect(errorOf(app, 'logevent')).not.toBe(438);
    expect(app.hasMember(BOGUS)).toBe(false);
    const screen = new ScreenObject();
    for (const n of SCREEN_MEMBERS) expect(screen.hasMember(n), n).toBe(true);
    expect(screen.hasMember(BOGUS)).toBe(false);
    const err = new ErrObject();
    for (const n of ERR_MEMBERS) expect(errorOf(err, n), n).not.toBe(438);
    expect(errorOf(err, BOGUS)).toBe(438);
    const pic = new PictureObject(null);
    for (const n of PICTURE_MEMBERS) expect(pic.hasMember(n), n).toBe(true);
    expect(pic.hasMember(BOGUS)).toBe(false);
    const list = new ObjectList('Forms', () => [], () => '', () => new VBRuntimeError(9));
    for (const n of OBJECT_LIST_MEMBERS) expect(list.hasMember(n), n).toBe(true);
    expect(list.hasMember(BOGUS)).toBe(false);
    const printer = new PrinterObject({ print: async () => {}, resolveAsset: () => null, title: () => 'T' });
    // Print, PSet, Line and Circle are drawing statements the interpreter sends to `graphics`, not members
    for (const n of PRINTER_MEMBERS) expect(printer.hasMember(n) || ['print', 'pset', 'line', 'circle'].includes(n), n).toBe(true);
    expect(printer.hasMember(BOGUS)).toBe(false);
  });
});

/** The probe of a VB expression: one line "name:error" for each name, a statement for a method, an assignment for a property. */
function probe(object: string, list: readonly string[], methods: ReadonlySet<string>, tag: string): string {
  const names = [BOGUS, ...ordered(list)];
  return names.map(n => `Err.Clear: ${methods.has(n) ? `${object}.${n}` : `v = TypeName(${object}.${n})`}: Debug.Print "${tag}.${n}:" & Err.Number`).join('\n');
}
const methodSet = (list: readonly string[], props: readonly string[]): Set<string> => new Set(list.filter(n => !props.includes(n)));
/** Checks the probe's output: every listed name answers with something other than 438, the bogus one with 438. */
function check(lines: string[], tag: string, list: readonly string[]): void {
  const got = new Map(lines.filter(l => l.startsWith(tag + '.')).map(l => [l.slice(tag.length + 1, l.lastIndexOf(':')), Number(l.slice(l.lastIndexOf(':') + 1))]));
  expect(got.get(BOGUS), `${tag}.${BOGUS}`).toBe(438);
  for (const n of list) {
    expect(got.has(n), `${tag}.${n} was probed`).toBe(true);
    expect(got.get(n), `${tag}.${n}`).not.toBe(438);
  }
}

test('Scripting objects: FileSystemObject, File, Folder, Files, Folders, TextStream', async () => {
  const host = new TestHost();
  host.fs.mkdirs('/app');
  const FSO_PROPS: string[] = [];
  const fileProps = ['name', 'path', 'parentfolder', 'datelastmodified', 'datecreated', 'datelastaccessed', 'attributes', 'size', 'shortname', 'shortpath', 'type'];
  const folderProps = [...fileProps, 'files', 'subfolders', 'isrootfolder'];
  const streamProps = ['atendofstream', 'atendofline', 'line', 'column'];
  const body = `Dim fso As Object, f As Object, fo As Object, fs As Object, fl As Object, ts As Object, w As Object, v As Variant
Set fso = CreateObject("Scripting.FileSystemObject")
Set w = fso.CreateTextFile("a.txt"): w.WriteLine "x": w.Close
Set f = fso.GetFile("a.txt"): Set fo = fso.GetFolder("."): Set fs = fo.Files: Set fl = fo.SubFolders
Set ts = fso.OpenTextFile("a.txt")
On Error Resume Next
${probe('fso', FILE_SYSTEM_OBJECT_MEMBERS, methodSet(FILE_SYSTEM_OBJECT_MEMBERS, FSO_PROPS), 'fso')}
${probe('ts', TEXT_STREAM_MEMBERS, methodSet(TEXT_STREAM_MEMBERS, streamProps), 'ts')}
${probe('fs', FS_ITEMS_MEMBERS, methodSet(FS_ITEMS_MEMBERS, ['count', 'item']), 'fs')}
${probe('fl', FS_ITEMS_MEMBERS, methodSet(FS_ITEMS_MEMBERS, ['count', 'item']), 'fl')}
${probe('f', FILE_MEMBERS, methodSet(FILE_MEMBERS, fileProps), 'f')}
${probe('fo', FOLDER_MEMBERS, methodSet(FOLDER_MEMBERS, folderProps), 'fo')}`;
  const prog = new Program([{ name: 'Module1', kind: 'module', source: `Sub Main()\n${body}\nEnd Sub\n` }], host, { locale: 'en-US', appPath: '/app' });
  await prog.runEvent('Module1', 'Main');
  await new Promise(r => setTimeout(r, 0));
  const lines = host.lines();
  check(lines, 'fso', FILE_SYSTEM_OBJECT_MEMBERS);
  check(lines, 'ts', TEXT_STREAM_MEMBERS);
  check(lines, 'fs', FS_ITEMS_MEMBERS);
  check(lines, 'fl', FS_ITEMS_MEMBERS);
  check(lines, 'f', FILE_MEMBERS);
  check(lines, 'fo', FOLDER_MEMBERS);
  // a File has no Files, SubFolders or IsRootFolder (they answer 438), so the lists differ there on purpose
  for (const n of ['files', 'subfolders', 'isrootfolder']) expect(FILE_MEMBERS).not.toContain(n);
});

describe('ADO and DAO objects in a running program', () => {
  let container: HTMLElement;
  let session: RunSession | undefined;
  beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); });
  afterEach(() => { if (session && session.state !== 'ended') session.end(); session = undefined; document.body.innerHTML = ''; });

  test('Connection, Recordset, Command, Parameters, Parameter, Fields, Field, Database, DAO Recordset', async () => {
    const db = new FakeDb();
    db.db('/app/people.db').exec(`CREATE TABLE People (ID INTEGER PRIMARY KEY, Name TEXT NOT NULL, Age INTEGER);
      INSERT INTO People (Name, Age) VALUES ('Ann', 31), ('Bob', 42);`);
    const adoRs = ['bof', 'eof', 'recordcount', 'absoluteposition', 'bookmark', 'editmode', 'fields', 'source', 'state', 'activeconnection',
      'cursortype', 'locktype', 'cursorlocation', 'maxrecords', 'filter', 'sort'];
    const daoRs = ['bof', 'eof', 'recordcount', 'absoluteposition', 'bookmark', 'lastmodified', 'editmode', 'nomatch', 'fields', 'name', 'updatable', 'type', 'percentposition'];
    const connProps = ['connectionstring', 'state', 'version', 'errors', 'provider', 'commandtimeout', 'connectiontimeout', 'cursorlocation', 'mode', 'defaultdatabase'];
    const cmdProps = ['activeconnection', 'state', 'parameters', 'commandtext', 'commandtype', 'commandtimeout', 'prepared', 'name'];
    const dbProps = ['name', 'recordsaffected', 'connect', 'updatable', 'version'];
    const code = `Private Sub Form_Load()
  Dim cn As Object, rs As Object, cmd As Object, ps As Object, p As Object, fs As Object, fd As Object, d As Object, dr As Object, v As Variant
  Set cn = CreateObject("ADODB.Connection")
  cn.Open "Data Source=people.db"
  Set rs = cn.Execute("SELECT * FROM People")
  Set cmd = CreateObject("ADODB.Command")
  Set cmd.ActiveConnection = cn
  Set ps = cmd.Parameters
  Set p = cmd.CreateParameter("p", 3, 1, 0, 1)
  Set fs = rs.Fields: Set fd = rs.Fields(0)
  Set d = Data1.Database: Set dr = Data1.Recordset
  On Error Resume Next
${probe('p', PARAMETER_MEMBERS, methodSet(PARAMETER_MEMBERS, PARAMETER_MEMBERS), 'p')}
${probe('ps', PARAMETERS_MEMBERS, methodSet(PARAMETERS_MEMBERS, ['count', 'item']), 'ps')}
${probe('fd', FIELD_MEMBERS, methodSet(FIELD_MEMBERS, FIELD_MEMBERS), 'fd')}
${probe('fs', FIELDS_MEMBERS, methodSet(FIELDS_MEMBERS, ['count', 'item']), 'fs')}
${probe('rs', ADO_RECORDSET_MEMBERS, methodSet(ADO_RECORDSET_MEMBERS, adoRs), 'rs')}
${probe('cmd', COMMAND_MEMBERS, methodSet(COMMAND_MEMBERS, cmdProps), 'cmd')}
${probe('dr', DAO_RECORDSET_MEMBERS, methodSet(DAO_RECORDSET_MEMBERS, daoRs), 'dr')}
${probe('d', DATABASE_MEMBERS, methodSet(DATABASE_MEMBERS, dbProps), 'd')}
${probe('cn', ADO_CONNECTION_MEMBERS, methodSet(ADO_CONNECTION_MEMBERS, connProps), 'cn')}
End Sub`;
    const proj = newProject();
    proj.forms = [newForm('Form1', code)];
    const c = newControl(proj.forms[0], 'Data', { left: 120, top: 120 }, null);
    c.name = 'Data1'; Object.assign(c.props, { DatabaseName: 'people.db', RecordSource: 'People' });
    proj.forms[0].controls.push(c);
    const out: string[] = [];
    session = new RunSession(proj, new InlineFormHost(container, db as unknown as Backend), {
      debugPrint: t => { out.push(t); }, onBreak: async () => 'end', onEnded: () => {},
      readFile: async () => { throw new Error('ENOENT'); }, appPath: '/app',
    }, 'ide');
    await session.start();
    for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 40));
    expect(out.filter(l => !/^\w+\.\w+:-?\d+$/.test(l.trim())), 'only probe lines').toEqual([]);
    check(out, 'p', PARAMETER_MEMBERS);
    check(out, 'ps', PARAMETERS_MEMBERS);
    check(out, 'fd', FIELD_MEMBERS);
    check(out, 'fs', FIELDS_MEMBERS);
    check(out, 'rs', ADO_RECORDSET_MEMBERS);
    check(out, 'cmd', COMMAND_MEMBERS);
    check(out, 'dr', DAO_RECORDSET_MEMBERS);
    check(out, 'd', DATABASE_MEMBERS);
    check(out, 'cn', ADO_CONNECTION_MEMBERS);
  });
});

test('every control type answers .Name at run time, Menu included', () => {
  const q = new PatchQueue(() => {});
  const ctx = { resolveAsset: () => null, loadPicture: async () => Nothing, timerChanged: () => {} };
  let n = 0;
  for (const type of Object.keys(CONTROL_TYPES) as ControlType[]) {
    if (type === 'Form') continue;
    const def: ControlDef = { id: `id${++n}`, type, name: `${type}1`, index: null, parentId: null, props: {} };
    const o = new ControlObject(def, 'f1', q, ctx);
    expect(o.hasMember('Name'), type).toBe(true);
    expect(o.getMember('Name', []), type).toBe(`${type}1`);
  }
});
