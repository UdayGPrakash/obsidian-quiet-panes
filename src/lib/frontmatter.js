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

function lineRegex(key) {
  return new RegExp(`^(${key}[ \\t]*:[ \\t]*)([^\\r\\n]*?)([ \\t]*)(\\r?\\n|$)`, 'm');
}

export function getFlag(text, key) {
  const fm = frontmatterRange(text);
  if (!fm) return false;
  const m = lineRegex(key).exec(text.slice(fm.innerStart, fm.innerEnd));
  return !!m && /^(true|True|TRUE)$/.test(m[2]);
}

export function setFlag(text, key, on) {
  const fm = frontmatterRange(text);
  if (!fm) {
    if (!on) return text;
    const bom = text.charCodeAt(0) === 0xfeff ? '﻿' : '';
    const body = bom ? text.slice(1) : text;
    const firstBreak = /\r\n|\n/.exec(body);
    const eol = firstBreak ? firstBreak[0] : '\n';
    return `${bom}---${eol}${key}: true${eol}---${eol}${body}`;
  }
  const inner = text.slice(fm.innerStart, fm.innerEnd);
  const m = lineRegex(key).exec(inner);
  if (on) {
    if (m) {
      if (/^(true|True|TRUE)$/.test(m[2])) return text;
      const at = fm.innerStart + m.index + m[1].length;
      return text.slice(0, at) + 'true' + text.slice(at + m[2].length);
    }
    return text.slice(0, fm.innerEnd) + `${key}: true${fm.eol}` + text.slice(fm.innerEnd);
  }
  if (!m) return text;
  const from = fm.innerStart + m.index;
  const next = text.slice(0, from) + text.slice(from + m[0].length);
  // If that leaves the block Quiet Panes itself created (`---`, `---`), remove the block so
  // pinning and unpinning a note returns the file to its original bytes.
  const empty = `---${fm.eol}---${fm.eol}`;
  if (next.startsWith(empty, fm.start) && inner === m[0]) {
    return next.slice(0, fm.start) + next.slice(fm.start + empty.length);
  }
  return next;
}
