// 0.9 A3: CreateObject and the Scripting runtime (Dictionary, FileSystemObject + TextStream) on the test host's files.
import { expect, test } from 'vitest';
import { Program } from '../../src/lang/interp/program';
import { TestHost } from './testHost';

async function run(body: string, host = new TestHost()) {
  host.fs.mkdirs('/app');
  const prog = new Program([{ name: 'Module1', kind: 'module', source: `Sub Main()\n${body}\nEnd Sub\n` }], host, { locale: 'en-US', appPath: '/app' });
  await prog.runEvent('Module1', 'Main');
  await new Promise(r => setTimeout(r, 0));
  return host.lines();
}

test('Dictionary: Add, Item, Exists, Remove, Keys / Items, Count, CompareMode, For Each, errors', async () => {
  expect(await run(`Dim d As Object, k As Variant, s As String
Set d = CreateObject("Scripting.Dictionary")
d.Add "a", 1
d.Add "A", 2
d("b") = 3
d.Item("a") = 10
Debug.Print d.Count; d("a"); d("A"); d.Exists("b"); d.Exists("c")
For Each k In d.Keys: s = s & k & "=" & d(k) & " ": Next
Debug.Print s; UBound(d.Items)
x = d("new"): Debug.Print d.Count; IsEmpty(d("new"))
d.Remove "new": d.Key("b") = "B": Debug.Print Join(d.Keys, ",")
On Error Resume Next
d.Add "a", 0: Debug.Print Err.Number: Err.Clear
d.Remove "zz": Debug.Print Err.Number: Err.Clear
d.CompareMode = vbTextCompare: Debug.Print Err.Number: Err.Clear
d.RemoveAll
Dim t As New Scripting.Dictionary
t.CompareMode = vbTextCompare: t.Add "X", 1: t.Add "x", 2: Debug.Print Err.Number; t.Count; TypeName(t)`)).toEqual([
    ' 3  10  2 TrueFalse', 'a=10 A=2 b=3  2 ', ' 4 True', 'a,A,B', ' 457 ', ' 32811 ', ' 5 ', ' 457  1 Dictionary']);
});

test('FileSystemObject: write and read a text file, File / Folder, paths', async () => {
  expect(await run(`Dim fso As Object, ts As Object, f As Object, s As String
Set fso = CreateObject("Scripting.FileSystemObject")
Set ts = fso.CreateTextFile(fso.BuildPath("/app", "a.txt"), True)
ts.WriteLine "one"
ts.Write "two"
ts.WriteLine
ts.Close
Set ts = fso.OpenTextFile("a.txt", ForAppending)
ts.WriteLine "three": ts.Close
Set ts = fso.OpenTextFile("a.txt")
Do Until ts.AtEndOfStream
  s = s & "[" & ts.ReadLine & "]"
Loop
ts.Close
Debug.Print s; fso.FileExists("a.txt"); fso.FileExists("b.txt"); fso.FolderExists("/app")
Set f = fso.GetFile("a.txt")
Debug.Print f.Name; f.Size; f.Path; fso.GetFolder(".").Files.Count; f.ParentFolder.Path
Debug.Print fso.OpenTextFile("a.txt", 1).ReadAll = "one" & vbCrLf & "two" & vbCrLf & "three" & vbCrLf
fso.CopyFile "a.txt", "c.txt": fso.MoveFile "c.txt", "d.txt": Debug.Print fso.FileExists("c.txt"); fso.FileExists("d.txt")
fso.DeleteFile "d.txt": Debug.Print fso.FileExists("d.txt")
Debug.Print fso.GetParentFolderName("C:\\x\\y.txt"); " "; fso.GetFileName("C:\\x\\y.txt"); " "; fso.GetBaseName("y.tar.gz"); " "; fso.GetExtensionName("y.txt")
On Error Resume Next
Set ts = fso.OpenTextFile("nope.txt"): Debug.Print Err.Number: Err.Clear
Set ts = fso.CreateTextFile("a.txt", False): Debug.Print Err.Number`)).toEqual([
    '[one][two][three]TrueFalseTrue', 'a.txt 17 /app/a.txt 1 /app', 'True', 'FalseTrue', 'False', 'C:\\x y.txt y.tar txt', ' 53 ', ' 58 ']);
});

function readText(body: string, contents: string): Promise<string[]> {
  const host = new TestHost();
  host.fs.writeFile('/app/stream.txt', contents);
  return run(`Dim fso As New Scripting.FileSystemObject, r As Object
Set r = fso.OpenTextFile("stream.txt")
${body}
r.Close`, host);
}

test('TextStream columns start at one with a leading CRLF', async () => {
  expect(await readText(`Debug.Print r.Line; r.Column; r.AtEndOfLine
r.SkipLine
Debug.Print r.Line; r.Column; r.ReadLine
Debug.Print r.Line; r.Column; r.AtEndOfStream`, '\r\nhi\r\n'))
    .toEqual([' 1  1 True', ' 2  1 hi', ' 3  1 True']);
});

test('TextStream tracks positions across Read, Skip, and ReadAll with mixed line breaks', async () => {
  expect(await readText(`Debug.Print r.Read(2) = "a" & vbCr; r.Line; r.Column
r.Skip 2
Debug.Print r.Line; r.Column; r.AtEndOfLine
Debug.Print r.ReadLine = ""; r.Line; r.Column
Debug.Print r.ReadAll = "c" & vbCr & "de"; r.Line; r.Column`, 'a\r\nb\nc\rde'))
    .toEqual(['True 2  1 ', ' 2  2 True', 'True 3  1 ', 'True 4  3 ']);
});

test('TextStream reports each line number during a long sequential scan', async () => {
  expect(await readText(`Dim n As Long, total As Long
Do Until r.AtEndOfStream
  r.SkipLine
  n = r.Line
  total = total + n
Loop
Debug.Print n; total`, 'row\r\n'.repeat(10000)))
    .toEqual([' 10001  50015000 ']);
});

test('CreateObject of an unknown ProgID is 429; New ADODB.Connection without a database host too', async () => {
  expect(await run(`On Error Resume Next
Dim o As Object
Set o = CreateObject("Excel.Application")
Debug.Print Err.Number; Err.Description
Err.Clear
Set o = New ADODB.Connection
Debug.Print Err.Number`)).toEqual([" 429 ActiveX component can't create object", ' 429 ']);
});

test('File and Folder expose each reported timestamp and fall back when the provider lacks one', async () => {
  const host = new TestHost();
  host.fs.writeFile('/app/old.txt', '');
  const stat = host.fs.fsStat.bind(host.fs);
  host.fs.fsStat = async path => {
    const entry = await stat(path);
    if (!entry) return null;
    const mtime = new Date(1969, 5, 1).getTime();
    return { ...entry, mtime, birthtime: new Date(1960, 5, 1).getTime(),
      atime: entry.isDir ? undefined : new Date(1975, 5, 1).getTime() };
  };
  expect(await run(`Dim fso As New Scripting.FileSystemObject, f As Object
Set f = fso.GetFile("old.txt")
Debug.Print Year(f.DateCreated); Year(f.DateLastAccessed); Year(f.DateLastModified); Year(FileDateTime("old.txt"))
Set f = fso.GetFolder(".")
Debug.Print Year(f.DateCreated); Year(f.DateLastAccessed); Year(f.DateLastModified)`, host))
    .toEqual([' 1960  1975  1969  1969 ', ' 1960  1969  1969 ']);
});
