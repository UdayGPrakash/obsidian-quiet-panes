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

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9zM10.4 10.4L14 14',
  pin: 'M5.5 2h5l-.7 4.2 2.2 2.3v1H4v-1l2.2-2.3zM8 9.5V14',
  star: 'M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z',
  plus: 'M8 3v10M3 8h10',
  chevron: 'M6 3.5L10.5 8 6 12.5',
  sidebar: 'M2.5 3.5h11v9h-11zM6 3.5v9',
  list: 'M2.5 3.5h11v9h-11zM9.5 3.5v9',
  outline: 'M3 4h10M5.5 8H13M5.5 12H13',
  settings: 'M2.5 4.5h7M12 4.5h1.5M2.5 11.5H4M6.5 11.5h7M10.75 3.25a1.25 1.25 0 1 0 0 2.5a1.25 1.25 0 0 0 0-2.5zM5.25 10.25a1.25 1.25 0 1 0 0 2.5a1.25 1.25 0 0 0 0-2.5z',
  back: 'M9.5 3.5L5 8l4.5 4.5',
  forward: 'M6.5 3.5L11 8l-4.5 4.5',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M6.8 7v3.5M9.2 7v3.5',
  inbox: 'M2.5 9l1.8-5.5h7.4L13.5 9v3.5h-11zM2.5 9h3l.8 1.5h3.4L10.5 9h3',
  stack: 'M8 2.5L2.5 5.5 8 8.5l5.5-3zM2.5 8.2L8 11.2l5.5-3M2.5 10.8L8 13.8l5.5-3',
  notebook: 'M4 2.5h8.5v11H4zM6.3 2.5v11M8.5 5.5h2',
  code: 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5',
  check: 'M3.5 8.5l3 3 6-7',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  move: 'M2.5 4.5h4l1.2 1.5h5.8v6.5h-11zM7 9.5h3.5M9 8l1.5 1.5L9 11',
  edit: 'M3 13l.6-2.8L10.8 3l2.2 2.2-7.2 7.2zM9.5 4.3l2.2 2.2',
  lock: 'M4 7.5h8v6H4zM5.8 7.5V5.2a2.2 2.2 0 0 1 4.4 0v2.3',
  vault: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 9.2h3',
  close: 'M4 4l8 8M12 4l-8 8',
  note: 'M4 2.5h5.5l3 3v8H4zM9.5 2.5v3h3',
  updown: 'M5 6.5L8 3.5l3 3M5 9.5l3 3 3-3',
  compose: 'M13 8.5v4a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4M6.5 9.5l.4-2.1 5.6-5.6 1.7 1.7-5.6 5.6z',
  heading: 'M3.5 3v10M10.5 3v10M3.5 8h7',
  task: 'M3 3h10v10H3zM5.5 8.2l1.8 1.8 3.2-4',
  bullets: 'M6 4.5h7.5M6 8h7.5M6 11.5h7.5M2.8 4.5h.01M2.8 8h.01M2.8 11.5h.01',
  bold: 'M4.5 3h4.2a2.5 2.5 0 0 1 0 5H4.5zM4.5 8h5a2.5 2.5 0 0 1 0 5h-5z',
  italic: 'M7 3h5M4 13h5M9.6 3L6.4 13',
  highlight: 'M3 13.5h4.5M9.8 2.8l3.4 3.4-5.7 5.2H5v-2.6z',
  link: 'M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8',
  table: 'M2.5 3.5h11v9h-11zM2.5 6.5h11M2.5 9.5h11M6.5 6.5v6',
  caret: 'M4.5 6.5L8 10l3.5-3.5',
  image: 'M2.5 3.5h11v9h-11zM2.5 10.8l3-3 2.4 2.4 2.1-2.1 3.5 3.5M10.6 6.2h.01',
  ...Object.fromEntries(NOTEBOOK_ICONS.map((i) => [`nb-${i.id}`, i.d])),
};
// The icon name for a notebook's chosen icon id ('' or an unknown id is the default).
export const notebookIconName = (id) => (id && ICONS[`nb-${id}`] ? `nb-${id}` : 'notebook');

export function icon(name, { filled = false, size = 16 } = {}) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon icon-${name}${filled ? ' is-filled' : ''}`);
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name] ?? '');
  svg.append(path);
  return svg;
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
