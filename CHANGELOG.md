# Changelog

All notable changes to VibeBasic. Format follows Keep a Changelog.

## [Unreleased]

### Added
- **SoundFX**, sound effects without sound files (component VBSOUND.OCX, with no VB6 counterpart). Each sound is made on the spot from a one-line recipe: a preset and optional tweaks, such as `coin`, `laser:slide=-24` or `explosion:pitch=0.5,length=1.2`. There are 19 presets (coin, pickup, jump, laser, shoot, explosion, hit, hurt, powerup, powerdown, blip, click, select, step, bounce, alarm, win, lose, tone) and settings for wave, pitch, length, envelope, slide, vibrato, arpeggio, filters, bit crush and repeat. The same recipe always sounds the same. The control is invisible at run time. Its Sounds property names the sounds (`coin|coin`), and `Sfx1.Play "coin"` plays one, with an optional volume and pan. A recipe can also be played straight away (`Sfx1.Play "jump:pitch=1.2"`). It also has PlayLoop, Stop, IsPlaying, Define, which adds a sound at run time, SaveWav, Volume, Mute, MaxVoices (the oldest sound stops when too many play at once) and a Done event when a sound ends. A wrong recipe gives an error that names the fix (`Unknown sound preset "lazer". Did you mean "laser"?`).
- **The sound designer**, opened with "(Custom)..." on the Sounds property. It has a list of named sounds, a preset and wave picker, the recipe and sliders for pitch, length, slide, attack, release, vibrato, lowpass, crush and volume, kept in step both ways. It also has a waveform, Play, Randomize, Mutate and Export WAV. **Describe with AI** turns a description ("a heavy metal door slamming") into three recipes to listen to and add with Use. OK applies every change as one undo step.
- **Sound effects in the AI Wizard and Ask AI**: a Sound effects option in the wizard, ticked by itself for a game description (also in Norwegian) until you tick or untick it, and "Add sound effects (SoundFX)" in Ask AI. The AI gets the SoundFX notes only when a form has a SoundFX or sound is asked for, so other requests stay as small as before. Recipes and sound names in the AI's answer are checked, and a wrong one goes back to the AI to fix, like other problems. Programs tried by Run, Test and Fix and the wizard run without sound.
- A wizard example, **Space shooter with sound**.
- **Music on the SoundFX**: `Sfx1.PlayNotes "T140 O4 L8 CDEC EFG4", 40, True` plays notes in the style of QBasic's PLAY, with a volume and an optional loop, as the sound "music". Only one song plays at a time, and `Stop "music"` stops it. The notes are A to G with # or - and a length, with dots. R is a rest, T the tempo, O the octave (< and > go down and up), L the note length, V the volume, W the wave and MS, MN and ML staccato, normal and legato. A sound written as `notes:...` works wherever a recipe does: in Sounds (`theme|notes:T120 L8 CEGE`), Play, PlayLoop, Define and SaveWav, and the sound designer shows and plays it. A wrong letter is an error that says what is allowed, and a number out of range is clamped with a warning. A song is at most 60 seconds. The AI is taught the notes, and wrong notes in its answer go back to it to fix. The `win` and `lose` presets are now real tunes in this language: a rising fanfare and a falling "wah-wah". Their recipe settings still apply: `win:pitch=1.5` plays the tune higher and `lose:length=3` slower.
- **Ready-made songs** for a SoundFX, so a model that cannot write a melody need not: `Sfx1.PlayNotes "song:arcade", 40, True` plays cheerful game music on a loop. The songs are arcade, calm, chase, spooky and victory, and the loops end on a full bar, so they repeat without a stumble. A song works wherever a sound does (`theme|song:calm` in Sounds, `Play "song:victory"`), and PlayNotes also takes a bare song name (`PlayNotes "arcade"`).
- **Plain words for sound presets**: the words a model writes without reading the list now work. `Play "gameover"` is lose, "score" and "points" are coin, "fire" is shoot, "explode" is explosion, "damage" is hurt, "levelup" is powerup, "warning" is alarm, 95 words in all. Case, spaces, _ and a plural s do not matter (`"Game Over"`, `"coins"`). A name in the SoundFX's Sounds always comes first. A misspelt word is matched against these words too, so "expode" suggests explosion.

## [0.17.0] - 2026-12-05

**GameView**, a 2D game control made for local AI models, VB6 right-click menus, and an AI that works harder when asked: Effort from Quick to Maximum, a Wizard that plans and tests its program, live numbers while you wait, and Wrap up. Plus a bug hunt with 34 fixes in the language, files, ADO, the IDE and the designer.

### Added
- **An animated splash screen in 1998 style**: the three cubes drop in one after the other, the orange ball bounces and the sparkles twinkle, and a segmented navy progress bar fills under a status line ("Loading the Toolbox..."), as the start-up screens of VB6 and Office 97 did. The bar fills on a clock, fast at first and then slower, until the IDE is up. With reduced motion turned on in the system, the cubes and sparkles stand still.
- **Live AI numbers while you wait**: the AI waiting dialog shows a panel beside the animation with what the AI is doing (waiting for the first token, thinking, or writing the answer), the time so far and how long the first token took, the speed in tokens per second, the tokens used split into thinking and answer, how much of the output budget is used, and the server with whether it is on this PC, the LAN or the internet, with its ping. While the reply streams, the counts are estimates (marked ≈). The server's exact counts, with the prompt size and the cached part, replace them when the reply ends.
- **Effort in Ask AI and the AI Wizard**: one choice for how hard the AI works on a request, beside Thinking and Output budget. **Quick** thinks low. **Normal** works as before. **Thorough** thinks extra high, makes up to 3 check-and-fix rounds, then has the AI review a clean answer against your request. The review checks every wish, buttons with no code, input that could crash and the layout, and the AI answers OK or with a corrected answer. **Maximum** makes up to 5 rounds and two reviews. The rounds stop as soon as one gets no better, and the best answer so far is always kept; Cancel during a round or a review keeps it too. The preview says whether the AI reviewed its answer and whether it changed it. Thorough and Maximum raise the output budget to at least 128K and 256K tokens, keep the chosen thinking level in follow-up rounds even with Fast follow-up rounds on, and let the wizard's try-and-fix make up to 5 and 6 fixes. A thinking level or budget picked in the dialog still wins. A line under the choice says what it costs. The AI log names review requests `review`.
- **The AI Wizard plans and tests** at Effort Thorough and Maximum. Before the form is built, the AI plans the program: its controls with their names, what each event does, and 3 to 6 test cases with the results they must show ("bill 100, 2 people, click Calculate: lblEach shows 57.50"; "empty bill: a MsgBox comes up"). The build follows the plan and keeps its control names. Once the form is made and "Try the program" finds no run-time error, each test case runs in a fresh hidden run of the program: values typed in, buttons clicked, then what a Label, TextBox or ListBox shows, or the MsgBox, is checked (a number matches the same number, so 57.5 is 57.50). A failed test goes to the AI with what was expected and what showed, and its fix is applied like a run-time error fix, in the same undo step. The AI may answer that a test expects the wrong thing; that test is then left out. A test that names a control the form lacks is left out too. The final message says how many test cases passed. The AI log names plan requests `plan`.
- **Best of three at Effort Maximum**: the first request goes to the AI three times at once, and the answer the checks like best goes on to the repair and review rounds. An answer that is understood beats one that is not, then fewer syntax problems win, then fewer problems. The preview names how many answers were written and the problems found in each. If one of the three fails, the others are used. A batching server such as vLLM takes little longer than for one answer; a server that runs one request at a time takes three times as long. Questions get one answer.
- **The review sees the form** at Effort Thorough and Maximum: in form mode and the AI Wizard, the review round carries a picture of the proposed form, when the model can see and the form picture is on, so the AI can check that nothing overlaps or is cut off and that it looks as asked.
- **AI power in Ask AI**: choose how hard the AI thinks and how long it may answer, for one request at a time. Thinking offers Server default, None, Minimal, Low, Medium, High and Extra high; Output budget offers 4K to 256K tokens and **Max for this model**. Both start as in Tools > Options > AI, and the next Ask AI starts from the last choice. A line below says what the choice costs: less thinking is faster but makes more mistakes on hard tasks, more thinking is slower and needs a larger budget. A server that does not take a level gets the nearest one it does.
- The output budgets follow the model's real limit. Each Ask AI reads the context size from the server (vLLM `max_model_len`, or `context_length`), so a model started with 524,000 tokens offers every preset below that and Max at 524,000; the prompt is taken off what the answer may use. A new limit (the server restarted with another one) is saved at once, without Test Connection.
- Thinking levels **None** and **Minimal**, also in Tools > Options > AI.
- **What the AI has written so far** in the AI waiting dialog, worked out from the streamed answer with no extra request: an **Answer** row with its contents and an **At** row with where the AI is writing now. Form changes show how many operations of which kinds (`ops 4 (2 add, 1 form, 1 set)`) and the lines of the code; the AI Wizard's plan shows its sections (`summary · controls 6 · behaviour 3 · tests 1`); code shows its lines and procedures and the procedure being written (`Sub cmdCalc_Click`); other text its words. The At row follows the answer inward (`controls › item 7 › purpose`) and names an item with more than 20 keys (`(412 keys)`), so an answer that runs away shows at once.
- **Wrap up** in the AI waiting dialog: when the AI takes too long, Wrap up stops the request and asks for a short, complete answer in the same dialog, thinking low. When the answer had started, its first 8,000 characters go back with the request, so the AI can finish what it began more briefly; while the AI was still thinking, it is asked to answer at once. The rounds after it (checks, preview, Change...) go on as usual, and Cancel still stops everything. Cancel stays the focused button, so Enter never wraps up by accident. The AI log names the new request `wrapup`.
- **Tools > Run, Test and Fix with AI**: the AI Wizard's "Try the program and fix run-time errors" for any project, at any time. The program runs out of sight: a number, nothing and text go into each TextBox, and each CommandButton except Close, Exit and Cancel is clicked. A run-time error goes to the AI with the failing line's values, its fix is applied, and the program is tried again, at most three fixes in all; Edit > Undo takes all of them back at once. Files and settings go to a scratch area in memory and databases to SQLite in memory, never to your disk. At the end a message says how it went, also when the program ran without errors.

- **GameView**, a 2D game control made for local AI models (component VBGAME.OCX, with no VB6 counterpart). Everything is in pixels of a logical screen scaled to the control. The control keeps, moves and draws the sprites: Tick(DeltaTime) about 60 times a second, VX/VY/AX/AY movement, Collision(A, B) once when two sprites start to overlap, MoveTo with Arrived, polled keys (KeyDown, KeyPressed, KeyReleased), mouse events in game coordinates, a camera (Follow, Zoom, WorldWidth and WorldHeight), queries (Sprite, Sprites, Count, Touching, SpriteAt, Nearest) and drawing on the screen each frame (DrawText, DrawLine, DrawRect, DrawCircle). A sprite needs no picture file: `"rect:40x20:red"`, `"circle:16:yellow"`, `"text:Hi:24:white"`, an emoji or a colour number will do, and a picture file with SetFrames and Animate gives sprite sheets. Properties a program makes up (`s.Health = 3`) are kept on the sprite. The AI gets the GameView notes when a form has one, and the AI Wizard plans a game or animation on a GameView.
- **VB6 right-click menus** in the Toolbox, the Project Explorer, the form designer (a right-click selects the control) and the code window, built from the menu bar's own items, in place of the browser's context menu. Text fields keep their own menu.
- The AI waiting animation is a **Win98 desktop that shows what the AI does**: the robot's face follows the request (waiting for the server, thinking, writing, stalled, wrapping up), the flying files and the monitor look like what is being made (form, code, plan, text) and move at the pace of the tokens, and a taskbar names the activity.
- **A thinking budget**: a request that thinks past its budget (set by the Thinking level, at most 3/4 of the output budget) with no answer yet is asked once, thinking low, to answer from where its thinking ended. A request the server cuts off while still thinking goes on the same way, and a request that ends with thinking and no answer is wrapped up once by itself. The AI log names these `thinking budget`.
- A model that got stuck repeating itself with the form picture or structured output is remembered in the settings, per server and model. Its later requests go without both from the start, also after a restart, and the preview says why the picture was left out.

### Changed
- Check-and-fix rounds and review corrections in form mode ask the AI for only the changes and join them to the answer, instead of having the whole answer written again. In a live layout fix that took 311 of 418 seconds. Rounds whose history grows past 24,000 characters are sent in a shorter form.
- Form reviews run only after VibeBasic's layout checks have passed, so the AI is no longer asked to work out positions and sizes again.
- Tauri 2.13, which moves Linux to GTK 0.19 and GLib 0.22. Building VibeBasic now needs Rust 1.94.

### Fixed
- An AI answer or thinking that got stuck counting (`"purpose heath1": "", "purpose heath2": "", ...`, the same item with one number going up by 1) ran on until the output budget was used up, since only exact repeats were caught. A block that repeats 100 times in a row with a number that goes up by 1 is now stopped and retried like any other loop. Real code with a short count (60 AddItem lines) or numbers that change in other ways (a column of labels whose Top grows) is never stopped.
- Cloud AI services such as DeepSeek, OpenAI and Groq refused requests whose output budget was above their output limit (DeepSeek takes at most 8K tokens, while VibeBasic sends 64K, and Thorough and Maximum more). When the server names its limit in the error, the request is sent again at once with that limit, and later requests to that server and model use it from the start, for the rest of the session.
- A running program's form that closed while an IDE dialog was open could cancel that dialog: closing the form sent an Escape key to its inputs that the dialog took as Cancel. The AI Wizard's progress dialog was hit by this when it went on after a try.
- At a display scale of 125 % or 150 % the pixel font (MS Sans Serif) had uneven, blurry strokes. At such scales VibeBasic now uses smooth Tahoma in its place, in the IDE and in the running program's forms. At 100 % and 200 % the crisp pixel font stays.
- The first start after an install could leave the splash screen on top of the IDE for up to 20 seconds. The splash now never shows once the IDE is up, and the IDE window opens centered on the screen.
- A long AI Suggestion preview no longer runs off the bottom of the window. The list of changes and the warnings scroll in their own boxes, and the preview is never taller than the window.
- `Str(True)` is `"True"`, as `CStr` gives, instead of `-1`. `CLng("&HFFFF")` is 65535 and `CLng("&HFFFFFFFF")` is -1, as in VB6: a string converted to a Long reads hex and octal digits at 32 bits.
- BASIC: date functions read fractional dates before 30 December 1899 correctly. `Like` handles an empty `[]` and a descending range such as `[z-a]` without an internal error. InStrRev, Replace, Split and Filter honour `vbUseCompareOption`. ReDim of an array in a Variant takes a new element type. Named arguments in another order are accepted for typed ByRef parameters. Adding keyed items to a large Collection no longer slows down with every item.
- Files: FileDateTime and the FileSystemObject's dates before 1970 are right, and DateCreated and DateLastAccessed are no longer the modified date. FileCopy of a file onto a hard link of itself gives the right error. Reading TextStream.Line on every row no longer makes reading a file slow, and TextStream.Column is right when the file starts with a blank line. Sequential text files are read faster.
- Winsock UDP bound to an IPv6 address sends to IPv6.
- ADO on SQLite: Update could change the wrong row when its ID was past JavaScript's safe integer range, or several rows when a real column was named `rowid`.
- Edit and Continue notices a changed named argument in a running procedure, and a one-line change in a long module no longer takes a long time.
- IDE: Open Project could lose edits made while the new project was loading. Cut in the code window could delete the selection, or another one, when copying to the clipboard failed or was slow. Closing the active code window left commands aimed at the closed window. Add File could put a module in another project after a project switch. Save, Open and Run waited for a pending control rename to be checked. Recent Projects kept Linux paths that differ only in case apart. Breakpoints and symbol information stay right as the code changes.
- Form designer: Make Same Size no longer collapses controls when the primary selection is a vertical Line. Pasting a group of controls keeps their tab order. Moving or undoing a large selection and moving between code lines are faster.
- Project Explorer rows can be selected and opened with the keyboard.
- Importing a VB6 project no longer reports syntax errors in inactive `#If` branches.
- MSChart no longer redraws every point when one point is selected.
- AI Wizard: a test that expects a number no longer passes on a different number or label, a test with two pieces of text in one label is kept, ListBox checks look past the first 50 items, and a test that expects one control to show two texts (which can never pass, since the checks run after the last step) is sent back to the planner. Tries on Windows can save and load files under App.Path; before, every such call failed with error 76 and the AI "fixed" working code. The planner is told that every test starts with no saved files.
- The form prompt gives the client area for each border style; it gave a sizable border's numbers for every form. The AI is told what CheckBox.Value (0, 1, 2) and OptionButton.Value (True, False) hold.
- The AI waiting dialog keeps one size while its numbers fill in.
- After the splash screen the IDE comes to the front; on Windows it could stay behind the previous app, only on the taskbar.

## [0.16.0] - 2026-12-02

**IntelliSense**, as in VB6 and written for people learning to program: lists of members, constants and types, Parameter Info and Quick Info, each with a one-line explanation. Plus the VB6 constants VibeBasic lacked, a VB Enterprise Edition Controls project type, Select All in Project > Components, and text in bigger fonts that is no longer cut off.

### Added
- **IntelliSense with explanations**, as in VB6, written for people learning to program. List Members after a dot (controls, forms, your classes and Types, Collection, the FileSystemObject and ADO objects, App, Screen, Printer, Debug and more), List Constants after `=` and at arguments that take constants (`MsgBox "Hi", vbYesNo`), the types after `As`, and Complete Word (Ctrl+Space; Alt+Esc on a Mac). Each option shows a one-line explanation beside the list. Parameter Info shows a call's signature above the line with the current parameter in bold and what the call does below it, for built-ins, statements, control methods and your own Subs and Functions. Quick Info (hover, or Ctrl+Shift+I outside a call) tells what a name is: a variable's type and the line it is declared on, a procedure's parameters, a built-in's explanation, a constant's value. In break mode the data tip with the value wins. Edit menu: List Members (Ctrl+J), Quick Info and Parameter Info (Ctrl+Shift+I), Complete Word; Tools > Options > Editor: Auto List Members and Auto Quick Info. Ctrl+I stays Ask AI.
- The VB6 constants for many control properties that VibeBasic lacked, such as `vbMaximized`, `vbBSNone`, `vbCenter`, `vbStartUpScreen`, `vbTransparent` and `vbOpaque`, so code copied from VB6 runs unchanged.
- New Project: **VB Enterprise Edition Controls**, as in VB6 Pro and Enterprise: a project with one form and the common ActiveX controls already in the Toolbox (Common Controls 1 to 3, Common Dialog, Rich Textbox, FlexGrid, the Tabbed Dialog, Internet Transfer, Winsock, MSComm, SysInfo, Chart, Masked Edit, Multimedia, and the ADO Data, DataGrid and DataList controls), so you need not find them in Project > Components first.
- Project > Components has a **Select All** button: every component at once, so all their controls come into the Toolbox. Edit > Undo takes it back.

### Fixed
- Text in a bigger font gets a taller line, so it is no longer cut off at the top and bottom. A Label with an 18 point title kept the 13 px line of MS Sans Serif 8, and its text looked too big and out of place in its box. This applies to labels, text fields, list rows and a Frame's caption.

## [0.15.0] - 2026-12-02

**Edit and Continue**, as in VB6: fix the code while the program is stopped and carry on. The AI Wizard now tries the program it made and fixes run-time errors. Plus a bug hunt in the AI assistant against a new local model (a vision model on vLLM), with ideas taken from VisualVibe.

### Added
- **Edit and Continue.** In break mode the code can be edited; F5 or a Step carries on at the same place in the edited code with every variable kept, as in VB6. Edits that cannot continue (the module's declarations, a running block's header, a running procedure renamed or given other parameters) ask to restart or undo the edit. Ask AI on a run-time error now applies its fix and carries on.
- AI Wizard: **Try the program and fix run-time errors** (on by default). Once the form is made, the program runs out of sight: a number, nothing and nonsense go into each TextBox, and each CommandButton except Close, Exit and Cancel is clicked. A run-time error goes to the AI the way Ask AI on an error does, with the failing line's values, and the fix is applied without a preview. Then the program is tried again, at most three fixes in all, and Edit > Undo takes all of them back at once. A progress dialog with Cancel shows each step. Files and SaveSetting go to a scratch area in memory and databases to SQLite in memory, never to your disk; MsgBox and InputBox are answered at once, and a program that needs the network, a serial port or the printer is not tried further. The progress dialog now names the AI model and thinking level, shows what the try does at the moment ("Typing \"abc\" into 3 text boxes, then clicking Calculate"), keeps a timed log of the errors found and the fixes applied, and shows the time so far. The AI's waiting dialog says which error it is fixing ("Fix 1 of 3: asking <model> about run-time error 11 in cmdCalc_Click..."), and the final message lists what happened.

### Fixed
- Form mode and the AI Wizard make a control taller (or wider) when its text is bigger than the control, as with a title in a large font: the text was cut off at the top. The layout check reports text that is too tall for its control, and the form prompt says how much Height a bigger font needs.
- Form mode and the AI Wizard can set a control's font at design time (`FontSize`, `FontBold`, `FontName`, `FontItalic`, or a whole `Font`), as VB6 does in the Properties window. Before, every bold title was dropped as "run time only" and cost a second, slow AI round.
- An MDI Window menu built from an empty item named like `mnuWindowList` (or with WindowList on a sub-item) puts WindowList on the top-level menu instead of adding an empty item.
- The form prompt says that a TextBox's or Label's Alignment 1 is Right and 2 is Center, unlike a StatusBar panel's; "right-aligned" displays came out centred.
- Form mode takes a colour as `"RGB(43, 43, 43)"` or `"#2B2B2B"` text too. Asked for a dark look, the model worked out the BGR number of a dark grey wrongly and coloured the form red.
- A TabStrip answer that puts Frames inside the TabStrip is told the VB6 way (Frames on the form over the TabStrip, switched in its Click by `SelectedItem.Index`), instead of being sent to an SSTab. Code using `TabStrip1.Tab` is pointed to `SelectedItem.Index`.
- The AI's language card says that `Load chk(n)` needs an index not loaded yet (`chk.UBound + 1`). A generated to-do list loaded element 0, which already existed, and stopped with error 360.
- The AI code check catches `Chr(n)` of a number past 255, which raises error 5, and suggests `ChrW`. A generated to-do list marked done tasks with `Chr(271)` and failed on its first Add.
- Replies whose thinking was opened by the chat template (only a closing `</think>`, as Ollama and LM Studio send for Qwen) no longer show the thinking as the answer. A `<think>` inside the answer, for example in a string, is kept.
- Server errors are read in more shapes: vLLM's error object inside a stream (it showed as "interrupted"), a top-level `message` and FastAPI's `detail` lists. A model name the server does not have and a 503 while the model loads get a hint.

### Changed
- Form mode lines up a control that is 1 to 60 twips out of line with a similar neighbour itself, instead of asking the AI for another round. A move that would cause any new layout problem is left to the AI.
- A colour or look property that a control type does not have (ForeColor on a CommandButton, GridLines on a DataGrid) is a note in the preview, not a reason for another AI round. So are uneven gaps on their own: a title or a section break makes them uneven on purpose.
- Form mode and the AI Wizard ask the AI again when a button they add has no Click procedure, or a button or menu item has an empty one.
- Form mode reads a "place" put inside props or written as text (`"place":"below txtName"`). A new control the answer gives no position at all goes below the control added before it, not on top of the others at the form's corner.
- A plural property name for a list (`TabCaptions`) is read as the property (`TabCaption`), and an SSTab given only its captions gets as many tabs. The control list shows TabStrip Tabs and StatusBar Panels as JSON lists, one item per tab or panel.
- `tests-live/`: five AI Wizard tasks. Each builds a whole program from the wizard's own request, starts it, types numbers, nothing and nonsense into every box, and clicks every button.

## [0.14.1] - 2026-11-30

### Fixed
- `Open` and `Close` keep a file number and path reserved until the backend has finished, so an `Open` from another event can no longer truncate a file that is still opening or flushing.
- `CDec` keeps every digit of text with grouping, a currency sign, parentheses or a trailing sign (`CDec("$12,345,678,901,234,567,890.25")`). A huge exponent raises overflow (error 6) instead of an internal error, and a tiny one rounds to zero.
- AI answers no longer break when a provider ends lines with CR alone, when CRLF is split between chunks, or when the native stream starts with a split UTF-8 BOM. After a provider error, the browser releases the response stream.
- Saving a project works for any filename the filesystem accepts, including names near its length limit.
- A native SQLite write still waiting for its connection when the database is closed or the program restarts fails with error 3420 instead of running afterwards.
- An `ADODB.Recordset` follows its row after an update changes the row's `INTEGER PRIMARY KEY`.
- A DataGrid no longer edits or deletes the wrong row when `WillMove` cancels the move to the row the user clicked.
- Overlapping IDE saves finish in order and apply to the project and revision that started them, so a newer edit stays unsaved and a late save no longer changes another project's path.

### Changed
- Built apps no longer load the IDE and AI settings code at startup, which roughly halves the JavaScript they load.
- Faster `Dir()` on large folders, DataGrid cursor moves, Designer Select All on large forms, and native folder listings.
- Native dependencies updated past published RustSec advisories (rusqlite 0.41 with SQLite from libsqlite3-sys 0.39, cookie, url, rustix). The Rust HTTP test mocks no longer pull in the unmaintained async-std.

## [0.14.0] - 2026-11-02

### Added
- A real Decimal type: `CDec` gives a Variant of subtype Decimal (14), a 96-bit integer with a scale of 0-28 as in VB6, instead of a Double that lost digits past about 15. Arithmetic with a Decimal stays Decimal, and comparison, `Int`/`Fix`/`Abs`/`Sgn`/`Round`, `Str`/`CStr`/`Print`, `Format`, `FormatNumber`, `Write #`, binary `Put`/`Get` and Dictionary keys keep all its digits.

### Changed
- VibeBasic is released under the MIT License.

### Fixed
- `DatePart` and `Format` honour `firstdayofweek` and `firstweekofyear` in week numbers (`vbFirstFourDays`, `vbFirstFullWeek`; days before week 1 count as the last week of the year before), and `Format` honours `firstdayofweek` for `w`.
- `AscW` returns a signed Integer, like VB6 (`AscW(ChrW(65535))` is -1).
- `Time$` and `Date$` return VB6's fixed-format strings (`hh:mm:ss` and `mm-dd-yyyy`) instead of a Date.
- `CDate("3 PM")` and `IsDate("3pm")` accept a time with AM/PM and no minutes. `DateValue(Null)` and `TimeValue(Null)` return Null instead of raising error 94.
- `Format` uses the positive section when the negative or zero section is empty (`Format(-5, "0;;zero")` is "-5"), and keeps the sign of a negative number that rounds to zero (`Format(-0.4, "0")` is "-0").
- A database's `RecordsAffected` is 0 after SQL that changes no rows, instead of the count of the last INSERT, UPDATE or DELETE.
- Made macOS apps whose names have no Latin spelling get distinct bundle identifiers, so `App.PrevInstance` no longer mistakes one such app for another. A Make target ending in `.APP` no longer becomes `Name.APP.app`.

## [0.13.1] - 2026-10-27

### Fixed
- Ask AI on an error raised before any statement of an event ran (an event procedure whose parameters do not match the event: "Argument not optional") no longer just ends the program: it ends, then asks the AI about the procedure.
- Ask AI on an error brings the IDE window in front of the program's form windows and shows a dialog at once, so the request is never running unseen.

## [0.13.0] - 2026-10-27

### Added
- New Project offers runnable Text Editor, Drawing and Serial presets.
- The `@` (Currency) type suffix on names and number literals.

### Changed
- Running programs draw faster on forms with many controls (the menu bar is no longer looked up per graphics operation), and loading many control-array elements in a loop no longer slows down quadratically.
- The designer finds, selects and outlines controls without scanning the whole form per control; commands no longer clone every control, re-render the Project Explorer or re-read every code window.
- Winsock and MSComm data reach the program at the pace the window can take; Inet answers travel as raw bytes, without a base64 copy.
- The Ask AI stream log appends only new text, and the AI request id is reported once per request instead of once per streamed chunk.

### Fixed
- Saving no longer marks edits made while the file was being written as saved, and overlapping saves of one project no longer share a temp file (each is synced to disk before it replaces the file).
- `Open ... For Output` refused with "Too many files" no longer empties the file first.
- A Timer kept in a variable no longer keeps firing after its form is unloaded; an MMControl Open still loading when the form unloads or the program ends no longer leaks a timer and its media.
- An MDI child is shown again by AutoShowChildren when it is loaded again after Unload. A newly loaded OptionButton array element starts unselected.
- Closing a Winsock listener closes connections nobody accepted (after a short grace period, so `Close: Accept requestID` still works), and a listener keeps listening through transient accept errors. `PortOpen = False` stops an Output stuck on the device, so the port can be reopened at once.
- Double arithmetic past its range raises Overflow (6) where it happens. Singles of 1E+07 or more print in 7-digit E notation. `Format` uses the Null section and understands `ttttt` and `c`. `Val("&HFFFF&")` is 65535.
- Ask AI finds the JSON in a reply despite brackets in the surrounding prose, lowers the output budget to fit a smaller server context, keeps the code it sends within the context, and bounds and retries the picture-support probe.
- Pasted controls follow a pasted ImageList or Data control that gets a new name. Decimal user-scale values can be typed in the Properties window. A case-only rename of a control-array member keeps its index. Cmd+Y redoes in the code window on a Mac.
- Very large batches of drawing operations no longer overflow the stack. Disposing an Agent no longer silences other Agents.

## [0.12.0] - 2026-10-26

### Added
- Ask AI now lets you choose selected code, the current procedure or the whole code file, with optional instructions to make a minimal change, preserve the layout or explain the changes.
- Include a schematic of the current form from either the designer or its code window. Attach up to two PNG, JPEG or WebP reference images (5 MiB each), review their thumbnails and remove them before sending. Per-request choices keep the global AI preferences unchanged.
- A larger request field, side-by-side image cards with enlarged previews, a compact context summary with expandable details, visible model/image support and an explicit Ask AI button. Keyboard shortcuts and small-window scrolling remain available.
- Requested explanations appear separately in code and form proposal previews. Image omissions caused by model or server limits are disclosed before accepting a proposal.

### Changed
- Automatic repair keeps the better validated proposal: fewer syntax errors first, then fewer other problems. Ties retain the original answer, and Change continues from the proposal actually displayed.
- Form requests ask for fixed fonts, colors and captions as design-time properties, so the designer and running form agree.

### Fixed
- An empty Ask AI request no longer discards attached images and scope choices.
- Resizing WebP references preserves transparency instead of converting them to JPEG. Invalid and oversized attachments report errors without discarding the draft.
- Unfenced VB responses are not duplicated in the explanation panel.
- Closing an image preview restores keyboard focus even if a pending attachment rebuilt its original thumbnail. Context details can be opened with Enter without sending the request.
- Omitted image warnings identify the correct attachment role even when reference and form pictures contain identical image data.

## [0.11.2] - 2026-10-26

### Changed
- AI reasoning effort defaults to Medium, adds an explicit XHigh choice, and has an adjustable output budget (initially 65536 tokens shared by reasoning and final answer). Fast follow-up effort reduction is opt-in. The server's reported context size is preserved.
- AI Log now contains metadata only: request IDs, model, effort, output cap, usage, HTTP status, finish reason and outcome. Prompts, images, reasoning, answers, tool arguments and raw server errors are excluded.

### Fixed
- Reasoning-only, empty, interrupted and tool-call responses cannot be shown or applied as successful final answers. Reasoning and text remain separate, including servers that return JSON instead of SSE.
- Length termination explicitly identifies the output limit and never retries automatically, even if a timeout or stream error follows. Budget errors never trigger an uncapped retry; other recovery paths have a shared four-attempt ceiling.
- HTTP errors, timeouts, cancellation, incomplete streams and refused connections remain distinct. Removed misleading Ollama advice from generic connection failures.
- Added native/browser parity tests for text, reasoning, tools, structured JSON, metadata, usage, completion status and privacy.

## [0.11.1] - 2026-10-26

### Added
- AI server discovery over Tailscale: Search LAN > Include Tailscale peers reads the local client's known online IPv4 devices and lets you choose which to check. Only listed peer addresses are probed; the Tailscale address range is never swept. Peer connections have longer timeouts for relayed links, and Tailscale URLs remain available in Recent.
- A bounded, read-only Tailscale CLI lookup on macOS, Windows and Linux, including the bundled macOS client. Missing, disconnected or unresponsive clients show a useful message while keeping LAN discovery available.
- Includes the LAN discovery feature below (networks/ports, results, Use, cancellation, key opt-in and remembered servers). Version 0.11.0 was superseded before its downloads were published.

## [0.11.0] - 2026-10-26

### Added
- Search LAN in Tools > Options > AI finds Ollama, LM Studio, vLLM and other OpenAI-compatible servers, as in VisualVibe. Review the local networks and ports, then press Start; results show the URL, server kind, models and response time. Use fills the AI server and model fields.
- Search only this computer or selected private IPv4 networks, capped to /24 and 1,024 hosts. Ports are editable (defaults: 11434, 1234, 8000 and 8080); link-local networks are optional. Stop, Close and Escape cancel pending connections and requests. API keys are sent during discovery only when explicitly selected.
- Discovery remembers the port list and the last five selected servers. It is available in the desktop app on macOS, Windows and Linux; the browser preview explains its desktop-only availability.

## [0.10.3] - 2026-10-26

### Fixed
- About lists macOS, Windows and Linux as supported systems, and shows the system this copy is running on separately.
- The DoEvents performance test allows for shared CI runners while still checking that timers fire and the loop finishes promptly.

### Changed
- The README has a current AI Wizard screenshot, explains the New and Recent project chooser, and covers the wizard's setup and creation flow.
- Includes the wizard and recent-project fixes below; 0.10.2 was superseded before its downloads were published.

## [0.10.2] - 2026-10-26

### Fixed
- The AI Wizard is available directly under Tools, even when the startup project chooser is disabled. It opens before AI setup; after saving the server settings, creation continues with the request you wrote.
- Selecting "(none)" in the wizard's examples no longer replaces your description with the tip calculator example.
- Recent projects opened while settings load are kept, removed entries stay removed, and slow settings writes cannot overwrite newer history. Changes made during startup are saved together.

### Changed
- GitHub is the source of truth for releases: all downloads come from the tagged source built and tested by GitHub Actions, including macOS. Release builds run both TypeScript and Rust tests before publishing.

### Added
- The New Project dialog, as in VB6: when VibeBasic starts it offers New (Standard EXE, MDI Application, Sub Main, Data Project and an AI Wizard that has the AI build the form from your description), Existing (open a .vbb or .vbp) and Recent. File > New Project shows the New tab. "Don't show this dialog in the future" turns it off; Tools > Options > General, Prompt for project at startup, turns it on again.
- The projects you open or save last: the Recent tab, and the last four at the end of the File menu.
- The AI Wizard has its own dialog: start from an example or describe the program yourself; choose the look (colours, the language of its texts, the form size); tick improvements (clear names, Enter and Esc keys, input checks, a menu bar, a status line, error handling, remembered settings, a resizable layout, asking before closing); and set how much with sliders (features, help for the user, code comments). The request the AI gets is shown as you go, and Copy puts it on the clipboard. The choices are kept for the next time.
- A splash window when VibeBasic starts, in the spirit of the VB6 one: it shows while the IDE loads (about two seconds), then the IDE comes up. The version on it comes from the app. Programs made with Make have none.

## [0.10.1] - 2026-10-24

A bug hunt in the AI assistant, measured against a real local model (Qwen 27B on vLLM). Tasks solved at Thinking Low rose from 82% to 96%: form layouts from 64% to 91%, Ask AI on run-time errors from 80% to 100%.

### Changed
- The Ask AI waiting window can be made bigger with the grip in its lower right corner; the box with the thinking and the answer grows with it. It keeps its place and size for the next request (until VibeBasic is closed).
- Every dialog can be moved by its title bar, as in Windows 98.

### Fixed
- AI code merges never break your code: declarations no longer land inside a Type, Enum or #If block or in the middle of a continued line, multi-line procedure headers and Attribute lines are kept, End Sub is not doubled, a changed Dim replaces the old one, and #If blocks stay whole. A merge that would add syntax errors is refused and explained instead of applied.
- Thinking High failed on servers that only take low, medium and xhigh. A rejected level is now retried with the nearest one the server accepts, and Test Connection shows the levels the server takes (and picks Low for a new setup).
- Form mode no longer drops values silently: a value it cannot use goes back to the model with the valid ones (StartUpPosition, SSTab tabs, Boolean values, form-level changes), and clear intent is accepted as is.
- Syntax complaints quote the statement and show the expected form (Scale, Line, Circle, PSet, ListItems.Add). Code that still has syntax errors after the retry is marked in red and Cancel is the default.
- Ask AI on a run-time error now sees the values on the failing line and is told to handle them, not to hide the error.
- There was a gap of up to 3 seconds between the prompt and the waiting dialog in which you could start the program or a second Ask AI; a "Connecting..." dialog now covers it, and only one AI request runs at a time.
- The code check knows ListItem, ADODB.Recordset and ADODB.Connection members, read-only properties (WindowList, MDIChild) and Implements methods; the MDI event-name fix renames to MDIForm_.
- Placement and the layout check follow docked containers (a docked PictureBox on an MDI form).
- Small overflows (up to 240 twips) grow the form instead of costing another round; truncated answers are rejected.
- The preview diff uses bounded memory on big modules. The AI Log no longer shows a user name and password from the server address. Error texts say "this computer" on Windows and Linux.
- Windows: a running program's form could not be moved by its title bar. Windows resizes a new window to its scaled size, which rebuilt the title bar without its drag mark; the title bar now carries it each time it is built.
- Windows: F5, Ctrl+R and Shift+F5 in a running program reloaded its window, which went blank (WebView2's browser shortcuts). Those keys, and Ctrl+P, Ctrl+F, Ctrl+G, F3, F7 and Alt+Left/Right, no longer reach the browser in any window. The program still gets KeyDown for them, and F5 in the IDE still runs.
- Windows: a double click on a DirListBox folder did nothing, and so did DblClick on a TreeView or ListView. WebView2 fires no dblclick when the first click repainted the list.
- Windows: characters typed with AltGr (Norwegian @ £ $ { [ ] } €) raised no KeyPress, got past a MaskedEdit's mask, and did not start an edit in a DataGrid or the Properties window.
- DriveListBox.Drive read in Form_Load was "/" on Windows; the drives had not come yet. Reads now wait for them. DriveListBox also has List, ListCount and ListIndex, as in VB6.
- Kill of a read-only file deleted it on Windows; it is error 75, as in VB6. FileSystemObject.DeleteFile and File.Delete honour Force.
- `Name "a.txt" As "A.TXT"` (a new case only) was error 58 on Windows and macOS.
- GetAttr on Windows reports vbSystem and vbArchive, so it matches SetAttr. `Dir(..., vbDirectory)` leaves out hidden folders ($Recycle.Bin, System Volume Information) unless vbHidden is given; on Windows a folder named ".git" is not hidden.
- `CurDir("D")` gave the current drive's folder instead of drive D's.
- Make on Windows turns a device name (CON, NUL, COM1...) into "CON_", which Explorer can open and delete.

### Added
- `tests-live/`: a live evaluation of the AI assistant against an OpenAI-compatible server (33 tasks, behaviour checks in the real run time), with a report.

## [0.10.0] - 2026-10-24

### Added
- Windows and Linux support. VibeBasic runs on Windows 10/11 (WebView2) and Linux (WebKitGTK 4.1) as well as macOS.
  - Windows: real drive letters and backslash paths as in VB6, DriveListBox with "c: [label]", ChDrive, COM ports for MSComm (CommPort 3 is COM3), the Windows printer list, power status for SysInfo, and Ctrl as Ctrl.
  - Linux: /dev/ttyUSB* and /dev/ttyACM* serial ports, CUPS printers, battery status from /sys, and mounted drives under /media and /mnt.
- Make app on Windows produces a single <Name>.exe with the project inside, the project icon and the version information (Properties > Details). On Linux it produces an executable plus a .desktop launcher and icon.
- Downloads for every platform are built by GitHub Actions on each release: a Windows installer and portable zip, a Linux .deb and AppImage, and a macOS zip. Every push is tested on macOS, Windows and Linux.

### Changed
- The clipboard uses a cross-platform library off macOS; macOS behaves as before.

## [0.9.0] - 2026-10-24

### Added
- Menus: the Menu Editor (Tools > Menu Editor, Ctrl+E), a Win98 menu bar in every form (designer and run time) with submenus, checkmarks, separators, shortcuts and Alt/F10 keyboard, menu control arrays (Load/Unload), and PopupMenu.
- Graphics on forms and PictureBoxes: Print, Cls, PSet, Line (B/BF, Step), Circle (arcs, pies, ellipses), Point, PaintPicture, TextWidth/TextHeight, CurrentX/Y, DrawWidth/DrawStyle/DrawMode, FillStyle/FillColor, FontTransparent, AutoRedraw with Image, the Paint event, ScaleMode/ScaleLeft/ScaleTop/ScaleWidth/ScaleHeight, Scale, ScaleX/ScaleY and SavePicture.
- Class modules: Property Get/Let/Set, New, Class_Initialize/Terminate, Event/RaiseEvent/WithEvents, Implements, Friend, default members and For Each (NewEnum).
- The Locals, Watch and Call Stack windows, Add/Edit/Quick Watch with break conditions, data tips in break mode, and Set/Show Next Statement.
- The Printer object and Printers collection (NewPage, EndDoc, KillDoc, Orientation, A4/Letter), a print preview with the macOS print dialog, Form.PrintForm and CommonDialog.ShowPrinter.
- Opening VB6 projects (.vbp, .frm, .frx, .bas, .cls) with an import report, and Project > Add File (Ctrl+D).
- Language: TypeOf…Is, named arguments (x:=1), Option Base and Option Compare, GoSub/Return, On…GoTo/GoSub, Global, #If/#Const, the financial functions (Pmt, FV, NPV, IRR, Rate, …), byte functions (LenB, LeftB, …), Partition and Debug.Assert.
- MousePointer and MouseIcon on forms and controls, Screen.MousePointer, the Validate event with CausesValidation, and Alt+letter accelerators.
- Sub Main as startup, Command$ and Environ, version information, file types and command-line arguments in Project Properties; made apps get their version, copyright and file associations; App.PrevInstance and App.LogEvent.
- MDI forms with child windows, Arrange, the WindowList menu, merged menus, and several instances of a form with New.
- Drag and drop: DragMode/DragDrop/DragOver, OLE drag and drop with DataObject, and files dropped from Finder.
- ADO in code (New ADODB.Connection/Recordset/Command, transactions, Filter, Sort), CreateObject, Scripting.Dictionary and Scripting.FileSystemObject.
- RichTextBox TextRTF/SelRTF, LoadFile/SaveFile, Find and paragraph formats; CommonDialog Flags (multiselect, DefaultExt, colour init).

### Fixed
- A thorough review of all of the above fixed 48 more issues, among them: objects in Collections and arrays are released, each ADO Connection has its own transaction, data tips never run code, crafted pictures in .frx files cannot hang an import, controls follow their container's ScaleMode, docked PictureBoxes know their size, Font* properties work everywhere, menu shortcuts follow the typed letter, and New form instances are freed after Unload.

## [0.8.3] - 2026-10-23

### Fixed
- An Ask AI answer that loops could loop again on the retry, in the same place ("The AI got stuck repeating itself" every time). The retry after a loop now goes without the form picture and without the structured output (the JSON grammar); the layout map and the nudge are still sent.
- Dropdown arrows in dialogs (Tools > Options > AI: Model, Thinking, Send form picture) did nothing; only a click on the text opened the list. The row around the box is a label, which passed the arrow's click on to the text box, and that second click closed the list again.

## [0.8.2] - 2026-10-23

### Added
- A new app icon: a classic VB form window on a glossy rounded tile.

### Fixed
- Ask AI answers that repeat themselves forever (seen in form mode with the form picture: the same `{"op":"form",...}` over and over until Cancel or the token cap). The streamed answer and the thinking are watched for one block repeated at the end; such a request is stopped at once, shown as "loop" in the AI Log, and tried once more with a short reminder and a mild presence_penalty (0.3, on vLLM and OpenAI-style servers; dropped if the server refuses it). No frequency_penalty: on a thinking model it turned the retry into word salad. If the retry loops too, "The AI got stuck repeating itself" is shown and nothing is applied.
- Form mode drops exact duplicate ops (the first one counts), and the structured output schema allows at most 300 ops.

## [0.8.1] - 2026-10-23

### Fixed
- Large form requests (a whole program with its code) were cut off at 12,288 tokens and failed with "The AI answer was cut off". The answer room is now 16,384 tokens, or 32,768 when the server reports a large context, plus the thinking room.

## [0.8.0] - 2026-10-23

### Added
- File I/O in the language: Open, Close, Print #, Write #, Input #, Line Input, Get/Put, Seek, EOF, LOF, Loc, FreeFile, Dir, Kill, Name, MkDir, RmDir, ChDir, FileCopy, FileLen, FileDateTime, GetAttr/SetAttr, CurDir, with VB6 error numbers. SaveSetting, GetSetting, DeleteSetting and GetAllSettings.
- Databases on SQLite: the Data control and ADO Data Control, Recordset (navigation, AddNew/Edit/Update/Delete, Find, `rs!Field`), data binding (DataSource/DataField), DataGrid, DataList and DataCombo.
- Sheridan 3D controls: SSPanel (with flood bar), SSCommand, SSCheck, SSOption, SSFrame and SSRibbon.
- MSComm (serial port) and SysInfo.
- Animation, ImageCombo, CoolBar, FlatScrollBar and Calendar (MSCAL).
- Code window: folding with an outlining margin (Edit > Outlining, Ctrl+M chords), a Visual Studio colour palette (or Classic VB6) and font size under Tools > Options > Editor Format, indentation guides, procedure separators, matching block keywords, highlighted identifiers, and automatic End lines on Enter.
- The AI sees the form: a picture of the form for vision models, a layout check (overlaps, out of bounds, cut captions, alignment) and relative placement (below, right of, arrange as row/column/grid, autosize). An ASCII layout map for servers without vision.
- Ask AI answers questions in plain text (Ask more...), Tools > AI Log shows every exchange, and transient network errors are retried once.
- Language: IsMissing, Mid/LSet/RSet statements, FormatNumber/FormatCurrency/FormatPercent, Filter, CDec, IsError, CVErr, the Error statement and Erl, New Collection, typed array returns, ParamArray, Single as its own type, StrConv, Beep.

### Changed
- The AI code check also catches wrong event signatures, calls to missing procedures, wrong argument counts and duplicate procedures.
- Form mode uses structured output (vLLM structured_outputs, else response_format, with automatic fallback); follow-up rounds can use low thinking for speed; answers have a token cap.
- The AI settings and API key live in a private file on the Rust side, out of reach of the program's form windows.
- Builds read the signing identity from a local .env.local (npm run build:app).

### Fixed
- Integer overflow (error 6), parenthesised arguments passed by value, CDate/CDbl/IsNumeric formats, Input #/Write # round trips and other VB6 differences.
- Lost work in the IDE: undo of Add Module/Form, the multi-line Properties editor, values typed before Exit/New/Open. Modules can be renamed; paste into containers; breakpoints follow deleted lines; TabIndex and pictures.
- Run time: programs end when their forms are closed, TextBox selection, ADO blank records, MultiSelect lists, ItemData, CRLF in multi-line text, KeyPress for Escape/Ctrl, Activate/Deactivate, Cmd+Q in made apps.
- Robustness: FileCopy onto itself, runaway queries, blocking file work, size caps, leaked handles, Winsock sends, the settings store.

## [0.7.5] - 2026-10-23

### Changed
- The AI knows the language: a compact reference card, generated from VibeBasic's own built-in functions, statements and constants, is part of the fixed system prompt.
- The AI knows the project: public procedures, variables and other forms' controls are sent with each request, so it can call your own code.
- The size limit for code sent to the AI follows the server's real context (read from the model list on Test Connection); servers that do not report it keep the 400-line rule.
- With code selected in the code window, Ask AI works on the selection, and a body-only answer replaces just the selection.

## [0.7.0] - 2026-10-23

### Added
- Project > Components (Ctrl+T): pick ActiveX components like in VB6; new projects show only the intrinsic controls.
- New components: SSTab, ImageList, Toolbar, DTPicker, MonthView, MaskedEdit, WebBrowser, Inet, Winsock (TCP/UDP), MSChart, MMControl, MediaPlayer and Agent (original Robby and Wizard characters). TreeView, ListView and TabStrip show ImageList pictures.
- Debug menu: breakpoints (F9), Step Into (F8), Step Over, Step Out, Run To Cursor and Clear All Breakpoints.
- Properties window: working dropdowns everywhere, VB6 colour Palette/System picker, multi-line list editor, double-click cycles values, object box, Categorized tab, description pane and keyboard navigation.
- Toolbar: Add Form, Add Module, Find and Immediate buttons, and VB6 position/size readouts.
- Language: Controls, Forms, Clipboard, Screen.ActiveForm/ActiveControl, and Load/Unload of control array elements.
- Ask AI on errors: the run-time and compile error dialogs have an Ask AI button (also Tools > Ask AI about this error in break mode). The AI gets the error, the line, the code and the variable values, and proposes a fix in the preview; OK ends the program and applies the fix as one undo step. Made apps never show the button.
- Change... in the AI previews continues the conversation with a new wish; nothing is applied before OK.
- A 1998-style animation in the AI waiting dialog (thinking and writing).
- The AI waiting dialog and preview show prompt tokens (cached) and the time taken.

### Changed
- A fixed AI system prompt with short VB6 examples, so the server can reuse its prefix cache; large modules send only the relevant procedures in full.
- Cut, Copy, Paste, Delete and Select All work in the code window from the menu and the toolbar; buttons are only enabled when they can act.
- A break moves the focus to the code window; stepping through For loops stops on Next as in VB6.
- Large controls placed by a Toolbox double-click shrink to fit the form.
- Smarter AI code check: unknown properties and methods (with a suggestion), unknown names, undeclared variables under Option Explicit and statements VibeBasic does not support; form mode retries once on invalid JSON.

### Fixed
- Properties dropdown lists were clipped and invisible.
- A typed but uncommitted Properties value is kept on Run and Save.
- DirListBox lists symlinked folders and gives error 76 for a missing folder; CommonDialog keeps "All files".

### Security
- Form windows can no longer call the app's commands, and a Content Security Policy keeps WebBrowser pages away from the app.

## [0.6.0] - 2026-10-23 (released together with 0.7.0)

### Added
- Movable and resizable toolbox.
- New controls: Shape, Line, Slider, UpDown, StatusBar, TabStrip, TreeView, ListView, MSFlexGrid, RichTextBox, CommonDialog, DriveListBox, DirListBox and FileListBox.
- Ask AI streams the model's thinking and answer live; Cancel stops the server.
- AI check-and-fix loop and a Thinking level setting.
- Version number in the window title and an About dialog with this changelog.

### Changed
- AI requests time out after 90 s of silence instead of 180 s in total.
- Signed builds keep the Local Network permission.
- Clearer network errors when the AI server cannot be reached.

### Fixed
- No OS autocapitalisation in text fields.

## [0.5.0]

### Added
- VB6-dialect language core with break mode and the Immediate window.
- Win98-style IDE: form designer, Properties, code window, IntelliSense, Project Explorer and file operations.
- F5 runs the project in real windows with MsgBox, InputBox and a runtime error dialog.
- Make app: build a standalone .app.
- AI assistant (OpenAI-compatible, Ollama/vLLM) with code and form modes, preview and one-step undo.
