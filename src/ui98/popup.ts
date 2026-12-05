import { h, mnemonicNodes } from './dom';
import type { MenuItem } from './menubar';

/**
 * A context menu entry: a menu bar item (label, shortcut, enabled / checked, submenu), so a context menu can show the very
 * items of the menu bar, or a plain `{ label, action }`. `{ separator: true }` draws a line.
 */
export type PopupItem = MenuItem | { separator: true };

export interface PopupMenu { el: HTMLElement; close(): void }

/** The open context menu: opening another one (a second right-click) closes it, as in Windows. */
let current: PopupMenu | null = null;

const isSep = (it: PopupItem): it is { separator: true } => !!it.separator;
const isEnabled = (it: PopupItem) => !isSep(it) && (it.enabled ? it.enabled() : true);

/**
 * Win98 context menu at (x, y), drawn like the menu bar's menus (check mark, label, shortcut, submenu arrow; disabled
 * items greyed out). Closes on a click outside, Escape, a chosen item, or when the window loses focus. Arrow keys, Enter
 * and Right / Left (submenus) work while it is open. Clicks on the menu do not take the keyboard focus from the editor
 * or designer underneath, so the chosen command acts there. Kept inside the window.
 */
export function popupMenu(doc: Document, x: number, y: number, items: PopupItem[]): PopupMenu {
  current?.close();
  const win = doc.defaultView;
  const itemOf = new WeakMap<HTMLElement, PopupItem>();
  /** The menu (the popup or an open submenu) the keyboard navigates. */
  let level: HTMLElement;

  const itemEls = (menu: HTMLElement) =>
    [...menu.children].filter(c => c.classList.contains('menu98-item') && !c.classList.contains('sep')) as HTMLElement[];
  const enabledEls = (menu: HTMLElement) => itemEls(menu).filter(e => !e.classList.contains('disabled'));
  const closeSubs = (menu: HTMLElement, except?: HTMLElement) => {
    for (const c of itemEls(menu)) if (c !== except) c.querySelector(':scope > .menu98')?.remove();
  };

  function hot(menu: HTMLElement, el: HTMLElement | null) {
    for (const c of itemEls(menu)) c.classList.toggle('hot', c === el);
    level = menu;
    const it = el ? itemOf.get(el) : undefined;
    if (el && it && !isSep(it) && it.submenu && isEnabled(it)) { closeSubs(menu, el); openSub(el); } else closeSubs(menu);
  }

  function openSub(el: HTMLElement): HTMLElement {
    const open = el.querySelector<HTMLElement>(':scope > .menu98');
    if (open) return open;
    const it = itemOf.get(el) as MenuItem;
    const sub = build(it.submenu!, true);
    el.appendChild(sub);
    // no room on the right: open to the left of the menu instead
    const r = sub.getBoundingClientRect();
    if (win && r.right > win.innerWidth) { sub.style.left = 'auto'; sub.style.right = '100%'; sub.style.marginLeft = '0'; }
    return sub;
  }

  function build(list: PopupItem[], isSub: boolean): HTMLElement {
    const menu = h('div', { class: isSub ? 'menu98 sub' : 'menu98 popup98-menu' });
    for (const it of list) {
      if (isSep(it)) { menu.appendChild(h('div', { class: 'menu98-item sep' }, h('hr'))); continue; }
      const on = !!it.checked?.();
      const el = h('div', { class: `menu98-item${it.submenu ? ' has-sub' : ''}${isEnabled(it) ? '' : ' disabled'}${on ? ' checked' : ''}` },
        h('span', { class: 'menu98-check' }, on ? '✓' : ''),
        h('span', { class: 'menu98-label' }, ...mnemonicNodes(it.label)),
        h('span', { class: 'menu98-shortcut' }, it.shortcut ?? ''),
        h('span', { class: 'menu98-arrow' }, it.submenu ? '▶' : ''));
      itemOf.set(el, it);
      el.addEventListener('mouseover', e => { e.stopPropagation(); hot(menu, el); });
      el.addEventListener('click', e => {
        e.stopPropagation();
        if (!isEnabled(it)) return;
        if (it.submenu) { openSub(el); return; }
        close();
        it.action?.();
      });
      menu.appendChild(el);
    }
    return menu;
  }

  const menu = build(items, false);
  menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:100000`;
  level = menu;
  // the editor / designer keeps the focus, so Cut, Paste or Toggle Breakpoint act on it
  menu.addEventListener('mousedown', e => e.preventDefault());
  menu.addEventListener('contextmenu', e => e.preventDefault());

  const onOutside = (e: Event) => { if (!menu.contains(e.target as Node)) close(); };
  const onBlur = () => close();
  const onKey = (e: KeyboardEvent) => {
    const lvl = level;
    const els = enabledEls(lvl);
    const cur = itemEls(lvl).find(c => c.classList.contains('hot')) ?? null;
    const swallow = () => { e.preventDefault(); e.stopPropagation(); };
    switch (e.key) {
      case 'Escape':
        swallow();
        if (lvl !== menu) { const parent = lvl.parentElement as HTMLElement; lvl.remove(); level = parent.parentElement as HTMLElement; } else close();
        break;
      case 'ArrowDown': case 'ArrowUp': {
        swallow();
        if (!els.length) break;
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const i = cur && els.includes(cur) ? els.indexOf(cur) + dir : (dir === 1 ? 0 : els.length - 1);
        hot(lvl, els[(i + els.length) % els.length]);
        break;
      }
      case 'ArrowRight': {
        swallow();
        const it = cur ? itemOf.get(cur) : undefined;
        if (cur && it && !isSep(it) && it.submenu && isEnabled(it)) { const sub = openSub(cur); const first = enabledEls(sub)[0]; if (first) hot(sub, first); }
        break;
      }
      case 'ArrowLeft':
        swallow();
        if (lvl !== menu) { const parent = lvl.parentElement as HTMLElement; lvl.remove(); level = parent.parentElement as HTMLElement; }
        break;
      case 'Enter': case ' ':
        swallow();
        cur?.click();
        break;
      default:
        swallow();   // the menu owns the keyboard while it is open
    }
  };

  const handle: PopupMenu = { el: menu, close };
  function close() {
    menu.remove();
    doc.removeEventListener('mousedown', onOutside, true);
    doc.removeEventListener('keydown', onKey, true);
    win?.removeEventListener('blur', onBlur);
    win?.removeEventListener('resize', onBlur);
    if (current === handle) current = null;
  }

  doc.body.appendChild(menu);
  // keep it inside the window (a right-click near the right or bottom edge opens it to the left / above)
  if (win) {
    const r = menu.getBoundingClientRect();
    if (r.right > win.innerWidth) menu.style.left = `${Math.max(0, win.innerWidth - r.width)}px`;
    if (r.bottom > win.innerHeight) menu.style.top = `${Math.max(0, win.innerHeight - r.height)}px`;
  }
  doc.addEventListener('mousedown', onOutside, true);
  doc.addEventListener('keydown', onKey, true);
  win?.addEventListener('blur', onBlur);
  win?.addEventListener('resize', onBlur);
  current = handle;
  return handle;
}
