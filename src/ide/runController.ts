// Run controller: F5 / Ctrl+F5 / Break / End / Restart and the design -> run <-> break state machine.
// Owns the RunSession of the IDE, makes the IDE read-only while it runs (IdeState.mode), highlights the break
// line in the code window and feeds Debug.Print and the Immediate window.
//
// Known limit: Break cannot interrupt a handler that waits for the host (for example `Form2.Show vbModal` or a
// MsgBox); it takes effect when that wait is over. End always works.
import { VBSyntaxError } from '../lang/errors';
import { winPaths } from '../platform';
import { winDirOf } from '../lang/fileio/winPath';
import type { BreakInfo, CodeLocation } from '../lang/host';
import type { StackEntry } from '../lang/interp/debugger';
import { findSyntaxErrors } from '../lang/parser';
import { parseCondConsts, type CondConsts } from '../lang/condComp';
import { lineMap } from '../lang/interp/editContinue';
import { listProcedures } from '../model/procedures';
import { lineOperands } from '../ai/context';
import { compositeCmd, setCodeCmd } from '../model/commands';
import { moduleKind } from '../model/types';
import { RunSession, type SessionCallbacks } from '../run/session';
import type { FormHost } from '../run/formHost';
import type { Project } from '../model/types';
import { compileErrorBox, messageBox98, restartDialog } from '../ui98/dialogs';
import { breakpointsOf, getCodeWindow, setBreakLineSource, type CodeWindow } from './codeWindow';
import type { IdeState } from './ideState';

export interface RunOptions {
  /** Immediate window hooks: Debug.Print output and showing the window on break. */
  immediate?: { print(text: string, newline: boolean): void; show(): void; focus(): void };
  readFile?: (path: string) => Promise<Uint8Array>;
  doc?: Document;
  /** Ask AI on an error: the error dialog's button (the program is in break mode on the line, or in design for a compile error before the start). */
  onAskAi?: (fix: ErrorToFix) => void;
  /**
   * Makes the session of a run (default: a RunSession in 'ide' mode). A host that embeds the IDE passes a RunSession
   * subclass with its own global objects and keeps the run, break and debug state machine.
   */
  createSession?: (project: Project, host: FormHost, callbacks: SessionCallbacks) => RunSession;
}

/** A procedure of a standard module to run instead of the Startup Object (`start`'s `entry`). */
export interface RunEntry { moduleName: string; procName: string }

/** An error the AI should fix: the form or module, the error and (run-time errors) the variables of the stopped frame. */
export interface ErrorToFix {
  itemId: string;
  error: { number: number; description: string; compile: boolean; line: number; procName: string | null };
  vars: { name: string; value: string }[];
  /** The failing line's simple operands with their values in the stopped frame (`Text1.Text = "twelve"`), run-time errors only. */
  lineValues?: string[];
}

/** How a debug command starts or goes on: a step, or Run To Cursor (a one-shot breakpoint). */
export type DebugGo = { step: 'into' | 'over' | 'out' } | { runTo: { moduleName: string; line: number } };

const norm = (s: string) => s.replace(/\r\n?/g, '\n');

export class RunController {
  session: RunSession | null = null;
  private pendingBreak: ((a: 'continue' | 'end') => void) | null = null;
  private breakWin: CodeWindow | null = null;
  /** The form or module the program is stopped in (its code window may be closed and opened again in break mode). */
  private breakItem: string | null = null;
  /** Code windows showing a green Call Stack triangle (cleared when the break ends). */
  private callWins: CodeWindow[] = [];
  /** Where the program is stopped in break mode (Show Next Statement, Set Next Statement), else null. */
  breakAt: CodeLocation | null = null;
  private errorWins: CodeWindow[] = [];
  /** Set while in break mode on an unhandled error (Tools > Ask AI about this error). */
  breakError: Omit<ErrorToFix, 'vars'> | null = null;
  private starting = false;
  /** Set while Edit and Continue applies edits (its dialogs may be open): F5, a step or a command waits for nothing twice. */
  private applying = false;
  /** The previous run's host teardown: a new run waits for it (Shift+F5), so it cannot destroy the new run's windows. */
  private lastDispose: Promise<void> = Promise.resolve();
  /** The entry procedure of the current (or last) run; Restart runs it again. */
  private entry: RunEntry | undefined;

  constructor(private ide: IdeState, private hostFactory: () => FormHost, private openCode: (itemId: string) => CodeWindow, private opts: RunOptions = {}) {
    ide.on('breakpoints', () => this.syncBreakpoints());   // F9 in run or break mode reaches the running program
    setBreakLineSource(ide, itemId => (itemId === this.breakItem ? this.programBreakLine() : null));   // a reopened break window
  }

  private get doc(): Document { return this.opts.doc ?? document; }

  /** The code window of the break: the one open now (it may have been closed and opened again since the break). */
  private liveBreakWin(): CodeWindow | null {
    const cur = this.breakItem ? getCodeWindow(this.ide, this.breakItem) : null;
    if (cur) this.breakWin = cur;
    return this.breakWin;
  }

  /**
   * Break mode: the line of the break module's code (as it is now) that the program is stopped on, from the program
   * (it reflects every edit applied in this break); null when there is none or its line was deleted from the code.
   */
  private programBreakLine(): number | null {
    const s = this.session, id = this.breakItem;
    const at = this.ide.mode === 'break' ? s?.program.debug.context() : null;
    const it = id ? [...this.ide.project.forms, ...this.ide.project.modules].find(x => x.id === id) : undefined;
    if (!s || !at || !it || it.name.toLowerCase() !== at.moduleName.toLowerCase()) return null;
    const running = s.program.sourceOf(at.moduleName);
    if (running === undefined) return null;
    return norm(running) === norm(it.code) ? at.line : lineMap(norm(running), norm(it.code))(at.line);
  }

  private itemId(moduleName: string): string | undefined {
    const l = moduleName.toLowerCase();
    return [...this.ide.project.forms, ...this.ide.project.modules].find(x => x.name.toLowerCase() === l)?.id;
  }

  private appPath(): string {
    const p = this.ide.filePath;
    if (p && winPaths()) return winDirOf(p);   // "C:\Proj" ("C:\" for a project at the root, as VB6)
    const i = p ? Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')) : -1;
    return p && i >= 0 ? p.slice(0, i) : '';
  }

  /** Compile error before the program starts: message box, code window at the line, line in red, stays in design. */
  private async showCompileError(e: VBSyntaxError): Promise<void> {
    const id = e.moduleName ? this.itemId(e.moduleName) : undefined;
    if (id) {
      const w = this.openCode(id);
      w.markErrorLines([e.line]);
      w.gotoLine(e.line);
      this.errorWins.push(w);
    }
    const askAi = !!id && !!this.opts.onAskAi;
    if (await compileErrorBox(this.doc, e.message, { askAi }) !== 'ai' || !id) return;
    const code = [...this.ide.project.forms, ...this.ide.project.modules].find(x => x.id === id)?.code ?? '';
    const procName = listProcedures(code).find(p => e.line >= p.line && e.line <= p.endLine)?.name ?? null;
    this.opts.onAskAi?.({ itemId: id, error: { number: 0, description: e.message, compile: true, line: e.line, procName }, vars: [] });
  }

  /** The error of the current break (with the stopped frame's variables), or null when not stopped on an error. */
  errorToFix(): ErrorToFix | null {
    const b = this.breakError;
    if (!b || this.ide.mode !== 'break') return null;
    return { ...b, vars: b.error.compile ? [] : this.session?.variables() ?? [], ...(b.error.compile ? {} : { lineValues: this.lineValues(b.itemId, b.error.line) }) };
  }

  /** The values of the simple operands (variables, control properties; nothing that runs code) of line `line` of an item, read in the stopped frame. */
  private lineValues(itemId: string, line: number): string[] {
    const dbg = this.session?.program.debug;
    const code = [...this.ide.project.forms, ...this.ide.project.modules].find(x => x.id === itemId)?.code ?? '';
    const text = code.split(/\r\n|\n|\r/)[line - 1] ?? '';
    if (!dbg || !text.trim()) return [];
    const out: string[] = [];
    for (const e of lineOperands(text)) {
      let tip: string | null = null;
      try { tip = dbg.dataTip(e); } catch { /* not readable */ }
      if (tip) out.push(tip.length > 200 ? `${tip.slice(0, 197)}...` : tip);
    }
    return out;
  }

  /** End, then wait until the program and its windows are gone (at most 3 s for the windows). */
  async endAndWait(): Promise<void> {
    this.end();
    await Promise.race([this.lastDispose, new Promise(r => setTimeout(r, 3000))]);
  }

  /**
   * F5 / Ctrl+F5. In break mode F5 continues. With `go`, a step or Run To Cursor (Debug menu). With `entry`, the run
   * starts with that procedure instead of the Startup Object (ignored in break mode).
   */
  async start(fullCompile: boolean, go?: DebugGo, entry?: RunEntry): Promise<void> {
    if (this.ide.mode === 'break') {
      if (await this.applyEdits() !== 'continue' || this.ide.mode !== 'break') return;   // Edit and Continue first
      if (go && this.session) this.arm(this.session, go);
      this.pendingBreak?.('continue');
      return;
    }
    if (this.ide.mode === 'run' || this.starting || this.ide.busy) return;
    this.entry = entry;
    this.starting = true;
    let session: RunSession | null;
    try {
      session = await this.prepare(fullCompile);
    } finally {
      this.starting = false;
    }
    if (!session) return;
    if (go) this.arm(session, go);
    try {
      await (entry ? session.startProcedure(entry.moduleName, entry.procName) : session.start());
    } catch (e) {
      console.error(e);
      session.end();
      const msg = e instanceof Error ? e.message : String(e);
      await messageBox98(this.doc, { prompt: `Could not start the program:\n${msg}`, title: 'VibeBasic', buttons: 16 }).catch(() => {});
    }
  }

  /**
   * Edit and Continue (break mode): applies every form and module whose code differs from what the running program has.
   * 'continue': nothing to apply, or applied (the caller goes on). 'stay': a compile error was shown, or the user chose Undo
   * the edit in the restart dialog (the code is back as the program has it); the program stays in break mode.
   * 'restarted': the user chose Restart; the program was ended and started again with the new code.
   */
  async applyEdits(): Promise<'continue' | 'stay' | 'restarted'> {
    const s = this.session;
    if (!s || this.ide.mode !== 'break') return 'continue';
    if (this.applying) return 'stay';
    const p = this.ide.project;
    const items = [
      ...p.forms.map(f => ({ id: f.id, name: f.name, kind: 'form' as const, code: f.code })),
      ...p.modules.map(m => ({ id: m.id, name: m.name, kind: moduleKind(m), code: m.code })),
    ];
    const changed = items.flatMap(it => {
      const running = s.program.sourceOf(it.name);
      return running !== undefined && norm(running) !== norm(it.code) ? [{ ...it, running }] : [];
    });
    if (changed.length === 0) return 'continue';
    this.applying = true;
    try {
      for (const w of this.errorWins.splice(0)) try { w.markErrorLines([]); } catch { /* window closed */ }
      let breakLine: number | undefined;
      try { breakLine = this.liveBreakWin()?.getBreakLine() ?? undefined; } catch { /* window closed */ }
      const r = s.applyEdits(changed.map(c => ({ name: c.name, kind: c.kind, source: c.code })), breakLine);
      if (r.kind === 'applied') {
        this.syncBreakpoints();   // breakpoint lines moved with the edits
        return 'continue';
      }
      if (r.kind === 'compileError') {
        const e = new VBSyntaxError(r.message, r.line, 1);
        e.moduleName = r.module;
        await this.showCompileError(e);
        return 'stay';
      }
      if (await restartDialog(this.doc, r.reason) === 'restart') {
        if (this.session !== s) return 'restarted';   // ended meanwhile
        await this.endAndWait();
        this.applying = false;
        await this.start(false, undefined, this.entry);
        return 'restarted';
      }
      // Undo the edit: every changed module's code back to what the program runs, as one undoable change
      if (this.session === s) {
        const cmds = changed.flatMap(c => {
          const it = [...p.forms, ...p.modules].find(x => x.id === c.id);
          return it && it.code !== c.running ? [setCodeCmd(c.id, c.running)] : [];
        });
        if (cmds.length) this.ide.stack.execute(compositeCmd('Undo the edit', cmds));
        this.syncBreakpoints();   // breakpoint lines moved back with the code
        // the yellow line was moved through the revert by position, which can land on the wrong statement: the code is
        // the program's again, so the program says where it is stopped
        const line = this.programBreakLine();
        if (line !== null) try { this.liveBreakWin()?.setBreakLine(line); } catch { /* window closed */ }
      }
      return 'stay';
    } finally {
      this.applying = false;
    }
  }

  /** Compile checks and session creation; null when the program did not start. */
  private async prepare(fullCompile: boolean): Promise<RunSession | null> {
    for (const w of this.errorWins.splice(0)) try { w.markErrorLines([]); } catch { /* window closed */ }
    const p = this.ide.project;
    const modules = [
      ...p.forms.map(f => ({ name: f.name, kind: 'form' as const, source: f.code })),
      ...p.modules.map(m => ({ name: m.name, kind: moduleKind(m), source: m.code })),
    ];
    if (fullCompile) {
      let consts: CondConsts | undefined;
      try { consts = p.condComp ? parseCondConsts(p.condComp) : undefined; } catch { /* reported when the program starts */ }
      for (const m of modules) {
        const errs = findSyntaxErrors(m.source, m.name, consts);
        if (errs.length) { await this.showCompileError(errs[0]); return null; }
      }
    }
    await Promise.race([this.lastDispose, new Promise(r => setTimeout(r, 3000))]);   // a hung teardown must not block F5 forever
    const host = this.hostFactory();
    let session!: RunSession;
    try {
      const make = this.opts.createSession ?? ((pr, h, cb) => new RunSession(pr, h, cb, 'ide'));
      session = make(p, host, {
        debugPrint: (t, nl) => this.opts.immediate?.print(t, nl),
        onBreak: info => this.onBreak(info),
        onEnded: () => this.ended(session),
        onAskAiAfterEnd: (error, at) => {
          const id = this.itemId(at.moduleName);
          if (id) this.opts.onAskAi?.({ itemId: id, error: { ...error, line: at.line, procName: at.procName || null }, vars: [] });
        },
        readFile: this.opts.readFile ?? (async () => { throw new Error('ENOENT'); }),
        appPath: this.appPath(),
      });
    } catch (e) {
      this.disposeHost(host);
      if (e instanceof VBSyntaxError) { await this.showCompileError(e); return null; }
      throw e;
    }
    this.session = session;
    this.syncBreakpoints();
    void session.program.debug.setWatches(p.watches ?? []);   // Break When Value Is True / Changes
    this.ide.setMode('run');
    return session;
  }

  /** F8 / Shift+F8 / Ctrl+Shift+F8: in design mode it starts the program (at `entry`, if given) and breaks at the first statement. */
  step(mode: 'into' | 'over' | 'out', entry?: RunEntry): void {
    if (this.ide.mode === 'run' || (this.ide.mode === 'design' && mode === 'out')) return;
    void this.start(false, { step: this.ide.mode === 'design' ? 'into' : mode }, entry);
  }

  /** Ctrl+F8: runs (or starts, at `entry` if given) until `line` of the module is reached. */
  runToCursor(moduleName: string, line: number, entry?: RunEntry): void {
    if (this.ide.mode === 'run') return;
    void this.start(false, { runTo: { moduleName, line } }, entry);
  }

  private arm(s: RunSession, go: DebugGo): void {
    if ('step' in go) s.step(go.step);
    else s.runToLine(go.runTo.moduleName, go.runTo.line);
  }

  /** Passes the IDE's breakpoints to the running program (every module, so removed ones go too). */
  syncBreakpoints(): void {
    const s = this.session;
    if (!s) return;
    const bps = breakpointsOf(this.ide);
    for (const it of [...this.ide.project.forms, ...this.ide.project.modules]) s.setBreakpoints(it.name, bps.get(it.id) ?? []);
  }

  /** Ctrl+Break / Cmd+. / Ctrl+Pause. */
  breakNow(): void {
    if (this.ide.mode === 'run') this.session?.pause();
  }

  end(): void {
    const s = this.session;
    if (!s) return;
    s.end();
    this.pendingBreak?.('end');
  }

  async restart(): Promise<void> {
    const entry = this.entry;
    this.end();
    await this.start(false, undefined, entry);
  }

  /**
   * Debug > Set Next Statement (Ctrl+F9) on `line` of a module's code window: the program goes on from that statement of
   * the stopped procedure (it breaks there again first). Returns null when done, else the message to show.
   */
  async setNextStatement(moduleName: string, line: number): Promise<string | null> {
    if (this.ide.mode !== 'break' || await this.applyEdits() !== 'continue') return null;   // `line` is a line of the edited code
    const s = this.session, at = this.breakAt;
    if (this.ide.mode !== 'break' || !s || !at || !this.pendingBreak) return null;
    if (at.moduleName.toLowerCase() !== moduleName.toLowerCase() || !at.procName) return 'Can\'t set the next statement outside the current procedure';
    const err = s.program.debug.setNextStatement(line);
    if (err === null) this.pendingBreak('continue');
    return err;
  }

  /** Debug > Show Next Statement: the code window of the stopped procedure at its yellow line. */
  showNextStatement(): void {
    const at = this.breakAt;
    const id = at && this.itemId(at.moduleName);
    if (!at || !id) return;
    const w = this.openCode(id);
    w.gotoLine((w === this.liveBreakWin() ? w.getBreakLine() : null) ?? this.programBreakLine() ?? at.line);   // the yellow line follows edits made in break mode
  }

  /** Call Stack > Show: the line of a procedure call; a caller's line (not the newest) gets the green triangle. */
  showStackFrame(e: StackEntry, newest: boolean): void {
    const id = this.itemId(e.moduleName);
    if (!id) return;
    this.clearCallLines();
    const w = this.openCode(id);
    w.gotoLine(e.line);
    if (!newest && w.setCallLine) { w.setCallLine(e.line); this.callWins.push(w); }
  }

  private clearCallLines(): void {
    for (const w of this.callWins.splice(0)) try { w.setCallLine?.(null); } catch { /* window closed */ }
  }

  private async onBreak(info: BreakInfo & { askAi?: boolean }): Promise<'continue' | 'end'> {
    this.breakAt = info.at;
    this.ide.setMode('break');
    const id = info.at.moduleName ? this.itemId(info.at.moduleName) : undefined;
    // VB6: the Immediate window is shown, but the keyboard focus goes to the code window with the caret on the yellow
    // line (so F8 / Shift+F8 / F9 keep working from there); only a break outside any code item focuses the Immediate window.
    this.opts.immediate?.show();
    if (id) {
      this.breakItem = id;
      const w = this.openCode(id);
      this.breakWin = w;
      w.gotoLine(info.at.line);
      w.setBreakLine(info.at.line);
      if (info.error?.compile) { w.markErrorLines([info.at.line]); this.errorWins.push(w); }
    } else this.opts.immediate?.focus();
    const e = info.error;
    this.breakError = info.reason === 'error' && e && id
      ? { itemId: id, error: { number: e.number, description: e.description, compile: e.compile, line: info.at.line, procName: info.at.procName || null } }
      : null;
    try {
      const answer = new Promise<'continue' | 'end'>(resolve => { this.pendingBreak = resolve; });
      if (info.askAi) { const fix = this.errorToFix(); if (fix) this.opts.onAskAi?.(fix); }
      return await answer;
    } finally {
      this.breakError = null;
      this.breakAt = null;
      this.pendingBreak = null;
      this.clearBreakLine();
      this.clearCallLines();
      if (this.ide.mode === 'break') this.ide.setMode('run');
    }
  }

  private clearBreakLine(): void {
    try { this.liveBreakWin()?.setBreakLine(null); } catch { /* window closed */ }
    this.breakWin = null;
    this.breakItem = null;
  }

  private disposeHost(host: FormHost): void {
    let p: Promise<void>;
    try {
      p = Promise.resolve((host as { dispose?: () => unknown }).dispose?.()).then(() => {}, () => {});
    } catch { p = Promise.resolve(); /* a failing dispose must not break the state machine */ }
    const prev = this.lastDispose;
    this.lastDispose = Promise.all([prev, p]).then(() => {});
  }

  private ended(s: RunSession): void {
    if (this.session !== s) return;
    this.session = null;
    this.clearBreakLine();
    this.pendingBreak?.('end');
    this.disposeHost(s.formHost);
    this.ide.setMode('design');
  }
}
