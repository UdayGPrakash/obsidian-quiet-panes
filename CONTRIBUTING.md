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

Use a clean checkout, an authenticated GitHub CLI with `gh attestation verify`
(tested with 2.108.0), and a local Obsidian. Allow one maintainer at a time
to change a release. GitHub does not atomically check the files and publish.
[BRAT can select a public prerelease](https://github.com/TfTHacker/obsidian42-brat/blob/e9484d8f74b3b75ef59e33c9c9db139abaf039af/src/features/BetaPlugins.ts#L375-L379)
even when GitHub Latest and the Obsidian directory still offer the previous version.

1. Start from reviewed, up-to-date main. Preview with `npm run release -- --dry-run`.
   Run `npm run release -- --push` to test a separate `release/X.Y.Z` branch and
   push only the annotated numeric tag. Omit `--push` to inspect it locally.
   Add `--min-app-version=1.9.0` if the minimum needs changing on the candidate.
   The [tag workflow](.github/workflows/release.yml) signs the build, uploads a
   private draft and verifies all three authenticated downloads against it.
   GitHub Actions supplies the signature. No personal signing key is required.

2. Wait for the tag job to pass. Replace `X.Y.Z` with the actual version.
   On that tagged checkout, use these commands for an **approved publication**.

       npm run build
       node scripts/promote-release.js X.Y.Z --publish

   The command checks the draft files, their exact workflow, ref and commit
   provenance, then installs those bytes in a disposable vault. It rechecks
   the draft before making it a public prerelease. It repeats the checks on
   anonymous downloads in another fresh host before marking it stable. Keep
   both creation receipts and the tag run URL. The command leaves Latest alone.

3. Only after success, push `git push --no-follow-tags -u origin release/X.Y.Z`
   and open a PR into main. Require review and a green `test` on the latest
   merge candidate. CI requires the exact stable release and compares each
   signed download with the merge build. For a first release do the same
   before submitting the directory entry. No listing or Latest check runs yet.

4. After merge, confirm main advertises that exact version. From the tagged
   checkout run the following. The readback checks Latest, the public main
   manifest and the [registry](https://community.obsidian.md/plugins/quiet-panes).

       node scripts/verify-release.js published &&
         gh release edit X.Y.Z --latest &&
         node scripts/verify-release.js discover

   Confirm **Community plugins → Browse → Quiet Panes → Install → Enable** in
   a disposable vault. To repeat the downloaded host check independently
   on a verified version, run `QUIET_PANES_RELEASE=X.Y.Z npm run verify:creation`.

### Recovery

- **Before main changes**, keep the previous version and Latest intact. A bad
  draft stays private. A failed public check tries to return the same release
  to draft and reads its state back. After any interruption or unconfirmed
  quarantine, stop and inspect the exact ID, tag and visibility in GitHub.
  If the failed release is still public, return that release to draft and
  verify its absence from the anonymous release list. If locked or immutable,
  escalate to the maintainer for quarantine. Never delete or move the tag.
  Retry only after confirming draft state and unchanged signed bytes with
  `node scripts/verify-release.js staged X.Y.Z`. Use a new higher tag if the
  build, source or reviewed inputs changed.
- **Missed Latest update** with valid stable bytes and matching main means
  repeat step 4 for that version. If only the registry or cached manifest
  lags, repeat `discover` after propagation. Do not republish on an index delay.
- **Bad version already on main** needs a forward fix. Keep the prior good
  release available. Restore the known-good runtime through a reviewed change
  without reverting version files, then cut a higher patch with
  `npm run release -- patch --push`. Repeat all checks. History is append-only,
  so a direct downgrade is rejected. Avoid withdrawing files that main still
  advertises until the replacement is verified and promoted.
