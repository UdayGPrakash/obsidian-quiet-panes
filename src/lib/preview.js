import { frontmatterRange } from './frontmatter.js';

// Plain text for list previews and search: markdown syntax removed, whitespace collapsed.
export function stripMarkdown(text) {
  const fm = frontmatterRange(text);
  let s = fm ? text.slice(fm.end) : text;
  s = s
    .replace(/^(```|~~~).*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/%%[\s\S]*?%%/g, ' ')
    .replace(/!\[\[[^\]\n]*\]\]/g, ' ')
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, ' ')
    .replace(/\[\[([^\]|\n]*?)(?:\\?\|([^\]\n]*))?\]\]/g, (_, target, alias) => alias || target)
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>\n]*>/g, ' ')
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/gm, '')
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '')
    .replace(/^[ \t]*(?:=+|-+)[ \t]*$/gm, '')
    .replace(/^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$/gm, '')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__|~~|==)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/(^|[^\w*])[*_](?=\S)([^*_\n]*?\S)[*_](?!\w)/g, '$1$2')
    .replace(/`+([^`\n]*)`+/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}

export function headingsOf(text) {
  const out = [];
  let fence = null;
  const fm = frontmatterRange(text);
  const body = fm ? text.slice(fm.end) : text;
  for (const line of body.split(/\r\n|\r|\n/)) {
    const f = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const m = /^[ \t]{0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2] });
  }
  return out;
}

// The text shown under a note's title in the list. A note that opens with its own title as
// a heading would only say the title twice, so that heading is left out.
export function previewText(text, title, length) {
  const fm = frontmatterRange(text);
  let body = fm ? text.slice(fm.end) : text;
  const first = body.match(/^\s*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*(?:\r?\n|$)/);
  if (first && first[1].trim().toLowerCase() === String(title).trim().toLowerCase()) body = body.slice(first[0].length);
  return stripMarkdown(body).slice(0, length);
}
