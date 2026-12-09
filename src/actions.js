// Everything that changes the vault. All of it goes through Obsidian's Vault and
// FileManager, so links are updated, the trash setting is honoured and other plugins see
// the same events they would for a change made in Obsidian itself.
import { Notice, TFile, TFolder, normalizePath } from 'obsidian';
import { setFlag } from './lib/frontmatter.js';
import { PERIODS, dailyPath, startOfPeriod, fillTemplate } from './lib/daily.js';
import { basename, dirname, titleOf } from './lib/links.js';
import { validateName } from './lib/constants.js';
import { NOTEBOOK_ICONS } from './lib/notebook-icons.js';
import { promptModal, confirmModal, iconModal, pickModal } from './dialogs.js';

const join = (folder, name) => (folder ? `${folder}/${name}` : name);

export class Actions {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.store = plugin.store;
  }

  file(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? f : null;
  }
  folder(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFolder ? f : null;
  }
  fail(e) {
    new Notice(e?.message || 'That did not work.');
  }

  // ---- opening ------------------------------------------------------------------------

  // keepContainer: the note was picked from the list on screen, so the list stays put.
  async openNote(path, { newLeaf = false, keepContainer = false, rename = false } = {}) {
    const file = this.file(path);
    if (!file) return new Notice('That note no longer exists.');
    if (keepContainer) this.store.keepContainerFor = path;
    const leaf = this.app.workspace.getLeaf(newLeaf);
    await leaf.openFile(file, rename ? { eState: { rename: 'all' } } : { active: true });
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }

  async ensureFolder(path) {
    if (!path || this.folder(path)) return;
    let at = '';
    for (const seg of path.split('/')) {
      at = join(at, seg);
      if (!this.app.vault.getAbstractFileByPath(at)) await this.app.vault.createFolder(at);
    }
  }

  availablePath(folder, base) {
    for (let i = 0; i < 1000; i++) {
      const path = join(folder, `${i ? `${base} ${i}` : base}.md`);
      if (!this.app.vault.getAbstractFileByPath(path)) return path;
    }
    throw new Error('Too many untitled notes in this folder.');
  }

  async createNote(container = this.store.ui.container ?? '', title = '') {
    try {
      const folder = this.store.containerExists(container) ? container : '';
      const path = this.availablePath(folder, title || 'Untitled');
      await this.app.vault.create(path, '');
      await this.openNote(path, { keepContainer: true, rename: !title });
      return path;
    } catch (e) {
      this.fail(e);
      return null;
    }
  }

  // Opens today's daily note (or this week's, this quarter's…), creating it where Obsidian
  // would, from Obsidian's template, only when it does not exist yet.
  async openToday(period = 'day') {
    try {
      const periodic = await this.store.loadPeriodic();
      const config = periodic[period];
      if (!config) return new Notice(`${PERIODS[period].label} is not switched on in the Periodic Notes settings.`);
      const date = startOfPeriod(period, new Date());
      const path = dailyPath(config, date);
      const unusable = normalizePath(path) !== path || path.slice(0, -3).split('/').some((seg) => validateName(seg));
      if (unusable) return new Notice(`The ${PERIODS[period].noun} note settings give a path that cannot be used: “${path}”.`);
      if (!this.file(path)) {
        let content = '';
        if (config.template) {
          const template = this.file(/\.md$/i.test(config.template) ? config.template : `${config.template}.md`);
          if (template) content = fillTemplate(await this.app.vault.cachedRead(template), { date, title: titleOf(path) });
        }
        await this.ensureFolder(dirname(path));
        await this.app.vault.create(path, content);
      }
      await this.openNote(path);
    } catch (e) {
      this.fail(e);
    }
  }
  goDaily(step) {
    const info = this.store.open ? this.store.dailyInfo(this.store.open) : null;
    const target = step < 0 ? info?.prev : info?.next;
    if (target) this.openNote(target);
  }

  // ---- pin and favourite --------------------------------------------------------------

  // One `key: true` line is added to or removed from the frontmatter as text. The YAML is
  // never parsed and written back, so comments, quoting and key order stay as they were.
  async toggleFlag(path, key) {
    const file = path && this.file(path);
    if (!file) return;
    const meta = this.store.byPath.get(path);
    const on = !(meta?.[key]);
    try {
      await this.app.vault.process(file, (text) => setFlag(text, key, on));
    } catch (e) {
      return this.fail(e);
    }
    if (meta) meta[key] = on;
    if (key === 'pinned') {
      const order = this.plugin.settings.pinnedOrder.filter((p) => p !== path);
      if (on) order.push(path);
      this.plugin.settings.pinnedOrder = order;
      await this.plugin.saveSettings();
    }
    this.store.notify('tree');
  }
  async reorderPinned(paths) {
    this.plugin.settings.pinnedOrder = paths;
    await this.plugin.saveSettings();
    this.store.notify('tree');
  }

  // ---- notes --------------------------------------------------------------------------

  async renameNoteDialog(path) {
    const file = this.file(path);
    if (!file) return;
    const title = await promptModal(this.app, { title: 'Rename note', label: 'Name', value: file.basename, confirm: 'Rename', validate: validateName, hint: 'Links to this note are updated the way Obsidian is set to update them.' });
    if (!title || title === file.basename) return;
    const target = join(dirname(path), `${title}.md`);
    if (this.app.vault.getAbstractFileByPath(target)) return new Notice(`There is already a note called “${title}” here.`);
    try {
      await this.app.fileManager.renameFile(file, target);
    } catch (e) {
      this.fail(e);
    }
  }
  async moveNote(path, folder) {
    const file = this.file(path);
    if (!file || dirname(path) === folder) return;
    const target = join(folder, file.name);
    if (this.app.vault.getAbstractFileByPath(target)) return new Notice(`“${this.store.containerLabel(folder)}” already has a note called “${file.basename}”.`);
    try {
      await this.app.fileManager.renameFile(file, target);
      if (this.store.open === path || this.store.open === target) this.store.saveUi({ container: folder });
      new Notice(`Moved to ${this.store.containerLabel(folder)}.`);
    } catch (e) {
      this.fail(e);
    }
  }
  async moveNoteDialog(path) {
    const meta = this.store.byPath.get(path);
    const folder = await pickModal(this.app, { title: `Move “${titleOf(path)}” to…`, options: this.store.moveTargets(meta?.from ? null : meta?.container) });
    if (folder !== null && folder !== undefined) await this.moveNote(path, folder);
  }
  async trashNote(path) {
    const file = this.file(path);
    if (!file) return;
    const ok = await confirmModal(this.app, { title: `Delete “${file.basename}”?`, body: 'It goes to the trash you chose in Obsidian’s Files and links settings.', confirm: 'Move to trash', danger: true });
    if (!ok) return;
    try {
      await this.app.fileManager.trashFile(file);
    } catch (e) {
      this.fail(e);
    }
  }

  // ---- stacks and notebooks -----------------------------------------------------------

  async createFolder(parent) {
    const kind = parent ? 'notebook' : 'stack';
    const name = await promptModal(this.app, { title: parent ? `New notebook in ${basename(parent)}` : 'New stack', label: 'Name', confirm: 'Create', validate: validateName, hint: parent ? '' : 'A stack is a top-level folder in your vault.' });
    if (!name) return;
    const path = join(parent, name);
    if (this.app.vault.getAbstractFileByPath(path)) return new Notice(`There is already a folder called “${name}” here.`);
    try {
      await this.app.vault.createFolder(path);
      this.store.rebuild();
      if (parent) this.store.toggleStack(parent, true);
      this.store.selectContainer(path);
      new Notice(`Created the ${kind} “${name}”.`);
    } catch (e) {
      this.fail(e);
    }
  }
  async renameFolder(path) {
    const folder = this.folder(path);
    if (!folder) return;
    const name = await promptModal(this.app, { title: `Rename ${path.includes('/') ? 'notebook' : 'stack'}`, label: 'Name', value: folder.name, confirm: 'Rename', validate: validateName });
    if (!name || name === folder.name) return;
    const target = join(dirname(path), name);
    if (this.app.vault.getAbstractFileByPath(target)) return new Notice(`There is already a folder called “${name}” here.`);
    try {
      await this.app.fileManager.renameFile(folder, target);
    } catch (e) {
      this.fail(e);
    }
  }
  async trashFolder(path) {
    const folder = this.folder(path);
    if (!folder) return;
    const count = this.store.visibleNotes().filter((n) => n.path.startsWith(path + '/')).length;
    const kind = path.includes('/') ? 'notebook' : 'stack';
    const ok = await confirmModal(this.app, {
      title: `Delete the ${kind} “${folder.name}”?`,
      body: `${count ? `Its ${count} ${count === 1 ? 'note moves' : 'notes move'}` : 'It moves'} to the trash with everything inside it.`,
      confirm: 'Move to trash',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.app.fileManager.trashFile(folder);
      if (this.store.ui.container === path || this.store.ui.container.startsWith(path + '/')) this.store.saveUi({ container: '' });
    } catch (e) {
      this.fail(e);
    }
  }
  // The icon is kept in the plugin's settings, keyed by the notebook's path. Nothing is
  // written to the notes or the folder.
  async chooseNotebookIcon(path) {
    const current = this.plugin.settings.notebookIcons[path] ?? '';
    const picked = await iconModal(this.app, {
      title: `Icon for “${basename(path)}”`,
      options: [{ value: '', label: 'Default', icon: 'notebook' }, ...NOTEBOOK_ICONS.map((i) => ({ value: i.id, label: i.label, icon: `nb-${i.id}` }))].map((o) => ({ ...o, current: o.value === current })),
    });
    if (picked === null || picked === current) return;
    const icons = { ...this.plugin.settings.notebookIcons };
    if (picked) icons[path] = picked;
    else delete icons[path];
    this.plugin.settings.notebookIcons = icons;
    await this.plugin.saveSettings();
    this.store.rebuild();
    this.store.notify('tree');
  }
}
