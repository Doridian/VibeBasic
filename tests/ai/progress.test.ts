import { expect, test } from 'vitest';
import { answerProgress } from '../../src/ai/progress';
import { StreamLog } from '../../src/ai/streamLog';
import { StreamStats } from '../../src/ai/waitStats';

test('nothing before the answer starts, also while only thinking tags came', () => {
  expect(answerProgress('')).toBeNull();
  expect(answerProgress('  \n')).toBeNull();
  expect(answerProgress('<think>pondering the layout')).toBeNull();
});

test('form ops: how many, of which kinds, and the op being written', () => {
  const ops = '{"ops":[{"op":"form","props":{"Caption":"Tips"}},{"op":"add","type":"TextBox","name":"txtBill"},{"op":"add","type":"Label","name":"lblTip"},{"op":"set","name":"lblTip","props":{"Capt';
  expect(answerProgress(ops)).toEqual({ sofar: 'ops 4 (2 add, 1 form, 1 set)', at: 'ops › item 4 › props › Capt' });
  // the code string after the ops counts its lines
  const withCode = '{"ops":[{"op":"add","type":"CommandButton","name":"cmdGo"}],"code":"Private Sub cmdGo_Click()\\n    MsgBox \\"Hi\\"\\n';
  expect(answerProgress(withCode)).toEqual({ sofar: 'ops 1 (1 add) · code 3 lines', at: 'code' });
  // a fenced answer is read the same; a finished one says so
  expect(answerProgress('```json\n{"ops":[{"op":"add","type":"Timer"}]}\n```')).toEqual({ sofar: 'ops 1 (1 add)', at: 'done' });
});

test('the wizard plan: sections with their sizes, and the runaway item of the screenshot shows its key count', () => {
  const plan = '{"summary":"A tip calculator","controls":[{"name":"txtBill","type":"TextBox","purpose":"the bill"},{"name":"lblTip","type":"Label","purpose":"shows';
  expect(answerProgress(plan)).toEqual({ sofar: 'summary · controls 2', at: 'controls › item 2 › purpose' });
  const keys = Array.from({ length: 32 }, (_, i) => `"purpose heath${i + 1}": ""`).join(', ');
  const runaway = `{"summary":"A game","controls":[{"name":"picBoard","type":"PictureBox", ${keys}, "purpose heath33`;
  expect(answerProgress(runaway)).toEqual({ sofar: 'summary · controls 1', at: 'controls › item 1 › purpose heath33 (34 keys)' });
  const tests = '{"summary":"x","controls":[],"behaviour":["a","b","c"],"tests":[{"name":"t1","steps":[{"set":"txtBill","value":100},{"click":"cmd';
  expect(answerProgress(tests)).toEqual({ sofar: 'summary · controls 0 · behaviour 3 · tests 1', at: 'tests › item 1 › steps › item 2 › click' });
});

test('VB code: lines, procedures and the one being written; prose: words', () => {
  const code = '```vb\nOption Explicit\n\nPrivate Sub cmdCalc_Click()\n    lblTip.Caption = Format(Val(txtBill.Text) * 0.15, "0.00")\nEnd Sub\n\nPublic Function Total(a As Double) As Double\n    Total = a';
  expect(answerProgress(code)).toEqual({ sofar: '6 lines, 2 procedures', at: 'Function Total' });
  expect(answerProgress('Private Sub Form_Load()\nEnd Sub\n')).toEqual({ sofar: '2 lines, 1 procedure', at: 'declarations' });
  expect(answerProgress('The Timer fires every second and')).toEqual({ sofar: '6 words', at: 'text' });
});

test('the stream log gives the answer of the request now streaming; the panel shows the two rows once it started', () => {
  const log = new StreamLog();
  log.add('reasoning', 'thinking...');
  log.add('content', '{"ops":[{"op":"add"}');
  log.separator('--- Wrap up ---');
  expect(log.answer()).toBe('');
  log.add('reasoning', 'quick');
  log.add('content', '{"ops":[');
  expect(log.answer().trim()).toBe('{"ops":[');
  const stats = new StreamStats(0);
  expect(stats.lines(1000).map(r => r[0])).not.toContain('Answer:');
  expect(stats.lines(1000, undefined, undefined, answerProgress('{"ops":[{"op":"add"}'))).toEqual(expect.arrayContaining([['Answer:', 'ops 1 (1 add)'], ['At:', 'ops › item 1']]));
});

test('a long answer is read quickly', () => {
  const big = `{"notes":{${Array.from({ length: 20000 }, (_, i) => `"purpose heath${i}": ""`).join(', ')}`;
  const t0 = performance.now();
  expect(answerProgress(big)!.at).toBe('notes › purpose heath19999 (20,000 keys)');
  expect(performance.now() - t0).toBeLessThan(200);
});
