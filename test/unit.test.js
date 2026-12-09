import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, EditorSelection } from '@codemirror/state';
import { taskInput, toggleWrap } from '../src/commands.js';
import { setHeading, toggleList } from '../src/lib/format.js';
import { setFlag, getFlag } from '../src/lib/frontmatter.js';
import { buildTree, containerOf, makeHiddenTest } from '../src/lib/model.js';
import { normaliseSettings, DEFAULT_SETTINGS, FORMAT_BUTTONS } from '../src/lib/options.js';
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

test('folders become Inbox, stacks and notebooks; deeper folders roll up', () => {
  assert.deepEqual(containerOf('Note.md'), { container: '', from: '' });
  assert.equal(containerOf('Areas/Note.md').container, 'Areas');
  assert.deepEqual(containerOf('Areas/Meetings/Deep/Er/Note.md'), { container: 'Areas/Meetings', from: 'Meetings / Deep / Er' });
  const tree = buildTree(['a.md', 'Areas/b.md', 'Areas/Meetings/c.md', 'Areas/Meetings/Old/d.md'], ['Areas', 'Areas/Meetings', 'Areas/Meetings/Old', 'Empty']);
  const flat = JSON.stringify(tree, (k, v) => (v instanceof Map ? [...v.values()] : v));
  assert.ok(flat.includes('"path":"Areas/Meetings","count":2'));
  assert.ok(flat.includes('"name":"Empty"') && !flat.includes('Areas/Meetings/Old'));
  const hidden = makeHiddenTest({ attachmentsFolder: 'Attachments', hiddenFolders: ['Templates'] });
  assert.ok(hidden('.obsidian') && hidden('Attachments/Sub') && hidden('Templates'));
  assert.ok(!hidden('Areas') && !hidden('Templates and more') && !hidden(''));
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
  // Every on/off control has a default, so a new option is on for people upgrading.
  assert.ok(Object.values(DEFAULT_SETTINGS).filter((v) => typeof v === 'boolean').length >= 24);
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
