// Issue #13: Str(True) and CLng("&HFFFF"), with the issue's own program. Str writes a Boolean as a word (as CStr does), and a
// string converted to a Long reads &H/&O digits at 32 bits (VarI4FromStr), unlike the Integer literal &HFFFF.
import { expect, test } from 'vitest';
import { Program } from '../../src/lang/interp/program';
import { TestHost } from './testHost';

async function run(src: string): Promise<string[]> {
  const host = new TestHost();
  const prog = new Program([{ name: 'Module1', kind: 'module', source: src }], host, { locale: 'en-US', appPath: '/app' });
  await prog.runEvent('Module1', 'Main');
  await new Promise(r => setTimeout(r, 0));
  return host.lines();
}

test('the issue program prints True and 65535', async () => {
  expect(await run('Sub Main()\n  Debug.Print Str(True)\n  Debug.Print CLng("&HFFFF")\nEnd Sub\n')).toEqual(['True', ' 65535 ']);
});

test('the literal stays an Integer, a string assigned to a Long reads 32 bits, and Val keeps its own rule', async () => {
  expect(await run([
    'Sub Main()',
    '  Dim n As Long, s As String',
    '  Debug.Print &HFFFF; CLng(&HFFFF); CInt("&HFFFF")',   // the literal is an Integer: -1
    '  s = "&HFFFF": n = s',
    '  Debug.Print n',
    '  Debug.Print Val("&HFFFF"); Val("&HFFFF&")',          // Val reads &HFFFF as an Integer, as VB6 documents
    '  Debug.Print Str(False); "|"; Str(5)',
    'End Sub',
  ].join('\n'))).toEqual(['-1 -1 -1 ', ' 65535 ', '-1  65535 ', 'False| 5']);
});
