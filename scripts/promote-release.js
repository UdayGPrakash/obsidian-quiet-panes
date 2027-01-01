// Explicit maintainer command. A tag push only prepares a private draft.
// BRAT may pick a prerelease, so even that transition needs fresh host proof.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkedBuild, draftFiles, repo, verifyFiles, verifyPublished } from './verify-release.js';

function releaseById(id, change) {
  const args = ['api', '--hostname', 'github.com', `repos/${repo}/releases/${id}`];
  if (change) args.push('--method', 'PATCH', '--input', '-');
  return JSON.parse(execFileSync('gh', args, { input: JSON.stringify(change) }));
}

export async function promote(build, { read, request, check = verifyFiles, release = releaseById } = {}) {
  const { version, manifest, files } = build;
  const { id, downloaded } = draftFiles(build, read);
  const observe = () => {
    const info = release(id);
    assert.equal(info.id, id);
    assert.equal(info.tag_name, version);
    return info;
  };
  function set(draft, prerelease) {
    release(id, { draft, prerelease, make_latest: 'false' });
    const state = observe();
    assert.equal(state.draft, draft);
    assert.equal(state.prerelease, prerelease);
  }

  check(build, downloaded, { host: true });
  const staged = observe();
  assert.ok(staged.draft && staged.prerelease && !staged.immutable, 'Candidate changed or is immutable');
  // Host checks take time. A replaced upload must fail while still private.
  assert.equal(draftFiles(build, read).id, id, 'Staged release changed during host proof');
  try {
    set(false, true);
    const preview = () => verifyPublished(manifest, files, request, id);
    check(build, await preview(), { host: true });
    // Recheck the public files after the host ran, before changing visibility.
    await preview();
    set(false, false);
    await verifyPublished(manifest, files, request);
  } catch (failure) {
    // Read by ID even after an ambiguous PATCH response. Never delete a tag,
    // retry publication or touch a different release.
    try {
      const current = observe();
      if (!current.draft) set(true, true);
    } catch (error) {
      throw new AggregateError([failure, error],
        `Quarantine unconfirmed for release ${id} (${version}). Stop and inspect GitHub before retrying.`);
    }
    throw failure;
  }
}

if (import.meta.filename === process.argv[1]) {
  const [version, confirmation] = process.argv.slice(2);
  assert.ok(version && confirmation === '--publish', 'Usage: node scripts/promote-release.js X.Y.Z --publish');
  execFileSync('git', ['fetch', '--tags', 'origin', 'main'], { stdio: 'inherit' });
  await promote(checkedBuild('staged', version));
  console.log(`Verified stable release ${version}. Open the version PR next. Latest stays separate.`);
}
