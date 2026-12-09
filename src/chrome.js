// What Quiet Panes adds around Obsidian's note view: pin and favourite buttons in the header,
// the notebook chips under the title, and the floating formatting bar.
//
// The header buttons use the public ItemView.addAction. Obsidian has no API for the area
// under a note's title or for a bar over the editor, so those two are placed in the view's
// own DOM. If a future Obsidian moves those elements, the chips and the bar simply do not
// appear; nothing else depends on them.
import { MarkdownView, Platform, Notice } from 'obsidian';
import { h, icon } from './lib/dom.js';
import { iconButton } from './buttons.js';
import { setHeading, toggleList, insertLink, insertBlock, TABLE } from './lib/format.js';
import { toggleWrap } from './commands.js';
import { showMenu, promptModal } from './dialogs.js';
import { FORMAT_BUTTONS } from './settings.js';

export class Chrome {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.records = new Map();
    this.timer = null;
    this.settle = null;
  }

  start() {
    const { plugin, app } = this;
    const later = () => this.schedule();
    plugin.registerEvent(app.workspace.on('layout-change', later));
    plugin.registerEvent(app.workspace.on('active-leaf-change', later));
    plugin.registerEvent(app.workspace.on('file-open', later));
    this.unsubscribe = plugin.store.subscribe((topics) => {
      if (topics.has('tree') || topics.has('open')) later();
    });
    this.refresh();
  }
  // Obsidian announces a change of view mode before the view has finished switching, so one
  // pass can read the old mode. A second, later pass settles it; both are cheap when nothing changed.
  schedule() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.settle);
    this.timer = window.setTimeout(() => this.refresh(), 30);
    this.settle = window.setTimeout(() => this.refresh(), 300);
  }
  stop() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.settle);
    this.unsubscribe?.();
    for (const rec of this.records.values()) this.strip(rec);
    this.records.clear();
  }
  strip(rec) {
    rec.pin?.remove();
    rec.star?.remove();
    rec.bar?.remove();
    for (const w of rec.wheres ?? []) w.remove();
  }

  refresh() {
    const live = new Set();
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView)) continue;
      live.add(view);
      try {
        this.decorate(view);
      } catch (e) {
        console.error('Quiet Panes: could not decorate a note view', e);
      }
    }
    for (const [view, rec] of this.records) {
      if (live.has(view)) continue;
      this.strip(rec);
      this.records.delete(view);
    }
  }

  decorate(view) {
    let rec = this.records.get(view);
    if (!rec) this.records.set(view, (rec = { wheres: [] }));
    this.actions(view, rec);
    this.where(view, rec);
    this.formatBar(view, rec);
  }

  // ---- header buttons -----------------------------------------------------------------

  actions(view, rec) {
    const { settings, store, actions } = this.plugin;
    const meta = view.file ? store.byPath.get(view.file.path) : null;
    const button = (slot, wanted, iconName, key, on, onLabel, offLabel) => {
      if (!wanted) {
        rec[slot]?.remove();
        rec[slot] = null;
        return;
      }
      if (!rec[slot]?.isConnected) rec[slot] = view.addAction(iconName, offLabel, () => view.file && actions.toggleFlag(view.file.path, key));
      const el = rec[slot];
      el.classList.add('qp-action');
      el.classList.toggle('qp-on', !!on);
      el.setAttribute('aria-pressed', String(!!on));
      el.setAttribute('aria-label', on ? onLabel : offLabel);
    };
    // addAction puts each new button first, so the star is added before the pin.
    button('star', settings.favouriteButton, 'star', 'favorite', meta?.favorite, 'Remove from Favourites', 'Add to Favourites');
    button('pin', settings.pinButton, 'pin', 'pinned', meta?.pinned, 'Unpin', 'Pin');
  }

  // ---- chips under the title ----------------------------------------------------------

  where(view, rec) {
    const { settings, store, actions } = this.plugin;
    rec.wheres = rec.wheres.filter((w) => w.isConnected);
    const path = view.file?.path;
    const meta = path ? store.byPath.get(path) : null;
    if (!settings.chips || !meta || meta.hidden) {
      for (const w of rec.wheres) w.remove();
      rec.wheres = [];
      return;
    }
    // The chips sit inside the editor, so they are rebuilt only when what they show has
    // changed; touching them on every save would make the editor measure itself again.
    const daily = settings.dailyNav ? store.dailyInfo(path) : null;
    const sig = [path, meta.container, meta.from, daily?.prev, daily?.next, daily?.isToday, (meta.container ? meta.container.split('/') : ['']).map((_, i, all) => store.containerIcon(all.slice(0, i + 1).join('/'))).join(',')].join('\u001f');
    for (const title of view.containerEl.querySelectorAll('.inline-title')) {
      let host = title.nextElementSibling;
      if (host?.classList.contains('qp-where') && !rec.wheres.includes(host)) rec.wheres.push(host);
      if (host?.classList.contains('qp-where') && host.dataset.sig === sig && host.firstChild) continue;
      if (!host?.classList.contains('qp-where')) {
        host = h('div', { class: 'quiet-panes qp-where', contentEditable: 'false' });
        title.after(host);
        rec.wheres.push(host);
      }
      const parts = meta.container ? meta.container.split('/') : [];
      const chip = (label, target) => h('button', {
        type: 'button', class: 'note-chip', title: `Show ${label}`,
        onClick: () => {
          store.selectContainer(target);
          this.plugin.activateView();
        },
      }, icon(store.containerIcon(target), { size: 13 }), h('span', null, label));
      const chips = parts.length ? parts.map((p, i) => chip(p, parts.slice(0, i + 1).join('/'))) : [chip('Inbox', '')];
      if (meta.from) chips.push(h('span', { class: 'note-chip is-static', title: `In the folder ${meta.from}` }, `from ${meta.from}`));
      if (daily) {
        chips.push(h('span', { class: 'daily-nav' },
          iconButton('back', 'Previous daily note', { class: 'icon-button is-small', disabled: !daily.prev, onClick: () => daily.prev && actions.openNote(daily.prev) }),
          iconButton('forward', 'Next daily note', { class: 'icon-button is-small', disabled: !daily.next, onClick: () => daily.next && actions.openNote(daily.next) })));
        if (!daily.isToday) chips.push(h('button', { type: 'button', class: 'note-chip is-today', title: 'Open today’s daily note', onClick: () => actions.openToday() }, 'Today'));
      }
      host.replaceChildren(h('div', { class: 'note-chips' }, chips));
      host.dataset.sig = sig;
    }
  }

  // ---- formatting bar -----------------------------------------------------------------

  // The CodeMirror view behind Obsidian's editor. Obsidian documents this property for
  // editor extensions, but leaves it out of the type definitions.
  cm(view) {
    const cm = view.editor?.cm;
    return cm && typeof cm.dispatch === 'function' ? cm : null;
  }

  formatBar(view, rec) {
    const { settings } = this.plugin;
    const wanted = FORMAT_BUTTONS.map(([id]) => id).filter((id) => settings.formatButtons[id]);
    const show = settings.formatBar && wanted.length > 0 && !Platform.isMobile && view.getMode() === 'source' && !!this.cm(view);
    if (!show) {
      rec.bar?.remove();
      rec.bar = null;
      return;
    }
    // Rebuilt only when the chosen buttons change, so a click is never lost to a redraw.
    const signature = wanted.join(',');
    if (rec.bar?.isConnected && rec.barSignature === signature) {
      rec.bar.classList.toggle('is-compact', settings.density === 'compact');
      return;
    }
    rec.bar?.remove();
    const exec = (command) => () => {
      const cm = this.cm(view);
      if (!cm) return;
      command(cm);
      cm.focus();
    };
    const button = (name, label, command) => iconButton(name, label, { onClick: exec(command) });
    const menuButton = (name, label, onClick) => h('button', { type: 'button', class: 'icon-button has-caret', 'aria-label': label, 'aria-haspopup': 'menu', onClick }, icon(name), icon('caret', { size: 10 }));
    const headingMenu = (e) => showMenu(e.currentTarget, [
      ...[1, 2, 3].map((n) => ({ label: `Heading ${n}`, icon: `heading-${n}`, onSelect: exec(setHeading(n)) })),
      'separator',
      { label: 'Normal text', icon: 'pilcrow', onSelect: exec(setHeading(0)) },
    ]);
    const listMenu = (e) => showMenu(e.currentTarget, [
      { label: 'Bulleted list', icon: 'list', onSelect: exec(toggleList('bullet')) },
      { label: 'Numbered list', icon: 'list-ordered', onSelect: exec(toggleList('ordered')) },
    ]);
    const link = async () => {
      const url = await promptModal(this.app, { title: 'Add a link', label: 'Address', confirm: 'Add link', hint: 'For a link to another note, type [[ in the text instead.', validate: (v) => (/^(https?:\/\/|mailto:)\S+$/i.test(v) ? null : 'Enter a web address starting with https://') });
      if (url) exec(insertLink(url))();
    };
    const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, tabIndex: -1, 'aria-hidden': 'true', onChange: async () => {
      const file = picker.files[0];
      picker.value = '';
      if (file) this.attach(view, file, exec);
    } });
    const make = {
      heading: () => menuButton('heading', 'Heading', headingMenu),
      task: () => button('task', 'Checkbox', toggleList('task')),
      list: () => menuButton('bullets', 'List', listMenu),
      bold: () => button('bold', 'Bold', toggleWrap('**')),
      italic: () => button('italic', 'Italic', toggleWrap('*')),
      highlight: () => button('highlight', 'Highlight', toggleWrap('==')),
      link: () => iconButton('link', 'Link', { onClick: link }),
      table: () => button('table', 'Table', insertBlock(TABLE)),
      image: () => iconButton('image', 'Image', { onClick: () => picker.click() }),
    };
    // Three groups (blocks, inline styles, things to insert) with a gap between those shown.
    const groups = [['heading', 'task', 'list'], ['bold', 'italic', 'highlight'], ['link', 'table', 'image']]
      .map((g) => g.filter((id) => wanted.includes(id)).map((id) => make[id]())).filter((g) => g.length);
    const children = groups.flatMap((g, i) => (i ? [h('span', { class: 'format-sep', 'aria-hidden': 'true' }), ...g] : g));
    const bar = h('div', { class: 'format-bar', role: 'toolbar' }, children, picker);
    // The buttons never take the caret out of the text.
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    rec.bar = h('div', { class: `quiet-panes qp-format${settings.density === 'compact' ? ' is-compact' : ''}` }, bar);
    rec.barSignature = signature;
    view.contentEl.append(rec.bar);
  }

  // Save a picked image where Obsidian keeps attachments and embed it at the caret.
  async attach(view, file, exec) {
    const source = view.file;
    if (!source) return;
    try {
      const dot = file.name.lastIndexOf('.');
      const base = (dot > 0 ? file.name.slice(0, dot) : file.name).replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim() || 'Image';
      const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : 'png';
      const path = await this.app.fileManager.getAvailablePathForAttachment(`${base}.${ext}`, source.path);
      const saved = await this.app.vault.createBinary(path, await file.arrayBuffer());
      // Obsidian already writes an embed (a leading !) for files that are not notes.
      const link = this.app.fileManager.generateMarkdownLink(saved, source.path);
      exec(insertBlock(link.startsWith('!') ? link : `!${link}`))();
    } catch (e) {
      new Notice(e?.message || 'The image could not be saved.');
    }
  }
}
