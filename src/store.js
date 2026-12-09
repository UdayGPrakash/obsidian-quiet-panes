// The plugin's picture of the vault: notes with their flags, the stack and notebook tree,
// and the small amount of interface state that is kept per device. Everything is read
// through Obsidian's Vault and MetadataCache; nothing here touches the file system itself.
import { TFile, TFolder, normalizePath } from 'obsidian';
import { buildTree, containerOf, makeHiddenTest } from './lib/model.js';
import { stripMarkdown, previewText } from './lib/preview.js';
import { PERIODS, periodicConfig, dailyPath, dateOfDaily, startOfPeriod } from './lib/daily.js';
import { basename, dirname } from './lib/links.js';

const UI_KEY = 'quiet-panes-ui';
const DEFAULT_UI = { container: '', expandedStacks: [], collapsedSections: [], sideWidth: 220, pane: 'side' };
const PREVIEW_LENGTH = 220;
const PREVIEW_SOURCE = 6000;
const isTrue = (v) => v === true || v === 'true' || v === 'True' || v === 'TRUE';

export class Store {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.notes = [];
    this.byPath = new Map();
    this.tree = { inbox: 0, stacks: [] };
    this.open = null;
    this.ready = false;
    this.periodic = periodicConfig({});
    this.ui = { ...DEFAULT_UI };
    this.previews = new Map();
    this.subs = new Set();
    this.timer = null;
    this.previewQueue = new Set();
    this.previewBusy = false;
  }

  subscribe(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
  notify(...topics) {
    const set = new Set(topics);
    for (const fn of [...this.subs]) fn(set);
  }

  // ---- interface state (this device only, outside the synced settings) ----------------

  loadUi() {
    let saved = null;
    try {
      saved = this.app.loadLocalStorage(UI_KEY);
      if (typeof saved === 'string') saved = JSON.parse(saved);
    } catch {
      saved = null;
    }
    this.ui = { ...DEFAULT_UI, ...(saved && typeof saved === 'object' ? saved : {}) };
    if (!Array.isArray(this.ui.expandedStacks)) this.ui.expandedStacks = [];
    if (!Array.isArray(this.ui.collapsedSections)) this.ui.collapsedSections = [];
  }
  saveUi(patch) {
    Object.assign(this.ui, patch);
    try {
      this.app.saveLocalStorage(UI_KEY, JSON.stringify(this.ui));
    } catch {
      // Private windows and full disks: the state simply does not persist.
    }
  }

  // ---- reading the vault --------------------------------------------------------------

  start() {
    const { plugin, app } = this;
    this.loadUi();
    this.open = app.workspace.getActiveFile()?.path ?? null;
    this.rebuild();
    this.loadPeriodic();
    const later = () => this.schedule();
    plugin.registerEvent(app.vault.on('create', later));
    plugin.registerEvent(app.vault.on('delete', (file) => {
      this.deleted(file.path);
      later();
    }));
    plugin.registerEvent(app.vault.on('modify', later));
    plugin.registerEvent(app.vault.on('rename', (file, oldPath) => {
      this.renamed(file, oldPath);
      later();
    }));
    plugin.registerEvent(app.metadataCache.on('changed', later));
    plugin.registerEvent(app.metadataCache.on('resolved', later));
    plugin.registerEvent(app.workspace.on('file-open', (file) => this.opened(file)));
    plugin.registerEvent(app.workspace.on('active-leaf-change', () => this.opened(app.workspace.getActiveFile())));
    this.ready = true;
    this.notify('tree', 'open');
  }

  schedule() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.rebuild();
      this.notify('tree');
    }, 80);
  }

  stop() {
    window.clearTimeout(this.timer);
    this.subs.clear();
  }

  hiddenTest() {
    // The attachments folder is an Obsidian setting with no public reader; when the internal
    // one is missing, only the folders listed in the plugin's own settings are hidden.
    let attachmentsFolder = '';
    try {
      attachmentsFolder = this.app.vault.getConfig?.('attachmentFolderPath') ?? '';
    } catch {
      attachmentsFolder = '';
    }
    if (typeof attachmentsFolder !== 'string' || attachmentsFolder === '/') attachmentsFolder = '';
    return makeHiddenTest({ attachmentsFolder, hiddenFolders: this.plugin.settings.hiddenFolders });
  }

  rebuild() {
    const { vault, metadataCache } = this.app;
    const isHidden = this.hiddenTest();
    const notes = [];
    for (const file of vault.getMarkdownFiles()) {
      const fm = metadataCache.getFileCache(file)?.frontmatter;
      const { container, from } = containerOf(file.path);
      notes.push({
        path: file.path,
        title: file.basename,
        mtime: file.stat.mtime,
        container,
        from,
        hidden: isHidden(dirname(file.path)),
        pinned: isTrue(fm?.pinned),
        favorite: isTrue(fm?.favorite),
      });
    }
    const dirs = [];
    for (const f of vault.getAllLoadedFiles()) {
      if (f instanceof TFolder && f.path && f.path !== '/' && !isHidden(f.path)) dirs.push(f.path);
    }
    const tree = buildTree(notes.filter((n) => !n.hidden).map((n) => n.path), dirs);
    const icons = this.plugin.settings.notebookIcons;
    for (const s of tree.stacks) for (const n of s.notebooks) n.icon = icons[n.path] ?? '';
    this.notes = notes;
    this.byPath = new Map(notes.map((n) => [n.path, n]));
    this.tree = tree;
    if (!this.containerExists(this.ui.container)) this.ui.container = this.byPath.get(this.open)?.container ?? '';
    this.dailyCache = null;
  }

  visibleNotes() {
    return this.notes.filter((n) => !n.hidden);
  }
  // A stack lists its own notes and those of every notebook inside it; a notebook or the
  // Inbox lists only its own.
  notesIn(container) {
    const inside = container && !container.includes('/') ? container + '/' : null;
    const list = this.visibleNotes().filter((n) => n.container === container || (inside && n.container.startsWith(inside)));
    const first = this.plugin.settings.pinnedFirst;
    // Pinned notes are the ones that need attention, so they lead their notebook's list.
    return list.sort((a, b) => (first ? Number(b.pinned) - Number(a.pinned) : 0) || b.mtime - a.mtime);
  }
  pinnedNotes() {
    const order = this.plugin.settings.pinnedOrder;
    const rank = (n) => (order.indexOf(n.path) + 1 || 1e6);
    return this.visibleNotes().filter((n) => n.pinned).sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  }
  favouriteNotes() {
    return this.visibleNotes().filter((n) => n.favorite).sort((a, b) => a.title.localeCompare(b.title));
  }
  containerLabel(c) {
    return c ? basename(c) : 'Inbox';
  }
  containerExists(c) {
    return c === '' || this.tree.stacks.some((s) => s.path === c || s.notebooks.some((n) => n.path === c));
  }
  notebookAt(c) {
    return this.tree.stacks.flatMap((s) => s.notebooks).find((n) => n.path === c);
  }
  // Icon name in the Quiet Panes icon set for the Inbox, a stack, or a notebook.
  containerIcon(c) {
    if (c === '') return 'inbox';
    if (!c.includes('/')) return 'stack';
    const id = this.notebookAt(c)?.icon;
    return id ? `nb-${id}` : 'notebook';
  }
  moveTargets(current) {
    const out = [{ value: '', label: 'Inbox', icon: 'inbox', current: current === '' }];
    for (const s of this.tree.stacks) {
      out.push({ value: s.path, label: s.name, icon: 'stack', current: current === s.path });
      for (const n of s.notebooks) out.push({ value: n.path, label: `${s.name} › ${n.name}`, icon: this.containerIcon(n.path), current: current === n.path });
    }
    return out;
  }

  // ---- previews -----------------------------------------------------------------------

  // The cached preview for a note, or undefined while it is being read.
  preview(note) {
    const hit = this.previews.get(note.path);
    if (hit && hit.mtime === note.mtime) return hit.text;
    this.previewQueue.add(note.path);
    this.drainPreviews();
    return hit?.text;
  }
  async drainPreviews() {
    if (this.previewBusy) return;
    this.previewBusy = true;
    let changed = false;
    try {
      while (this.previewQueue.size) {
        const batch = [...this.previewQueue].slice(0, 24);
        for (const p of batch) this.previewQueue.delete(p);
        await Promise.all(batch.map(async (path) => {
          const file = this.app.vault.getAbstractFileByPath(path);
          if (!(file instanceof TFile)) return;
          try {
            // Only the start of a note can end up in its preview; a long note is not parsed whole.
            const text = previewText((await this.app.vault.cachedRead(file)).slice(0, PREVIEW_SOURCE), file.basename, PREVIEW_LENGTH);
            this.previews.set(path, { mtime: file.stat.mtime, text });
            changed = true;
          } catch {
            this.previews.set(path, { mtime: file.stat.mtime, text: '' });
          }
        }));
      }
    } finally {
      this.previewBusy = false;
    }
    if (changed) this.notify('previews');
  }

  // ---- selection ----------------------------------------------------------------------

  selectContainer(container) {
    this.saveUi({ container, pane: 'list' });
    this.notify('selection');
  }
  showPane(pane) {
    this.saveUi({ pane });
    this.notify('selection');
  }
  toggleSection(name) {
    const now = this.ui.collapsedSections;
    this.saveUi({ collapsedSections: now.includes(name) ? now.filter((s) => s !== name) : [...now, name] });
    this.notify('selection');
  }
  toggleStack(path, open) {
    const set = new Set(this.ui.expandedStacks);
    if (open ?? !set.has(path)) set.add(path);
    else set.delete(path);
    this.saveUi({ expandedStacks: [...set] });
    this.notify('selection');
  }

  // Called when Obsidian shows a file. With "follow the open note" on, the navigator moves
  // to the note's notebook, unless the note was picked from the list that is showing.
  opened(file) {
    const path = file instanceof TFile ? file.path : null;
    if (path === this.open) return;
    this.open = path;
    const meta = path ? this.byPath.get(path) : null;
    const stay = this.keepContainerFor === path;
    this.keepContainerFor = null;
    if (meta && !meta.hidden && !stay && this.plugin.settings.followOpen) this.reveal(meta);
    this.notify('open', 'selection');
  }
  reveal(meta) {
    const patch = { container: meta.container };
    const stack = meta.container.split('/')[0];
    if (meta.container.includes('/') && !this.ui.expandedStacks.includes(stack)) patch.expandedStacks = [...this.ui.expandedStacks, stack];
    this.saveUi(patch);
  }

  // Keep stored paths pointing at the same things after a rename or move in Obsidian.
  // Forget what was remembered about a deleted note or folder, so a later one with the
  // same name does not inherit its icon or its place among the pinned notes.
  deleted(path) {
    const gone = (p) => p === path || p.startsWith(path + '/');
    const s = this.plugin.settings;
    const order = s.pinnedOrder.filter((p) => !gone(p));
    const icons = Object.entries(s.notebookIcons).filter(([k]) => !gone(k));
    if (order.length !== s.pinnedOrder.length || icons.length !== Object.keys(s.notebookIcons).length) {
      s.pinnedOrder = order;
      s.notebookIcons = Object.fromEntries(icons);
      this.plugin.saveSettings();
    }
    for (const key of [...this.previews.keys()]) if (gone(key)) this.previews.delete(key);
    if (gone(this.ui.container)) this.saveUi({ container: '' });
  }
  renamed(file, oldPath) {
    const swap = (p) => (p === oldPath ? file.path : p.startsWith(oldPath + '/') ? file.path + p.slice(oldPath.length) : p);
    const s = this.plugin.settings;
    const order = s.pinnedOrder.map(swap);
    const icons = Object.fromEntries(Object.entries(s.notebookIcons).map(([k, v]) => [swap(k), v]));
    if (order.join('\n') !== s.pinnedOrder.join('\n') || Object.keys(icons).join('\n') !== Object.keys(s.notebookIcons).join('\n')) {
      s.pinnedOrder = order;
      s.notebookIcons = icons;
      this.plugin.saveSettings();
    }
    this.saveUi({ container: swap(this.ui.container), expandedStacks: this.ui.expandedStacks.map(swap) });
    if (this.open) this.open = swap(this.open);
    const hit = this.previews.get(oldPath);
    if (hit) {
      this.previews.delete(oldPath);
      this.previews.set(file.path, hit);
    }
  }

  // ---- daily and periodic notes -------------------------------------------------------

  // Obsidian keeps these in its configuration folder; there is no API for them, so the
  // three small JSON files are read through the vault adapter. Missing files mean defaults.
  async loadPeriodic() {
    const { vault } = this.app;
    const json = async (...parts) => {
      try {
        return JSON.parse(await vault.adapter.read(normalizePath([vault.configDir, ...parts].join('/'))));
      } catch {
        return null;
      }
    };
    const [daily, periodic, plugins] = await Promise.all([json('daily-notes.json'), json('plugins', 'periodic-notes', 'data.json'), json('community-plugins.json')]);
    this.periodic = periodicConfig({ daily, periodic, plugins });
    this.dailyCache = null;
    this.notify('tree');
    return this.periodic;
  }
  currentPeriods() {
    const now = new Date();
    return Object.keys(PERIODS).filter((p) => this.periodic[p]).map((period) => ({
      period, label: PERIODS[period].label, noun: PERIODS[period].noun, path: dailyPath(this.periodic[period], startOfPeriod(period, now)),
    }));
  }
  todayPath() {
    return dailyPath(this.periodic.day, new Date());
  }
  dailyNotes() {
    if (!this.dailyCache) {
      this.dailyCache = this.visibleNotes().map((n) => ({ path: n.path, date: dateOfDaily(this.periodic.day, n.path) })).filter((x) => x.date).sort((a, b) => a.date - b.date);
    }
    return this.dailyCache;
  }
  // For a daily note: the existing daily notes before and after it. null for any other note.
  dailyInfo(path) {
    const date = dateOfDaily(this.periodic.day, path);
    if (!date) return null;
    const list = this.dailyNotes();
    return {
      date,
      isToday: path === this.todayPath(),
      prev: list.findLast((x) => x.date < date)?.path ?? null,
      next: list.find((x) => x.date > date)?.path ?? null,
    };
  }
}
