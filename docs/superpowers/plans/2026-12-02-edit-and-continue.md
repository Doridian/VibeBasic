# Edit and Continue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In break mode the user edits code, presses F5 or a Step key, and the program carries on at the same place in the edited code with its variables kept (the VB6 way); edits that cannot continue end in a Restart / Undo the edit dialog.

**Architecture:** A new `src/lang/interp/editContinue.ts` plans an edit (parse, compile check, match old and new procedures, map each suspended frame's chain of running blocks) and then commits it by patching the old AST objects in place, so the suspended generators keep their loop state. `execBlock` finds its place again after a commit through an edit counter, and the existing Set Next Statement jump (`rt.nextJump`) moves the break frame to the mapped statement. The run controller applies edits before F5, steps and Immediate commands.

**Tech Stack:** TypeScript, Vitest (jsdom), CodeMirror 6. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-edit-and-continue-design.md` (read it first; its "Decisions made after review" section is binding).

## Global Constraints

- No new dependencies. The line diff is a small LCS over lines written here.
- Nothing is half-applied: `applyEdits` plans everything first and mutates only when the plan is `applied`.
- The statement loop must not get measurably slower when nothing is edited: one integer comparison per completed statement at most.
- Keep the old `ProcDecl` object of every changed procedure (Static variables are keyed by it, `program.ts:131`, `scope.ts:262`) and every running block statement object (suspended generators hold them).
- Every `ModuleScope` over a module's AST is updated: the module's own, `New` form instances (`sourceName`), class instances.
- The restart dialog: the IDE's usual dialog title; prompt `This edit means the program must start again.`, then the reason on its own line; buttons `Restart` and `Undo the edit` (Escape = Undo the edit).
- Run mode stays read-only; only break mode is editable. The form designer stays locked while the program runs.
- Follow the repo's style: comments in plain English sentences, 2-space indent, `lc()` for lower-case keys.

## Review Focus

1. **Several runs suspended at once** (a `MsgBox` or `DoEvents` in one event handler while another handler hits the break): frames of every run in `rt.runs` must be checked, not only the break frame's run. Test in Task 5.
2. **Class modules with live objects**: an edited class method is used by objects that already exist. Test in Task 2.
3. **Breakpoints after lines move**: after an applied edit, the program's breakpoint lines must follow the code window's gutter, or a breakpoint fires on the wrong line. Test in Task 6.
4. **Edit, then edit back before continuing**: text equal to the program's source is no change at all (no restart, no jump). Test in Task 2.
5. **End instead of Continue after an edit**: nothing is applied to the dead program, the edited code stays in the project, the next F5 runs it. Test in Task 6.

---

### Task 1: Pure helpers for matching old and new code

**Files:**
- Create: `src/lang/interp/editContinue.ts`
- Test: `tests/lang/editContinue.test.ts`

**Interfaces:**
- Produces (all exported from `editContinue.ts`):
  - `lineMap(oldText: string, newText: string): (oldLine: number) => number | null` (1-based; null when the old line was deleted; an LCS over lines, compared after trimming trailing whitespace).
  - `declarationsEqual(a: ModuleAst, b: ModuleAst): boolean` (variables, consts, types, enums, events, implements, optionExplicit, optionBase, option compare; line numbers ignored).
  - `signatureEqual(a: ProcDecl, b: ProcDecl): boolean` (kind, property, name case-insensitive, visibility, isStatic, params incl. ByRef/ByVal/Optional/defaults/types, returnType, returnsArray).
  - `headerEqual(a: Stmt, b: Stmt): boolean` (same kind; for `for`/`forEach` the variable, bounds, step and collection; for `with` the object; for `if`/`select`/`do`/`while` true when the kinds match: their conditions may change, see spec decision 2).
  - `stripLines(x: unknown): unknown` (a deep copy of an AST value without `line`/`endLine`/`col` fields, used by the comparisons; JSON-based is fine).

- [ ] **Step 1: Write the failing tests** in `tests/lang/editContinue.test.ts` (parse with `parseModule` from `src/lang/parser`):

```ts
test('lineMap follows inserted and deleted lines', () => {
  const m = lineMap('a\nb\nc\nd', 'a\nX\nb\nd');
  expect([1, 2, 3, 4].map(m)).toEqual([1, 3, null, 4]);
});
test('declarationsEqual ignores procedures and line numbers', () => {
  const a = parseModule('Dim x As Integer\nSub A()\nEnd Sub', 'M');
  const b = parseModule('\nDim x As Integer\nSub A()\n  Beep\nEnd Sub', 'M');
  expect(declarationsEqual(a, b)).toBe(true);
  expect(declarationsEqual(a, parseModule('Dim x As Long', 'M'))).toBe(false);
});
test('signatureEqual sees a changed parameter', () => {
  const p = (s: string) => parseModule(s, 'M').procedures[0];
  expect(signatureEqual(p('Sub A(x As Long)\nEnd Sub'), p('Sub a(x As Long)\n Beep\nEnd Sub'))).toBe(true);
  expect(signatureEqual(p('Sub A(x As Long)\nEnd Sub'), p('Sub A(ByVal x As Long)\nEnd Sub'))).toBe(false);
});
test('headerEqual: a For bound change is a different header, an If condition is not', () => {
  const s = (src: string) => parseModule(`Sub A()\n${src}\nEnd Sub`, 'M').procedures[0].body[0];
  expect(headerEqual(s('For i = 1 To 10\nNext'), s('For i = 1 To 20\nNext'))).toBe(false);
  expect(headerEqual(s('If x Then\nEnd If'), s('If y Then\nEnd If'))).toBe(true);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/lang/editContinue.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement the five functions** in `src/lang/interp/editContinue.ts`. Read the AST shapes in `src/lang/ast.ts` (`ModuleAst`, `ProcDecl`, the `Stmt` kinds) for the field names.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(interp): helpers to match edited code with the running code`.

### Task 2: `applyEdits` for procedures that are not running

**Files:**
- Modify: `src/lang/interp/editContinue.ts`, `src/lang/interp/program.ts` (Runtime: source texts; Program: `applyEdits`), `src/lang/interp/exec.ts` (export a cache-forgetting function)
- Test: `tests/lang/editContinue.test.ts`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces:
  - `export type EditResult = { kind: 'applied' } | { kind: 'compileError'; module: string; line: number; message: string } | { kind: 'restart'; reason: string };` in `editContinue.ts`.
  - `Program.applyEdits(changes: SourceModule[], breakLine?: number): EditResult` (in `program.ts`, class `Program`). `changes` holds only modules whose text the caller believes changed; a text equal to the program's current source for that module is skipped. `breakLine` is the code window's tracked line of the break frame (Task 3 uses it).
  - `Runtime.sources: Map<string, string>` (lower-case module name to the source text it runs now), filled in the `Runtime` constructor from `sources`.
  - `forgetCaches(p: ProcDecl): void` exported from `exec.ts`: deletes `procLabelCache`/`localDeclCache` entries for `p` and `labelCache` entries for every `Stmt[]` inside it.
  - `Runtime.editGen: number` (starts at 0; increased by every commit; Task 3 reads it).

Rules this task implements (spec "The design", Plan 1–4 and Commit 1, 3–5): parse error or `compileProblems` problem → `compileError` (message, module, line as the constructor reports them today); `!declarationsEqual` → `restart` with reason `You changed the declarations at the top of <module>.`; a procedure **not on any frame of any run in `rt.runs`** may change body or signature, be added or removed. Procedures on a frame are left to Tasks 3–5: in this task, any change to one returns `restart` with reason `The procedure <name> is running.` (Task 3 replaces this).

- [ ] **Step 1: Write the failing tests** (use the `Program` + `TestHost` pattern of `tests/lang/debugger.test.ts`; `host.breakHook` calls `prog.applyEdits` and returns `'continue'`):

```ts
test('an edited procedure that is not running is used from its next call', ...)
  // Main: Foo / Stop / Foo; at the Stop edit Foo to print "new"; output ['old', 'new'], result applied
test('a compile error applies nothing', ...)          // edit Foo to 'Sub Foo(\nEnd Sub' -> kind 'compileError', output unchanged
test('a changed module variable means restart', ...)  // 'Dim n As Integer' -> 'Dim n As Long' -> kind 'restart', nothing applied
test('a Static variable keeps its value across an edit', ...) // Foo: Static c: c = c + 1: Debug.Print c; edit Foo's Print text; outputs 1 then 'n2'
test('an added procedure can be called after the edit', ...)
test('text equal to the running source changes nothing', ...)  // applyEdits with the same source -> applied, editGen unchanged
test('objects of an edited class use the new method', ...)     // Class1 object made before the Stop, method edited, call after -> new output
test('both New instances of a form use the new code', ...)     // form module with Sub Hello; two New instances; edited at a Stop
```

- [ ] **Step 2: Run** `npx vitest run tests/lang/editContinue.test.ts`. Expected: the new tests FAIL (`applyEdits` is not a function).
- [ ] **Step 3: Implement** `planEdits(rt: Runtime, changes: SourceModule[], breakLine?: number): EditPlan | Exclude<EditResult, {kind:'applied'}>` and `commitEdits(rt: Runtime, plan: EditPlan): void` in `editContinue.ts` (`EditPlan` is internal to the file), and `Program.applyEdits` calling them. Parse with the same conditional-compilation constants the constructor used (keep them on `Runtime`). Commit replaces the fields of the old `ProcDecl` with the new one's (`Object.assign` minus identity), calls `forgetCaches`, updates `procs`/`props` in every `ModuleScope` whose `sourceName` (or name) is the module, stores the new `ModuleAst` where the module keeps it, updates `rt.sources`, and increases `rt.editGen`.
- [ ] **Step 4: Run** the test file. Expected: PASS. Then `npx vitest run tests/lang` to check nothing else broke.
- [ ] **Step 5: Commit** `feat(interp): apply code edits in break mode to procedures that are not running`.

### Task 3: The procedure the program is stopped in

**Files:**
- Modify: `src/lang/interp/editContinue.ts`, `src/lang/interp/exec.ts` (`execBlock`, the error-retry path, `takeJump`)
- Test: `tests/lang/editContinue.test.ts`

**Interfaces:**
- Consumes: `Runtime.editGen`, `Runtime.nextJump` (`program.ts:90`), `jumpTarget`'s "open" notion (`debugger.ts:207`), `Program.applyEdits(changes, breakLine)`.
- Produces: `openChain(f: Frame): Stmt[]` in `editContinue.ts` (the running block statements from the body down, then the current statement last).

Rules (spec Plan 5–6, Commit 2 and 6; decisions 2, 3 and 4):
- Map the break frame's chain into the new procedure. The current line maps through `breakLine` when given, else through `lineMap`. Each running block must map to a block with `headerEqual`; otherwise `restart` with reason `You changed a block that is running (line <n>).`
- Commit keeps the running block objects and the `ProcDecl`: splice each running list in place with the new statements, putting the kept block objects in place of their new counterparts, and copy the condition fields (`if` branch conditions, `select` cases, `do`/`while` conditions) and non-running bodies from the new block into the kept one.
- `execBlock` remembers `rt.editGen` and the statement it just ran; when the counter changed after a statement completes, it sets `i = body.indexOf(thatStatement) + 1`, or, when that statement is gone, the index where it was (decision 4: never leave a loop early).
- Set `rt.nextJump = { frame, stmt }` to the mapped statement **without** `pauseRequested` when the current statement changed or moved; no jump when it is the same object in the same place. On a `Next`/`Loop` line (the loop statement is current and its header is unchanged) there is no jump.
- After an error break, a pending `nextJump` for that frame wins over `RETRY`, so the fixed statement runs instead of the old object (find where `handleError`/`enterBreak(f, 'error')` returns `RETRY` and consult `takeJump` there).

- [ ] **Step 1: Write the failing tests:**

```ts
test('an error stop, the line fixed, continue runs the fixed line with the locals kept', ...)
  // Sub Main: a = 5: b = 0: Debug.Print a / b: Debug.Print "end" -> error 11; fix to 'Debug.Print a / 1'; output ['5', 'end']
test('an edit inside a running For loop keeps the counter', ...)
  // For i = 1 To 3: Debug.Print i: Next with a breakpoint on the Print line; at the first stop change Print i to Print i * 10
  // output ['10', '20', '30']
test('stopped on the Next line, an edit in the loop body lets the loop go on', ...) // step into to reach Next; output continues 2, 3
test('a changed For bound in a running loop means restart', ...)
test('an error in a Loop Until condition, fixed, runs the new test', ...)
test('F5 after an edit does not stop again on the same line', ...) // breakHook called once
test('deleting the line the program is stopped on goes on with the next line in that block', ...)
test('an edit above the stop line keeps the place (breakLine given)', ...)
```

- [ ] **Step 2: Run** the test file. Expected: these FAIL (restart: "The procedure ... is running").
- [ ] **Step 3: Implement** `openChain`, the mapping and the commit in `editContinue.ts`, and the `execBlock` / error-retry changes in `exec.ts`.
- [ ] **Step 4: Run** the test file, then `npx vitest run tests/lang`. Expected: PASS.
- [ ] **Step 5: Check speed.** Run the slowest existing interpreter test file three times before and after (`npx vitest run tests/lang/golden.test.ts`, compare the durations); the difference must be within noise. If the repo has a benchmark script in `scripts/`, use it instead.
- [ ] **Step 6: Commit** `feat(interp): edit the procedure the program is stopped in and carry on`.

### Task 4: Local variables of a running procedure

**Files:**
- Modify: `src/lang/interp/editContinue.ts`, `src/lang/interp/exec.ts` (reuse `declareLocals` logic for one declaration)
- Test: `tests/lang/editContinue.test.ts`

**Interfaces:**
- Consumes: `Frame.locals` (`scope.ts:504`), `localDeclCache`/`declareLocals` (`exec.ts:632`, `:668`).
- Produces: `declareLocal(f: Frame, d: LocalDecl): void` exported from `exec.ts` (declares one local exactly as procedure entry does; `LocalDecl` is the existing type).

Rules (spec decision 1): a new `Dim`/`Const`/`Static` is added to every frame of that procedure, empty (a Const with its value); a removed one stays in the frame unused; a changed type converts the current value with the conversion a `Let` assignment to that type uses, and is `restart` (reason `You changed the type of <name>, which holds a value that cannot be converted.`) when conversion raises, or when the old or new declaration is an array, an object type or a user-defined Type. The same type rule applies to a `Static` in a procedure that is not running (its stored Variable).

- [ ] **Step 1: Write the failing tests:**

```ts
test('Overflow fixed by changing Integer to Long continues', ...)
  // Dim n As Integer: n = 32000: n = n + 1000 -> error 6; edit Dim to As Long; output shows 33000
test('Variable not defined fixed by adding a Dim continues', ...)
  // Option Explicit; a line using an undeclared `total`. If VibeBasic raises this at run time (see `implicitVariable`,
  // eval.ts:166), break on that error, add `Dim total As Long`, continue. If the compile check catches it before the
  // start instead, stop at a Stop before that line and add the Dim and the line together in one edit.
test('changing a local array to a scalar means restart', ...)
test('a String holding "abc" changed to Long means restart', ...)
```

- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** the locals step in the plan/commit pair, using `declareLocal`.
- [ ] **Step 4: Run** the test file and `npx vitest run tests/lang`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(interp): new and retyped locals of a running procedure after an edit`.

### Task 5: Callers on the stack, other runs, error handlers and GoSub

**Files:**
- Modify: `src/lang/interp/editContinue.ts`
- Test: `tests/lang/editContinue.test.ts`

**Interfaces:**
- Consumes: `Run.frames` (`scope.ts:542`), `Runtime.runs` (`program.ts:84`), `Frame.inHandler`, `Frame.gosubDepth` (`scope.ts:514`, `:518`), `openChain`.

Rules (spec Plan 5–6, behaviour 4 and 5, decision 5): every frame of every run in `rt.runs` whose `proc` is a changed procedure is mapped like the break frame, except that its current statement (partway through a call) must be unchanged by `stripLines` comparison, else `restart` (reason `You changed line <n> of <proc>, which is partway through a call.`). Removed, renamed or re-signatured procedures on any frame: `restart` (reason `<proc> is running, so it cannot be renamed, removed or given other parameters.`). A frame with `inHandler` or `gosubDepth > 0` in a changed procedure: `restart` (reason `<proc> is running an error handler or a GoSub.`). Only the break frame gets a `nextJump`.

- [ ] **Step 1: Write the failing tests:**

```ts
test('an edit in a caller lets it carry on in its new code after the return', ...)
  // Main: Foo: Debug.Print "after"; Stop in Foo; edit Main's "after" to "AFTER"; output ends with 'AFTER'
test('changing the caller line that is partway through the call means restart', ...)
test('a procedure in an error handler means restart when it is edited', ...)
test('a frame in another suspended run is checked too', ...)
  // an event run waiting in a MsgBox (TestHost can hold it) while a second event run hits Stop; edit the first run's
  // running statement's block header -> restart
test('renaming a running procedure means restart', ...)
```

- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** the frame walk over `rt.runs` and the rules above.
- [ ] **Step 4: Run** the test file and `npx vitest run tests/lang`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(interp): edits to callers and other suspended runs`.

### Task 6: The IDE: edit in break mode, apply on continue, the restart dialog

**Files:**
- Modify: `src/ide/codeWindow.ts` (`lockExt` at `:464`, the break-line field, the `CodeWindow` interface at `:37`), `src/ide/runController.ts` (`start` at the "In break mode F5 continues" branch, the Immediate path), `src/ui98/dialogs.ts` (the dialog), `src/run/session.ts` if `applyEdits` must pass through it
- Test: `tests/ide/editContinue.test.ts` (follow the setup of the existing run controller tests in `tests/ide/`)

**Interfaces:**
- Consumes: `Program.applyEdits(changes, breakLine): EditResult`.
- Produces:
  - `CodeWindow.getBreakLine(): number | null` (the yellow line's current line number, mapped through edits; the break-line `StateField` must map its position through document changes).
  - `restartDialog(doc: Document, reason: string): Promise<'restart' | 'undo'>` in `src/ui98/dialogs.ts`.
  - `RunController.applyEdits(): Promise<'continue' | 'stay' | 'restarted'>`: collects every form and module whose `code` differs from `session.program`'s source for it, calls `applyEdits` with the break window's `getBreakLine()`, and handles the result: `compileError` → the existing `showCompileError` path, returns `'stay'`; `restart` → `restartDialog`; Restart ends and starts again (`endAndWait()` then `start(false)`), returns `'restarted'`; Undo puts each changed module's code back to the program's source through the project's normal undoable code command (`setCodeCmd` in a `compositeCmd`, as `src/ai/runAndFix.ts` does) and returns `'stay'`; `applied` → re-sends breakpoints of open code windows to the program, returns `'continue'`.
  - Program-side source access for the controller: `Program.sourceOf(moduleName: string): string | undefined` reading `rt.sources`.

- [ ] **Step 1: Write the failing tests:**

```ts
test('in break mode the code window can be edited; in run mode it cannot', ...)
test('F5 in break mode applies the edit and continues', ...)            // Debug.Print output shows the edited text
test('a compile error in break mode shows the error and stays in break', ...)
test('the restart dialog: Undo the edit puts the code back and stays in break', ...)
test('the restart dialog: Restart runs the program again with the new code', ...)
test('breakpoints follow their lines after an applied edit', ...)        // Review Focus 3
test('End after an edit keeps the edited code for the next run', ...)    // Review Focus 5
test('an Immediate command after an edit calls the edited procedure', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/ide/editContinue.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the code window, dialog and run controller changes. Steps (Step Into/Over/Out, Run To Cursor) go through `start(..., go)` and get the same apply-first behaviour.
- [ ] **Step 4: Run** the test file, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): Edit and Continue in break mode`.

### Task 7: Ask AI on an error carries on; docs

**Files:**
- Modify: `src/ai/askDialog.ts` (`askAboutErrorNow` at `:230`: `beforeApply: ui.end`), `src/ide/main.ts` (where `askAiAboutError`'s `ui` is built), `CHANGELOG.md` (`[Unreleased]` → Added), `README.md` (the "Not supported yet" paragraph needs no change; add Edit and Continue where the debugger is described, if it is)
- Test: `tests/ai/askError.test.ts` or the existing test file for `askAiAboutError` (find it with `grep -rl askAiAboutError tests`)

**Interfaces:**
- Consumes: `RunController.applyEdits()`.
- Produces: the `ui` argument of `askAiAboutError` gains `continueAfterFix?(): Promise<void>`. When the program is in break mode, `beforeApply` no longer ends it; after `runCodeConversation` returns true, `continueAfterFix` runs `applyEdits()` and on `'continue'` answers the break with continue. Without break mode (the program ended, or a compile error before start), today's behaviour stays.

- [ ] **Step 1: Write the failing tests:**

```ts
test('Ask AI on a run-time error applies the fix and the program carries on', ...)
test('an AI fix that cannot continue shows the restart dialog; Undo takes the fix back', ...)
```

- [ ] **Step 2: Run** the test file. Expected: FAIL.
- [ ] **Step 3: Implement** the change and the CHANGELOG entry: "**Edit and Continue.** In break mode the code can be edited; F5 or a Step carries on at the same place in the edited code with every variable kept, as in VB6. Edits that cannot continue (the module's declarations, a running block's header, a running procedure renamed or given other parameters) ask to restart or undo the edit. Ask AI on a run-time error now applies its fix and carries on."
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ai): Ask AI on an error fixes and carries on; Edit and Continue in the changelog`.
