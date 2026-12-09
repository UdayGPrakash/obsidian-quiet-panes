// Editor behaviour added to Obsidian's own CodeMirror editor. Each of these only ever
// changes the note in answer to a key the user typed or a button they pressed.
import { EditorView } from '@codemirror/view';
import { EditorSelection, Prec } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';

const LITERAL = /code|math|frontmatter|comment|tag/i;

// True where markdown is shown as typed (code, maths, frontmatter, comments), going by the
// names Obsidian's parser gives its nodes.
function isLiteralAt(state, pos) {
  let node;
  try {
    node = syntaxTree(state).resolveInner(pos, -1);
  } catch {
    return false;
  }
  for (; node; node = node.parent) if (LITERAL.test(node.name)) return true;
  return false;
}

// A typed [] on an otherwise empty line (or straight after a list marker) starts an
// ordinary task. Obsidian's bracket pairing usually has the closing bracket in place
// already, so both "[|" and "[|]" at the end of the line count.
export function taskInput(view, from, to, text) {
  const { state } = view;
  if (text !== ']' || from !== to || state.readOnly || view.composing ||
      state.selection.ranges.length !== 1 || !state.selection.main.empty ||
      state.selection.main.head !== from) return false;
  const line = state.doc.lineAt(from);
  if (from === line.from || state.doc.sliceString(from - 1, from) !== '[') return false;
  const rest = state.doc.sliceString(from, line.to);
  if (rest !== '' && rest !== ']') return false;
  const prefix = state.doc.sliceString(line.from, from - 1);
  const indent = /^[ \t]*$/.test(prefix);
  if (!indent && !/^[ \t]*[-+*][ \t]+$/.test(prefix)) return false;
  if (line.text.includes('<%') || isLiteralAt(state, from)) return false;
  const marker = indent ? '- [ ] ' : '[ ] ';
  view.dispatch({
    changes: { from: from - 1, to: line.to, insert: marker },
    selection: { anchor: from - 1 + marker.length },
    scrollIntoView: true,
    userEvent: 'input.type',
  });
  return true;
}
export const taskShortcut = Prec.high(EditorView.inputHandler.of(taskInput));

function run(state, pos, ch, dir) {
  let n = 0;
  for (let p = pos; ; p += dir) {
    const c = dir < 0 ? state.sliceDoc(p - 1, p) : state.sliceDoc(p, p + 1);
    if (c !== ch) return n;
    n++;
  }
}
// Whether [from, to] sits directly inside a pair of `marker`s. For a single * the count of
// stars decides, so the stars of **bold** are not mistaken for italics.
function wrappedBy(state, from, to, marker) {
  const len = marker.length;
  if (state.sliceDoc(from - len, from) !== marker || state.sliceDoc(to, to + len) !== marker) return false;
  if (marker !== '*') return true;
  return run(state, from, '*', -1) % 2 === 1 && run(state, to, '*', 1) % 2 === 1;
}

// Bold, italic, highlight: wrap the selection (or the word at the caret) in the marker, or
// take the marker away when it is already there.
export const toggleWrap = (marker) => (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  const len = marker.length;
  const spec = state.changeByRange((range) => {
    let { from, to } = range;
    if (range.empty) {
      const word = state.wordAt(from);
      if (word) ({ from, to } = word);
    }
    if (wrappedBy(state, from, to, marker)) {
      return { changes: [{ from: from - len, to: from }, { from: to, to: to + len }], range: EditorSelection.range(range.anchor - len, range.head - len) };
    }
    const inner = state.sliceDoc(from, to);
    if (inner.length >= len * 2 + 1 && inner.startsWith(marker) && inner.endsWith(marker) && (marker !== '*' || !inner.startsWith('**'))) {
      return { changes: [{ from, to: from + len }, { from: to - len, to }], range: EditorSelection.range(from, to - len * 2) };
    }
    if (from === to) return { changes: { from, insert: marker + marker }, range: EditorSelection.cursor(from + len) };
    return { changes: [{ from, insert: marker }, { from: to, insert: marker }], range: EditorSelection.range(range.anchor + len, range.head + len) };
  });
  view.dispatch({ ...spec, userEvent: 'input.format' });
  return true;
};
