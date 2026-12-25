import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, EditorSelection } from '@codemirror/state';
import { taskInput, toggleWrap } from '../src/commands.js';
import { setHeading, toggleList } from '../src/lib/format.js';
import { countContents, trashSummary } from '../src/lib/contents.js';
import { setFlag, getFlag } from '../src/lib/frontmatter.js';
import { buildTree, containerOf, containsFolder, folderAncestors, makeHiddenTest } from '../src/lib/model.js';
import { normaliseSettings, DEFAULT_SETTINGS, FORMAT_BUTTONS } from '../src/lib/options.js';
import { ICONS, notebookIconName } from '../src/lib/dom.js';
import { THEMES, contrast } from '../src/lib/themes.js';

// A stand-in for CodeMirror's view: enough to run a command and read the result.
function editor(doc, anchor = doc.length, head = anchor) {
  const view = {
    state: EditorState.create({ doc, selection: EditorSelection.single(anchor, head) }),
    dispatch(spec) {
      view.state = view.state.update(spec).state;
    },
    focus() {},
  };
  return view;
}
const text = (v) => v.state.doc.toString();

test('typing [] makes a task only where a task can start', () => {
  const type = (doc, at = doc.length) => {
    const v = editor(doc, at);
    const handled = taskInput(v, at, at, ']');
    return [handled, text(v)];
  };
  assert.deepEqual(type('['), [true, '- [ ] ']);
  assert.deepEqual(type('- ['), [true, '- [ ] ']);
  assert.deepEqual(type('  * ['), [true, '  * [ ] ']);
  assert.equal(type('1. [')[0], false);
  assert.equal(type('> [')[0], false);
  // Obsidian pairs brackets, so the closing one may already be there.
  assert.deepEqual(type('[]', 1), [true, '- [ ] ']);
  assert.equal(type('see [')[0], false);
  assert.equal(type('[[')[0], false);
  assert.equal(taskInput(editor('['), 1, 1, 'x'), false);
});

test('bold, italic and highlight wrap and unwrap without touching anything else', () => {
  const run = (doc, from, to, marker) => {
    const v = editor(doc, from, to);
    toggleWrap(marker)(v);
    return text(v);
  };
  assert.equal(run('a word b', 2, 6, '**'), 'a **word** b');
  assert.equal(run('a **word** b', 4, 8, '**'), 'a word b');
  assert.equal(run('a **word** b', 2, 10, '**'), 'a word b');
  assert.equal(run('a word b', 4, 4, '=='), 'a ==word== b');
  assert.equal(run('a *word* b', 3, 7, '**'), 'a ***word*** b');
  assert.equal(run('a ***word*** b', 5, 9, '*'), 'a **word** b');
  assert.equal(run('', 0, 0, '*'), '**');
});

test('headings and lists change only the line prefix', () => {
  const v = editor('one\n## two\n- three', 6);
  setHeading(3)(v);
  assert.equal(text(v), 'one\n### two\n- three');
  setHeading(0)(v);
  assert.equal(text(v), 'one\ntwo\n- three');
  const l = editor('one\n  - two', 9);
  toggleList('task')(l);
  assert.equal(text(l), 'one\n  - [ ] two');
  toggleList('task')(l);
  assert.equal(text(l), 'one\n  two');
});

test('a selection that ends at the start of a line leaves that line alone', () => {
  // "one\n" selected: from 0 to 4, where 4 is the start of "two".
  const h = editor('one\ntwo\nthree', 0, 4);
  setHeading(2)(h);
  assert.equal(text(h), '## one\ntwo\nthree');
  const l = editor('one\ntwo\nthree', 0, 8);
  toggleList('bullet')(l);
  assert.equal(text(l), '- one\n- two\nthree');
  // Selected backwards, it is the same selection.
  const back = editor('one\ntwo\nthree', 4, 0);
  toggleList('task')(back);
  assert.equal(text(back), '- [ ] one\ntwo\nthree');
  // A caret at the start of a line still means that line.
  const caret = editor('one\ntwo', 4);
  setHeading(1)(caret);
  assert.equal(text(caret), 'one\n# two');
  // Ending anywhere past the start of a line includes it.
  const part = editor('one\ntwo', 0, 5);
  setHeading(1)(part);
  assert.equal(text(part), '# one\n# two');
});

test('a quoted key or a trailing comment is still the same property', () => {
  for (const key of ['"pinned"', "'pinned'", 'pinned']) {
    const off = `---\ntitle: x\n${key}: false # for now\ntags: [a]\n---\nBody\n`;
    const on = setFlag(off, 'pinned', true);
    assert.equal(on, `---\ntitle: x\n${key}: true # for now\ntags: [a]\n---\nBody\n`, key);
    assert.equal(getFlag(on, 'pinned'), true, key);
    assert.equal(setFlag(on, 'pinned', true), on, key);
    assert.equal(setFlag(on, 'pinned', false), '---\ntitle: x\ntags: [a]\n---\nBody\n', key);
  }
  assert.equal(getFlag('---\n"favorite": true   # keep\n---\n', 'favorite'), true);
  // An empty value gets a space before true; other spacing is kept.
  assert.equal(setFlag('---\npinned:\nx: 1\n---\n', 'pinned', true), '---\npinned: true\nx: 1\n---\n');
  assert.equal(setFlag('---\npinned :   no\n---\n', 'pinned', true), '---\npinned :   true\n---\n');
  // A repeated key never gains a third line, and clearing removes each one.
  const twice = '---\npinned: false\n"pinned": false\nx: 1\n---\n';
  assert.equal(setFlag(twice, 'pinned', true), '---\npinned: true\n"pinned": true\nx: 1\n---\n');
  assert.equal(setFlag(twice, 'pinned', false), '---\nx: 1\n---\n');
  // Only a top-level key counts, and other keys that merely contain the name are not touched.
  const nested = '---\nmeta:\n  pinned: true\nunpinned: true\n---\n';
  assert.equal(getFlag(nested, 'pinned'), false);
  assert.equal(setFlag(nested, 'pinned', false), nested);
  assert.equal(setFlag(nested, 'pinned', true), '---\nmeta:\n  pinned: true\nunpinned: true\npinned: true\n---\n');
  // Windows line endings survive.
  assert.equal(setFlag('---\r\n"pinned": false\r\n---\r\nBody', 'pinned', true), '---\r\n"pinned": true\r\n---\r\nBody');
});

test('deleting a folder counts everything in it, hidden or not', () => {
  const file = (name) => ({ name, extension: name.split('.').pop() });
  const folder = { children: [file('a.md'), file('b.MD'), { children: [file('c.md'), file('shot.png'), { children: [] }] }, file('sheet.pdf')] };
  assert.deepEqual(countContents(folder), { notes: 3, others: 2 });
  assert.equal(trashSummary('folder', { notes: 3, others: 2 }), 'It moves to the trash with everything inside it: 3 notes and 2 other files.');
  assert.equal(trashSummary('folder', { notes: 1, others: 1 }), 'It moves to the trash with everything inside it: 1 note and 1 other file.');
  assert.equal(trashSummary('folder', { notes: 0, others: 2 }), 'It moves to the trash with everything inside it: 2 files.');
  assert.equal(trashSummary('folder', { notes: 2, others: 0 }), 'It moves to the trash with everything inside it: 2 notes.');
  assert.equal(trashSummary('folder', { notes: 0, others: 0 }), 'The folder is empty. It moves to the trash.');
});

test('pin and favourite edit one frontmatter line and keep every other byte', () => {
  const plain = 'Just text, no newline';
  const pinned = setFlag(plain, 'pinned', true);
  assert.equal(pinned, `---\npinned: true\n---\n${plain}`);
  assert.equal(setFlag(pinned, 'pinned', false), plain);
  assert.equal(setFlag(plain, 'pinned', false), plain);

  const odd = '---\r\nowner:   "Sam"\r\ntags: [a,  b]\r\n# a comment\r\n---\r\nBody\r\n';
  const on = setFlag(odd, 'favorite', true);
  assert.equal(on, odd.replace('---\r\nBody', 'favorite: true\r\n---\r\nBody'));
  assert.equal(getFlag(on, 'favorite'), true);
  assert.equal(setFlag(on, 'favorite', false), odd);
  assert.equal(setFlag('---\npinned: false\nx: 1\n---\n', 'pinned', true), '---\npinned: true\nx: 1\n---\n');
  const bom = '﻿Body';
  assert.equal(setFlag(setFlag(bom, 'pinned', true), 'pinned', false), bom);
});

test('nested and empty folders are represented with recursive visible note counts', () => {
  const hidden = makeHiddenTest({ attachmentsFolder: 'Attachments', hiddenFolders: ['Areas/Meetings/Private'] });
  assert.equal(containerOf('Areas/Meetings/Old/2023/d.md'), 'Areas/Meetings/Old/2023');
  const paths = ['a.md', 'Areas/b.md', 'Areas/Meetings/c.md', 'Areas/Meetings/Old/2023/d.md',
    'Areas/Meetings/Private/no.md', 'Attachments/no.md', 'Areas/Meetings Plus/other.md'];
  const tree = buildTree(paths.filter((path) => !hidden(containerOf(path))),
    ['Areas/Meetings/Old/Empty', 'Areas/Meetings/Private', 'Empty'].filter((path) => !hidden(path)));
  assert.equal(tree.inbox, 1);
  assert.deepEqual(tree.stacks.map((s) => [s.path, s.count]), [['Areas', 4], ['Empty', 0]]);
  assert.deepEqual(tree.folders.get('Areas/Meetings').children.map((n) => [n.name, n.count]), [['Old', 1]]);
  assert.deepEqual(tree.folders.get('Areas/Meetings/Old').children.map((n) => [n.name, n.count]), [['2023', 1], ['Empty', 0]]);
  assert.ok(!tree.folders.has('Areas/Meetings/Private') && !tree.folders.has('Attachments'));
  assert.ok(hidden('.obsidian') && hidden('Attachments/Sub') && !hidden('Areas') && !hidden(''));
});

test('the selected folder includes its descendants but not lookalike siblings or Inbox', () => {
  const selected = 'Areas/Meetings';
  assert.ok(containsFolder(selected, selected));
  assert.ok(containsFolder(selected, 'Areas/Meetings/Old/2023'));
  assert.ok(!containsFolder(selected, 'Areas/Meetings Plus') && !containsFolder(selected, ''));
  assert.ok(containsFolder('', '') && !containsFolder('', 'Areas'));
  assert.deepEqual(folderAncestors('Areas/Meetings/Old'), ['Areas', 'Areas/Meetings', 'Areas/Meetings/Old']);
});

test('settings survive a hand-edited or older data.json', () => {
  assert.deepEqual(normaliseSettings(null), DEFAULT_SETTINGS);
  const s = normaliseSettings({ skin: 'yes', density: 'tiny', lightTheme: 'graphite', showPinned: false, formatButtons: { bold: false, nonsense: true }, hiddenFolders: 'x', pinnedOrder: [1, 'a.md'], notebookIcons: [] });
  assert.equal(s.skin, true);
  assert.equal(s.density, 'auto');
  assert.equal(s.lightTheme, 'paper');
  assert.equal(s.showPinned, false);
  assert.deepEqual(Object.keys(s.formatButtons), FORMAT_BUTTONS.map(([id]) => id));
  assert.equal(s.formatButtons.bold, false);
  assert.equal(s.formatButtons.italic, true);
  assert.deepEqual(s.hiddenFolders, []);
  assert.deepEqual(s.pinnedOrder, ['a.md']);
  assert.deepEqual(s.notebookIcons, {});
  // Existing on-disk keys remain supported after the user-facing folder terminology change.
  const legacy = normaliseSettings({ notebookIcons: { 'Areas/Meetings': 'people' }, showNewStack: false });
  assert.deepEqual(legacy.notebookIcons, { 'Areas/Meetings': 'people' });
  assert.equal(legacy.showNewStack, false);
  // Every on/off control has a default, so a new option is on for people upgrading.
  assert.ok(Object.values(DEFAULT_SETTINGS).filter((v) => typeof v === 'boolean').length >= 24);
});

test('retired folder chips remain inert in old settings without changing daily navigation', () => {
  assert.equal(Object.hasOwn(DEFAULT_SETTINGS, 'chips'), false);
  const legacy = normaliseSettings({ chips: false, notebookIcons: { 'Areas/Meetings': 'people' } });
  assert.equal(legacy.chips, false);
  assert.equal(legacy.dailyNav, true);
  assert.deepEqual(legacy.notebookIcons, { 'Areas/Meetings': 'people' });
  assert.equal(normaliseSettings({ chips: true, dailyNav: false }).dailyNav, false);
  assert.equal(normaliseSettings({ chips: false, dailyNav: 'yes' }).dailyNav, true);
});

test('default folder glyphs change without changing custom icon IDs', () => {
  assert.deepEqual(ICONS.stack, ['folder-tree', 'folder']);
  assert.deepEqual(ICONS.notebook, ['folder']);
  assert.equal(notebookIconName(''), 'notebook');
  assert.equal(notebookIconName('book'), 'nb-book');
  assert.deepEqual(ICONS['nb-book'], ['book-open']);
});

test('every palette keeps text readable', () => {
  for (const [id, t] of Object.entries(THEMES)) {
    assert.ok(contrast(t.text, t['editor-bg']) >= 7, `${id} text`);
    assert.ok(contrast(t.muted, t['editor-bg']) >= 4.5, `${id} muted text`);
    assert.ok(contrast(t['sidebar-text'], t['sidebar-bg']) >= 7, `${id} sidebar text`);
  }
});

test('commit messages are checked, and decide the next version and its changelog', async () => {
  const { problem, bumpFor, notes } = await import('../scripts/commits.js');
  for (const ok of ['feat: add tags to the list', 'fix(list): keep the open note highlighted', 'chore(release): 0.2.0', 'feat!: drop the old settings', 'Merge branch main']) assert.equal(problem(ok), null, ok);
  for (const bad of ['Add tags', 'feature: tags', 'fix: something.', 'fix:no space', `feat: ${'x'.repeat(100)}`]) assert.ok(problem(bad), bad);
  const c = (subject, body = '') => ({ subject, body });
  assert.equal(bumpFor([c('docs: readme'), c('chore: deps')]), null);
  assert.equal(bumpFor([c('fix: a'), c('docs: b')]), 'patch');
  assert.equal(bumpFor([c('fix: a'), c('feat: b')]), 'minor');
  assert.equal(bumpFor([c('fix: a', 'BREAKING CHANGE: settings reset')]), 'major');
  assert.equal(notes([c('feat(list): sort by created date'), c('fix: keep focus'), c('chore: deps')]), '### Added\n\n- Sort by created date\n\n### Fixed\n\n- Keep focus');
});

test('a preview leaves out a heading that only repeats the title', async () => {
  const { previewText } = await import('../src/lib/preview.js');
  assert.equal(previewText('---\npinned: true\n---\n# Design notes\n\nThree panes.', 'Design notes', 220), 'Three panes.');
  assert.equal(previewText('# Something else\n\nBody', 'Design notes', 220).startsWith('Something else'), true);
  assert.equal(previewText('Just text', 'Design notes', 4), 'Just');
});

test('one edit reads one note; ambiguous batches match a full rebuild', async (t) => {
  const { fixture } = await import('./store-fixture.js');
  const { store, settings, events, files, counts, add, vault } = fixture(120);
  let flush;
  globalThis.window = { clearTimeout() { flush = null; }, setTimeout(fn) { flush = fn; return 1; } };
  t.after(() => { delete globalThis.window; });
  function check(trigger, full = true) {
    counts.reads = counts.scans = counts.notifications = 0;
    trigger();
    flush();
    assert.equal(counts.notifications, 1);
    assert.equal(counts.scans, Number(full));
    assert.equal(counts.reads, full ? files.size : 1);
    const snapshot = () => structuredClone([store.notes, store.byPath, store.tree, store.ui, store.notesIn('Areas'),
      store.pinnedNotes(), store.favouriteNotes(), store.dailyNotes()]);
    const actual = snapshot();
    store.rebuild();
    assert.deepEqual(actual, snapshot());
  }
  const [a, b] = files.values();
  check(events.resolved);
  b.stat.mtime = 999;
  b.frontmatter = { pinned: 'True', favorite: true };
  check(() => { events.modify(b); events.changed(b); events.resolved(); }, false);
  b.frontmatter = {};
  check(() => events.changed(b), false);
  settings.hiddenFolders = ['Areas'];
  check(() => events.modify(b));
  b.frontmatter.pinned = true;
  check(() => events.modify(b), false);
  vault.getConfig = () => 'Projects';
  check(() => events.changed(a));
  check(() => { events.modify(a); events.changed(b); });
  check(events.resolved);
  check(() => events.changed({ path: 'unknown.md' }));
  const c = add('New.md');
  check(() => { events.create(c); events.modify(b); });
  for (const next of ['Renamed.md', 'Projects/Renamed.md']) {
    const old = c.path;
    files.delete(old);
    c.path = next;
    c.basename = 'Renamed';
    files.set(next, c);
    settings.pinnedOrder = [old];
    check(() => { events.changed(b); events.rename(c, old); events.resolved(); });
    assert.deepEqual(settings.pinnedOrder, [next]);
  }
  files.delete(c.path);
  check(() => { events.delete(c); events.changed(b); });
  assert.deepEqual(settings.pinnedOrder, []);
  events.modify(a);
  store.stop();
  assert.equal(flush, null);
});
