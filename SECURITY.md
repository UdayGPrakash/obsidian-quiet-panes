# Security

## Reporting a problem

Please report security problems privately, not in a public issue: open
**Security → Report a vulnerability** on this repository. You should hear back within a week.

Only the latest release is supported.

## What the plugin does and does not do

- No network access. It makes no requests and loads nothing from the internet.
- No telemetry, accounts or analytics.
- It reads the notes in your vault to build the navigator, previews and search.
- It writes to a note only after you act: pinning or favouriting (one frontmatter line),
  the formatting bar, typing `[]`, or creating, renaming, moving and trashing notes and
  folders through Obsidian's own file API.
- Its settings are stored in `.obsidian/plugins/quiet-panes/data.json`; pane state is kept
  in Obsidian's local storage.
- No `innerHTML`, `eval` or remote code. The build test fails if any of these, or a
  network call, appears in the bundle.

## Releases

Releases are built by GitHub Actions from a tagged commit, with actions pinned to commit
hashes and dependency install scripts disabled. Each release carries a signed build
provenance, which you can check with:

    gh attestation verify main.js --repo UdayGPrakash/obsidian-quiet-panes

The plugin ships no runtime dependencies: `main.js` contains only this repository's code,
and CodeMirror is Obsidian's own copy.
