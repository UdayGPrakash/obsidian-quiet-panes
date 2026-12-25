// Tiny DOM helpers. Text is always set as text; nothing here parses HTML strings.
import { NOTEBOOK_ICONS } from './notebook-icons.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && k !== 'list' && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c);
  }
}

// Quiet Panes's icon names, each mapped to an icon in Obsidian's built-in (Lucide) set. Where
// Lucide has renamed an icon the older name follows, for older Obsidian versions.
export const ICONS = {
  search: ['search'],
  pin: ['pin'],
  star: ['star'],
  plus: ['plus'],
  chevron: ['chevron-right'],
  settings: ['sliders-horizontal'],
  back: ['chevron-left'],
  forward: ['chevron-right'],
  inbox: ['inbox'],
  // Keep the existing internal icon keys for compatibility; only the default glyphs change.
  stack: ['folder-tree', 'folder'],
  notebook: ['folder'],
  updown: ['chevrons-up-down'],
  compose: ['square-pen', 'pen-square', 'edit'],
  heading: ['heading'],
  task: ['square-check', 'check-square'],
  bullets: ['list'],
  bold: ['bold'],
  italic: ['italic'],
  highlight: ['highlighter'],
  link: ['link'],
  table: ['table'],
  caret: ['chevron-down'],
  image: ['image'],
  ...Object.fromEntries(NOTEBOOK_ICONS.map((i) => [`nb-${i.id}`, i.lucide])),
};
// The icon name for a folder's chosen icon id ('' or an unknown id is the default).
export const notebookIconName = (id) => (id && ICONS[`nb-${id}`] ? `nb-${id}` : 'notebook');

// Obsidian draws the icons. The plugin hands its drawing function in at start, which keeps
// this file free of Obsidian so the tests can load it.
let draw = null;
export function setIconRenderer(fn) {
  draw = fn;
}

export function icon(name, { filled = false, size = 16 } = {}) {
  const el = document.createElement('span');
  el.className = `icon icon-${name} icon-s${size}${filled ? ' is-filled' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  draw?.(el, ICONS[name] ?? []);
  return el;
}

export function iconButton(name, label, props = {}) {
  const { filled, shortcut, ...rest } = props;
  return h('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: shortcut ? `${label} (${shortcut})` : label, ...rest }, icon(name, { filled }));
}

// Arrow-key navigation over a list of rows with one tab stop.
export function roving(container, selector = '[data-row]') {
  container.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.altKey || e.metaKey) return;
    const rows = [...container.querySelectorAll(selector)].filter((r) => r.offsetParent !== null);
    const i = rows.indexOf(document.activeElement.closest(selector));
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
    rows[next].focus();
  });
  container.addEventListener('focusin', (e) => {
    const row = e.target.closest(selector);
    if (!row) return;
    for (const r of container.querySelectorAll(selector)) r.tabIndex = r === row ? 0 : -1;
  });
}

export function resetRoving(container, selector = '[data-row]') {
  const rows = [...container.querySelectorAll(selector)];
  const current = rows.find((r) => r.matches('.is-selected, .is-open')) ?? rows[0];
  for (const r of rows) r.tabIndex = r === current ? 0 : -1;
}

// Re-render a region without losing keyboard focus inside it.
export function keepFocus(container, render) {
  const active = container.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.dataset?.key;
  const scroll = [...container.querySelectorAll('[data-scroll]')].map((s) => [s.dataset.scroll, s.scrollTop]);
  render();
  for (const [name, top] of scroll) {
    const s = container.querySelector(`[data-scroll="${name}"]`);
    if (s) s.scrollTop = top;
  }
  if (key) container.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

const hm = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dm = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dmy = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// The date under a note in the list: a time for today, then "Yesterday", then "3 Nov".
export function listDate(ms, now = Date.now()) {
  const d = new Date(ms);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (ms >= today.getTime()) return hm.format(d);
  if (ms >= today.getTime() - 86_400_000) return 'Yesterday';
  return d.getFullYear() === today.getFullYear() ? dm.format(d) : dmy.format(d);
}

// Subsequence fuzzy match. Returns null or { score, indices } (higher is better).
export function fuzzy(query, text) {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return { score: 0, indices: [] };
  const at = t.indexOf(q);
  if (at >= 0) {
    const boundary = at === 0 || /[\s\-_/.(]/.test(t[at - 1]);
    return { score: 1000 - at * 2 - (t.length - q.length) + (boundary ? 200 : 0) + (at === 0 ? 300 : 0), indices: Array.from(q, (_, i) => at + i) };
  }
  const indices = [];
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    score += found === prev + 1 ? 12 : found === 0 || /[\s\-_/.(]/.test(t[found - 1]) ? 8 : 1;
    score -= Math.min(6, found - ti);
    indices.push(found);
    prev = found;
    ti = found + 1;
  }
  return { score: score - t.length * 0.1, indices };
}

export function highlighted(text, indices, cls = 'hl') {
  const set = new Set(indices);
  const out = [];
  let buf = '';
  let on = false;
  const flush = () => {
    if (!buf) return;
    out.push(on ? h('mark', { class: cls }, buf) : buf);
    buf = '';
  };
  for (let i = 0; i < text.length; i++) {
    if (set.has(i) !== on) {
      flush();
      on = set.has(i);
    }
    buf += text[i];
  }
  flush();
  return out;
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
export function formatShortcut(s) {
  return s
    .split('-')
    .map((k) => ({ Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃', Enter: '↩', Backspace: '⌫' })[k] ?? (k.length === 1 ? k.toUpperCase() : k))
    .join('');
}
// "Mod-Shift-p" style description of a keydown event.
export function eventShortcut(e) {
  if (['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) return null;
  let s = '';
  if (e.metaKey || e.ctrlKey) s += 'Mod-';
  if (e.altKey) s += 'Alt-';
  if (e.shiftKey) s += 'Shift-';
  const code = e.code;
  let key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (code === 'Slash') key = '/';
  else if (code === 'Backslash') key = '\\';
  else if (code === 'Comma') key = ',';
  else if (code === 'Period') key = '.';
  else if (code === 'BracketLeft') key = '[';
  else if (code === 'BracketRight') key = ']';
  return s + key;
}
