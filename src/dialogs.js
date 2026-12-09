// Small dialogs and menus, built on Obsidian's own Modal and Menu so they follow the
// user's theme, keyboard handling and mobile layout.
import { Modal, Menu, Setting, FuzzySuggestModal } from 'obsidian';
import { h, icon } from './lib/dom.js';

// items: { label, icon (a Lucide name), checked, danger, disabled, onSelect } or 'separator'.
// `extend` lets the caller add more to the menu (for example other plugins' file actions).
export function showMenu(at, items, extend) {
  const menu = new Menu();
  for (const item of items) {
    if (!item) continue;
    if (item === 'separator') {
      menu.addSeparator();
      continue;
    }
    menu.addItem((i) => {
      i.setTitle(item.label);
      if (item.icon) i.setIcon(item.icon);
      if (item.checked !== undefined) i.setChecked(item.checked);
      if (item.disabled) i.setDisabled(true);
      if (item.danger) i.setWarning?.(true);
      i.onClick(() => item.onSelect());
    });
  }
  extend?.(menu);
  if (typeof at.clientX === 'number') menu.showAtMouseEvent(at);
  else {
    const r = at.getBoundingClientRect();
    menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
  }
  return menu;
}

class PromptModal extends Modal {
  constructor(app, opts, done) {
    super(app);
    this.opts = opts;
    this.done = done;
    this.result = null;
  }
  onOpen() {
    const { title, label, value = '', confirm = 'OK', validate, hint } = this.opts;
    this.setTitle(title);
    const error = h('p', { class: 'qp-dialog-error', role: 'alert' });
    const input = h('input', { type: 'text', class: 'qp-dialog-input', value, 'aria-label': label, spellcheck: false });
    const submit = () => {
      const v = input.value.trim();
      const problem = validate ? validate(v) : v ? null : 'A name is required.';
      if (problem) {
        error.textContent = problem;
        return;
      }
      this.result = v;
      this.close();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    input.addEventListener('input', () => (error.textContent = ''));
    this.contentEl.append(h('div', { class: 'qp-dialog' }, input, hint ? h('p', { class: 'qp-dialog-hint' }, hint) : null, error));
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((b) => b.setButtonText(confirm).setCta().onClick(submit));
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  }
  onClose() {
    this.contentEl.empty();
    this.done(this.result);
  }
}
export const promptModal = (app, opts) => new Promise((resolve) => new PromptModal(app, opts, resolve).open());

class ConfirmModal extends Modal {
  constructor(app, opts, done) {
    super(app);
    this.opts = opts;
    this.done = done;
    this.result = false;
  }
  onOpen() {
    const { title, body, confirm = 'OK', danger } = this.opts;
    this.setTitle(title);
    if (body) this.contentEl.append(h('p', null, body));
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton((b) => {
        b.setButtonText(confirm).onClick(() => {
          this.result = true;
          this.close();
        });
        if (danger) b.setWarning();
        else b.setCta();
      });
  }
  onClose() {
    this.contentEl.empty();
    this.done(this.result);
  }
}
export const confirmModal = (app, opts) => new Promise((resolve) => new ConfirmModal(app, opts, resolve).open());

class IconModal extends Modal {
  constructor(app, opts, done) {
    super(app);
    this.opts = opts;
    this.done = done;
    this.result = null;
  }
  onOpen() {
    this.setTitle(this.opts.title);
    const grid = h('div', { class: 'quiet-panes qp-icon-grid', role: 'listbox', 'aria-label': 'Icons' });
    for (const o of this.opts.options) {
      grid.append(h('button', {
        type: 'button', class: `qp-icon-choice${o.current ? ' is-current' : ''}`, role: 'option', 'aria-selected': String(!!o.current), 'aria-label': o.label, title: o.label,
        onClick: () => {
          this.result = o.value;
          this.close();
        },
      }, icon(o.icon, { size: 18 })));
    }
    this.contentEl.append(grid);
  }
  onClose() {
    this.contentEl.empty();
    this.done(this.result);
  }
}
// Resolves with the chosen value ('' for the default icon) or null when dismissed.
export const iconModal = (app, opts) => new Promise((resolve) => new IconModal(app, opts, resolve).open());

class PickModal extends FuzzySuggestModal {
  constructor(app, opts, done) {
    super(app);
    this.opts = opts;
    this.done = done;
    this.picked = false;
    this.setPlaceholder(opts.title);
  }
  getItems() {
    return this.opts.options;
  }
  getItemText(item) {
    return item.current ? `${item.label} (current)` : item.label;
  }
  onChooseItem(item) {
    this.picked = true;
    this.done(item.value);
  }
  onClose() {
    // onChooseItem runs after onClose, so wait a tick before reporting a dismissal.
    window.setTimeout(() => {
      if (!this.picked) this.done(null);
    }, 0);
  }
}
export const pickModal = (app, opts) => new Promise((resolve) => new PickModal(app, opts, resolve).open());
