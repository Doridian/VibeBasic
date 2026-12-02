# IntelliSense with explanations

## Intent

VibeBasic is aimed at people learning to program and people building small tools. After Edit and Continue, the user chose IntelliSense as the second feature that makes VB6 good to learn in: the code window helps while you type. The user chose to go beyond VB6: every list and tip also carries a **one-line explanation** of what the function, property, statement or constant does, because a learner gains most from that.

Today (`src/ide/completions.ts`) the code window lists members only after a dot, and only for the current form's controls, `Me`, the global objects (App, Screen, Clipboard, Printer, Forms) and variables of a class module's type. There is no Parameter Info, Quick Info, List Constants or Complete Word, and nothing explains anything.

## Goals (agreed with the user)

1. **List Members** after a dot for far more objects, each item with an explanation of the selected one beside the list:
   - controls on other forms (`Form2.Text1.`);
   - `Collection`, `Scripting.Dictionary`, `FileSystemObject` (and its File, Folder and TextStream objects), the ADODB objects (Connection, Recordset, Command, Field(s), Parameter(s));
   - the fields of a user-defined `Type`;
   - the type list after `As` in `Dim`, `Private`, `Public`, `Static`, parameters and `Function … As` (the built-in types, the project's classes, forms, Types and Enums, and the object types above);
   - inside `With x`, a leading `.` lists the members of `x`.
2. **Parameter Info**: typing `Name(` or a statement with a space (`MsgBox `) shows the signature with the current parameter in bold, and the explanation below it; a comma moves the bold on. For the built-ins, the statements, control methods, and the project's own Subs, Functions and Properties.
3. **List Constants**: after `=` on a property with fixed values (`Me.WindowState =`), after `=` or `<>` comparing such a property, and at an argument that takes constants (MsgBox's Buttons, Format's FirstDayOfWeek, the `Dir` attributes, …): the constants, each with an explanation.
4. **Quick Info**: hovering a name, or Ctrl+Shift+I outside a call (see Constraints: keys), shows what it is: a variable with its type and where it is declared, a procedure with its parameter list, a built-in or member with its signature and explanation, a constant with its value.
5. **Complete Word** (Ctrl+Space): the variables, constants and procedures in scope, the project's modules, forms and classes, the built-ins, and the keywords, filtered by what is typed, each with an explanation when there is one.

## Non-goals

- Explanations in Norwegian or several languages: the IDE is in English, and so are the explanations.
- Real ActiveX type libraries or the Object Browser window (a possible follow-up that can reuse the catalogue).
- Completion in the Immediate window (possible later; not asked for).
- AI-written explanations at run time.

## Anti-goals (a failure even if it works technically)

- A list or tip that is **wrong**: members a type does not have, a signature the interpreter does not accept, a constant with the wrong value. A learner trusts it.
- IntelliSense that **steals keystrokes**: Enter and Tab choose from the list only when it is open; typing a space, `(`, `,`, `)` or `=` never accepts a suggestion the user did not choose; Escape closes any tip.
- A **slow or jumpy editor**: no work on every keystroke that grows with the size of the project.

## Constraints

- No new dependencies. CodeMirror 6 is already there (`@codemirror/autocomplete` gives the list with an `info` side panel; tooltips come from `@codemirror/view`).
- It works in design and break mode (the code window is editable in both since Edit and Continue), not in run mode.
- The look follows the IDE's Win98 style (98.css), as the current completion list does.
- Keep Option settings in mind: VB6 has Auto List Members and Auto Quick Info options under Tools > Options > Editor. VibeBasic adds both checkboxes there, on by default; the shortcut keys work whatever they say.
- **Keys (the user's choice):** Ctrl+I (Cmd+I on a Mac) stays **Ask AI**, as today. In the code window: **Ctrl+Shift+I** shows Parameter Info when the cursor is inside a call, else Quick Info for the word at the cursor; **Ctrl+J** shows List Members (the Format menu's Bring to Front is a designer command and does not apply in the code window); **Ctrl+Space** is Complete Word, plus **Alt+Esc** on a Mac, where Ctrl+Space switches the input source. The Edit menu gets the four items (List Members, Quick Info, Parameter Info, Complete Word) with these keys.

## Approaches considered

**Where the explanations and signatures come from**

- **A. A catalogue in the code (chosen).** A TypeScript data module with, for each built-in function, statement, constant group and object member: its signature (parameter names, optional parts and defaults, types, return type) and a one-line English explanation. Control properties and methods take their names and parameter lists from the existing registry (`CONTROL_TYPES`, `MethodDef.params`) and their property explanations from `describeProperty` (`src/ide/propertyInfo.ts`). Tests check that the catalogue covers everything the interpreter knows (every key of `BUILTINS`, every statement keyword, every object member, every constant), and that its parameter names agree with `src/lang/builtins/params.ts`, so it cannot silently drift.
- B. Let the local AI write explanations on demand. Rejected: slow, needs a server, and answers vary and can be wrong (an anti-goal).
- C. Copy Microsoft's VB6 documentation. Rejected: copyright; the explanations are written for VibeBasic.

**How VibeBasic knows what a name is**

- **A. A symbol index from the real parser (chosen).** Per module, `parseModuleLenient` (`src/lang/parseStatements.ts:1584`, which parses past errors) gives the module-level variables, constants, Types, Enums and procedures, and per procedure its parameters and locals with their declared types. The last good index of a module is kept while its text has errors, so half-typed code does not empty the lists. Only the expression right before the cursor (`a.b(1).c.`, `With` context, the call the cursor is inside and which argument) is read by a small scanner on the current text.
- B. Extend today's regular expressions. Cheaper, but wrong results with `With`, Type fields, variables declared in other modules and shadowing: an anti-goal.

## The design

### 1. The catalogue (`src/ide/intellisense/catalog/`)

- One entry shape: `{ name, kind: 'function' | 'statement' | 'property' | 'method' | 'event' | 'constant' | 'keyword' | 'type', signature?: Param[], returns?: string, info: string }` with `Param = { name, type?, optional?, default?, constants?: string }` (`constants` names a constant group for List Constants at that argument).
- Built-ins and statements: every `BUILTINS` key and every statement keyword the parser accepts (`MsgBox`, `Open`, `Print #`, `Line Input #`, `ReDim`, `Load`, …).
- Constants: grouped as `constants.ts` groups them (MsgBox buttons, MsgBox results, colours, key codes, file attributes, …). Each group has an explanation; each constant gets its own line where it adds something (`vbYesNo`: "Yes and No buttons"), else the group's line. The 786 constants need not have 786 hand-written lines: key codes (`vbKeyA` …) and similar series take a generated line from the group ("The key code of A").
- Object types: `Collection`, `Dictionary`, the FileSystemObject family, the ADODB objects, `Err`, `App`, `Screen`, `Clipboard`, `Printer`, `Forms`, `Debug`: members with signatures and explanations. The member lists must match what the run time implements (`src/lang/builtins/scripting.ts`, `src/run/objects/*`); tests check that.
- Control members: properties from `CONTROL_TYPES` (explanation from `describeProperty`, written where it is missing), methods from `MethodDef.params` (explanation by member name, with an optional per-type override: "Refresh" means the same on most controls), events from `EventDef` (Quick Info in event procedure headers). Enum-valued properties use `PropDef.enumValues` (their labels become the constants' explanations).
- The explanations are one line, plain English, at most about 100 characters, written for someone learning: what it does or gives back, not how it is implemented.

### 2. The symbol index (`src/ide/intellisense/symbols.ts`)

- Built per module from `parseModuleLenient`; rebuilt when the module's code changes, debounced (for example 300 ms after typing stops), not on each keystroke. The last index that had an AST is kept when a parse gives none.
- It holds the module's variables, constants, Types (with fields), Enums (with members) and procedures (kind, parameters, return type), and per procedure its parameters and locals with types and declaration lines. Forms also give their controls (from the project model, including control arrays).
- The project index combines the modules: Public names of standard modules are global; forms and classes are types; a form name used as an object (`Form2.`) gives the form's members and controls.
- Name resolution follows VB6 scope: local, then module, then global; `Me` is the current form or class.

### 3. The expression scanner (`src/ide/intellisense/scan.ts`)

- On the current line (with line continuations `_` joined), from the cursor back: the dotted chain (`a.b(1).c.`), a leading `.` inside a `With` block (the With target is found by scanning back through the procedure's lines), the innermost call the cursor is in and the index of the current argument (commas outside parentheses and strings), statement calls without parentheses (`MsgBox "x", `), the `As` position, the `=` / `<>` after a property. Strings and comments are skipped, as `inStringOrComment` does today.
- A chain is resolved step by step through the index and the catalogue: a variable's declared type, a property's type (`Recordset.Fields` → `Fields`, `Fields(…)` → `Field`), a function's return type. When a step's type is unknown (a Variant, an Object), the list is not shown: a guess would break the "never wrong" anti-goal.

### 4. The UI in the code window

- List Members and Complete Word: the existing `autocompletion` with a CodeMirror `info` panel for the selected item's explanation (and signature where it has one), styled like the list. Icons per kind (property, method, event, constant, variable, procedure, type), drawn in the IDE's icon style.
- Parameter Info: a tooltip above the line, a `StateField` that follows the cursor: shown when a call opens, updated on commas and cursor moves, gone after `)`, at the end of the statement, or on Escape. Ctrl+Shift+I shows it again.
- List Constants: an `autocompletion` source that answers at `=`, `<>` and at arguments whose catalogue parameter names a constant group; typing a space after `=` opens it as VB6 does.
- Quick Info: a `hoverTooltip` (and Ctrl+Shift+I at the cursor outside a call) in design and break mode. In break mode the existing data tip (the value of a variable, `codeWindow.ts:512`) wins where it applies; Quick Info shows where there is no value to show.
- Options: Tools > Options > Editor gets "Auto List Members" and "Auto Quick Info" (on by default), as in VB6.

### 5. What stays

The current behaviour of `completionsFor` (members after a dot for controls, `Me`, the global objects, class variables) is kept and moves onto the new index and catalogue; its tests keep passing.

## Decisions made after review

A builder check raised these; they are Claude's calls, made to fit what the user chose, and the user may overrule them.

1. **Properties whose VB6 constants VibeBasic lacks** (`WindowState` has `vbNormal`/`vbMinimized`/`vbMaximized` in VB6, `BorderStyle` has `vbBSNone`, `vbFixedSingle`, …, `Alignment` has `vbLeftJustify`, …; today only the numbers and the Properties window's labels exist). The missing VB6 constants for the enum-valued properties are **added to the interpreter** (`src/lang/builtins/constants.ts`, plain data, with their VB6 values), so code from VB6 books works too. List Constants then offers the names, with the `PropDef.enumValues` label as explanation. Where VB6 has no named constant for a value, the list offers the number with its label. A name the interpreter does not accept is never offered. Where a VB6 constant name clashes with an existing one of another value (`vbNormal` is 0 both as a file attribute and as a WindowState, so no clash there), the builder checks each clash and keeps VB6's value.
2. **Two Recordsets.** `Data1.Recordset.` (the Data control's DAO recordset) lists the DAO members (`src/run/data/recordset.ts`, `DAO_PROPS`/`DAO_METHODS`); a variable declared `As Recordset` or `As ADODB.Recordset` lists the ADO members, because that is the type the run time gives it (`src/lang/builtins/collection.ts:145`). The DAO members are catalogued with explanations too: the Data control is a beginner staple.
3. **The two options.** "Auto List Members" turns off every list that opens by itself (after a dot, after `=`, after `As`, at a constant argument); "Auto Quick Info" turns off the Parameter Info that opens by itself and the hover Quick Info. The shortcut keys work whatever they say.
4. **Coverage tests need the run time's member names.** Object members are implemented in `switch` statements (for example `scripting.ts`), which a test cannot list. The run-time files may export their member name lists (an exported array next to each implementation) so the catalogue test can check that nothing is missing; this is a small change in run-time files and is allowed.

## Testing (lean)

- Catalogue coverage tests: every `BUILTINS` key, statement keyword, constant and run-time object member has an entry; signatures agree with `params.ts` and with each built-in's min/max argument count; every entry has an explanation of at most about 100 characters.
- Unit tests of the index and scanner: chains (`rs.Fields("x").`), `With`, Type fields, control arrays, other forms, shadowing, half-typed code keeping the last index, argument index with nested calls and strings.
- A few code-window tests: the list with its info panel after `Text1.`, Parameter Info after `MsgBox(` with the bold moving on `,`, List Constants after `Me.WindowState = `, Quick Info on a variable, Complete Word with Ctrl+Space, Escape closes, Enter inserts a newline when no list is open.

## Left to the builder

- Exact file split inside `src/ide/intellisense/`, and how the existing `completions.ts` is folded in.
- The icons' exact look.
- The debounce time and how the index is cached per module.
- Explanations for members and constants not covered by an existing description (the builder writes them, plain and short).
- Whether Parameter Info for the project's own procedures shows a comment above the procedure as its explanation (VB6 does not; nice to have).
