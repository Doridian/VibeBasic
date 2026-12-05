// Project Explorer: tree of the project's forms and modules, plus Add / Remove commands.
// Selection lives in `ide.explorerItemId` so the Project menu ("Remove <name>") can follow it.
import { addFormCmd, addModuleCmd, removeItemCmd } from '../model/commands';
import { newForm, newId } from '../model/controls';
import { newMdiForm } from '../model/mdi';
import type { ModuleDef } from '../model/types';
import { h } from '../ui98/dom';
import { messageBox98 } from '../ui98/dialogs';
import { openCodeWindow } from './codeWindow';
import { openDesigner, type DesignerEnv } from './designer';
import { OPTION_EXPLICIT, type IdeState } from './ideState';
import type { IdeActions } from './menus';

const VB_OK_EXCL = 48;

export interface ProjectExplorer {
  el: HTMLElement;
  /** Id of the selected form/module, or null. */
  selected(): string | null;
  select(id: string | null): void;
  focus(): void;
}

function nextFreeName(ide: IdeState, prefix: 'Form' | 'MDIForm' | 'Module' | 'Class'): string {
  const taken = new Set([...ide.project.forms, ...ide.project.modules].map(i => i.name.toLowerCase()));
  let n = 1;
  while (taken.has(`${prefix}${n}`.toLowerCase())) n++;
  return `${prefix}${n}`;
}

/** Project > Add Form; `mdi`: Add MDI Form (at most one per project, as in VB6). */
export function addForm(ide: IdeState, env?: DesignerEnv, mdi = false): void {
  if (ide.mode !== 'design' || (mdi && ide.project.forms.some(f => f.mdi))) return;
  const code = ide.options.requireVariableDeclaration ? OPTION_EXPLICIT : '';
  const form = mdi ? newMdiForm(nextFreeName(ide, 'MDIForm'), code) : newForm(nextFreeName(ide, 'Form'), code);
  ide.stack.execute(addFormCmd(form));
  ide.explorerItemId = form.id;
  ide.setSelection({ formId: form.id, ids: [] });
  if (env) openDesigner(ide, form.id, env);
}

/** Adds a standard module, or with `kind: 'class'` a class module (Class1, Instancing 1 - Private, as in VB6). */
export function addModule(ide: IdeState, env?: DesignerEnv, kind?: 'class'): void {
  if (ide.mode !== 'design') return;
  const code = ide.options.requireVariableDeclaration ? OPTION_EXPLICIT : '';
  const m: ModuleDef = kind === 'class'
    ? { id: newId(), name: nextFreeName(ide, 'Class'), code, kind: 'class', instancing: 1 }
    : { id: newId(), name: nextFreeName(ide, 'Module'), code };
  ide.stack.execute(addModuleCmd(m));
  ide.explorerItemId = m.id;
  ide.setSelection(null);   // the Properties window shows the module
  if (env) openCodeWindow(ide, m.id, env);
}

/** Removes a form or module (undoable). The last form cannot be removed; removing the startup form makes the
 *  first remaining form the startup form. Open windows for the item close themselves on the 'project' event. */
export function removeItem(ide: IdeState, id: string): void {
  if (ide.mode !== 'design') return;
  const p = ide.project;
  const form = p.forms.find(f => f.id === id);
  if (!form && !p.modules.some(m => m.id === id)) return;
  if (form && p.forms.length === 1) {
    void messageBox98(document, { prompt: 'A project must contain at least one form.', title: 'VibeBasic', buttons: VB_OK_EXCL });
    return;
  }
  const replacement = form && form.name === p.startupForm ? p.forms.find(f => f.id !== id)!.name : undefined;
  ide.stack.execute(removeItemCmd(id, replacement));
  if (ide.explorerItemId === id) ide.explorerItemId = null;
  if (ide.selection?.formId === id) ide.selection = null;
  const v = ide.activeView;
  if ((v.kind === 'designer' && v.formId === id) || (v.kind === 'code' && v.itemId === id)) ide.setActiveView({ kind: 'none' });
  ide.emit('selection');
}

/** Registers addForm / addMdiForm / addModule / removeItem (removes the selected item, else the active one). */
export function registerProjectActions(ide: IdeState, actions: IdeActions, env: DesignerEnv): void {
  actions.addForm = () => addForm(ide, env);
  actions.addMdiForm = () => addForm(ide, env, true);
  actions.addModule = () => addModule(ide, env);
  actions.addClassModule = () => addModule(ide, env, 'class');
  actions.removeItem = (id?: string) => { const t = id ?? ide.currentItemId(); if (t) removeItem(ide, t); };
}

export function createProjectExplorer(host: HTMLElement, ide: IdeState, env?: DesignerEnv): ProjectExplorer {
  const doc = host.ownerDocument;
  const designerEnv: DesignerEnv = env ?? { mdiHost: doc.body };
  let flat = false;
  const treeId = `pe98-${newId()}`;

  const isForm = (id: string | null) => !!id && ide.project.forms.some(f => f.id === id);
  const viewCode = (id: string | null) => { if (id && (isForm(id) || ide.project.modules.some(m => m.id === id))) openCodeWindow(ide, id, designerEnv); };
  const viewObject = (id: string | null) => { if (id && isForm(id)) openDesigner(ide, id, designerEnv); };
  const openItem = (id: string) => isForm(id) ? viewObject(id) : viewCode(id);
  const select = (id: string | null) => {
    ide.explorerItemId = id;
    // a module: no form selection, so the Properties window shows the module ((Name), VB6)
    if (isForm(id)) ide.setSelection({ formId: id!, ids: [] }); else if (id) ide.setSelection(null); else ide.emit('selection');
  };

  const btn = (label: string, title: string, fn: () => void) => {
    const b = h('button', { type: 'button', class: 'pe98-btn', title }, label);
    b.addEventListener('click', fn);
    return b;
  };
  const buttons = h('div', { class: 'pe98-buttons' },
    btn('View Code', 'View Code', () => viewCode(ide.explorerItemId)),
    btn('View Object', 'View Object', () => viewObject(ide.explorerItemId)),
    btn('Toggle Folders', 'Toggle Folders', () => { flat = !flat; render(); }));
  const tree = h('div', { class: 'pe98-tree', tabindex: '0', role: 'listbox', 'aria-label': 'Project Explorer' });
  const el = h('div', { class: 'pe98' }, buttons, tree);
  host.appendChild(el);

  const fileLabel = () => {
    const base = ide.filePath ? ide.filePath.split(/[\\/]/).pop() : null;
    return `${ide.project.name} (${base || `${ide.project.name}.vbb`})`;
  };

  function row(text: string, level: number, kind: 'project' | 'folder' | 'form' | 'module' | 'class', id?: string): HTMLElement {
    const r = h('div', { class: `pe98-row pe98-${kind}${id && id === ide.explorerItemId ? ' selected' : ''}`, dataset: { kind, ...(id ? { id } : {}) }, style: `padding-left:${4 + level * 14}px` }, text);
    if (id) {
      r.id = `${treeId}-${id}`;
      r.setAttribute('role', 'option');
      r.addEventListener('mousedown', () => select(id));
      r.addEventListener('dblclick', () => openItem(id));
      // a right-click selects the row too (the mousedown above); its menu is in contextMenus.ts
    } else r.setAttribute('role', 'presentation');
    return r;
  }

  // what the tree shows: a command that changes none of it (most of them) keeps the rows
  const shownKey = () => JSON.stringify([fileLabel(), flat, ide.project.forms.map(f => [f.id, f.name]),
    ide.project.modules.map(m => [m.id, m.name, m.kind])]);
  let lastKey = '';
  function render(): void {
    lastKey = shownKey();
    const p = ide.project;
    const rows: HTMLElement[] = [row(fileLabel(), 0, 'project')];
    const forms = p.forms.map(f => row(`${f.name} (${f.name})`, flat ? 1 : 2, 'form', f.id));
    const mods = p.modules.filter(m => m.kind !== 'class').map(m => row(`${m.name} (${m.name})`, flat ? 1 : 2, 'module', m.id));
    const classes = p.modules.filter(m => m.kind === 'class').map(m => row(`${m.name} (${m.name})`, flat ? 1 : 2, 'class', m.id));
    if (flat) rows.push(...forms, ...mods, ...classes);
    else {
      rows.push(row('Forms', 1, 'folder'), ...forms);
      if (mods.length) rows.push(row('Modules', 1, 'folder'), ...mods);
      if (classes.length) rows.push(row('Class Modules', 1, 'folder'), ...classes);
    }
    tree.replaceChildren(...rows);
    markSelected();
  }

  const itemRows = () => [...tree.querySelectorAll<HTMLElement>('.pe98-row[data-id]')];
  const markSelected = () => {
    let active: HTMLElement | undefined;
    for (const r of itemRows()) {
      const selected = r.dataset.id === ide.explorerItemId;
      r.classList.toggle('selected', selected);
      r.setAttribute('aria-selected', String(selected));
      if (selected) active = r;
    }
    if (active) tree.setAttribute('aria-activedescendant', active.id);
    else tree.removeAttribute('aria-activedescendant');
  };
  tree.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Enter') {
      if (ide.explorerItemId) {
        e.preventDefault();
        openItem(ide.explorerItemId);
      }
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const rows = itemRows();
    if (!rows.length) return;
    const current = rows.findIndex(r => r.dataset.id === ide.explorerItemId);
    const last = rows.length - 1;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? last
      : e.key === 'ArrowDown' ? Math.min(last, current + 1) : current < 0 ? last : Math.max(0, current - 1);
    e.preventDefault();
    select(rows[next].dataset.id!);
    rows[next].scrollIntoView?.({ block: 'nearest' });
  });
  ide.on('project', () => {
    if (ide.explorerItemId && !ide.project.forms.some(f => f.id === ide.explorerItemId) && !ide.project.modules.some(m => m.id === ide.explorerItemId)) ide.explorerItemId = null;
    if (shownKey() === lastKey) markSelected(); else render();
  });
  ide.on('selection', markSelected);
  ide.on('activeView', () => {
    const v = ide.activeView;
    const id = v.kind === 'designer' ? v.formId : v.kind === 'code' ? v.itemId : null;
    if (id) ide.explorerItemId = id;
    markSelected();
  });
  render();

  return { el, selected: () => ide.explorerItemId, select, focus: () => tree.focus() };
}
