# IntelliSense with Explanations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The code window gets VB6's IntelliSense (List Members, Parameter Info, List Constants, Quick Info, Complete Word) for far more objects, each list and tip with a one-line English explanation.

**Architecture:** A catalogue in code (`src/ide/intellisense/catalog/`) holds signatures and explanations for built-ins, statements, constants and objects, checked by tests against what the interpreter implements. A symbol index built from `parseModuleLenient` knows the project's variables, procedures, Types and Enums; a small scanner reads the expression before the cursor; a resolver turns a dotted chain into a type and its members. CodeMirror sources and tooltips in the code window present them.

**Tech Stack:** TypeScript, CodeMirror 6 (`@codemirror/autocomplete`, `@codemirror/view`), Vitest (jsdom). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-intellisense-design.md` (read it first; its "Decisions made after review" and the Constraints' **Keys** line are binding).

## Global Constraints

- No new dependencies.
- Explanations are one line, plain English, at most about 100 characters, written for someone learning: what it does or gives back.
- Never wrong: never list a member a type does not have, a signature the interpreter does not accept, a constant with the wrong value, or a name the interpreter does not accept. When a chain's type is unknown (Variant, Object), show nothing.
- Never steal keystrokes: Enter and Tab choose from the list only when it is open; space, `(`, `,`, `)` and `=` never accept a suggestion; Escape closes any list or tip.
- No work per keystroke that grows with project size: the symbol index is rebuilt per module, debounced, cached by code text.
- Works in design and break mode, not in run mode.
- Keys: Ctrl+I (Cmd+I on a Mac) stays **Ask AI**. In the code window: Ctrl+Shift+I = Parameter Info inside a call, else Quick Info; Ctrl+J = List Members; Ctrl+Space = Complete Word, plus Alt+Esc on a Mac. The Edit menu gets List Members, Quick Info, Parameter Info, Complete Word with these keys.
- Options > Editor gets "Auto List Members" and "Auto Quick Info" (on by default). Auto List Members off: no list opens by itself (after `.`, `=`, `As`, at a constant argument). Auto Quick Info off: no Parameter Info opens by itself and no hover Quick Info. The keys work regardless.
- Follow the repo's style: comments in plain English sentences, 2-space indent, `lc()`-style lower-case keys.

## Review Focus

1. **Half-typed code** (an unfinished `If`, a missing `End Sub`): lists keep working from the last good index of that module. Test in Task 4.
2. **Strings and comments**: nothing opens inside `"…"` or after `'`, and a `.` or `(` in a string does not confuse the argument count of Parameter Info. Tests in Tasks 5 and 7.
3. **Line continuations** (`MsgBox "a", _` then the next line): Parameter Info still knows the call and argument. Test in Task 5.
4. **Shadowing**: a local `Dim Text1 As String` in a form with a TextBox `Text1` lists String-nothing (no members), not the TextBox's members. Test in Task 6.
5. **Enter at the end of a fully typed member** (`Text1.Text` + Enter) inserts a newline, as today. Test in Task 6.

---

### Task 1: Catalogue core, built-in functions and statements

**Files:**
- Create: `src/ide/intellisense/catalog/types.ts`, `src/ide/intellisense/catalog/builtins.ts`, `src/ide/intellisense/catalog/statements.ts`, `src/ide/intellisense/catalog/index.ts`
- Test: `tests/ide/intellisense/catalog.test.ts`

**Interfaces:**
- Produces (`catalog/types.ts`):
  - `type EntryKind = 'function' | 'statement' | 'property' | 'method' | 'event' | 'constant' | 'keyword' | 'type' | 'variable' | 'procedure' | 'control' | 'module'`
  - `interface Param { name: string; type?: string; optional?: boolean; default?: string; byRef?: boolean; paramArray?: boolean; constants?: string }` (`constants` = a constant group id, Task 2)
  - `interface Entry { name: string; kind: EntryKind; signature?: Param[]; returns?: string; info: string; value?: string }` (`returns` names an object type from Task 3 when it returns one, e.g. `'Recordset'`)
  - `function signatureText(e: Entry): string` — VB6 style: `MsgBox(Prompt, [Buttons As VbMsgBoxStyle = vbOKOnly], [Title]) As VbMsgBoxResult`; statements without parentheses (`Open PathName For Mode As [#]FileNumber`) are written as their syntax line.
- Produces (`catalog/index.ts`): `builtin(name: string): Entry | undefined` (case-insensitive, functions and statements), `allBuiltins(): readonly Entry[]`, `KEYWORDS: readonly Entry[]` (the VB keywords for Complete Word, each with a short info), `BUILTIN_TYPES: readonly Entry[]` (`Boolean`, `Byte`, `Integer`, `Long`, `Single`, `Double`, `Currency`, `Decimal`, `Date`, `String`, `Variant`, `Object`).

- [ ] **Step 1: Write the failing tests** in `tests/ide/intellisense/catalog.test.ts`:

```ts
test('every built-in the interpreter has is in the catalogue, with an explanation of at most 100 characters', ...)
  // import '../../../src/lang/builtins'; for each key of BUILTINS: builtin(key) is defined, info.length in 1..100
test('signatures agree with the interpreter: parameter names (params.ts) and argument counts', ...)
  // for each entry with a BUILTINS twin: required params = minArgs, all params = maxArgs (ParamArray: open);
  // where params.ts names the parameters, the catalogue's names equal them in order (case-insensitive)
test('the statements the parser accepts are catalogued', ...)
  // MsgBox (also a function), Open, Close, Print #, Write #, Input #, Line Input #, Get, Put, Seek, Kill, FileCopy, Name,
  // MkDir, RmDir, ChDir, ChDrive, ReDim, Erase, Load, Unload, Randomize, Beep, SendKeys? (only if the parser accepts it),
  // On Error, Resume, Exit, End, Stop, Debug.Print is under objects (Task 3); each has info and a syntax signature
test('signatureText writes VB6 style', () => {
  expect(signatureText(builtin('Mid')!)).toBe('Mid(String, Start, [Length]) As String');
  expect(signatureText(builtin('MsgBox')!)).toMatch(/^MsgBox\(Prompt, \[Buttons As VbMsgBoxStyle = vbOKOnly\], \[Title\]/);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/ide/intellisense/catalog.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Write the catalogue.** One entry per built-in and statement; explanations written for learners. Statement keywords: take the list the parser accepts from `src/lang/parseStatements.ts` (and the lexer's keyword set in `src/lang/tokens.ts`/`lexer.ts` for `KEYWORDS`); the test's statement list is the minimum. Where a built-in takes constants (MsgBox Buttons, Format FirstDayOfWeek/FirstWeekOfYear, Dir/GetAttr/SetAttr attributes, StrConv Conversion, Weekday FirstDayOfWeek, …), set `constants` to the group id Task 2 will define: `'msgbox-buttons'`, `'day-of-week'`, `'first-week'`, `'file-attributes'`, `'strconv'`, `'compare'`, `'vartype'`, `'date-format'`.
- [ ] **Step 4: Run** the test file. Expected: PASS. Run `npx tsc --noEmit -p tsconfig.json`.
- [ ] **Step 5: Commit** `feat(ide): IntelliSense catalogue of built-in functions and statements`.

### Task 2: Constants, and the VB6 constants VibeBasic lacks

**Files:**
- Modify: `src/lang/builtins/constants.ts` (add the missing VB6 constants)
- Create: `src/ide/intellisense/catalog/constants.ts`
- Modify: `src/ide/intellisense/catalog/index.ts`
- Test: `tests/ide/intellisense/catalog.test.ts`, `tests/lang/builtins.test.ts` (or the existing constants test file)

**Interfaces:**
- Consumes: Task 1's `Entry`, the group ids Task 1 used.
- Produces: `interface ConstantGroup { id: string; info: string; constants: Entry[] }` (each constant entry has `kind: 'constant'`, `value` as text, `info`); `constantGroup(id: string): ConstantGroup | undefined`; `constantGroupOfProperty(type: ControlType, prop: string): string | undefined` (for enum-valued properties; ids like `'prop:Form.WindowState'` or shared ids such as `'alignment'`, `'border-style'`, `'mouse-pointer'`); `allConstants(): readonly Entry[]`.

Rules (spec decision 1): for every property with `PropDef.enumValues` (`src/model/controls.ts`), find VB6's named constants for those values (`vbNormal`/`vbMinimized`/`vbMaximized`, `vbBSNone`/`vbFixedSingle`/`vbSizable`/`vbFixedDouble`/`vbSizableToolWindow`/`vbFixedToolWindow`, `vbLeftJustify`/`vbRightJustify`/`vbCenter`, `vbStartUpManual`/`vbStartUpOwner`/`vbStartUpScreen`/`vbStartUpWindowsDefault`, …) and add those missing from the interpreter, with VB6's values. A value VB6 names nothing for is offered as its number with its `enumValues` label. Check every clash with an existing constant name; VB6's value wins only if VB6 itself defines it so (no existing constant changes value unless it was wrong).

- [ ] **Step 1: Write the failing tests:**

```ts
test('WindowState, BorderStyle and Alignment have their VB6 constants in the interpreter', ...)
  // CONSTANTS.get('vbmaximized') === 2, 'vbminimized' 1, 'vbbsnone' 0, 'vbfixedsingle' 1, 'vbsizable' 2, 'vbleftjustify' 0, 'vbcenter' 2
test('a program can use them', ...)   // run `Debug.Print vbMaximized, vbCenter` through Program + TestHost → '2', '2' (follow tests/lang patterns)
test('every interpreter constant is in exactly one group, with its value and an explanation', ...)
test('every enum-valued property has a group whose constants match its enumValues values', ...)
  // for each ControlType and PropDef with enumValues: constantGroupOfProperty(type, prop) defined; the group's values == enumValues values
test('the built-ins' constant parameters name existing groups', ...)   // every Param.constants from Task 1 resolves
```

- [ ] **Step 2: Run** the test files. Expected: FAIL.
- [ ] **Step 3: Implement** the interpreter additions and `catalog/constants.ts` (groups follow `constants.ts`'s grouping; series such as `vbKeyA`…`vbKeyZ` get a generated line "The key code of A").
- [ ] **Step 4: Run** the test files, `npx vitest run tests/lang`, and tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat: VB6 constants for enum properties; IntelliSense constant groups`.

### Task 3: Objects and control members

**Files:**
- Create: `src/ide/intellisense/catalog/objects.ts`, `src/ide/intellisense/catalog/controls.ts`
- Modify: `src/ide/intellisense/catalog/index.ts`; the run-time files that implement object members, to export their member name lists (`src/lang/builtins/scripting.ts`, `src/lang/builtins/collection.ts`, `src/run/objects/appObjects.ts`, `src/run/objects/globalObjects.ts`, `src/run/objects/printerObject.ts`, `src/run/data/recordset.ts` already exports `ADO_RECORDSET_MEMBERS`; export the DAO list too)
- Modify: `src/ide/propertyInfo.ts` (write the missing property descriptions)
- Test: `tests/ide/intellisense/catalog.test.ts`

**Interfaces:**
- Produces: `interface ObjectType { name: string; info: string; members: Entry[]; defaultMember?: string }`; `objectType(name: string): ObjectType | undefined` for `Collection`, `Dictionary` (also `Scripting.Dictionary`), `FileSystemObject`, `File`, `Folder`, `Files`, `Folders`, `TextStream`, `Drive` only if the run time has it, `Connection`, `Recordset` (ADO), `DAORecordset` (the Data control's), `Command`, `Field`, `Fields`, `Parameter`, `Parameters`, `ErrObject` (`Err`), `App`, `Screen`, `Clipboard`, `Printer`, `Printers`, `Forms`, `Debug`. Member entries that return objects set `returns` (`Recordset.Fields` → `'Fields'`; `Fields.Item`, the default member, → `'Field'`). `controlMembers(type: ControlType): Entry[]` (run-time properties with `describeProperty` info, methods with `MethodDef.params` parsed into `Param[]`, events with `EventDef.params`); `globalObject(name: string): string | undefined` (`'err'` → `'ErrObject'`, `'app'` → `'App'`, …).

Rules: an object's member list must equal what its run time implements (spec decision 4: export the run time's member name lists, one exported array next to each implementation, and test equality case-insensitively). Methods share one explanation per name unless a type overrides it.

- [ ] **Step 1: Write the failing tests:**

```ts
test('each object's catalogued members equal the members its run time implements', ...)   // per object type above
test('every control type's run-time properties, methods and events have an explanation', ...)
test('Recordset.Fields returns Fields and Fields' default member returns Field', ...)
test('the Data control's Recordset is the DAO one', () => expect(controlMembers('Data').find(e => e.name === 'Recordset')?.returns).toBe('DAORecordset'));
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the exports in the run-time files (no behaviour change), the catalogue files and the missing descriptions.
- [ ] **Step 4: Run** the test file, `npm test` once, and tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): IntelliSense catalogue of objects and control members`.

### Task 4: The symbol index

**Files:**
- Create: `src/ide/intellisense/symbols.ts`
- Test: `tests/ide/intellisense/symbols.test.ts`

**Interfaces:**
- Consumes: `parseModuleLenient(source, moduleName)` (`src/lang/parseStatements.ts:1584`), the project model (`Project`, `FormDef`, `ModuleDef` in `src/model/types.ts`).
- Produces:
  - `interface Sym { name: string; kind: 'variable' | 'constant' | 'parameter' | 'procedure' | 'type' | 'enum' | 'enumMember' | 'control' | 'form' | 'module' | 'class'; type?: string; isArray?: boolean; module: string; line: number; visibility?: 'public' | 'private'; signature?: Param[]; returns?: string; procKind?: 'sub' | 'function' | 'get' | 'let' | 'set'; fields?: Sym[]; members?: Sym[]; controlType?: ControlType; value?: string }`
  - `interface ModuleIndex { name: string; kind: 'form' | 'module' | 'class'; symbols: Sym[]; procs: { name: string; line: number; endLine: number; locals: Sym[] }[] }`
  - `function indexModule(name: string, kind: ModuleIndex['kind'], code: string): ModuleIndex | null` (null when the lenient parse gives no AST)
  - `class ProjectIndex { constructor(getProject: () => Project); module(name: string): ModuleIndex | null; resolveName(moduleName: string, line: number, name: string): Sym | undefined; inScope(moduleName: string, line: number): Sym[] }` — caches each module's index by its code text; re-indexes a module whose text changed at most once per 300 ms (between, the previous index is used); keeps the last non-null index when the current text gives none; forms add their controls (control arrays once, with `isArray`), and every form, class and standard module is a project-level `Sym`; scope order local → module → Public of standard modules → project-level names.

- [ ] **Step 1: Write the failing tests:**

```ts
test('locals, parameters, module variables, Types with fields, Enums and procedures with signatures are indexed', ...)
test('scope: a local shadows a module variable and a control', ...)       // Review Focus 4 at index level
test('half-typed code keeps the last good index of the module', ...)    // Review Focus 1: index once, then make the code unparsable
test('Public names of a standard module are found from a form; Private ones are not', ...)
test('the index is not rebuilt when the code is unchanged', ...)        // spy: indexModule called once for two lookups
```

- [ ] **Step 2: Run** `npx vitest run tests/ide/intellisense/symbols.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `symbols.ts`.
- [ ] **Step 4: Run** the test file and tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): IntelliSense symbol index`.

### Task 5: The scanner and the resolver

**Files:**
- Create: `src/ide/intellisense/scan.ts`, `src/ide/intellisense/resolve.ts`
- Test: `tests/ide/intellisense/scan.test.ts`, `tests/ide/intellisense/resolve.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces (`scan.ts`, pure functions over the document text and a position):
  - `memberContext(text: string, pos: number): { chain: string[]; prefix: string; from: number; withLeading: boolean } | null` — `chain` segments keep their argument text (`['rs', 'Fields("x")']`); `withLeading` is true for `.Name` inside a `With` block (the chain is then relative).
  - `withTarget(text: string, pos: number): string[] | null` — the chain of the innermost `With` that is open at `pos` (scanning back through the procedure), nested Withs resolved outward.
  - `callContext(text: string, pos: number): { callee: string[]; argIndex: number; paren: boolean; openPos: number } | null` — the innermost call the cursor is in (parenthesised or a statement call), commas counted outside strings and nested parentheses, line continuations `_` joined.
  - `asTypeContext(text: string, pos: number): { prefix: string; from: number } | null`
  - `assignContext(text: string, pos: number): { target: string[]; prefix: string; from: number } | null` — after `=` or `<>` with a property chain on the left.
  - `wordContext(text: string, pos: number): { prefix: string; from: number } | null`
  - All return null inside a string or comment.
- Produces (`resolve.ts`):
  - `type TypeRef = { kind: 'control'; type: ControlType } | { kind: 'form'; name: string } | { kind: 'class'; name: string } | { kind: 'object'; name: string } | { kind: 'udt'; module: string; name: string } | { kind: 'enum'; name: string } | { kind: 'scalar'; name: string }`
  - `function typeOfChain(ix: ProjectIndex, moduleName: string, line: number, chain: string[]): TypeRef | null` (null when any step is unknown, a Variant or an Object)
  - `function membersOf(ix: ProjectIndex, t: TypeRef): Entry[]` (a form: its controls, Form members and FORM_OBJECTS; a class: its Public members from the index; a UDT: its fields; an object: `objectType(...).members`; a control: `controlMembers`; a scalar: none)
  - `function calleeEntry(ix: ProjectIndex, moduleName: string, line: number, callee: string[]): Entry | null` (a built-in, a statement, a control or object method, or the project's own procedure as an Entry with its signature)

- [ ] **Step 1: Write the failing tests:**

```ts
// scan
test('memberContext reads chains with arguments', () => expect(memberContext('x = rs.Fields("a.b").Va', 23)).toEqual({ chain: ['rs', 'Fields("a.b")'], prefix: 'Va', from: 21, withLeading: false }));
test('nothing inside strings or comments', ...)                          // Review Focus 2
test('callContext counts arguments outside strings and nested calls', () => expect(callContext('MsgBox Left("a,b", 2), ', 23)!.argIndex).toBe(1));
test('callContext across a line continuation', ...)                      // Review Focus 3: 'MsgBox "a", _\n    vbYesNo' → argIndex 1
test('withTarget finds the open With, nested', ...)
// resolve
test('rs.Fields("x"). resolves to Field', ...)
test('Form2.Text1. resolves to TextBox; Data1.Recordset. to DAORecordset; Dim rs As Recordset to Recordset', ...)
test('a Variant or Object variable resolves to null', ...)
test('a UDT variable lists its fields; a class variable its Public members', ...)
```

- [ ] **Step 2: Run** both test files. Expected: FAIL.
- [ ] **Step 3: Implement** `scan.ts` and `resolve.ts`.
- [ ] **Step 4: Run** both test files and tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): IntelliSense scanner and resolver`.

### Task 6: Lists in the code window (List Members, List Constants, As types, Complete Word)

**Files:**
- Modify: `src/ide/completions.ts` (fold into the new sources; keep `completionsFor`'s tested behaviour), `src/ide/codeWindow.ts` (the `autocompletion` setup at ~534, the keymap), `src/ide/codeWindow.css` (list icons and info panel in the IDE's Win98 style), `src/ide/optionsDialog.ts` and `src/ide/ideState.ts` (`autoListMembers: boolean`, default true), `src/ide/menus.ts` (Edit > List Members Ctrl+J, Complete Word Ctrl+Space)
- Create: `src/ide/intellisense/sources.ts`
- Test: `tests/ide/intellisense/lists.test.ts`; `tests/ide/completions.test.ts` must keep passing

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: `function intellisenseSources(env: { ix: ProjectIndex; moduleName: () => string; options: () => IdeOptions }): CompletionSource[]` — member, with-member, constant (after `=`/`<>` on an enum property and at a `Param.constants` argument), as-type and word sources; each option has `label`, `type` (for the icon) and `info` (the explanation, plus `signatureText` when it has one). Automatic opening follows `autoListMembers`; Ctrl+J and Ctrl+Space (`startCompletion`) always work; on a Mac Alt+Esc also starts Complete Word.

- [ ] **Step 1: Write the failing tests** (open a real code window as `tests/ide/codeWindow.test.ts` does; type with `view.dispatch` and run the sources through `CompletionContext`):

```ts
test('Text1. lists the TextBox members, and the selected one shows its explanation', ...)
test('Form2.Text1. lists the TextBox members of the other form', ...)
test('a local Dim Text1 As String shadows the control: no list', ...)    // Review Focus 4
test('Me.WindowState = lists vbNormal, vbMinimized, vbMaximized with explanations', ...)
test('MsgBox "Hi", lists the MsgBox button constants', ...)
test('Dim x As lists the built-in types, the project's classes, forms, Types and Enums, and the object types', ...)
test('Ctrl+Space completes words in scope, built-ins and keywords', ...)
test('Auto List Members off: no list after a dot; Ctrl+J still shows it', ...)
test('Enter after a fully typed member inserts a newline', ...)           // Review Focus 5
test('Escape closes the list; space and ( do not accept a suggestion', ...)
```

- [ ] **Step 2: Run** the test files. Expected: FAIL.
- [ ] **Step 3: Implement** `sources.ts`, the wiring, the option and menu items.
- [ ] **Step 4: Run** the test files, `npm test`, tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): IntelliSense lists with explanations`.

### Task 7: Parameter Info, Quick Info, the menu and docs

**Files:**
- Create: `src/ide/intellisense/tips.ts`
- Modify: `src/ide/codeWindow.ts` (extensions, keymap: Ctrl+Shift+I; the break-mode data tip keeps winning where it shows a value), `src/ide/codeWindow.css`, `src/ide/optionsDialog.ts` and `src/ide/ideState.ts` (`autoQuickInfo: boolean`, default true), `src/ide/menus.ts` (Edit > Quick Info / Parameter Info with Ctrl+Shift+I), `CHANGELOG.md` (`[Unreleased]` → Added), `README.md` (one line where the code window is described)
- Test: `tests/ide/intellisense/tips.test.ts`

**Interfaces:**
- Consumes: `callContext`, `calleeEntry`, `signatureText`, `typeOfChain`, `ProjectIndex.resolveName`, catalogue lookups.
- Produces: `function parameterInfo(env): Extension` (a `StateField` + tooltip above the line: signature with the current parameter in bold, the explanation below; follows the cursor; closes after `)`, at the end of the statement, or on Escape) and `function quickInfo(env): Extension` (a `hoverTooltip` and a command for Ctrl+Shift+I outside a call: a variable with its type and declaration line, a procedure with its signature, a built-in/member with signature and explanation, a constant with its value and explanation).

- [ ] **Step 1: Write the failing tests:**

```ts
test('MsgBox( shows the signature with Prompt in bold; a comma moves the bold to Buttons', ...)
test('a statement call without parentheses shows Parameter Info after the space', ...)
test('the project's own Sub shows its parameters', ...)
test('Parameter Info ignores commas inside strings and nested calls', ...)   // Review Focus 2
test('Escape and ) close it; Ctrl+Shift+I shows it again inside a call', ...)
test('hovering a variable shows its type and where it is declared; a built-in shows its explanation', ...)
test('Ctrl+Shift+I outside a call shows Quick Info for the word at the cursor', ...)
test('Auto Quick Info off: no Parameter Info while typing, no hover; Ctrl+Shift+I still works', ...)
test('Ctrl+I still opens Ask AI', ...)
test('in break mode the data tip with a value wins over Quick Info', ...)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `tips.ts`, the wiring, the option, the menu items, CHANGELOG and README.
- [ ] **Step 4: Run** the test file, `npm test`, tsc. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ide): Parameter Info and Quick Info with explanations`.
