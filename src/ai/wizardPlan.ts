// The AI Wizard's plan (Effort Thorough and Maximum): before the form is built, the model plans the program as JSON: its
// controls with their names, what each event does, and a few test cases with the results they must show. The plan goes into
// the build request (the controls keep the planned names), and the test cases are run once the form is made (runAndFix):
// values typed in, buttons clicked, then what a Label or TextBox shows, or that a MsgBox came up, is compared.
import { SOUND_NOTES } from './soundNotes';
import { stripThinking } from './clean';
import { GAME_NOTES } from './context';
import type { TextMessage } from './types';

/** One step of a test: text (or a value) set into a control, or a click on it. */
export type PlanStep = { set: string; value: string } | { click: string };
/** What a test expects afterwards: a control showing a text (or a number), or a MsgBox (containing a word; "" any). */
export type PlanExpect = { control: string; shows: string; exact?: boolean } | { msgbox: string };
export interface PlanTest { name: string; steps: PlanStep[]; expect: PlanExpect[] }
export interface PlanControl { name: string; type: string; purpose: string }
export interface WizardPlan { summary: string; controls: PlanControl[]; behaviour: string[]; tests: PlanTest[] }

/** The most test cases a plan keeps. */
export const MAX_PLAN_TESTS = 6;

const PLAN_SYSTEM = `You plan a small VB6 program before it is built by another request. Answer with ONLY one JSON object, no prose:
{
  "summary": "what the program does, in one or two sentences",
  "controls": [ { "name": "txtBill", "type": "TextBox", "purpose": "the bill amount" } ],
  "behaviour": [ "cmdCalc_Click: tip = bill * percent / 100; lblTip shows the tip with 2 decimals" ],
  "tests": [
    { "name": "tip for two people",
      "steps": [ { "set": "txtBill", "value": "100" }, { "set": "txtPercent", "value": "15" }, { "set": "txtPeople", "value": "2" }, { "click": "cmdCalc" } ],
      "expect": [ { "control": "lblPerPerson", "shows": "57.50" } ] }
  ]
}
Rules:
- Name every control with its VB6 prefix and purpose (txt, lbl, cmd, chk, opt, lst, cbo, fra, tmr, mnu). The names are final: the build uses them.
- Plan only controls on the startup form Form1. Include the Labels that show results.
- A game or an animation (also "the VibeBasic game engine") gets one GameView, type "GameView", named Game1: VibeBasic's 2D game control, with sprites in pixels and a Tick event. Never a PictureBox, Timer or Shapes for the game itself.
- Sound effects (asked for, or a game) come from one SoundFX, type "SoundFX", named Sfx1: VibeBasic's sound generator. Never Beep, an MMControl or sound files for them.
- "behaviour": one line per event procedure that does work, saying exactly what it computes or changes and how the result is formatted.
- "tests": 3 to ${MAX_PLAN_TESTS} cases a user would try. Each starts from a freshly started program with no files saved yet (the program finds none it saved before). Include at least one with empty or wrong input.
  - "set" puts text into a TextBox or ComboBox, "1" or "0" into a CheckBox, any value selects an OptionButton. "click" clicks a CommandButton, CheckBox or OptionButton.
  - "expect" { "control", "shows" }: the Caption of a Label or the Text of a TextBox must contain "shows" (a number matches when it is the same number; write it as the program formats it).
    For a ListBox, one of its items must contain it. Add "exact": true to require the entire text or item (case and surrounding spaces ignored).
  - "expect" { "msgbox": "word" }: a MsgBox must come up whose text contains the word ("" for any MsgBox). Use it for wrong input.
  - Every expectation is checked once, after the last step. Use one exact value per scalar control. To check a state in between (paused, then resumed), make two tests.
  - Only test what the program can show in its controls or a MsgBox; no files, timers, random numbers, dates or the clock.`;

/** The plan request for a wizard request (the build request comes after it). */
export function buildPlanRequest(wizardPrompt: string): TextMessage[] {
  return [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: `Plan this program:\n${wizardPrompt}` }];
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null);
const nameOk = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z]\w*(\(\d+\))?$/.test(v.trim());

/** The JSON object in a reply (a ```json fence, or the outermost braces), or null. */
function jsonOf(reply: string): unknown {
  const text = stripThinking(reply);
  const fence = /```(?:json)?\s*\n([\s\S]*?)```/i.exec(text);
  const body = fence ? fence[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  if (!body.trim()) throw new Error('no JSON object');
  return JSON.parse(body);
}

/**
 * The plan in a reply, with `problems` for a repair round (test cases that use controls the plan does not have, or no test
 * cases at all), or `jsonReason` when the reply is not JSON. Test cases that cannot be used are dropped.
 */
export function parsePlan(reply: string): { plan: WizardPlan | null; problems: string[]; jsonReason: string | null } {
  let raw: unknown;
  try { raw = jsonOf(reply); } catch (e) { return { plan: null, problems: [], jsonReason: e instanceof Error ? e.message : String(e) }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { plan: null, problems: [], jsonReason: 'not a JSON object' };
  const o = raw as Record<string, unknown>;
  const problems: string[] = [];
  const controls: PlanControl[] = (Array.isArray(o.controls) ? o.controls : []).flatMap(c => {
    const x = c as Record<string, unknown>;
    return x && nameOk(x.name) ? [{ name: x.name.trim(), type: str(x.type) ?? '', purpose: str(x.purpose) ?? '' }] : [];
  });
  const known = new Set(controls.map(c => c.name.toLowerCase()));
  const lists = new Set(controls.filter(c => c.type.trim().toLowerCase() === 'listbox').map(c => c.name.toLowerCase()));
  const behaviour = (Array.isArray(o.behaviour) ? o.behaviour : []).map(str).filter((s): s is string => !!s?.trim());
  const tests: PlanTest[] = [];
  for (const [i, t] of (Array.isArray(o.tests) ? o.tests : []).entries()) {
    const x = (t ?? {}) as Record<string, unknown>;
    const name = str(x.name)?.trim() || `test ${i + 1}`;
    const steps: PlanStep[] = [], expect: PlanExpect[] = [], bad: string[] = [];
    for (const s of Array.isArray(x.steps) ? x.steps : []) {
      const y = (s ?? {}) as Record<string, unknown>;
      if (nameOk(y.click)) steps.push({ click: y.click.trim() });
      else if (nameOk(y.set) && str(y.value) !== null) steps.push({ set: y.set.trim(), value: str(y.value)! });
      else bad.push(`a step ${JSON.stringify(s)} that is neither {"set","value"} nor {"click"}`);
    }
    for (const e of Array.isArray(x.expect) ? x.expect : []) {
      const y = (e ?? {}) as Record<string, unknown>;
      if (str(y.msgbox) !== null) expect.push({ msgbox: str(y.msgbox)! });
      else if (nameOk(y.control) && str(y.shows) !== null)
        expect.push({ control: y.control.trim(), shows: str(y.shows)!, ...(y.exact === true ? { exact: true } : {}) });
      else bad.push(`an expectation ${JSON.stringify(e)} that is neither {"control","shows"} nor {"msgbox"}`);
    }
    const names = [...steps.map(s => ('click' in s ? s.click : s.set)), ...expect.flatMap(e => ('control' in e ? [e.control] : []))];
    for (const n of names) if (!known.has(n.replace(/\(\d+\)$/, '').toLowerCase()) && !known.has(n.toLowerCase())) bad.push(`${n}, which is not in "controls"`);
    const clash = contradiction({ name, steps, expect }, name => lists.has(name) || lists.has(name.replace(/\(\d+\)$/, '')));
    if (clash) bad.push(clash);
    if (!steps.length) bad.push('no steps');
    if (!expect.length) bad.push('nothing to expect');
    if (bad.length) problems.push(`Test "${name}" has ${[...new Set(bad)].join('; ')}.`);
    else if (tests.length < MAX_PLAN_TESTS) tests.push({ name, steps, expect });
  }
  if (!controls.length) problems.push('The plan has no "controls".');
  if (!tests.length && !problems.some(p => p.startsWith('Test '))) problems.push(`The plan has no "tests"; give 3 to ${MAX_PLAN_TESTS}.`);
  return { plan: { summary: str(o.summary) ?? '', controls, behaviour, tests }, problems, jsonReason: null };
}

/** A test's steps in one line ("txtBill = "100", click cmdCalc"). */
export const stepsText = (t: PlanTest): string =>
  t.steps.map(s => ('click' in s ? `click ${s.click}` : `${s.set} = ${JSON.stringify(s.value)}`)).join(', ');
/** A test's expectations in one line. */
export const expectText = (t: PlanTest): string =>
  t.expect.map(e => ('msgbox' in e ? (e.msgbox ? `a MsgBox containing ${JSON.stringify(e.msgbox)}` : 'a MsgBox') : `${e.control} shows${e.exact ? ' exactly' : ''} ${JSON.stringify(e.shows)}`)).join(' and ');

/** The wizard request with the plan: the build keeps the planned names and is told the tests it will be checked with. */
export function withPlan(wizardPrompt: string, plan: WizardPlan): string {
  const lines = [
    wizardPrompt, '',
    'Build it following this plan. Use exactly these control names.',
    ...(plan.summary ? [`Summary: ${plan.summary}`] : []),
    'Controls:', ...plan.controls.map(c => `- ${c.name} (${c.type})${c.purpose ? `: ${c.purpose}` : ''}`),
    ...(plan.behaviour.length ? ['Behaviour:', ...plan.behaviour.map(b => `- ${b}`)] : []),
    ...(plan.tests.length ? ['The finished program will be tested like this, from a fresh start each time:',
      ...plan.tests.map(t => `- ${t.name}: ${stepsText(t)}; then ${expectText(t)}.`)] : []),
    // the project context carries these only once a form has a GameView: the build that adds it needs them now
    ...(plan.controls.some(c => c.type.trim().toLowerCase() === 'gameview') ? ['', 'GameView notes:', GAME_NOTES.trim()] : []),
    ...(plan.controls.some(c => c.type.trim().toLowerCase() === 'soundfx') ? ['', 'SoundFX notes:', SOUND_NOTES] : []),
  ];
  return lines.join('\n');
}

/** A scalar control can have only one exact final value. Substring checks may match different parts of it. */
export function contradiction(t: PlanTest, isList: (name: string) => boolean = () => false): string | null {
  const seen = new Map<string, string>();
  for (const e of t.expect) {
    if (!('control' in e) || !e.exact) continue;
    const key = e.control.toLowerCase(), was = seen.get(key);
    if (isList(key)) continue;
    if (was === undefined) { seen.set(key, e.shows); continue; }
    if (!shows(was, e.shows, true))
      return `${e.control} expected to show both ${JSON.stringify(was)} and ${JSON.stringify(e.shows)}, but everything is checked once, after the last step, so it can show only one; make two tests`;
  }
  return null;
}

// Keep each displayed number intact, including its sign, separators, and exponent.
const NUMERIC_TOKEN = /[-+]?(?:\d+(?:[.,]\d+)*|[.,]\d+)(?:e[-+]?\d+)?/gi;

function displayedNumber(token: string): number {
  const [mantissa, exponent] = token.toLowerCase().split('e');
  const separators = mantissa.match(/[.,]/g) ?? [];
  if (separators.length < 2) return Number(token.replace(',', '.'));

  // With both separators present, the last one is decimal. Repeated copies of just
  // one separator are thousands groups. Ignore malformed groups as a whole.
  const decimalAt = new Set(separators).size === 2 ? mantissa.lastIndexOf(separators[separators.length - 1]) : mantissa.length;
  const groups = mantissa.slice(0, decimalAt).split(/[.,]/);
  if (!/^[-+]?\d{1,3}$/.test(groups[0]) || groups.slice(1).some(group => !/^\d{3}$/.test(group))) return NaN;
  const fraction = decimalAt < mantissa.length ? '.' + mantissa.slice(decimalAt + 1) : '';
  return Number(groups.join('') + fraction + (exponent === undefined ? '' : 'e' + exponent));
}

/** Whether `actual` shows `expected`: contains it (case ignored), or holds the same number (to half a hundredth). */
export function shows(actual: string, expected: string, exact = false): boolean {
  const want = expected.trim();
  if (exact) return actual.trim().toLowerCase() === want.toLowerCase();
  if (!want) return true;
  if (want.match(NUMERIC_TOKEN)?.[0] !== want) return actual.toLowerCase().includes(want.toLowerCase());
  const target = displayedNumber(want);
  if (!Number.isFinite(target)) return false;
  return (actual.match(NUMERIC_TOKEN) ?? []).some(token => Math.abs(displayedNumber(token) - target) <= 0.005 + 1e-9);
}
