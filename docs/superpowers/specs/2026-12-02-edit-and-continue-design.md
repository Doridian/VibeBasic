# Edit and Continue

## Intent

VibeBasic is aimed at people learning to program and people building small tools, not at moving old VB6 projects. For them, the heart of how VB6 felt is this: the program stops (an error, a breakpoint, Stop), you fix the code right there, press F5 and it carries on. Today the code window is read-only in run and break mode (`src/ide/codeWindow.ts:463`), so every fix means ending the program, editing and starting again from the beginning. Edit and Continue brings back the VB6 loop. IntelliSense comes after this, as a separate piece of work.

## Goals

- In break mode the code window can be edited. When the user continues (F5, Step Into/Over/Out, Run To Cursor) the edits take effect and the program carries on **at the same place in the edited code, with every variable kept** (the user's choice, "the VB6 way").
- After a run-time error stop, the fixed statement runs again, as Continue after an error does today.
- Edits VibeBasic cannot continue from end in a clear choice, never in a wrong or half-applied program.
- Ask AI on an error applies its fix and the program carries on, instead of ending first.

## Non-goals

- Editing in run mode (while the program runs and is not paused). As in VB6, edits are made in break mode; the user presses Ctrl+Break first.
- Changing forms in the designer while the program runs: the designer stays locked, as in VB6. Edit and Continue covers code only.
- Continuing after an edit to a block that is running (see "Edits that cannot continue"). Approach B below would allow some of these; it is not chosen.

## Anti-goals (a failure even if it works technically)

- The program carries on with a mix of old and new code in one procedure, or with statements run twice or skipped without the user knowing.
- Variables, open files, form state or Static variables lost without the restart dialog having said so.
- A slower interpreter when nothing is being edited. The statement loop is the hottest code in VibeBasic.

## Behaviour (agreed with the user)

1. **When edits apply.** Not on each keystroke. When the user continues or steps, and before a command in the Immediate window runs, any module whose code differs from what the running program has is applied.
2. **The current line marker** (yellow arrow) follows the text while the user edits above it.
3. **Syntax and compile errors.** If an edited module does not parse, or the project's compile check fails, the compile error is shown as in design mode, the cursor goes to it, and the program stays in break mode. Nothing is applied.
4. **Edits that cannot continue** show a dialog:

   ```
   This edit means the program must start again.
             [ Restart ]   [ Undo the edit ]
   ```

   Restart ends the program and starts it again with the new code (F5 in design mode). Undo the edit puts every module's code back to what the running program has and stays in break mode. Escape is Undo the edit. These edits cannot continue:
   - the module's declarations section changed: module-level variables, constants, Types, Enums, Events, Implements, Option statements;
   - the procedure the program is stopped in, or any procedure on the call stack, was renamed, deleted, or had its parameters, return type or kind (Sub/Function/Property) changed;
   - a block the program is inside (an `If`, `Select Case`, `For`, `For Each`, `Do`, `While` or `With` that is running) had its header changed or was removed, or the statement the program is stopped in moved into another block;
   - in a procedure further down the call stack, the statement that is partway through the call was changed;
   - the edited procedure is running an error handler or a `GoSub` (the procedure body is then running twice, nested; see "Decisions made after review").
5. **Other procedures.** A procedure not on the call stack can change in any way, be added or be deleted; the next call uses the new code. A procedure further down the call stack follows the same rules as the stopped one: when the program returns into it, it carries on in its edited code.
6. **Ask AI on an error.** In break mode the fix is applied to the code and applied to the program by the same mechanism; then the program continues and the fixed statement runs again. If the fix is an edit that cannot continue, the restart dialog above is shown (Restart, or Undo the AI's fix).

## Approaches considered

- **A. Patch the running code in place, then jump (chosen).** Parse the edited module, match the new procedures to the old, update the old procedure's statement lists in place so the suspended interpreter keeps its loop state, and use Set Next Statement's existing jump (`rt.nextJump`, `StmtJump` in `execBlock`) to move to the mapped statement. Moderate work; its limits are exactly the "cannot continue" cases the user accepted.
- **B. Re-entrant procedures.** Move loop counters, `With` objects and `Select Case` values out of the generator locals into the frame, so an edited procedure can be thrown away and rebuilt from the new code at any statement. Allows a little more (continuing after a loop header change), but rewrites the statement runner, the most delicate part of the interpreter, for edits VB6 itself often refuses. Not chosen.
- **C. New code from the next call only.** Trivial, but the fixed line fails again right after the fix; confusing for learners. Rejected by the user.

## How it works today (what the design builds on)

- The interpreter runs the parsed AST with generators (`src/lang/interp/exec.ts`). `execBlock(f, body, start)` walks a `Stmt[]` with an index `i`; loop state (For counter, end value, step; With object; Select value) lives in the generator locals of the block statement that is running.
- Each module has a `ModuleScope` (`src/lang/interp/scope.ts`) with `procs`/`props` maps of `ProcRef`s over `ProcDecl`s. Calls look the procedure up when they happen, so a changed map is used from the next call on. Form instances made with `New` and class instances get their own `ModuleScope` over the **same** `ModuleAst` (`sourceName`).
- Static variables are keyed by the `ProcDecl` object (`program.ts:131`, `scope.ts:262`). Caches are keyed by AST objects: `labelCache` (by `Stmt[]`), `procLabelCache` and `localDeclCache` (by `ProcDecl`) in `exec.ts`.
- Set Next Statement (`debugger.ts:442`, `jumpTarget` at `debugger.ts:207`) finds a statement in a block that is running and sets `rt.nextJump`; a `StmtJump` travels up the `execBlock`s until the one whose list holds it.
- On a break, `enterBreak` (`exec.ts:379`) waits for the host's answer; Continue after an error runs the failing statement again.
- `RunController.start` (`src/ide/runController.ts`) answers the pending break on F5 and steps. Ask AI on an error currently ends the program first (`end: () => rc.endAndWait()`), then applies the fix.

## The design

### 1. Unlock the code window in break mode

`lockExt` allows editing when `ide.mode === 'break'` (run mode stays read-only). The prettifier and the per-line syntax check that are off in run and break mode (`codeWindow.ts:416`) may stay off in break mode for the first version; the full check happens when the edit is applied. Code edits in break mode go on the normal undo stack.

### 2. Apply edits (a new `applyEdits` on the program, called by the run controller)

Before answering a break with continue or a step, and before an Immediate command, the run controller compares each form's and module's code with the source text the program was built from. For the changed ones it calls `program.applyEdits(changes)`, which returns one of:

- `applied`,
- `compile error` (with module and line; nothing applied),
- `restart` (with the reason; nothing applied).

`applyEdits` works in two passes so nothing is half-applied: **plan** (parse, compile check, match, decide) and only then **commit** (mutate).

**Plan:**
1. Parse each changed module. A parse error: `compile error`.
2. Run the project compile check (`compileProblems`, as at start) over the new ASTs together with the unchanged ones. A problem: `compile error`.
3. Compare the declarations sections. A difference: `restart`.
4. Match procedures by kind, property kind and name. Collect: unchanged, changed body, changed signature, added, removed.
5. For every frame on the call stack (the break frame and its callers, `f.caller` chain or equivalent) whose `proc` is in a changed module: removed, renamed or changed signature means `restart`. Otherwise compute its **open chain**: the block statements from the procedure body down to the statement it is at (the same "open" notion `jumpTarget` uses).
6. Map each open chain into the new procedure. Map line numbers old to new with a line diff of the module text (an LCS diff of lines is enough). Each open block must map to a block statement of the same kind whose header is unchanged (compare the header's AST, ignoring line numbers), and each must sit in the mapped parent's list. For the break frame, the current statement maps to the statement at, or the first after, the mapped line in the innermost open list; if there is none (the statement was deleted and nothing follows in that block), use the next statement after the block, which Set Next already handles. For a caller frame, its current statement (partway through the call) must map to an unchanged statement; otherwise `restart`.

**Commit:**
1. For a procedure not on the stack with a changed body: replace the old `ProcDecl`'s fields (body, line, endLine, params, return type) with the new one's, **keeping the `ProcDecl` object** so its Static variables survive. A Static variable whose declaration was removed is simply not used; a new one starts empty.
2. For a procedure on the stack: keep the `ProcDecl` and every open block statement object (the suspended generators hold them). Splice each open list's contents **in place** (`list.splice(0, list.length, ...newList)` with the open block objects put back in place of their new counterparts), and copy the non-header fields of the open blocks from the new statements (bodies of other branches, `Else` parts, `Case` lists other than the running one's). Line numbers of the kept objects are updated from the new AST.
3. Added procedures get `ProcRef`s, removed ones are deleted, in **every** `ModuleScope` over that module's AST (form instances and class instances).
4. Clear the AST-keyed caches for the changed procedures (`labelCache`, `procLabelCache`, `localDeclCache`, and any other cache the builder finds keyed by AST nodes, for example in `staticTypes.ts`).
5. Replace the module's source text in the program, so the next comparison starts from it.
6. For the break frame set `rt.nextJump = { frame, stmt: mappedStmt }` when the user continues, **without** `pauseRequested` (see "Decisions made after review", 3); for a step, the step starts from that statement. When the current statement is unchanged and in the same place (the common case of an edit elsewhere), no jump is needed.

### 3. Each running list finds its place again

`execBlock` keeps `i` as an index into a list that commit may have changed. It must find its place again after any statement completes. Proposal: a module-level edit counter that commit increases; `execBlock` remembers the counter and the statement object it ran; when the counter changed, it sets `i = body.indexOf(that statement)` (the open statement objects keep their identity, so this finds them) before going on. The cost when nothing is edited is one integer comparison per statement; check it with the existing performance tests or a micro benchmark.

### 4. The run controller and the restart dialog

- `start` (F5 and the steps) in break mode: apply edits first; on `compile error` show it and stay in break; on `restart` show the dialog; on Restart end and start again; on Undo the edit restore the code of every changed module to the program's source text (as an undoable change) and stay in break.
- The Immediate window: apply edits before running a command, with the same outcomes.
- Breakpoints set or moved while editing keep working: they are per line, and `atBoundary` reads them from the module.

### 5. Ask AI on an error

In break mode the fix flow (`askAiAboutError`) no longer ends the program first. It applies the proposal to the code as today, then runs the same apply step. `applied`: continue, so the fixed statement runs again. `restart`: the restart dialog, where Undo takes the AI's fix back. `compile error`: shown, program stays in break. If the program ended meanwhile, today's behaviour stays.

The AI Wizard's run and fix (`src/ai/runAndFix.ts`) runs headless and restarts its trial after each fix; it does not need this.

## Decisions made after review

A builder check raised these. They are Claude's calls, not the user's, made to fit the agreed behaviour; the user may overrule them.

1. **Local variables of a procedure on the stack.** Locals are made when a procedure is entered (`declareLocals`), so an edit to its `Dim`s needs handling. A **new** local (`Dim`, `Const`, `Static`) is added to the running frame, empty (a Const with its value). A **removed** local stays in the frame, unused. A local whose **type changed** keeps its value converted with VB's own conversion (as an assignment would: `Integer` to `Long` just works). If the conversion fails, or the local is an array, an object variable or a user-defined Type and its type changed, the result is `restart`. The same rules apply to a `Static` whose type changes in a procedure not on the stack. This keeps the two most common learner fixes working: Overflow fixed by changing `As Integer` to `As Long`, and "Variable not defined" fixed by adding a `Dim`.
2. **Where the program is when it stopped on a block's own line.**
   - On an `If`, `For`, `For Each`, `Select Case`, `Do`, `While` or `With` header line before it ran, that block statement **is** the current statement, not a block the program is inside. Editing it is allowed, and the edited statement runs.
   - On a `Next` or `Loop` line (where Step stops each time round), with that loop's header unchanged: no jump. The loop goes on as it would have.
   - Conditions of running blocks may change: `ElseIf` conditions, `Case` tests, `Loop While/Until` and `Do While/Until` conditions are copied into the kept block object and read when next evaluated. An error stop on such a line runs that test again, now the edited one, through the existing error retry. That keeps Goal 2 for errors in conditions.
   - `For`/`For Each` bounds, step and variable, and the `With` object, are evaluated once when the block starts. A change to them in a running block is still `restart`.
3. **F5 after an edit runs on; it does not stop again.** The jump to the mapped statement does not set `pauseRequested` (unlike Set Next Statement). F5 continues from the mapped statement, and Step Into/Over runs it. The **line marker wins**: the code window tracks the current line through the user's edits (CodeMirror position mapping) and passes it to `applyEdits`. The line diff is used only when the code was replaced as a whole, as by an AI fix.
4. **The current statement was deleted.** The program carries on at the place where it was: the next statement in the same block, or else the end of that block (a loop's `Next`, the end of an `If`). It never leaves a loop early.
6. **A call in a block header (added during the build).** When a caller's statement partway through a call is a block whose header holds the call (`If Check() Then`, `Do While More()`, a `Case` test), only that header must be unchanged; the block's body may be edited, and the edited body runs when the call returns. Each block re-reads its body after the header is evaluated, so this is safe.
5. **Error handlers and `GoSub`.** If a frame of an edited procedure is inside its error handler or a `GoSub` (`runHandler` / `gosub` run the body nested inside the failing or calling statement), the result is `restart`. Edits to other procedures still apply.

## Testing (lean)

Unit tests on the interpreter, without the IDE:
- an error stop, the failing line fixed, continue runs the fixed line with the locals kept;
- an edit above and below the current line inside a `For` loop: the loop goes on with its counter;
- an edit in a caller on the stack, continue, the caller carries on in its new code after the return;
- Overflow fixed by changing a local from `Integer` to `Long`, and "Variable not defined" fixed by adding a `Dim`, both continue;
- a Step stopped on a `Next` line, an edit in the loop body, the loop goes on with its counter; an error in a `Loop Until` condition, fixed, runs the new test;
- F5 after an edit does not stop again on the same line;
- a Static variable keeps its value across an edit of its procedure;
- each "cannot continue" case gives `restart` and changes nothing;
- a parse error and a compile problem give `compile error` and change nothing;
- a form opened twice with `New`: both instances use the new code.

One IDE-level test: in break mode the code window is editable, and F5 applies and continues. One check that the statement loop is not measurably slower.

## Left to the builder

- Exactly how the call stack is walked (the frame chain), and where the break frame's open chain is read.
- The line diff (a small LCS on lines is enough; no dependency).
- How headers are compared ("unchanged" ignores line numbers and whitespace).
- Whether the prettifier and per-line syntax check run in break mode.
- The dialog's exact wording and whether it names the reason ("You changed the module's variables").
- CHANGELOG and README: remove "Edit and Continue comes in phase 6" style wording and add the feature.
