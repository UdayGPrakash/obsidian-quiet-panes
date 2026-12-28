# Changelog

Notable changes to Quiet Panes. Written by `npm run release` from the commit history;
versions follow [semantic versioning](https://semver.org).

## 0.6.1 - 2026-12-28

### Fixed

- Align compact note dividers with their text (#19)

## 0.6.0 - 2026-12-25

### Added

- Scope search to the selected folder (#16)

### Fixed

- Remove folder pills while keeping daily navigation (#15)
- Create subfolders inside the selected folder (#14)
- Use folder terminology throughout Quiet Panes (#13)

### Changed

- Refresh one edited note without rescanning the vault (#10)

## 0.5.0 - 2026-12-12

### Added

- The **Notebooks** sidebar adds notebooks and stacks from one + menu. It shows where each will be created. To add a note, use the separate compose button (#6, #7).

## 0.4.0 - 2026-12-10

### Added

- Show nested folders and their notes

## 0.3.3 - 2026-12-09

### Fixed

- Leave the next line alone when a selection ends at its start
- Count everything in a folder before deleting it
- Pin and favourite notes whose property key is quoted or commented

## 0.3.2 - 2026-12-09

### Fixed

- Bring the formatting bar back after leaving reading view
- Honour reduced motion without overriding other styles

## 0.3.1 - 2026-12-09

(0.3.0 was tagged by mistake without its version bump and was never published.)

### Added

- A short welcome card the first time Quiet Panes runs in a vault, explaining stacks, notebooks, Pinned and Favourites. Dismiss it with **Got it**.
- 24 more notebook icons (63 in all).

### Changed

- All icons now come from Obsidian's built-in (Lucide) set, so they match the rest of the app and follow its themes. Icons you chose for notebooks are kept.

### Fixed

- A note opened in its own window now gets the Quiet Panes colours.
- Menus opened from a pop-out window appear at the pointer.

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
