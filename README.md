# Quiet Panes for Obsidian

A calm three-pane layout for Obsidian: a sidebar of pinned notes, favourites and folders,
a note list with previews, and your note with a small formatting bar.

![The Workbook folder is selected. Archive and its 2023 subfolder appear in the sidebar, and the Old plan note from 2023 is visible in the Workbook list.](docs/screenshots/nested-folders.png)

## Who it is for

Capture into an Inbox, file notes in folders, pin what needs your attention, and start
from a daily note. Keep the folder tree as shallow or as deep as you need. PARA's Projects,
Areas, Resources and Archive fit well. If you prefer to browse by tags or by the graph,
Obsidian's own views may suit you better.
[The workflow](docs/workflow.md) describes it in full, with what the plugin does not try to do.

## What it adds

- **Navigator** (left sidebar): Today and periodic notes, Pinned, Favourites, and your
  folders as Inbox (notes at the vault root), top-level folders, and subfolders.
  Expand any folder to see its subfolders, including empty ones.
  Select a folder to see its notes and all notes below it. Hidden folders stay hidden.
- Use **+** beside **Folders** to create a subfolder directly inside the selected folder or a top-level folder at the vault root. The menu shows where each goes. To create a note, use the compose button above the note list.
- **Note list**: title, preview, date. Notes from a subfolder show where they live. Drag a
  note onto the exact folder you want to move it to.
- **Icons** come from Obsidian's own set, so they follow your theme. Right-click a subfolder to give it one of 63 icons.
- **On a note**: pin and favourite buttons and a floating formatting bar. Daily notes have
  previous, next and Today controls beneath the title.
- **Typing `[]`** at the start of a line starts a checklist item.
- **Search** titles and text in the current folder and its descendants (Inbox: root notes only).
  Switch to all visible notes from the search window; the command palette searches all visible notes directly.
  Title matching covers the entire scope, and text matching is limited to the newest 4,000 notes.
  The search window shows when results are limited. New notes from search go to the folder selected
  when search opened, even when searching all notes.
- **Quiet Panes colours**: two light and two dark palettes, or keep your own Obsidian theme.

A pinned note also leads the list of its own folder (there is a setting to turn that off); a favourite keeps its normal place. Pinned and favourite are stored in the note itself as `pinned: true` and `favorite: true`
properties, so they travel with the vault.

## Settings

Every control can be switched off on its own in **Settings → Quiet Panes**: each sidebar
section, each part of a list row, each button on a note, and each button of the formatting
bar. **Density** can be Comfortable, Compact, or Automatic, which goes compact when the
navigator is narrow or the window is short. Below 440px the navigator shows one pane at a
time.

No hotkeys are set by default. Assign your own under **Settings → Hotkeys** (search
"Quiet Panes").

## Install

Open **Settings → Community plugins → Browse**, search for **Quiet Panes**, then choose
**Install** and **Enable**. You can also open the [Obsidian community listing](https://community.obsidian.md/plugins/quiet-panes).

Already installed? Go to **Settings → Community plugins → Check for updates**, then choose
**Update** next to Quiet Panes when it's offered. The community listing may take time
to pick up a new GitHub release.

To install a specific version, download `main.js`, `manifest.json` and `styles.css` from the
[GitHub releases](https://github.com/UdayGPrakash/obsidian-quiet-panes/releases) into
`<vault>/.obsidian/plugins/quiet-panes/`, then reload Obsidian and enable Quiet Panes under
**Settings → Community plugins**. If you already use BRAT, you can add
`UdayGPrakash/obsidian-quiet-panes` there instead.

## Releases

See [Contributing](CONTRIBUTING.md#releasing) for the release process.

The plugin uses Obsidian's public API. A few conveniences use calls outside it, each one
guarded so it is skipped if a future Obsidian removes it: opening the settings page from
the sidebar, widening the sidebar on first run, and reading the attachments folder.

## Limits

- Daily note arrows need **Show inline title** in Obsidian’s Appearance settings. The arrows
  and the formatting bar are placed inside Obsidian’s note view, which has no API for that.
  If an Obsidian update changes that view they may disappear until updated; nothing else is affected.
- The editor is Obsidian's. Obsidian rewrites Windows (CRLF) line endings as LF when you
  leave a note, with or without this plugin.
- "Open another vault" opens Obsidian's vault chooser; a plugin cannot switch vaults in
  place.
- There is no read-only mode: Obsidian has no API for one.
- Pin and favourite change one frontmatter line as text, so the rest of your frontmatter
  keeps its exact formatting. Obsidian's own property editor may reformat it.
- Not yet tested on phones and tablets. The formatting bar is desktop only.

## Changes

See the [changelog](CHANGELOG.md).

## Development

    npm install
    npm run dev     # builds and installs into a generated test vault at .dev/vault
    npm test        # unit tests, then drives a real Obsidian (skipped if not installed)

The end-to-end test starts its own Obsidian with a throwaway profile and a generated vault
in a temp folder. It never touches your Obsidian or your vaults. `QUIET_PANES_SHOTS=1 npm test`
refreshes the screenshots; `OBSIDIAN_ASAR=/path/to/obsidian-x.y.z.asar npm test` runs
against a newer Obsidian. Tested on 1.8.9 and 1.15.1.

Commit messages follow Conventional Commits and releases are cut with `npm run release`.
See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

No network access, no telemetry, and notes are only written after you act. See
[SECURITY.md](SECURITY.md) for details, how to report a problem, and how to verify a release.

## Licence

MIT. See [LICENSE](LICENSE).
