// Formatting commands for the toolbar. Each one is a plain text edit of the markdown.
import { EditorSelection } from '@codemirror/state';

const MARKER = /^(\s*)(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;
const KIND = { task: /^\s*[-*+]\s+\[[ xX]\]\s/, bullet: /^\s*[-*+]\s+(?!\[[ xX]\]\s)/, ordered: /^\s*\d+[.)]\s/ };

function selectedLines(state) {
  const lines = new Map();
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.set(n, state.doc.line(n));
  }
  return [...lines.values()];
}

// level 0 turns the line back into a paragraph.
export const setHeading = (level) => (view) => {
  if (view.state.readOnly) return false;
  const changes = selectedLines(view.state).map((line) => {
    const old = /^#{1,6}[ \t]+|^#{1,6}$/.exec(line.text)?.[0] ?? '';
    return { from: line.from, to: line.from + old.length, insert: level ? `${'#'.repeat(level)} ` : '' };
  });
  view.dispatch({ changes, userEvent: 'input.format' });
  return true;
};

export const toggleList = (kind) => (view) => {
  if (view.state.readOnly) return false;
  const lines = selectedLines(view.state).filter((l, _, all) => l.text.trim() || all.length === 1);
  const remove = lines.every((l) => KIND[kind].test(l.text));
  let n = 0;
  const changes = lines.map((line) => {
    const m = MARKER.exec(line.text);
    const marker = remove ? '' : kind === 'task' ? '- [ ] ' : kind === 'bullet' ? '- ' : `${++n}. `;
    return { from: line.from + m[1].length, to: line.from + m[0].length, insert: marker };
  });
  view.dispatch({ changes, userEvent: 'input.format' });
  return true;
};

export const insertLink = (url) => (view) => {
  if (view.state.readOnly || !url) return false;
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to).replace(/\n/g, ' ') || url.replace(/^https?:\/\//, '');
  const insert = `[${text.replace(/([\[\]])/g, '\\$1')}](${url.replace(/ /g, '%20').replace(/\)/g, '%29')})`;
  view.dispatch({ changes: { from, to, insert }, selection: EditorSelection.cursor(from + insert.length), userEvent: 'input.format' });
  return true;
};

// Insert a block on its own lines after the current line, with blank lines around it.
export const insertBlock = (block) => (view) => {
  if (view.state.readOnly) return false;
  const { doc } = view.state;
  const line = doc.lineAt(view.state.selection.main.head);
  const empty = line.text.trim() === '';
  const before = empty ? (line.number > 1 && doc.line(line.number - 1).text.trim() ? '\n' : '') : '\n\n';
  const next = line.number < doc.lines ? doc.line(line.number + 1).text : null;
  const after = next === null ? '\n' : next.trim() ? '\n' : '';
  const from = empty ? line.from : line.to;
  view.dispatch({ changes: { from, to: line.to, insert: before + block + after }, selection: EditorSelection.cursor(from + before.length + block.length), userEvent: 'input.format', scrollIntoView: true });
  return true;
};

export const TABLE = '| Column 1 | Column 2 |\n| --- | --- |\n|  |  |';
