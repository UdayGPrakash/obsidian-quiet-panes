// The Quiet Panes navigator: a sidebar (pinned notes, favourites, stacks and notebooks) next
// to a note list with previews. It lives in Obsidian's left sidebar. Wide, it shows both
// panes; narrow (or on a phone), one pane at a time.
import { ItemView, Keymap, Menu, Platform } from 'obsidian';
import { h, icon, roving, resetRoving, keepFocus, listDate } from './lib/dom.js';
import { iconButton } from './buttons.js';
import { showMenu } from './dialogs.js';

export const VIEW_TYPE = 'quiet-panes-navigator';
const NOTE_MIME = 'application/x-quiet-panes-note';
const SINGLE_BELOW = 440;
// With density on Automatic, two panes narrower than this, or a short window, go compact.
const COMPACT_BELOW = 560;
const COMPACT_HEIGHT = 520;
const PAGE = 300;
const PERIOD_ICONS = { day: 'nb-sun', week: 'nb-calendar', month: 'nb-calendar', quarter: 'nb-chart', year: 'nb-target' };
const GUIDE = 'https://github.com/UdayGPrakash/obsidian-quiet-panes/blob/main/docs/workflow.md';

export class QuietPanesView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.store = plugin.store;
    this.actions = plugin.actions;
    this.navigation = false;
    this.dragging = null;
    this.limit = PAGE;
    this.single = false;
    this.compact = false;
    this.stale = false;
    this.rows = new Map();
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return 'Quiet Panes';
  }
  getIcon() {
    return 'book-open';
  }

  async onOpen() {
    const root = this.contentEl;
    root.empty();
    root.addClass('quiet-panes', 'qp-nav');
    this.sideEl = h('nav', { class: 'sidebar' });
    this.resizerEl = h('div', { class: 'qp-resizer', role: 'separator', 'aria-orientation': 'vertical', tabIndex: 0 });
    this.listEl = h('section', { class: 'note-list' });
    root.append(this.sideEl, this.resizerEl, this.listEl);
    roving(this.sideEl, '[data-row]');
    roving(this.listEl, '[data-row]');
    this.setSideWidth(this.store.ui.sideWidth);
    this.bindResizer();
    this.unsubscribe = this.store.subscribe((topics) => {
      if (topics.has('selection')) this.limit = PAGE;
      // Nothing is drawn while the navigator is out of sight (sidebar collapsed, or another
      // tab in front); it catches up when it is shown again.
      if (this.contentEl.offsetParent === null) {
        this.stale = true;
        return;
      }
      // A settings change can alter the density; measure() renders when it does.
      if (this.measure()) return;
      // New previews only touch the list.
      if (topics.size === 1 && topics.has('previews')) this.renderList();
      else this.render();
    });
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(root);
    this.registerInterval(window.setInterval(() => !root.contains(document.activeElement) && this.renderList(), 60_000));
    this.measure();
    this.render();
  }
  async onClose() {
    this.unsubscribe?.();
    this.observer?.disconnect();
  }

  measure() {
    const { clientWidth: w, clientHeight: h } = this.contentEl;
    const single = w > 0 && w < SINGLE_BELOW;
    const density = this.plugin.settings.density;
    const tight = w > 0 && !Platform.isMobile && ((!single && w < COMPACT_BELOW) || h < COMPACT_HEIGHT);
    const compact = density === 'compact' || (density === 'auto' && tight);
    if (single === this.single && compact === this.compact && !(this.stale && w > 0)) return false;
    this.stale = false;
    this.single = single;
    this.compact = compact;
    this.render();
    return true;
  }
  setSideWidth(px) {
    const w = Math.max(150, Math.min(360, Math.round(px) || 220));
    this.contentEl.setCssProps({ '--qp-side-w': `${w}px` });
    return w;
  }
  bindResizer() {
    const el = this.resizerEl;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
      const left = this.contentEl.getBoundingClientRect().left;
      let w = this.store.ui.sideWidth;
      const move = (ev) => (w = this.setSideWidth(ev.clientX - left));
      const up = () => {
        el.classList.remove('is-dragging');
        el.removeEventListener('pointermove', move);
        this.store.saveUi({ sideWidth: w });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up, { once: true });
      el.addEventListener('pointercancel', up, { once: true });
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      this.store.saveUi({ sideWidth: this.setSideWidth(this.store.ui.sideWidth + (e.key === 'ArrowLeft' ? -16 : 16)) });
    });
  }

  render() {
    const pane = this.store.ui.pane === 'list' ? 'list' : 'side';
    this.contentEl.classList.toggle('is-single', this.single);
    this.contentEl.classList.toggle('is-compact', this.compact);
    this.contentEl.classList.toggle('show-list', this.single && pane === 'list');
    this.contentEl.classList.toggle('show-side', this.single && pane !== 'list');
    this.renderSide();
    this.renderList();
  }

  // ---- menus --------------------------------------------------------------------------

  noteMenu(at, note) {
    const a = this.actions;
    showMenu(at, [
      { label: 'Open', icon: 'file-text', onSelect: () => a.openNote(note.path, { keepContainer: true }) },
      { label: 'Open in new tab', icon: 'file-plus', onSelect: () => a.openNote(note.path, { keepContainer: true, newLeaf: 'tab' }) },
      'separator',
      { label: note.pinned ? 'Unpin' : 'Pin', icon: 'pin', onSelect: () => a.toggleFlag(note.path, 'pinned') },
      { label: note.favorite ? 'Remove from Favourites' : 'Add to Favourites', icon: 'star', onSelect: () => a.toggleFlag(note.path, 'favorite') },
      'separator',
      { label: 'Rename…', icon: 'pencil', onSelect: () => a.renameNoteDialog(note.path) },
      { label: 'Move to…', icon: 'folder-input', onSelect: () => a.moveNoteDialog(note.path) },
      'separator',
      { label: 'Delete…', icon: 'trash-2', danger: true, onSelect: () => a.trashNote(note.path) },
      'separator',
      // Obsidian's and other plugins' file actions (bookmark, merge, reveal, …) would triple
      // the length of this menu, so they sit one step away.
      { label: 'More actions…', icon: 'more-horizontal', onSelect: () => this.fileMenu(at, note.path) },
    ]);
  }
  fileMenu(at, path) {
    const file = this.actions.file(path);
    if (!file) return;
    const menu = new Menu();
    this.app.workspace.trigger('file-menu', menu, file, 'quiet-panes-navigator', this.leaf);
    // Not instanceof: an event from a pop-out window belongs to that window's MouseEvent.
    if (typeof at.clientX === 'number') menu.showAtPosition({ x: at.clientX, y: at.clientY });
    else {
      const r = at.getBoundingClientRect();
      menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
    }
  }
  folderMenu(at, path, isStack) {
    const a = this.actions;
    showMenu(at, [
      { label: 'New note here', icon: 'plus', onSelect: () => (this.store.selectContainer(path), a.createNote(path)) },
      { label: isStack ? 'New notebook…' : 'New subfolder…', icon: 'book-plus', onSelect: () => a.createFolder(path) },
      'separator',
      isStack ? null : { label: 'Change icon…', icon: 'image', onSelect: () => a.chooseNotebookIcon(path) },
      { label: 'Rename…', icon: 'pencil', onSelect: () => a.renameFolder(path) },
      { label: 'Delete…', icon: 'trash-2', danger: true, onSelect: () => a.trashFolder(path) },
    ]);
  }

  // A notebook joins the selected stack or sits beside the selected notebook.
  // A stack is always a top-level folder, regardless of the selection.
  newMenu(at) {
    const a = this.actions;
    const c = this.store.ui.container ?? '';
    const slash = c.lastIndexOf('/');
    const parent = slash < 0 ? c : c.slice(0, slash);
    showMenu(at, [
      { label: parent ? `New notebook in ${parent}…` : 'New notebook (select a stack or notebook first)', icon: 'book-plus', disabled: !parent, onSelect: () => a.createFolder(parent, { asNotebook: true }) },
      { label: 'New stack at vault root…', icon: 'layers', onSelect: () => a.createFolder('') },
    ]);
  }

  // ---- sidebar ------------------------------------------------------------------------

  sideNoteRow(note, kind) {
    const { store, actions } = this;
    const open = note.path === store.open;
    const row = h('div', {
      class: `side-row side-note${open ? ' is-open' : ''}${kind === 'pinned' ? ' is-pinned' : ''}`, role: 'button', tabIndex: -1,
      dataset: { row: '', key: `${kind}:${note.path}`, path: note.path }, 'aria-current': open ? 'true' : undefined, draggable: kind === 'pinned',
      onClick: (e) => actions.openNote(note.path, { newLeaf: Keymap.isModEvent(e) }),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          actions.openNote(note.path);
        } else if (kind === 'pinned' && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          const paths = store.pinnedNotes().map((n) => n.path);
          const i = paths.indexOf(note.path);
          const j = i + (e.key === 'ArrowUp' ? -1 : 1);
          if (j < 0 || j >= paths.length) return;
          [paths[i], paths[j]] = [paths[j], paths[i]];
          actions.reorderPinned(paths);
        }
      },
      onContextmenu: (e) => {
        e.preventDefault();
        this.noteMenu(e, note);
      },
    }, icon(kind === 'pinned' ? 'pin' : 'star', { size: 15 }), h('span', { class: 'side-label' }, note.title));
    if (kind === 'pinned') {
      row.addEventListener('dragstart', (e) => {
        this.dragging = note.path;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', note.title);
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => {
        this.dragging = null;
        this.renderSide();
      });
      row.addEventListener('dragover', (e) => {
        if (!this.dragging || this.dragging === note.path) return;
        e.preventDefault();
        const after = e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
        row.classList.toggle('drop-before', !after);
        row.classList.toggle('drop-after', after);
      });
      row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'));
      row.addEventListener('drop', (e) => {
        if (!this.dragging) return;
        e.preventDefault();
        const after = row.classList.contains('drop-after');
        const paths = store.pinnedNotes().map((n) => n.path).filter((p) => p !== this.dragging);
        paths.splice(paths.indexOf(note.path) + (after ? 1 : 0), 0, this.dragging);
        this.dragging = null;
        actions.reorderPinned(paths);
      });
    }
    return row;
  }

  containerRow({ path, label, count, iconName, level = 0, expandable = false, expanded = false, isStack = false }) {
    const { store } = this;
    const selected = store.ui.container === path;
    const row = h('div', {
      class: `side-row side-container level-${Math.min(level, 5)}${selected ? ' is-selected' : ''}`, role: 'button', tabIndex: -1,
      dataset: { row: '', key: `c:${path}`, container: path }, title: level ? path : undefined, 'aria-current': selected ? 'true' : undefined, 'aria-expanded': expandable ? String(expanded) : undefined,
      onClick: () => {
        store.selectContainer(path);
        if (expandable && !expanded) store.toggleStack(path, true);
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          row.click();
        } else if (expandable && e.key === 'ArrowRight' && !expanded) {
          e.preventDefault();
          store.toggleStack(path, true);
        } else if (expandable && e.key === 'ArrowLeft' && expanded) {
          e.preventDefault();
          store.toggleStack(path, false);
        } else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
          e.preventDefault();
          if (path) this.folderMenu(row, path, isStack);
        }
      },
      onContextmenu: (e) => {
        e.preventDefault();
        if (path) this.folderMenu(e, path, isStack);
      },
    },
      expandable
        ? h('span', { class: `twisty${expanded ? ' is-open' : ''}`, 'aria-hidden': 'true', onClick: (e) => (e.stopPropagation(), store.toggleStack(path)) }, icon('chevron', { size: 12 }))
        : h('span', { class: 'twisty is-empty', 'aria-hidden': 'true' }),
      icon(iconName, { size: 15 }), h('span', { class: 'side-label' }, label), h('span', { class: 'side-count' }, count && this.plugin.settings.showCounts ? String(count) : ''));
    row.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes(NOTE_MIME)) return;
      e.preventDefault();
      row.classList.add('is-drop-target');
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
    row.addEventListener('drop', (e) => {
      const note = e.dataTransfer.getData(NOTE_MIME);
      row.classList.remove('is-drop-target');
      if (!note) return;
      e.preventDefault();
      this.actions.moveNote(note, path);
    });
    return row;
  }

  foldingTitle(name, text, count) {
    const { store } = this;
    const open = !store.ui.collapsedSections.includes(name);
    const toggle = h('button', {
      type: 'button', class: 'side-fold', tabIndex: -1, 'aria-expanded': String(open), dataset: { row: '', key: `section:${name}` },
      onClick: () => store.toggleSection(name),
      onKeydown: (e) => {
        if ((e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open)) {
          e.preventDefault();
          store.toggleSection(name);
        }
      },
    }, h('span', null, text), h('span', { class: `twisty${open ? ' is-open' : ''}`, 'aria-hidden': 'true' }, icon('chevron', { size: 12 })));
    return { open, heading: h('div', { class: 'side-heading is-folding' }, h('h2', null, toggle), open || !count ? null : h('span', { class: 'side-count' }, String(count))) };
  }

  periodRow({ period, label, noun, path }) {
    const open = this.store.open === path;
    return h('div', {
      class: `side-row side-period${period === 'day' ? ' side-today' : ''}${open ? ' is-open' : ''}`, role: 'button', tabIndex: -1, title: `Open ${label === 'Today' ? 'today’s' : label.toLowerCase() + '’s'} ${noun} note`,
      dataset: { row: '', key: period === 'day' ? 'today' : `period:${period}`, period }, 'aria-current': open ? 'true' : undefined, onClick: () => this.actions.openToday(period),
      onKeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), this.actions.openToday(period)),
    }, icon(PERIOD_ICONS[period], { size: 15 }), h('span', { class: 'side-label' }, label));
  }

  // Shown once, the first time Quiet Panes runs in a vault, until it is dismissed.
  welcome() {
    const close = () => {
      this.plugin.settings.showWelcome = false;
      this.plugin.saveSettings();
    };
    return h('div', { class: 'qp-welcome' },
      h('h3', null, 'Welcome to Quiet Panes'),
      h('ul', null,
        h('li', null, h('strong', null, 'Stacks'), ' are your top-level folders; ', h('strong', null, 'notebooks'), ' are the folders inside them.'),
        h('li', null, h('strong', null, 'Pin'), ' what needs your attention. It stays on top until you unpin it.'),
        h('li', null, h('strong', null, 'Favourite'), ' what you keep coming back to.')),
      h('div', { class: 'qp-welcome-actions' },
        h('button', { type: 'button', class: 'button', dataset: { key: 'welcome-close' }, onClick: close }, 'Got it'),
        h('a', { href: GUIDE, target: '_blank', rel: 'noopener' }, 'Guide')));
  }

  vaultButton() {
    return h('button', {
      type: 'button', class: 'vault-switch', 'aria-haspopup': 'menu', dataset: { key: 'vault' },
      onClick: (e) => showMenu(e.currentTarget, [
        { label: this.app.vault.getName(), checked: true, onSelect: () => {} },
        'separator',
        { label: 'Open another vault…', icon: 'vault', onSelect: () => window.open('obsidian://choose-vault') },
      ]),
    }, h('span', { class: 'vault-name' }, this.app.vault.getName()), icon('updown', { size: 12 }));
  }

  renderSide() {
    const { store, sideEl } = this;
    if (!sideEl) return;
    const opt = this.plugin.settings;
    keepFocus(sideEl, () => {
      const body = h('div', { class: 'side-scroll', dataset: { scroll: 'side' } });
      if (store.ready) {
        const pinned = store.pinnedNotes();
        const favourites = store.favouriteNotes();
        const expanded = new Set(store.ui.expandedStacks);
        if (opt.showWelcome) body.append(this.welcome());
        if (opt.showPeriods) body.append(...store.currentPeriods().map((p) => this.periodRow(p)));
        if (opt.showPinned) {
          const pin = this.foldingTitle('pinned', 'Pinned', pinned.length);
          body.append(pin.heading);
          if (pin.open) body.append(...(pinned.length ? pinned.map((n) => this.sideNoteRow(n, 'pinned')) : [h('p', { class: 'side-empty' }, 'Pin the notes you work out of.')]));
        }
        if (opt.showFavourites) {
          const fav = this.foldingTitle('favourites', 'Favourites', favourites.length);
          body.append(fav.heading);
          if (fav.open) body.append(...(favourites.length ? favourites.map((n) => this.sideNoteRow(n, 'favourite')) : [h('p', { class: 'side-empty' }, 'Keep reference notes close.')]));
        }
        body.append(h('div', { class: 'side-heading' }, h('h2', null, 'Notebooks'),
          opt.showNewStack ? iconButton('plus', 'New notebook or stack', { class: 'icon-button is-small', 'aria-haspopup': 'menu', onClick: (e) => this.newMenu(e.currentTarget), dataset: { key: 'new' } }) : null));
        body.append(this.containerRow({ path: '', label: 'Inbox', count: store.tree.inbox, iconName: 'inbox' }));
        const renderFolder = (folder, level) => {
          const open = expanded.has(folder.path);
          body.append(this.containerRow({
            path: folder.path, label: folder.name, count: folder.count, iconName: store.containerIcon(folder.path),
            expandable: folder.children.length > 0, expanded: open, isStack: level === 0, level,
          }));
          if (open) for (const child of folder.children) renderFolder(child, level + 1);
        };
        for (const s of store.tree.stacks) renderFolder(s, 0);
        if (!store.tree.stacks.length) body.append(h('p', { class: 'side-empty' }, 'Top-level folders in your vault appear here as stacks.'));
      }
      const top = opt.showHeader || opt.showSettingsButton
        ? h('div', { class: 'side-top' }, opt.showHeader ? this.vaultButton() : h('span', { class: 'qp-grow' }),
          opt.showSettingsButton ? iconButton('settings', 'Quiet Panes settings', { class: 'icon-button side-settings', dataset: { key: 'settings' }, onClick: () => this.plugin.openSettings() }) : null)
        : h('div', { class: 'side-top is-empty' });
      sideEl.replaceChildren(top, body);
      resetRoving(body);
    });
  }

  // ---- note list ----------------------------------------------------------------------

  noteRow(note, preview) {
    const { store, actions } = this;
    const open = note.path === store.open;
    const opt = this.plugin.settings;
    const current = store.ui.container;
    const relative = current && note.container.startsWith(current + '/') ? note.container.slice(current.length + 1) : note.container;
    const location = opt.showLocation && note.container !== current
      ? h('span', { class: 'note-row-from', title: `In ${note.container || 'Inbox'}` }, icon(store.containerIcon(note.container), { size: 12 }), h('span', null, relative.replaceAll('/', ' / ') || 'Inbox'))
      : null;
    const el = h('div', {
      class: `note-row${open ? ' is-open' : ''}`, role: 'button', tabIndex: -1, draggable: true,
      dataset: { row: '', key: `n:${note.path}` }, 'aria-current': open ? 'true' : undefined,
      onClick: (e) => actions.openNote(note.path, { keepContainer: true, newLeaf: Keymap.isModEvent(e) }),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          actions.openNote(note.path, { keepContainer: true });
        } else if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
          e.preventDefault();
          this.noteMenu(el, note);
        } else if ((e.key === 'Backspace' || e.key === 'Delete') && e.metaKey) {
          e.preventDefault();
          actions.trashNote(note.path);
        }
      },
      onContextmenu: (e) => {
        e.preventDefault();
        this.noteMenu(e, note);
      },
      onDragstart: (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(NOTE_MIME, note.path);
        e.dataTransfer.setData('text/plain', note.title);
      },
    },
      h('div', { class: 'note-row-head' },
        h('span', { class: 'note-row-title' }, note.title),
        opt.showFlags && note.pinned ? h('span', { class: 'note-row-flag', title: 'Pinned' }, icon('pin', { size: 12 })) : null,
        opt.showFlags && note.favorite ? h('span', { class: 'note-row-flag', title: 'Favourite' }, icon('star', { size: 12, filled: true })) : null),
      opt.showPreviews ? h('p', { class: `note-row-preview${preview ? '' : ' is-empty'}` }, preview === undefined ? '' : preview || 'No text yet') : null,
      opt.showDates || location ? h('div', { class: 'note-row-meta' },
        opt.showDates ? h('time', { datetime: new Date(note.mtime).toISOString(), title: new Date(note.mtime).toLocaleString() }, listDate(note.mtime)) : null,
        location) : null);
    return el;
  }

  emptyState() {
    const { store } = this;
    const c = store.ui.container;
    const hasSubfolders = Boolean(store.tree.folders.get(c)?.children.length);
    return h('div', { class: 'empty' },
      h('div', { class: 'empty-art', 'aria-hidden': 'true' }, icon(store.containerIcon(c), { size: 28 })),
      h('h3', null, c === '' ? 'The Inbox is empty' : 'No notes here yet'),
      h('p', null, c === '' ? 'Notes at the top of your vault land here.' : hasSubfolders ? 'Notes in this folder and its subfolders appear here.' : 'Start one and it is saved straight into this folder.'),
      h('button', { type: 'button', class: 'button', onClick: () => this.actions.createNote(c) }, 'New note'));
  }

  renderList() {
    const { store, listEl } = this;
    if (!listEl) return;
    keepFocus(listEl, () => {
      if (!store.ready) return listEl.replaceChildren();
      const c = store.ui.container;
      const notes = store.notesIn(c);
      const shown = notes.slice(0, this.limit);
      // A row is rebuilt only when something it shows has changed. Most redraws follow a
      // save of one note, so all the other rows are reused as they are.
      const opt = this.plugin.settings;
      // A row's date text depends only on its note's time and on what day it is now.
      const shape = `${c}|${opt.showPreviews}${opt.showDates}${opt.showFlags}${opt.showLocation}|${new Date().toDateString()}`;
      const cache = new Map();
      const rows = shown.map((n) => {
        const preview = opt.showPreviews ? store.preview(n) : undefined;
        const sig = [shape, n.title, n.mtime, n.pinned, n.favorite, n.container, n.path === store.open, preview ?? '\u0000', store.containerIcon(n.container)].join('\u001f');
        const hit = this.rows.get(n.path);
        const row = hit?.sig === sig ? hit : { sig, el: this.noteRow(n, preview) };
        cache.set(n.path, row);
        return row.el;
      });
      this.rows = cache;
      if (notes.length > shown.length) {
        const more = `${notes.length}|${shown.length}`;
        if (this.moreRow?.sig !== more) {
          this.moreRow = { sig: more, el: h('button', { type: 'button', class: 'button qp-more', onClick: () => {
            this.limit += PAGE;
            this.renderList();
          } }, `Show ${Math.min(PAGE, notes.length - shown.length)} more of ${notes.length}`) };
        }
        rows.push(this.moreRow.el);
      }
      // The header and the scrolling area stay in place between redraws, so the scroll
      // position holds by itself and an unchanged list costs nothing to "draw".
      const headSig = [c, store.containerLabel(c), store.containerIcon(c), this.single, opt.showNewNote, opt.showSearch].join('\u001f');
      if (this.listHead?.sig !== headSig || !this.listHead.el.isConnected) {
        this.listHead = { sig: headSig, el: h('header', { class: 'list-head' },
          this.single ? iconButton('back', 'Back to notebooks', { class: 'icon-button qp-back', dataset: { key: 'back' }, onClick: () => store.showPane('side') }) : null,
          h('div', { class: 'list-head-text' },
            icon(store.containerIcon(c), { size: 16 }),
            h('h2', null, store.containerLabel(c))),
          h('div', { class: 'list-head-actions' },
            opt.showNewNote ? iconButton('compose', 'New note', { class: 'icon-button is-round', onClick: () => this.actions.createNote(c), dataset: { key: 'new-note' } }) : null,
            opt.showSearch ? iconButton('search', 'Search notes', { class: 'icon-button is-round', onClick: () => this.plugin.openSearch(), dataset: { key: 'list-search' } }) : null)) };
      }
      if (!this.listScroll?.isConnected) this.listScroll = h('div', { class: 'list-scroll', dataset: { scroll: 'list' }, role: 'list' });
      const scroll = this.listScroll;
      if (listEl.firstElementChild !== this.listHead.el || listEl.lastElementChild !== scroll) listEl.replaceChildren(this.listHead.el, scroll);
      if (!notes.length) {
        if (this.emptyFor !== c || !scroll.querySelector('.empty')) scroll.replaceChildren(this.emptyState());
        this.emptyFor = c;
        return;
      }
      this.emptyFor = null;
      // Move only what is out of place: after a save, that is the one note that rose to
      // the top, not all 300 rows.
      let changed = false;
      let at = scroll.firstElementChild;
      for (const r of rows) {
        if (at === r) at = at.nextElementSibling;
        else {
          scroll.insertBefore(r, at);
          changed = true;
        }
      }
      while (at) {
        const next = at.nextElementSibling;
        at.remove();
        at = next;
        changed = true;
      }
      if (changed) resetRoving(scroll);
    });
    // A different notebook starts at its top.
    const now = store.ui.container;
    if (this.shownContainer !== now && this.listScroll) this.listScroll.scrollTop = 0;
    this.shownContainer = now;
  }
}
