# Changelog

Notable changes to Quiet Panes. Written by `npm run release` from the commit history;
versions follow [semantic versioning](https://semver.org).

## 0.2.0 - 2026-12-09

### Added

- Pinned notes lead the list of their own notebook, above newer notes. Turn it off with **Pinned notes first** in the settings.
- A benchmark (`npm run bench`) that runs the plugin on a large generated vault.

### Changed

- The right-click menu on a note lists Quiet Panes's own actions; Obsidian's and other plugins' file actions are behind **More actions…**.
- Previews no longer repeat a note's title when the note opens with it as a heading.
- Faster on large vaults: list rows are reused between redraws, nothing is drawn while the navigator is hidden, and off-screen rows are not laid out. On 5,000 notes a save now costs about 10 ms instead of 50.

### Fixed

- Short pauses while typing, caused by the notebook chips being rebuilt inside the editor on every save.
- Deleting a notebook or a note now forgets its icon and its place among the pinned notes.

## 0.1.0 - 2026-12-09

### Added

- Navigator with Today and periodic notes, Pinned, Favourites, and folders as Inbox,
  stacks and notebooks
- Note list with previews, dates and drag to move
- Pin and favourite buttons, notebook chips and a formatting bar on notes
- Typing `[]` to start a checklist item
- Search across titles and text
- Two light and two dark palettes, or your own Obsidian theme
- A switch for every control, and a density setting that goes compact when space is tight
