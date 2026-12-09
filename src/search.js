// Search: titles first (fuzzy, instant), then notes whose text contains every word, with a
// snippet. An empty query lists the most recently changed notes.
import { SuggestModal, TFile, Keymap } from 'obsidian';
import { h, fuzzy, highlighted } from './lib/dom.js';
import { stripMarkdown } from './lib/preview.js';
import { validateName } from './lib/constants.js';

const MAX_TITLES = 30;
const MAX_TEXT = 20;
const MAX_FILES = 4000;

function snippetAround(text, terms) {
  const lower = text.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0)));
  const start = Math.max(0, at - 40);
  const snippet = (start ? '…' : '') + text.slice(start, start + 140) + (start + 140 < text.length ? '…' : '');
  const low = snippet.toLowerCase();
  const indices = [];
  for (const t of terms) for (let i = low.indexOf(t); i >= 0; i = low.indexOf(t, i + t.length)) for (let k = 0; k < t.length; k++) indices.push(i + k);
  return highlighted(snippet, indices, 'suggestion-highlight');
}

export class SearchModal extends SuggestModal {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.store = plugin.store;
    this.texts = new Map();
    this.run = 0;
    this.setPlaceholder('Search notes…');
    this.setInstructions([
      { command: '↑↓', purpose: 'to move' },
      { command: '↵', purpose: 'to open' },
      { command: '⌘ ↵', purpose: 'to open in a new tab' },
    ]);
    this.emptyStateText = 'No notes match.';
  }

  where(note) {
    return note.container ? note.container.replaceAll('/', ' › ') : 'Inbox';
  }

  async text(note) {
    const hit = this.texts.get(note.path);
    if (hit && hit.mtime === note.mtime) return hit.text;
    const file = this.app.vault.getAbstractFileByPath(note.path);
    if (!(file instanceof TFile)) return '';
    const text = stripMarkdown(await this.app.vault.cachedRead(file));
    this.texts.set(note.path, { mtime: note.mtime, text });
    return text;
  }

  async getSuggestions(query) {
    const run = ++this.run;
    const q = query.trim();
    const notes = this.store.visibleNotes();
    if (!q) return [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, MAX_TITLES).map((note) => ({ kind: 'title', note, indices: [] }));
    const titles = [];
    for (const note of notes) {
      const m = fuzzy(q, note.title);
      if (m) titles.push({ kind: 'title', note, indices: m.indices, score: m.score });
    }
    titles.sort((a, b) => b.score - a.score || b.note.mtime - a.note.mtime);
    const out = titles.slice(0, MAX_TITLES);
    const seen = new Set(out.map((r) => r.note.path));
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (q.length >= 2) {
      const pool = [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, MAX_FILES);
      let found = 0;
      for (const note of pool) {
        if (found >= MAX_TEXT) break;
        if (seen.has(note.path)) continue;
        const text = await this.text(note);
        if (run !== this.run) return [];
        const lower = text.toLowerCase();
        if (terms.every((t) => lower.includes(t))) {
          out.push({ kind: 'text', note, text, terms });
          found++;
        }
      }
    }
    const exact = notes.some((n) => n.title.toLowerCase() === q.toLowerCase());
    if (!exact && !validateName(q)) out.push({ kind: 'create', title: q });
    return out;
  }

  renderSuggestion(item, el) {
    el.addClass('qp-result');
    if (item.kind === 'create') {
      el.append(h('div', { class: 'qp-result-title' }, `Create “${item.title}”`), h('div', { class: 'qp-result-sub' }, `New note in ${this.store.containerLabel(this.store.ui.container)}`));
      return;
    }
    el.append(
      h('div', { class: 'qp-result-title' }, item.kind === 'title' ? highlighted(item.note.title, item.indices, 'suggestion-highlight') : item.note.title),
      h('div', { class: 'qp-result-sub' }, item.kind === 'text' ? snippetAround(item.text, item.terms) : this.where(item.note)));
  }

  onChooseSuggestion(item, evt) {
    if (item.kind === 'create') return void this.plugin.actions.createNote(this.store.ui.container, item.title);
    this.plugin.actions.openNote(item.note.path, { newLeaf: Keymap.isModEvent(evt) });
  }
}
