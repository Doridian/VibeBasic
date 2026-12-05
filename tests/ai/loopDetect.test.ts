import { expect, test } from 'vitest';
import { COUNT_REPEATS, LoopWatch, findCountingLoop, findLoop } from '../../src/ai/loopDetect';
import { FORM_OPS_SCHEMA, MAX_OPS, parseFormOps } from '../../src/ai/formMode';
import { newProject } from '../../src/model/controls';

const OBSERVED = '{"op":"form","props":{"Caption":"Financial Manager","Width":4800,"Height":4800}},';

/** Feeds `text` to a watch in small deltas, as a stream does; the number of characters until it flagged, or null. */
function stream(text: string, kind: 'content' | 'reasoning' = 'content', step = 7): number | null {
  const w = new LoopWatch();
  for (let i = 0; i < text.length; i += step) if (w.add(kind, text.slice(i, i + step))) return i + step;
  return null;
}

test('the observed repeated op is a loop, also when the text ends inside the next copy', () => {
  const text = `{"ops":[{"op":"add","type":"ListBox","name":"lstTrans"},${OBSERVED.repeat(6)}{"op":"form","props":{"Cap`;
  expect(findLoop(text)).toMatchObject({ period: OBSERVED.length });
  expect(findLoop(text)!.repeats).toBeGreaterThanOrEqual(6);
  // in a stream it is caught within a few copies
  const at = stream(`{"ops":[${OBSERVED.repeat(200)}`);
  expect(at).not.toBeNull();
  expect(at!).toBeLessThan(OBSERVED.length * 15);
});

test('whitespace differences between the copies do not hide a loop; the thinking is watched too', () => {
  const block = 'I need to set the form caption to Financial Manager and the size to 4800.\n';
  expect(findLoop(block.repeat(3) + block.replace(/ /g, '  ').repeat(3))).not.toBeNull();
  expect(stream(block.repeat(60), 'reasoning')).not.toBeNull();
});

test('long blocks count from 3 repeats, short ones from 4', () => {
  const long = `{"op":"add","type":"TextBox","name":"txtAmount","props":{"Left":120,"Top":480,"Width":2400,"Height":315,"Text":"","ToolTipText":"The amount of the transaction"}},`.padEnd(220, ' ').replace(/ +$/, s => '_'.repeat(s.length));
  expect(long.length).toBeGreaterThanOrEqual(200);
  expect(findLoop('x'.concat(long.repeat(2)))).toBeNull();
  expect(findLoop('x'.concat(long.repeat(3)))).not.toBeNull();
  // a 70-character block needs 4 copies (and 256 characters)
  const short = OBSERVED.slice(0, 70);
  expect(findLoop(`x${short.repeat(3)}`)).toBeNull();
  expect(findLoop(`x${short.repeat(4)}`)).not.toBeNull();
});

test('no loop on 50 distinct add ops, AddItem lines, repeated End If or a row of = signs', () => {
  const ops = Array.from({ length: 50 }, (_, i) => `{"op":"add","type":"Label","name":"Label${i + 1}","props":{"Caption":"Item","Left":120,"Top":${120 + i * 360},"Width":1200,"Height":255}}`);
  const json = `{"ops":[${ops.join(',')}]}`;
  expect(findLoop(json)).toBeNull();
  expect(stream(json)).toBeNull();
  const items = Array.from({ length: 60 }, (_, i) => `    List1.AddItem "Transaction ${i + 1}"`).join('\n');
  expect(stream(items)).toBeNull();
  const ifs = `Private Sub Command1_Click()\n${'    If a Then\n        If b Then\n            x = 1\n'.repeat(1)}${'        End If\n'.repeat(40)}End Sub\n`;
  expect(stream(ifs)).toBeNull();
  const banners = Array.from({ length: 20 }, (_, i) => `' ${'='.repeat(100)}\n' Section ${i + 1}\n' ${'='.repeat(100)}\nPrint String(60, "-")\n`).join('');
  expect(stream(banners)).toBeNull();
  expect(stream(`' ${'='.repeat(500)}\n`)).toBeNull();
  const code = Array.from({ length: 80 }, (_, i) => `    If Val(Text${i}.Text) > 0 Then\n        Total = Total + Val(Text${i}.Text)\n    End If`).join('\n');
  expect(stream(code)).toBeNull();
});

test('a short word repeated on and on is a loop once it runs long (seen live in the thinking)', () => {
  expect(findLoop(`brilliantly cleverly smartly ${'penetrating '.repeat(25)}`)).toBeNull();
  expect(stream(`brilliantly cleverly smartly ${'penetrating '.repeat(120)}`, 'reasoning')).not.toBeNull();
  expect(stream(`{"ops":[],"code":""} ${'STOP '.repeat(200)}`)).not.toBeNull();
  expect(stream(`No wait - client area is wider than tall? `.repeat(30), 'reasoning')).not.toBeNull();
});

test('a block with a number counting up is a loop once it runs on (seen live while planning)', () => {
  const keys = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `"purpose heath${from + i}": "", `).join('');
  const plan = `{"forms":[{"name":"frmMain","purpose":"The game"}],"notes":{${keys(1, 400)}`;
  expect(findLoop(plan)).toBeNull();
  expect(findCountingLoop(plan)).toMatchObject({ period: '"purpose heath#": "", '.length });
  expect(findCountingLoop(plan)!.repeats).toBeGreaterThanOrEqual(COUNT_REPEATS);
  // the stream may end inside a number, and 9 -> 10 adds a digit
  expect(findCountingLoop(`${keys(1, 130)}"purpose heath13`)).not.toBeNull();
  const at = stream(`{"notes":{${keys(1, 1000)}`);
  expect(at).not.toBeNull();
  expect(at!).toBeLessThan(keys(1, COUNT_REPEATS + 40).length);
  // in the thinking too
  expect(stream(Array.from({ length: 300 }, (_, i) => `Step ${i + 1}: check the score again.\n`).join(''), 'reasoning')).not.toBeNull();
});

test('no counting loop on a short count, a column of controls, or numbers that change in other ways', () => {
  const keys = Array.from({ length: 90 }, (_, i) => `"purpose heath${i + 1}": "", `).join('');
  expect(stream(keys)).toBeNull();
  // 300 labels whose Top grows by 360
  const ops = Array.from({ length: 300 }, (_, i) => `{"op":"add","type":"Label","name":"Label${i + 1}","props":{"Top":${120 + i * 360}}},`).join('');
  expect(stream(ops)).toBeNull();
  // the number goes up by 2, or jumps around
  expect(stream(Array.from({ length: 300 }, (_, i) => `    Total = Total + Val(Cell${2 * i}.Text)\n`).join(''))).toBeNull();
  expect(stream(Array.from({ length: 300 }, (_, i) => `    Data(${(i * 37) % 101}) = 0\n`).join(''))).toBeNull();
  // an exact loop with constant numbers is still caught by the exact check, not missed
  expect(findCountingLoop(OBSERVED.repeat(200))).toBeNull();
  expect(findLoop(OBSERVED.repeat(200))).not.toBeNull();
});

test('a watch checks only every ~500 new characters and stays flagged', () => {
  const w = new LoopWatch();
  expect(w.add('content', OBSERVED.repeat(5))).toBe(false);   // under 500 characters: not checked yet
  expect(w.add('content', OBSERVED.repeat(2))).toBe(true);
  expect(w.looped).toBe('content');
  expect(w.add('content', 'anything')).toBe(true);
});

test('exact duplicate ops are dropped (the first counts) and the schema caps the ops', () => {
  const form = newProject().forms[0];
  const reply = JSON.stringify({ ops: [
    { op: 'add', type: 'ListBox', name: 'lstTrans' },
    { op: 'form', props: { Caption: 'Financial Manager', Width: 4800, Height: 4800 } },
    { op: 'form', props: { Caption: 'Financial Manager', Width: 4800, Height: 4800 } },
    { op: 'form', props: { Caption: 'Financial Manager', Width: 4800, Height: 4800 } },
    { op: 'add', type: 'Label', name: 'lblBalance' },
  ] });
  const r = parseFormOps(reply, form);
  if (!r.ok) throw new Error(r.reason);
  expect(r.ops.map(o => o.op)).toEqual(['add', 'form', 'add']);
  expect(r.warnings).toContain('Ignored 2 repeated operations (exact copies of an earlier one).');
  expect(FORM_OPS_SCHEMA.properties.ops.maxItems).toBe(MAX_OPS);
  expect(MAX_OPS).toBe(300);
});

test('#18 intended identical ops are kept: three nameless adds, an autosize again after a caption change', () => {
  const form = newProject().forms[0];
  const ok = (ops: unknown[]) => { const r = parseFormOps(JSON.stringify({ ops }), form); if (!r.ok) throw new Error(r.reason); return r; };
  const three = ok([{ op: 'add', type: 'CommandButton' }, { op: 'add', type: 'CommandButton' }, { op: 'add', type: 'CommandButton' }]);
  expect(three.ops.filter(o => o.op === 'add')).toHaveLength(3);
  expect(three.warnings.join()).not.toContain('repeated');
  const again = ok([{ op: 'add', type: 'Label', name: 'lblA' }, { op: 'autosize', names: ['lblA'] }, { op: 'set', name: 'lblA', props: { Caption: 'A much longer caption' } }, { op: 'autosize', names: ['lblA'] }]);
  expect(again.warnings.join()).not.toContain('repeated');
  // a named add twice would make a second control: dropped
  expect(ok([{ op: 'add', type: 'Label', name: 'lblB' }, { op: 'set', name: 'lblB', props: { Caption: 'x' } }, { op: 'add', type: 'Label', name: 'lblB' }]).warnings)
    .toContain('Ignored 1 repeated operation (exact copies of an earlier one).');
});
