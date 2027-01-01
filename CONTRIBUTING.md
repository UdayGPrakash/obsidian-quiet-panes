# Contributing

## Setup

    npm install     # also points git at .githooks, which checks commit messages
    npm run dev     # builds and installs into a generated test vault at .dev/vault
    npm test        # unit tests, then a real Obsidian if it is installed
    npm run verify:creation  # require Obsidian and exercise the Folders + menu

The focused check opens a generated vault in a temporary profile. Set `OBSIDIAN_BIN` if the
desktop executable is not at the default macOS path. It fails if skipped and prints the
path to a fresh `creation.json` beside a menu screenshot under `.dev/`. The receipt records
the tested files, destinations and unchanged vault inventory. It is not a full-suite run.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org) for the squash title.
Describe the change for a user reading the changelog. Flag incompatible settings or behaviour
with `!` or a `BREAKING CHANGE:` footer. See [commit checks and version rules](scripts/commits.js).

## Review

- Keep the plugin offline. Write to notes only on deliberate user action.
- Prefer public Obsidian APIs. Guard anything outside them.
- Use only generated vaults for tests.

## Releasing

Obsidian reads `manifest.json` from main and downloads files from the matching
[GitHub release](https://github.com/UdayGPrakash/obsidian-quiet-panes/releases).
Keep main on the working version until the new downloads pass.

1. Start on a clean, up-to-date main with tags fetched. Use `npm run release -- --dry-run`
   to preview the bump. Run `npm run release -- --push` to prepare `release/X.Y.Z`,
   test it in Obsidian and push **only** the exact tag. Omit `--push` to inspect the
   local candidate first. For a minimum app change add `--min-app-version=1.9.0`
   to the release arguments so the change stays on the candidate branch.
2. Wait for the [Release workflow](.github/workflows/release.yml) to sign, publish
   and compare the three anonymous downloads with the tested build. From the candidate,
   with GitHub CLI and Obsidian installed, run the fresh-vault check below. Replace
   `X.Y.Z` with the actual version. It requires a real host and a new receipt.

       QUIET_PANES_RELEASE=X.Y.Z npm run verify:creation

3. After both pass, push `release/X.Y.Z` and open its PR to main. Require a green
   `test` on the latest merge candidate and review before merging. CI validates
   the tag, release visibility and all three files again for metadata changes.
   For a first release, publish the candidate tag the same way before listing.
4. After merging, mark that verified version Latest with `gh release edit X.Y.Z --latest`.
   Run `npm run build && node scripts/verify-release.js discover`
   from the tagged checkout. Confirm **Settings → Community plugins → Browse →
   Quiet Panes → Install → Enable** in a disposable vault. Allow time for the
   [directory](https://community.obsidian.md/plugins/quiet-panes) and caches to update.
   A pending listing needs a recheck before declaring an outage.

On failure, leave main and the previous release intact. Retry a transient download check with
`npm run build && node scripts/verify-release.js published` on the tag.
If a new build is needed, cut a fresh version from main. Published tags cannot
be moved or deleted. Never push a version bump directly to main.
