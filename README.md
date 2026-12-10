# Quiet Panes for Obsidian

A calm three-pane layout for Obsidian: a sidebar of pinned notes, favourites and notebooks,
a note list with previews, and your note, with notebook chips under the title and a small
formatting bar.

![Quiet Panes in Obsidian](docs/screenshots/paper.png)

## Who it is for

Quiet Panes is built for one way of working: capture into an Inbox, file into a shallow
set of folders (PARA's Projects, Areas, Resources and Archive fit well), pin what needs your
attention, and start the day from a daily note. It works with deeper folder trees too. If you
prefer to browse by tags or by the graph, this is probably not the plugin for you.
[The workflow](docs/workflow.md) describes it in full, with what the plugin does not try to do.

## What it adds

- **Navigator** (left sidebar): Today and periodic notes, Pinned, Favourites, and your
  folders as Inbox (notes at the top level), stacks (top-level folders) and notebooks
  (folders inside them). Expand any folder to see its subfolders, including empty ones.
  Select a folder to see its notes and all notes below it. Hidden folders stay hidden.
- **Note list**: title, preview, date. Drag a note onto a notebook to move it.
- **Icons** come from Obsidian's own set, so they follow your theme. Right-click a notebook to give it one of 63 icons.
- **On a note**: pin and favourite buttons, chips showing where the note lives, previous
  and next arrows on daily notes, and a floating formatting bar.
- **Typing `[]`** at the start of a line starts a checklist item.
- **Search** across titles and text, from the list or the command palette.
- **Quiet Panes colours**: two light and two dark palettes, or keep your own Obsidian theme.

A pinned note also leads the list of its own notebook (there is a setting to turn that off); a favourite keeps its normal place. Pinned and favourite are stored in the note itself as `pinned: true` and `favorite: true`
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

Once it is listed, search for "Quiet Panes" under **Settings → Community plugins → Browse**.
Until then:

- **By hand**: download `main.js`, `manifest.json` and `styles.css` from the latest release
  into `<vault>/.obsidian/plugins/quiet-panes/`, then enable Quiet Panes under
  **Settings → Community plugins**.
- **With BRAT** (keeps it updated): add this repository in the BRAT plugin. The repository
  is `UdayGPrakash/obsidian-quiet-panes`.

## Updating and releases

`npm version patch` (or `minor`/`major`) updates `package.json`, `manifest.json` and
`versions.json` together. Push the tag (the plain version, no `v`) and the Release workflow
builds and publishes the three files. `versions.json` maps each plugin version to the oldest
Obsidian it supports, so older Obsidian installs are offered the last version that works.

The plugin uses Obsidian's public API. A few conveniences use calls outside it, each one
guarded so it is skipped if a future Obsidian removes it: opening the settings page from
the sidebar, widening the sidebar on first run, and reading the attachments folder.

## Limits

- The chips and the formatting bar are placed inside Obsidian's note view, which has no
  API for that. If an Obsidian update changes that view they may disappear until updated;
  nothing else is affected.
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
