import { expect, test } from 'vitest';
import { deadControls } from '../../src/ai/askDialog';
import { parseFormOps } from '../../src/ai/formMode';
import { newProject } from '../../src/model/controls';

const ops = (json: object) => { const r = parseFormOps(JSON.stringify(json), newProject().forms[0]); if (!r.ok) throw new Error(r.reason); return r; };

test('buttons without a Click procedure, and an empty Click procedure, are problems; a menu item may wait', () => {
  const r = ops({ ops: [
    { op: 'add', type: 'CommandButton', name: 'cmdGo', props: { Caption: 'Go' } },
    { op: 'add', type: 'CommandButton', name: 'cmdClear', props: { Caption: 'Clear', Top: 600 } },
    { op: 'add', type: 'CommandButton', name: 'cmdOK', props: { Caption: 'OK', Top: 1200 } },
    { op: 'add', type: 'Label', name: 'lblOut', props: { Top: 1800 } },
    { op: 'menu', name: 'mnuFile', caption: '&File', parent: null },
    { op: 'menu', name: 'mnuSep', caption: '-', parent: 'mnuFile' },
    { op: 'menu', name: 'mnuExit', caption: 'E&xit', parent: 'mnuFile' },
  ], code: 'Private Sub cmdGo_Click()\n    lblOut.Caption = "x"\nEnd Sub\nPrivate Sub cmdOK_Click()\n    \' later\nEnd Sub' });
  const p = deadControls(r.ops, r.code ?? '');
  expect(p).toEqual([
    'The button cmdClear has no cmdClear_Click procedure, so it does nothing; add it to "code" (or leave the control out).',
    'cmdOK_Click is empty; make it do what the request asks.',
  ]);
});

test('a control array needs one Click procedure', () => {
  const r = ops({ ops: [
    { op: 'add', type: 'CommandButton', name: 'cmdDigit(0)', props: { Caption: '0' } },
    { op: 'add', type: 'CommandButton', name: 'cmdDigit(1)', props: { Caption: '1', Left: 1500 } },
  ], code: 'Private Sub cmdDigit_Click(Index As Integer)\n    Debug.Print Index\nEnd Sub' });
  expect(deadControls(r.ops, r.code ?? '')).toEqual([]);
});
