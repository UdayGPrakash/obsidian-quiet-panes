# Contributing

## Setup

    npm install     # also points git at .githooks, which checks commit messages
    npm run dev     # builds and installs into a generated test vault at .dev/vault
    npm test        # unit tests, then a real Obsidian if it is installed
    npm run verify:creation  # require Obsidian and exercise the Notebooks + menu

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

    npm run release -- --dry-run    # shows the next version and its changelog
    npm run release -- --push       # tests, bumps, writes the changelog, tags, pushes

Version tags cannot be moved or deleted once pushed. See the [release workflow](.github/workflows/release.yml).

If a release needs a newer Obsidian, raise `minAppVersion` in `manifest.json` in its own
commit first; `versions.json` then records it for that version onwards.
