import { expect, test } from 'vitest';
import { FORM_SYSTEM_PROMPT } from '../../src/ai/prompts';
import { formClientTwips } from '../../src/model/geometry';

// Live 2026-12-05: a BorderStyle 1 form was told "120 narrower and 390 lower" while the layout check (rightly) said 7110 x 5040,
// and the model spent its thinking on the difference. The numbers the prompt gives must be the ones the designer uses.
test('the client area the form prompt describes matches the geometry for every border style', () => {
  const rule = /client area is (\d+) narrower and (\d+) lower with a sizable border \(BorderStyle ([^)]*)\), (\d+) narrower and (\d+) lower with a fixed one \(BorderStyle ([^)]*)\), and the whole form with none \(0\)/.exec(FORM_SYSTEM_PROMPT);
  expect(rule).not.toBeNull();
  const styles = (s: string) => s.match(/\d+/g)!.map(Number);
  const cases: [number[], number, number][] = [
    [styles(rule![3]), Number(rule![1]), Number(rule![2])],
    [styles(rule![6]), Number(rule![4]), Number(rule![5])],
    [[0], 0, 0],
  ];
  expect(cases.flatMap(c => c[0]).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  for (const [list, dw, dh] of cases) {
    for (const bs of list) {
      expect(formClientTwips({ BorderStyle: bs, Width: 7200, Height: 5400 }), `BorderStyle ${bs}`).toEqual({ width: 7200 - dw, height: 5400 - dh });
    }
  }
});
