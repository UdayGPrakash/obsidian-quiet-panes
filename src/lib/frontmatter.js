// Textual frontmatter handling. Nothing here parses or re-serialises YAML: the only edits
// are adding, changing or removing one `key: true` line, so the rest of the block keeps its
// exact bytes.

const FM = /^---[ \t]*(\r?\n)(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/;

export function frontmatterRange(text) {
  const offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const m = FM.exec(offset ? text.slice(1) : text);
  if (!m) return null;
  const open = m[0].indexOf(m[1]) + m[1].length;
  const closeLine = m[0].search(/---[ \t]*(?:\r?\n)?$/);
  return {
    start: offset,
    end: offset + m[0].length,
    innerStart: offset + open,
    innerEnd: offset + closeLine,
    eol: m[1],
  };
}

// A top-level `key: value` line. YAML lets the key be quoted, and a comment may follow the
// value, so `"pinned": true # for now` is the same property as `pinned: true`.
// Groups: 1 the key and colon, 2 the gap before the value, 3 the value, 4 a trailing comment
// and spaces, 5 the line break.
function lineRegex(key) {
  return new RegExp(`^((?:${key}|"${key}"|'${key}')[ \\t]*:)([ \\t]*)([^\\r\\n]*?)((?:[ \\t]+#[^\\r\\n]*)?[ \\t]*)(\\r?\\n|$)`, 'gm');
}
const TRUE = /^(true|True|TRUE)$/;
function flagLines(inner, key) {
  return [...inner.matchAll(lineRegex(key))];
}

export function getFlag(text, key) {
  const fm = frontmatterRange(text);
  if (!fm) return false;
  // YAML keeps the last of a repeated key.
  const m = flagLines(text.slice(fm.innerStart, fm.innerEnd), key).at(-1);
  return !!m && TRUE.test(m[3]);
}

export function setFlag(text, key, on) {
  const fm = frontmatterRange(text);
  if (!fm) {
    if (!on) return text;
    const bom = text.charCodeAt(0) === 0xfeff ? '\ufeff' : '';
    const body = bom ? text.slice(1) : text;
    const firstBreak = /\r\n|\n/.exec(body);
    const eol = firstBreak ? firstBreak[0] : '\n';
    return `${bom}---${eol}${key}: true${eol}---${eol}${body}`;
  }
  const inner = text.slice(fm.innerStart, fm.innerEnd);
  const lines = flagLines(inner, key);
  if (on) {
    if (!lines.length) return text.slice(0, fm.innerEnd) + `${key}: true${fm.eol}` + text.slice(fm.innerEnd);
    // Set every line that names the property, however its key is written, and leave the
    // key, its spacing and any comment as they are.
    let out = inner;
    for (const m of lines.reverse()) {
      if (TRUE.test(m[3])) continue;
      const at = m.index + m[1].length;
      out = out.slice(0, at) + (m[2] || ' ') + 'true' + out.slice(at + m[2].length + m[3].length);
    }
    return out === inner ? text : text.slice(0, fm.innerStart) + out + text.slice(fm.innerEnd);
  }
  if (!lines.length) return text;
  let out = inner;
  for (const m of lines.reverse()) out = out.slice(0, m.index) + out.slice(m.index + m[0].length);
  const next = text.slice(0, fm.innerStart) + out + text.slice(fm.innerEnd);
  // If that leaves the block Quiet Panes itself created (`---`, `---`), remove the block so
  // pinning and unpinning a note returns the file to its original bytes.
  const empty = `---${fm.eol}---${fm.eol}`;
  if (out === '' && lines.length === 1 && lines[0][0] === inner && next.startsWith(empty, fm.start)) {
    return next.slice(0, fm.start) + next.slice(fm.start + empty.length);
  }
  return next;
}
