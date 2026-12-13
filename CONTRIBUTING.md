# Contributing

## Setup

    npm install     # also points git at .githooks, which checks commit messages
    npm run dev     # builds and installs into a generated test vault at .dev/vault
    npm test        # unit tests, then a real Obsidian if it is installed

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
