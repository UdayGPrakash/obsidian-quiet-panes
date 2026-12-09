// Build the synthetic vault used for development and tests. Safe to re-run: it recreates it.
// Every note in it is made up here; nothing is copied from a real vault.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

function makePng(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export async function makeFixture(root) {
  await fs.rm(root, { recursive: true, force: true });
  const write = async (rel, content) => {
    const abs = path.join(root, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content);
  };
  await write('.obsidian/app.json', JSON.stringify({ attachmentFolderPath: 'Attachments' }, null, 2));
  await write('.obsidian/workspace.json', '{}');
  // Periodic Notes with weekly and quarterly notes on, so the sidebar shows This Week and This Quarter.
  await write('.obsidian/community-plugins.json', JSON.stringify(['periodic-notes']));
  await write('.obsidian/plugins/periodic-notes/data.json', JSON.stringify({ daily: { format: '', folder: '' }, weekly: { format: '', folder: '', enabled: true }, quarterly: { format: '', folder: '', enabled: true } }, null, 2));
  await write('.trash/.keep', '');

  await write('Currently working on.md', `---
pinned: true
tags: [work, live]
---
# This week

- [x] Ship the fidelity tests
- [ ] Review ABC-123 with the platform team
- [ ] Reply on https://github.com/acme/widgets/pull/482
    - [ ] Nested follow-up
    - [x] Another nested item

## Notes

Talked to **Priya** about the *rollout*. See [[Release checklist]] and [[Meeting notes#Decisions|the decisions]].
Some \`inline code\`, ~~struck~~ and ==highlighted== text.

> Calm software is a feature.

A link to a note that does not exist yet: [[Ideas for Q3]].
`);
  await write('Backlog to check later.md', `---
pinned: true
---
- [ ] Read the incident review for OPS-88
- [ ] Try the new build cache

Plain paragraph with a [web link](https://example.com/docs) and a bare URL https://github.com/acme/widgets/issues/7 inside.
`);
  await write('Scratch.md', 'Quick thoughts, no frontmatter, no trailing newline');
  await write('Projects/Release checklist.md', `---
favorite: true
owner:   "Sam"
aliases:
  - Release
---

# Release checklist

1. Freeze the branch
2. Run the smoke tests
3. Tag and publish

| Step | Owner | Done |
| --- | :---: | ---: |
| Freeze | Priya | yes |
| Smoke \\| tests | Sam | no |

![[diagram.png]]

\`\`\`dataview
TABLE status FROM "Projects"
\`\`\`

\`\`\`js
const answer = 42;
\`\`\`

Templater: <% tp.date.now() %>
`);
  await write('Projects/Workbook/Design notes.md', `# Design notes

Three panes. See [[Release checklist]] and ![[diagram.png|200]].

## Typography

Atkinson Hyperlegible for notes.

### Sizes

16 px by default.

## Colour

Four themes.
`);
  await write('Projects/Workbook/Archive/2023/Old plan.md', '# Old plan\n\nFrom a deeper folder. Links to [[Design notes]].\n');
  await write('Projects/Workbook/Empty note.md', '');
  await write('Areas/Meetings/Meeting notes.md', `# Meeting notes

## Decisions

* Ship on Tuesday
* Keep the files plain markdown

## Actions

+ Sam to write the README
`);
  await write('Areas/Meetings/Windows line endings.md', '# CRLF note\r\n\r\n- [ ] first\r\n- [x] second\r\n\r\nLast line\r\n');
  await write('Areas/Meetings/Mixed endings.md', 'line one\nline two\r\nline three\rline four\n\n\ntrailing spaces   \n\ttabbed\n');
  await write('Areas/Meetings/BOM note.md', '﻿---\ntitle: bom\n---\nHas a byte order mark.\n');
  await write('Areas/People.md', '# People\n\nSee [[Meeting notes]].\n');
  await write('Areas/Empty notebook/.gitkeep', '');
  await write('Reference/Duplicate.md', 'First duplicate.\n');
  await write('Reference/Deep/Duplicate.md', 'Second duplicate, linked as [[Reference/Duplicate]].\n');
  await write('Reference/Odd formatting.md', `Setext heading
==============

*   star list with wide spacing
*   second

1) paren ordered
2) second

- [X] capital X task
-   [ ] wide task

    indented code block

<div class="note">raw html block</div>

Line with two trailing spaces  
and a hard break.

[ref link][1]

[1]: https://example.com "Title"

Final line without newline`);
  await write('Attachments/Ignored note.md', 'A markdown file inside the attachments folder.\n');
  // A small generated PNG (a soft accent-coloured card), so image rendering can be seen.
  const png = makePng(360, 140, (x, y) => {
    const edge = x < 4 || y < 4 || x >= 356 || y >= 136;
    const bar = y > 40 && y < 56 && x > 32 && x < 200;
    const line = (y > 76 && y < 84 && x > 32 && x < 300) || (y > 98 && y < 106 && x > 32 && x < 240);
    return edge ? [0xe4, 0xe0, 0xd9] : bar ? [0xb4, 0x45, 0x2f] : line ? [0xc9, 0xc3, 0xba] : [0xf7, 0xf3, 0xec];
  });
  await write('Attachments/diagram.png', png);
  await write('Attachments/spec.pdf', '%PDF-1.4 fixture');
  await write('.hidden-folder/secret.md', 'Never shown.\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(import.meta.dirname, '..', '.dev', 'vault');
  await makeFixture(root);
  console.log(`Fixture vault written to ${root}`);
}
