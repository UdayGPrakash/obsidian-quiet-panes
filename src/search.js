// Search: titles first (fuzzy, instant), then notes whose text contains every word, with a
// snippet. An empty query lists the most recently changed notes.
import { SuggestModal, TFile, Keymap, Scope } from 'obsidian';
import { h, highlighted } from './lib/dom.js';
import { stripMarkdown } from './lib/preview.js';
import { SearchSession } from './lib/search.js';
import { containsFolder } from './lib/model.js';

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
  constructor(plugin, scope = null) {
    super(plugin.app);
    this.plugin = plugin;
    this.store = plugin.store;
    this.texts = new Map();
    this.localScope = scope;
    this.searchScope = scope;
    this.session = new SearchSession(this.store, note => this.text(note), scope ?? this.store.ui.container);

    this.setInstructions([
      { command: '↑↓', purpose: 'to move' },
      { command: '↵', purpose: 'to open' },
      { command: '⌘ ↵', purpose: 'to open in a new tab' },
    ]);
    this.emptyStateText = 'No notes match.';
    this.scopeLabel = h('span');
    const status = this.statusEl = h('div', { class: 'qp-search-status', role: 'status', 'aria-live': 'polite' });
    const toggle = this.scopeButton = scope === null ? null : h('button', {
      type: 'button', onClick: () => this.switchScope(),
    });
    const controls = h('div', { class: 'qp-search-controls' },
      h('div', { class: 'qp-search-scope' }, this.scopeLabel, toggle), status);
    this.inputEl.parentElement.after(controls);
    // SuggestModal's native Scope consumes Enter before DOM key handlers.
    // Only while the switch button has focus, give it a child Scope; all
    // other keys (including Escape) continue through the native parent.
    if (toggle) {
      this.buttonScope = new Scope(this.scope);
      const activate = () => { this.switchScope(); return false; };
      this.buttonScope.register([], 'Enter', activate);
      this.buttonScope.register([], ' ', activate);
      toggle.addEventListener('focus', () => {
        this.app.keymap.pushScope(this.buttonScope);
        this.buttonScopeActive = true;
      });
      toggle.addEventListener('blur', () => this.popButtonScope());
    }
    this.updateScopeLabel();
  }

  where(note) {
    return note.container ? note.container.replaceAll('/', ' › ') : 'Inbox';
  }

  async text(note) {
    const mtime = note.mtime;
    const hit = this.texts.get(note.path);
    if (hit && hit.mtime === mtime) return hit.text;
    const file = this.app.vault.getAbstractFileByPath(note.path);
    if (!(file instanceof TFile)) throw new Error('Note is no longer readable');
    const text = stripMarkdown(await this.app.vault.cachedRead(file));
    this.texts.set(note.path, { mtime, text });
    return text;
  }

  label(scope) {
    return scope ? scope.replaceAll('/', ' › ') : 'Inbox';
  }

  updateScopeLabel() {
    this.scopeLabel.textContent = this.searchScope === null ? 'All visible notes' : `In ${this.label(this.searchScope)}`;
    if (this.scopeButton) this.scopeButton.textContent = this.searchScope === null ? `Search ${this.label(this.localScope)}` : 'Search all visible notes';
    const inputLabel = this.searchScope === null ? 'Search all visible notes' : `Search in ${this.label(this.searchScope)}`;
    this.inputEl.setAttribute('aria-label', inputLabel);
    this.setPlaceholder(`${inputLabel}…`);
  }

  switchScope() {
    this.session.invalidate();
    this.searchScope = this.searchScope === null ? this.localScope : null;
    this.resultContainerEl?.replaceChildren();
    this.updateScopeLabel();
    this.statusEl.textContent = 'Searching…';
    // Let the native SuggestModal refresh its selection and preserve arrow/Enter
    // behavior, using the same input event it already listens to.
    this.inputEl.focus();
    this.inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async getSuggestions(query) {
    if (query.trim().length >= 2) this.statusEl.textContent = 'Searching…';
    const result = await this.session.suggest(this.searchScope, query);
    if (!this.session.isCurrent(result.request) || result.request.scope !== this.searchScope || result.request.query !== this.inputEl.value.trim()) return [];
    this.statusEl.textContent = result.status;
    return result.items;
  }

  popButtonScope() {
    if (this.buttonScopeActive) {
      this.app.keymap.popScope(this.buttonScope);
      this.buttonScopeActive = false;
    }
  }

  onClose() {
    this.session.cancel();
    this.popButtonScope();
    super.onClose();
  }

  renderSuggestion(item, el) {
    el.addClass('qp-result');
    if (item.kind === 'create') {
      el.append(h('div', { class: 'qp-result-title' }, `Create “${item.title}”`), h('div', { class: 'qp-result-sub' }, `New note in ${this.label(item.container)}`));
      return;
    }
    el.append(
      h('div', { class: 'qp-result-title' }, item.kind === 'title' ? highlighted(item.note.title, item.indices, 'suggestion-highlight') : item.note.title),
      h('div', { class: 'qp-result-sub' }, item.kind === 'text' ? snippetAround(item.text, item.terms) : this.where(item.note)));
  }

  onChooseSuggestion(item, evt) {
    // Native controls may briefly retain an old row while an async search runs.
    if (item.request !== this.session.active || item.request.cancelled || item.request.scope !== this.searchScope || item.request.query !== this.inputEl.value.trim()) return;
    if (item.kind === 'create') {
      if (this.store.containerExists(item.container)) void this.plugin.actions.createNote(item.container, item.title);
      return;
    }
    const note = this.store.byPath.get(item.note.path);
    if (!note || note.hidden || (this.searchScope !== null && !containsFolder(this.searchScope, note.container))) return;
    this.plugin.actions.openNote(item.note.path, { newLeaf: Keymap.isModEvent(evt) });
  }
}
