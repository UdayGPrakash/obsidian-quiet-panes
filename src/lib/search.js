// Ephemeral search of the existing note list; no index, background scan, or persistence.
import { fuzzy } from './dom.js';
import { validateName } from './constants.js';

const MAX_TITLES = 30;
const MAX_TEXT = 20;
const MAX_FILES = 4000;
const recent = (a, b) => b.mtime - a.mtime;

export class SearchSession {
  constructor(store, text, container) {
    this.store = store;
    this.text = text;
    this.container = container;
    this.active = null;
    this.closed = false;
  }

  cancel() {
    this.closed = true;
  }

  invalidate() {
    if (this.active) this.active.cancelled = true;
  }

  isCurrent(request) {
    return !this.closed && this.active === request && !request.cancelled;
  }

  async suggest(scope, query) {
    const request = { scope, query: query.trim(), result: null };
    this.active = request;
    request.result = this.search(request);
    // SuggestModal consumes promises; a superseded request must not return stale
    // matches or clear the newer suggestions when its pending read finishes.
    let current = request;
    let result = await current.result;
    while (!this.closed && this.active !== current) {
      current = this.active;
      result = await current.result;
    }
    return this.closed || current.cancelled ? { request: current, items: [], status: '' } : result;
  }

  async search(request) {
    const { scope, query: q } = request;
    const notes = scope === null ? this.store.visibleNotes() : this.store.notesIn(scope);
    const done = (items, status = []) => ({ request, items, status: status.join(' ') });
    if (!q) {
      const items = [...notes].sort(recent).slice(0, MAX_TITLES).map(note => ({ kind: 'title', note, indices: [], request }));
      return done(items, notes.length > MAX_TITLES ? ['Showing 30 most recent notes.'] : []);
    }
    const titles = [];
    for (const note of notes) {
      const m = fuzzy(q, note.title);
      if (m) titles.push({ kind: 'title', note, indices: m.indices, score: m.score, request });
    }
    titles.sort((a, b) => b.score - a.score || recent(a.note, b.note));
    const out = titles.slice(0, MAX_TITLES);
    const status = [];
    if (titles.length > MAX_TITLES) status.push('Showing 30 title matches.');
    const seen = new Set(out.map(r => r.note.path));
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (q.length >= 2) {
      // Title matching always uses the entire scope. Only body reads are bounded.
      const pool = [...notes].sort(recent).slice(0, MAX_FILES).filter(note => !seen.has(note.path));
      if (notes.length > MAX_FILES) status.push('Titles search all notes; text searches the newest 4,000 notes only.');
      let found = 0, unreadable = 0;
      for (const note of pool) {
        if (!this.isCurrent(request)) return done([]);
        if (found >= MAX_TEXT) {
          status.push('Showing 20 text matches; more may exist.');
          break;
        }
        let text;
        try {
          text = await this.text(note);
        } catch {
          unreadable++;
          continue;
        }
        if (!this.isCurrent(request)) return done([]);
        const lower = text.toLowerCase();
        if (terms.every(t => lower.includes(t))) {
          out.push({ kind: 'text', note, text, terms, request });
          found++;
        }
      }
      if (unreadable) status.push(`${unreadable} note${unreadable === 1 ? '' : 's'} could not be read.`);
    } else {
      status.push('Type at least 2 characters to search note text.');
    }
    if (this.store.containerExists(this.container) && !notes.some(n => n.title.toLowerCase() === q.toLowerCase()) && !validateName(q)) {
      out.push({ kind: 'create', title: q, container: this.container, request });
    }
    return done(out, status);
  }
}
