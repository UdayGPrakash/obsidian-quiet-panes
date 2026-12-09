// Quiet Panes for Obsidian: the three-pane Quiet Panes layout inside Obsidian. A navigator in
// the left sidebar (pinned notes, favourites, stacks and notebooks beside a note list with
// previews), its palettes, and its additions to the note view.
//
// Only Obsidian's public plugin API is used for anything the plugin depends on. The few
// conveniences that reach past it are optional calls that are skipped when missing.
import { Plugin, MarkdownView, Notice, setIcon, getIconIds } from 'obsidian';
import { setIconRenderer } from './lib/dom.js';
import { Store } from './store.js';
import { Actions } from './actions.js';
import { Chrome } from './chrome.js';
import { QuietPanesView, VIEW_TYPE } from './view.js';
import { SearchModal } from './search.js';
import { QuietPanesSettingTab, normaliseSettings } from './settings.js';
import { taskShortcut } from './commands.js';
import { LIGHT_THEMES, DARK_THEMES } from './lib/themes.js';

const SKIN_CLASSES = ['qp-skin', ...LIGHT_THEMES.map((t) => `qp-light-${t}`), ...DARK_THEMES.map((t) => `qp-dark-${t}`)];

export default class QuietPanesPlugin extends Plugin {
  async onload() {
    this.settings = normaliseSettings(await this.loadData());
    // Icons come from Obsidian's own set; of the names an icon may go by, the first one
    // this version of Obsidian knows is used.
    const known = new Set(getIconIds());
    setIconRenderer((el, names) => {
      const name = names.find((n) => known.has(`lucide-${n}`) || known.has(n)) ?? names[0];
      if (name) setIcon(el, name);
    });
    this.store = new Store(this);
    this.actions = new Actions(this);
    this.chrome = new Chrome(this);
    this.editorExtensions = [];
    this.syncEditorExtensions();

    this.registerView(VIEW_TYPE, (leaf) => new QuietPanesView(leaf, this));
    this.registerEditorExtension(this.editorExtensions);
    this.addSettingTab(new QuietPanesSettingTab(this.app, this));
    this.syncRibbon();
    this.addCommands();
    this.applySkin();
    // A note moved to its own window is a new document, which needs the palette too.
    this.registerEvent(this.app.workspace.on('window-open', (_, win) => this.applySkin(win.document)));

    this.app.workspace.onLayoutReady(() => {
      this.store.start();
      this.chrome.start();
      if (!this.settings.firstRunDone) this.firstRun();
      else if (this.settings.openOnStart) this.activateView({ focus: false });
      // Obsidian may restore a remembered pane just after this; tidy up once it has.
      this.registerInterval(window.setTimeout(() => {
        for (const extra of this.app.workspace.getLeavesOfType(VIEW_TYPE).slice(1)) extra.detach();
      }, 1500));
    });
  }

  onunload() {
    this.chrome.stop();
    this.store.stop();
    setIconRenderer(null);
    for (const doc of this.documents()) doc.body.classList.remove(...SKIN_CLASSES);
  }

  // ---- settings -----------------------------------------------------------------------

  async saveSettings() {
    await this.saveData(this.settings);
    this.applySettings();
  }
  // Another device (or the user) changed data.json underneath us.
  async onExternalSettingsChange() {
    this.settings = normaliseSettings(await this.loadData());
    this.applySettings();
  }
  applySettings() {
    this.applySkin();
    this.syncRibbon();
    this.syncEditorExtensions();
    this.app.workspace.updateOptions();
    if (this.store.ready) {
      this.store.rebuild();
      this.store.notify('tree', 'selection');
    }
    this.chrome.schedule();
  }
  syncRibbon() {
    if (this.settings.ribbonIcon && !this.ribbonEl) this.ribbonEl = this.addRibbonIcon('book-open', 'Open Quiet Panes', () => this.activateView());
    else if (!this.settings.ribbonIcon && this.ribbonEl) {
      this.ribbonEl.remove();
      this.ribbonEl = null;
    }
  }
  syncEditorExtensions() {
    this.editorExtensions.length = 0;
    if (this.settings.taskShortcut) this.editorExtensions.push(taskShortcut);
  }
  // The palette is a set of classes on <body>; the stylesheet does the rest, following
  // Obsidian's own light and dark mode.
  applySkin(only) {
    const { skin, lightTheme, darkTheme } = this.settings;
    for (const doc of only ? [only] : this.documents()) {
      doc.body.classList.remove(...SKIN_CLASSES);
      if (skin) doc.body.classList.add('qp-skin', `qp-light-${lightTheme}`, `qp-dark-${darkTheme}`);
    }
  }
  // The main window's document and that of every pop-out window.
  documents() {
    const docs = new Set([document]);
    this.app.workspace.iterateAllLeaves((leaf) => {
      const doc = leaf.view?.containerEl?.ownerDocument;
      if (doc?.body) docs.add(doc);
    });
    return docs;
  }
  openSettings() {
    const setting = this.app.setting;
    if (setting?.open && setting?.openTabById) {
      setting.open();
      setting.openTabById(this.manifest.id);
    } else {
      new Notice('Open Settings, then Community plugins → Quiet Panes.');
    }
  }

  // ---- the navigator ------------------------------------------------------------------

  async activateView({ focus = true } = {}) {
    const { workspace } = this.app;
    // One navigator is enough. Obsidian restores a pane it remembers from last time, which
    // can leave a second one beside a pane opened here.
    for (const extra of workspace.getLeavesOfType(VIEW_TYPE).slice(1)) extra.detach();
    const leaf = await workspace.ensureSideLeaf(VIEW_TYPE, 'left', { active: focus, reveal: true });
    if (focus && leaf) workspace.revealLeaf(leaf);
    return leaf;
  }
  // First time on this vault: show the navigator and give the sidebar room for two panes.
  async firstRun() {
    this.settings.firstRunDone = true;
    this.settings.showWelcome = true;
    await this.saveData(this.settings);
    await this.activateView({ focus: false });
    try {
      const split = this.app.workspace.leftSplit;
      if (split && !split.collapsed && typeof split.setSize === 'function' && (split.size ?? 0) < 520) split.setSize(560);
    } catch {
      // Not a public API: the sidebar keeps the width it has.
    }
  }
  openSearch() {
    new SearchModal(this).open();
  }

  // ---- commands -----------------------------------------------------------------------

  addCommands() {
    const activeNote = () => this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? this.app.workspace.getActiveFile();
    const onNote = (run) => (checking) => {
      const file = activeNote();
      if (!file || file.extension !== 'md') return false;
      if (!checking) run(file);
      return true;
    };
    this.addCommand({ id: 'open-navigator', name: 'Show navigator', callback: () => this.activateView() });
    this.addCommand({ id: 'search', name: 'Search notes', callback: () => this.openSearch() });
    this.addCommand({ id: 'new-note', name: 'New note in the current notebook', callback: () => this.actions.createNote() });
    this.addCommand({ id: 'toggle-pin', name: 'Pin or unpin this note', checkCallback: onNote((f) => this.actions.toggleFlag(f.path, 'pinned')) });
    this.addCommand({ id: 'toggle-favourite', name: 'Add this note to or remove it from Favourites', checkCallback: onNote((f) => this.actions.toggleFlag(f.path, 'favorite')) });
    this.addCommand({ id: 'move-note', name: 'Move this note to another notebook', checkCallback: onNote((f) => this.actions.moveNoteDialog(f.path)) });
    this.addCommand({
      id: 'reveal-note', name: 'Show this note’s notebook in the navigator', checkCallback: onNote((f) => {
        const meta = this.store.byPath.get(f.path);
        if (!meta || meta.hidden) return;
        this.store.reveal(meta);
        this.store.selectContainer(meta.container);
        this.activateView();
      }),
    });
    this.addCommand({ id: 'open-today', name: 'Open today’s daily note', callback: () => this.actions.openToday('day') });
    const daily = (step) => (checking) => {
      const info = this.store.open ? this.store.dailyInfo(this.store.open) : null;
      if (!info || !(step < 0 ? info.prev : info.next)) return false;
      if (!checking) this.actions.goDaily(step);
      return true;
    };
    this.addCommand({ id: 'daily-previous', name: 'Go to the previous daily note', checkCallback: daily(-1) });
    this.addCommand({ id: 'daily-next', name: 'Go to the next daily note', checkCallback: daily(1) });
  }
}
