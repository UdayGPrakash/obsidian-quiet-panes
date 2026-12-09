# Contributing

## Setup

    npm install     # also points git at .githooks, which checks commit messages
    npm run dev     # builds and installs into a generated test vault at .dev/vault
    npm test        # unit tests, then a real Obsidian if it is installed

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):

    <type>(<optional scope>): <summary>

| Type | Use for | Release |
| --- | --- | --- |
| `feat` | something a user can now do | minor |
| `fix` | a bug a user could hit | patch |
| `perf` | faster or lighter, same behaviour | patch |
| `docs`, `test`, `refactor`, `build`, `ci`, `chore`, `style` | everything else | none |

Add `!` after the type (`feat!: …`) or a `BREAKING CHANGE:` footer when existing settings
or behaviour change incompatibly. Write the summary for a user reading the changelog:
`fix(list): keep the open note highlighted after a rename`. The hook and CI reject other
shapes. Pull requests are squash-merged, so the PR title becomes the commit and follows
the same rule.

## Rules for code

- Build DOM with `h()`; never `innerHTML`. No inline styles: classes and CSS variables.
- No network access and no new runtime dependencies.
- Only write to a note after a deliberate user action.
- No default hotkeys. Public Obsidian API first; guard anything outside it.
- Tests never touch a real vault: they generate one in a temp folder.

## Releasing

    npm run release -- --dry-run    # shows the next version and its changelog
    npm run release -- --push       # tests, bumps, writes the changelog, tags, pushes

The version comes from the commits since the last tag. The script updates `package.json`,
`manifest.json`, `versions.json` and `CHANGELOG.md` in one `chore(release)` commit and tags
it with the plain version (no `v`, as Obsidian requires). Pushing the tag runs the Release
workflow, which tests again, checks the tag against the manifest, signs the build
provenance and publishes `main.js`, `manifest.json` and `styles.css` with that version's
changelog as the notes. Version tags cannot be moved or deleted once pushed.

If a release needs a newer Obsidian, raise `minAppVersion` in `manifest.json` in its own
commit first; `versions.json` then records it for that version onwards.
