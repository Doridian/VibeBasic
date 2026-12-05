// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { askAi } from '../../src/ai/askDialog';
import { type Trial, runAndFix, runPlanTests, TEST_IS_WRONG, type TestRun } from '../../src/ai/runAndFix';
import { loadAiSettings } from '../../src/ai/settings';
import { buildPlanRequest, contradiction, parsePlan, shows, withPlan, type PlanTest, type WizardPlan } from '../../src/ai/wizardPlan';
import { GAME_NOTES } from '../../src/ai/context';
import type { Backend } from '../../src/backend/backend';
import { IdeState } from '../../src/ide/ideState';
import { newControl, newForm, newProject } from '../../src/model/controls';

afterEach(() => { document.body.innerHTML = ''; });

const PLAN = {
  summary: 'A tip calculator.',
  controls: [
    { name: 'txtBill', type: 'TextBox', purpose: 'bill' }, { name: 'txtPeople', type: 'TextBox', purpose: 'people' },
    { name: 'cmdCalc', type: 'CommandButton', purpose: 'calculate' }, { name: 'lblEach', type: 'Label', purpose: 'per person' },
  ],
  behaviour: ['cmdCalc_Click: each = bill * 1.15 / people, 2 decimals'],
  tests: [
    { name: 'two people', steps: [{ set: 'txtBill', value: '100' }, { set: 'txtPeople', value: '2' }, { click: 'cmdCalc' }], expect: [{ control: 'lblEach', shows: '57.50' }] },
    { name: 'empty bill', steps: [{ set: 'txtBill', value: '' }, { click: 'cmdCalc' }], expect: [{ msgbox: 'bill' }] },
  ],
};

test('parsePlan reads the plan from a fenced reply and keeps its test cases', () => {
  const r = parsePlan(`Here it is:\n\`\`\`json\n${JSON.stringify(PLAN)}\n\`\`\``);
  expect(r.problems).toEqual([]);
  expect(r.plan?.controls.map(c => c.name)).toEqual(['txtBill', 'txtPeople', 'cmdCalc', 'lblEach']);
  expect(r.plan?.tests).toHaveLength(2);
  expect(r.plan?.tests[1].expect).toEqual([{ msgbox: 'bill' }]);
});

test('parsePlan drops test cases that use unknown controls, and says so for a repair round', () => {
  const bad = { ...PLAN, tests: [...PLAN.tests, { name: 'ghost', steps: [{ click: 'cmdGhost' }], expect: [{ control: 'lblEach', shows: '1' }] }] };
  const r = parsePlan(JSON.stringify(bad));
  expect(r.plan?.tests.map(t => t.name)).toEqual(['two people', 'empty bill']);
  expect(r.problems).toEqual(['Test "ghost" has cmdGhost, which is not in "controls".']);
  expect(parsePlan('no json here').jsonReason).toBeTruthy();
  expect(parsePlan(JSON.stringify({ ...PLAN, tests: [] })).problems[0]).toContain('no "tests"');
});

test('a test requiring two exact values for one control is dropped for a repair round', () => {
  const twice = { name: 'pause and resume', steps: [{ click: 'cmdCalc' }, { click: 'cmdCalc' }],
    expect: [{ control: 'lblEach', shows: 'Paused', exact: true }, { control: 'LBLEACH', shows: 'Playing', exact: true }] };
  const r = parsePlan(JSON.stringify({ ...PLAN, tests: [...PLAN.tests, twice] }));
  expect(r.plan?.tests.map(t => t.name)).toEqual(['two people', 'empty bill']);
  expect(r.problems).toHaveLength(1);
  expect(r.problems[0]).toContain('expected to show both "Paused" and "Playing"');
  expect(r.problems[0]).toContain('checked once, after the last step');
  // texts one of which shows the other, and different controls, are fine
  expect(contradiction({ name: 'a', steps: [], expect: [{ control: 'lblEach', shows: 'Total' }, { control: 'lblEach', shows: 'Total: 5' }] })).toBeNull();
  expect(contradiction({ name: 'b', steps: [], expect: [{ control: 'lblEach', shows: '5' }, { control: 'lblOther', shows: '6' }] })).toBeNull();
  expect(buildPlanRequest('x')[0].content).toContain('checked once, after the last step');
  // live 2026-12-05: unsure whether a saved file would change the tests, the planner went round in circles
  expect(buildPlanRequest('x')[0].content).toContain('no files saved yet');
});

test('withPlan puts the controls, behaviour and test cases into the build request', () => {
  const text = withPlan('Build a tip calculator.', parsePlan(JSON.stringify(PLAN)).plan!);
  expect(text).toContain('Use exactly these control names.');
  expect(text).toContain('- txtBill (TextBox): bill');
  expect(text).toContain('- two people: txtBill = "100", txtPeople = "2", click cmdCalc; then lblEach shows "57.50".');
  expect(text).toContain('- empty bill: txtBill = "", click cmdCalc; then a MsgBox containing "bill".');
  expect(text).not.toContain('GameView notes');
});

// Live 2026-12-05: "a 2D sidescroller with the VibeBasic game engine" was planned on a PictureBox, and the build keeps the plan
test('the planner is told that a game gets a GameView', () => {
  const system = buildPlanRequest('Make a 2D sidescroller.')[0].content;
  expect(system).toContain('type "GameView", named Game1');
});

test('a plan with a GameView brings the GameView notes into the build request', () => {
  const plan = parsePlan(JSON.stringify({ ...PLAN, controls: [...PLAN.controls, { name: 'Game1', type: 'GameView', purpose: 'the game' }] })).plan!;
  const text = withPlan('Make a game.', plan);
  expect(text).toContain('- Game1 (GameView): the game');
  expect(text).toContain(`GameView notes:\n${GAME_NOTES.trim()}`);
});

test('shows: text contained, or the same number', () => {
  expect(shows('Each pays: 57.50 kr', '57.50')).toBe(true);
  expect(shows('Each pays 57,5', '57.50')).toBe(true);
  expect(shows('Balance: 120 kr', '20')).toBe(false);
  expect(shows('Level 4', 'Lives: 4')).toBe(false);
  expect(shows('Dose: .5', '5')).toBe(false);
  expect(shows('Balance: 1E+20', '20')).toBe(false);
  expect(shows('Balance: 1,234.56', '1.234')).toBe(false);
  expect(shows('Dose: .5', '0.5')).toBe(true);
  expect(shows('Balance: 1,234.56', '1234.56')).toBe(true);
  expect(shows('Balance: 1.234,56', '1234.56')).toBe(true);
  expect(shows('57.5', '57.50')).toBe(true);
  expect(shows('Too HIGH!', 'too high')).toBe(true);
  expect(shows('28.75', '57.50')).toBe(false);
  expect(shows('', 'x')).toBe(false);
});

const TIP_CODE = (factor: string) => [
  'Private Sub cmdCalc_Click()',
  '    If Trim(txtBill.Text) = "" Then',
  '        MsgBox "Type the bill first."',
  '        Exit Sub',
  '    End If',
  `    lblEach.Caption = Format(Val(txtBill.Text) * ${factor} / Val(txtPeople.Text), "0.00")`,
  'End Sub',
].join('\n');
function tipProject(factor: string) {
  const p = newProject();
  const f = newForm('Form1', TIP_CODE(factor));
  const add = (type: 'TextBox' | 'CommandButton' | 'Label', name: string, top: number) => {
    const c = newControl(f, type, { left: 0, top }, null);
    c.name = name;
    f.controls.push(c);
  };
  add('TextBox', 'txtBill', 0); add('TextBox', 'txtPeople', 400); add('CommandButton', 'cmdCalc', 800); add('Label', 'lblEach', 1200);
  p.forms = [f];
  return p;
}
const tests = (): PlanTest[] => parsePlan(JSON.stringify(PLAN)).plan!.tests;

test('runPlanTests runs each case in a fresh hidden run: values in, clicks, then the Label and the MsgBox are checked', async () => {
  const pass = await runPlanTests(tipProject('1.15'), {} as Backend, document, tests(), { pauseMs: 0 });
  expect(pass).toEqual({ kind: 'pass', passed: 2, skipped: [] });
  const fail = await runPlanTests(tipProject('1.15 / 2'), {} as Backend, document, tests(), { pauseMs: 0 });
  expect(fail.kind).toBe('fail');
  if (fail.kind !== 'fail') return;
  expect(fail.test.name).toBe('two people');
  expect(fail.got).toBe('lblEach shows "28.75"');
  expect(document.body.children).toHaveLength(0);
});

test('plan tests may check two independent substrings of one label', async () => {
  const example = { name: 'both counters', steps: [{ click: 'cmdCalc' }],
    expect: [{ control: 'lblEach', shows: 'Ready' }, { control: 'lblEach', shows: 'Lives' }] };
  const parsed = parsePlan(JSON.stringify({ ...PLAN, tests: [example] }));
  expect(parsed.problems).toEqual([]);
  const p = tipProject('1.15');
  p.forms[0].code = 'Private Sub cmdCalc_Click()\n    lblEach.Caption = "Ready | Lives: 3"\nEnd Sub';
  expect(await runPlanTests(p, {} as Backend, document, parsed.plan!.tests, { pauseMs: 0 }))
    .toEqual({ kind: 'pass', passed: 1, skipped: [] });
});

test('a ListBox test can match an item after the first 50 entries', async () => {
  const p = tipProject('1.15');
  const f = p.forms[0];
  const list = newControl(f, 'ListBox', { left: 0, top: 1500 }, null);
  list.name = 'lstItems';
  f.controls.push(list);
  f.code = ['Private Sub cmdCalc_Click()', '    Dim i As Integer', '    For i = 1 To 50',
    '        lstItems.AddItem "Regular item"', '    Next',
    '    lstItems.AddItem "Unique last item"', 'End Sub'].join('\n');
  const cases = [{ name: 'first and last items', steps: [{ click: 'cmdCalc' }],
    expect: [{ control: 'lstItems', shows: 'Unique last item', exact: true },
      { control: 'lstItems', shows: 'Regular item', exact: true }] }];
  const parsed = parsePlan(JSON.stringify({ ...PLAN, controls: [...PLAN.controls, { name: 'lstItems', type: 'ListBox' }], tests: cases }));
  expect(parsed.problems).toEqual([]);
  expect(await runPlanTests(p, {} as Backend, document, parsed.plan!.tests, { pauseMs: 0 }))
    .toEqual({ kind: 'pass', passed: 1, skipped: [] });
});

test('runPlanTests leaves out a case whose control the form lacks', async () => {
  const extra: PlanTest = { name: 'missing', steps: [{ click: 'cmdNope' }], expect: [{ msgbox: '' }] };
  const r = await runPlanTests(tipProject('1.15'), {} as Backend, document, [extra, ...tests()], { pauseMs: 0 });
  expect(r).toEqual({ kind: 'pass', passed: 2, skipped: ['missing (no control cmdNope)'] });
});

function setup(replies: string[]) {
  const p = tipProject('1.15 / 2');
  const ide = new IdeState(p);
  let i = 0;
  const backend = {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '' }),
    aiChat: vi.fn(async () => replies[Math.min(i++, replies.length - 1)]),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
  return { p, ide, backend };
}

test('a failed test case goes to the AI with what was expected and what showed; its fix is applied and the tests pass', async () => {
  const { p, ide, backend } = setup([`\`\`\`vb\n${TIP_CODE('1.15')}\n\`\`\``]);
  const trial = vi.fn(async (): Promise<Trial> => ({ kind: 'ok' }));
  const events: string[] = [];
  const r = await runAndFix(ide, backend, await loadAiSettings(backend), document,
    { trial, tests: tests(), request: 'A tip calculator.', onEvent: e => events.push(e) });
  expect(r).toEqual({ outcome: 'ok', fixed: 1, tests: { total: 2, passed: 2, skipped: 0, wrong: 0 } });
  const sent = (backend.aiChat.mock.calls[0][3] as { content: string }[]).map(m => m.content).join('\n');
  expect(sent).toContain('Test: two people');
  expect(sent).toContain('Expected (checked once, after the last step): lblEach shows "57.50"');
  expect(sent).toContain('What happened: lblEach shows "28.75"');
  expect(sent).toContain('A tip calculator.');
  expect(sent).toContain(TEST_IS_WRONG);
  expect(p.forms[0].code).toContain('* 1.15 /');
  expect(events).toContain('2 of 2 test cases passed.');
  ide.stack.undo();
  expect(p.forms[0].code).toContain('1.15 / 2');
});

test('a test the AI calls wrong is left out without a fix', async () => {
  const { p, ide, backend } = setup([TEST_IS_WRONG]);
  const trial = vi.fn(async (): Promise<Trial> => ({ kind: 'ok' }));
  const runs: TestRun[] = [
    { kind: 'fail', test: tests()[0], got: 'lblEach shows "28.75"', passed: 0, skipped: [] },
    { kind: 'pass', passed: 1, skipped: [] },
  ];
  const runTests = vi.fn(async () => runs.shift()!);
  const r = await runAndFix(ide, backend, await loadAiSettings(backend), document, { trial, tests: tests(), runTests });
  expect(r).toEqual({ outcome: 'ok', fixed: 0, tests: { total: 2, passed: 1, skipped: 0, wrong: 1 } });
  expect((runTests.mock.calls[1] as unknown[])[3]).toHaveLength(1);
  expect(p.forms[0].code).toContain('1.15 / 2');
});

test('a failed test that cannot pass is left out without asking the AI', async () => {
  const { p, ide, backend } = setup(['unused']);
  const trial = vi.fn(async (): Promise<Trial> => ({ kind: 'ok' }));
  const impossible: PlanTest = { name: 'pause and resume', steps: [{ click: 'cmdCalc' }, { click: 'cmdCalc' }],
    expect: [{ control: 'lblEach', shows: 'Paused', exact: true }, { control: 'lblEach', shows: 'Playing', exact: true }] };
  const runs: TestRun[] = [
    { kind: 'fail', test: impossible, got: 'lblEach shows "Playing"', passed: 0, skipped: [] },
    { kind: 'pass', passed: 2, skipped: [] },
  ];
  const runTests = vi.fn(async () => runs.shift()!);
  const events: string[] = [];
  const r = await runAndFix(ide, backend, await loadAiSettings(backend), document,
    { trial, tests: [...tests(), impossible], runTests, onEvent: e => events.push(e) });
  expect(r).toEqual({ outcome: 'ok', fixed: 0, tests: { total: 3, passed: 2, skipped: 0, wrong: 1 } });
  expect(backend.aiChat).not.toHaveBeenCalled();
  expect((runTests.mock.calls[1] as unknown[])[3]).toHaveLength(2);
  expect(events.some(e => e.startsWith('The test "pause and resume" cannot pass'))).toBe(true);
  expect(p.forms[0].code).toContain('1.15 / 2');
});

test('the AI Wizard at Thorough plans first: the plan goes into the build request and on to afterApply', async () => {
  const s = new IdeState(newProject());
  s.setActiveView({ kind: 'designer', formId: s.project.forms[0].id });
  const build = JSON.stringify({ ops: [{ op: 'form', props: { Caption: 'Tips' } }] });
  let i = 0;
  const replies = [JSON.stringify(PLAN), build, 'OK'];
  const backend = {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '', thinking: 'medium' }),
    saveSettings: async () => {}, aiListModels: async () => [],
    aiChat: vi.fn(async () => replies[Math.min(i++, replies.length - 1)]),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
  let got: WizardPlan | undefined;
  const p = askAi(s, backend, { codeWindowFor: () => null }, document,
    { prompt: async () => 'A tip calculator', effort: () => 'thorough', plan: true, afterApply: async (_id, _s, plan) => { got = plan; } });
  await vi.waitFor(() => expect(document.body.textContent).toContain('AI Suggestion'));
  const sent = (call: number) => (backend.aiChat.mock.calls[call][3] as { content: string }[]).map(m => m.content).join('\n');
  expect(sent(0)).toContain('You plan a small VB6 program');
  expect(sent(1)).toContain('Build it following this plan. Use exactly these control names.');
  expect(sent(1)).toContain('- lblEach (Label): per person');
  [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === 'OK')!.click();
  await p;
  expect(got?.tests.map(t => t.name)).toEqual(['two people', 'empty bill']);
});

test('the AI Wizard at Normal does not plan', async () => {
  const s = new IdeState(newProject());
  s.setActiveView({ kind: 'designer', formId: s.project.forms[0].id });
  const backend = {
    loadSettings: async () => ({ baseUrl: 'http://x/v1', model: 'm', apiKey: '' }),
    saveSettings: async () => {}, aiListModels: async () => [],
    aiChat: vi.fn(async () => JSON.stringify({ ops: [{ op: 'form', props: { Caption: 'Tips' } }] })),
  } as unknown as Backend & { aiChat: ReturnType<typeof vi.fn> };
  const p = askAi(s, backend, { codeWindowFor: () => null }, document, { prompt: async () => 'A tip calculator', effort: () => 'normal', plan: true });
  await vi.waitFor(() => expect(document.body.textContent).toContain('AI Suggestion'));
  expect(backend.aiChat).toHaveBeenCalledTimes(1);
  expect((backend.aiChat.mock.calls[0][3] as { content: string }[]).map(m => m.content).join('\n')).not.toContain('following this plan');
  [...document.querySelectorAll<HTMLButtonElement>('.dlg98 button')].find(b => b.textContent === 'Cancel')!.click();
  await p;
});
