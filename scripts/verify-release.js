// Run from the repository root after building. Only metadata changes need the network
// in PR CI. An ordinary feature branch can legitimately differ from the last release.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const repo = 'UdayGPrakash/obsidian-quiet-panes';
const assets = ['manifest.json', 'main.js', 'styles.css'];
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function checkMetadata({ manifest, versions, pkg, lock }, tag) {
  const { id, version, minAppVersion } = manifest;
  assert.equal(id, 'quiet-panes');
  assert.match(version, versionPattern);
  assert.match(minAppVersion, versionPattern);
  assert.equal(tag, version, 'Expected the exact unprefixed manifest version');
  assert.equal(pkg.version, version);
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  assert.equal(versions[version], minAppVersion);
  for (const key of Object.keys(versions)) {
    assert.match(key, versionPattern);
    assert.ok(key.localeCompare(version, 'en', { numeric: true }) <= 0, `Unexpected future version ${key}`);
  }
}

export function checkHistory({ manifest, versions }, prior) {
  assert.ok(!Object.hasOwn(prior, manifest.version), 'A release needs a new version');
  assert.deepEqual(versions, { ...prior, [manifest.version]: manifest.minAppVersion },
    'Append only the new release to versions.json so older installs still have their fallback');
}

async function get(url, request = fetch, headers = {}) {
  const response = await request(url, { headers, signal: AbortSignal.timeout(30000) });
  assert.ok(response.ok, `${url} returned HTTP ${response.status}`);
  return response;
}

const api = `repos/${repo}/releases`;
function checkVisibility(info, version, where, prerelease = false) {
  assert.equal(info.tag_name, version, `${where} must point to ${version}`);
  assert.equal(info.draft, false, `${where} is still a draft`);
  assert.equal(info.prerelease, prerelease, `Unexpected prerelease status at ${where}`);
}

async function metadata(endpoint, request) {
  const headers = process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {};
  return (await get(`https://api.github.com/${api}/${endpoint}`, request, headers)).json();
}

export async function verifyPublished(manifest, files, request = fetch, candidateId) {
  const { version } = manifest;
  const release = await metadata(`tags/${version}`, request);
  checkVisibility(release, version, 'Public release', candidateId !== undefined);
  if (candidateId !== undefined) assert.equal(release.id, candidateId, 'Different candidate');
  const downloaded = {};
  for (const name of assets) {
    const url = `https://github.com/${repo}/releases/download/${version}/${name}`;
    const bytes = Buffer.from(await (await get(url, request)).arrayBuffer());
    assert.ok(bytes.length && bytes.equals(files[name]), `${name} differs from the tested build`);
    downloaded[name] = bytes;
  }
  return downloaded;
}

// Only an authenticated maintainer or the tag job can read a draft. Never use
// an asset-provided URL with credentials. Preserve binary bytes, including EOF.
export function draftFiles({ version, files }, read = readDraft) {
  const matches = read('?per_page=100').filter((r) => r.tag_name === version);
  assert.equal(matches.length, 1, 'Expected one staged release');
  const [draft] = matches;
  assert.ok(Number.isSafeInteger(draft.id) && draft.draft === true && draft.prerelease === true,
    'Expected a draft prerelease');
  const downloaded = {};
  for (const name of assets) {
    const found = draft.assets.filter((item) => item.name === name);
    assert.equal(found.length, 1, `Missing or duplicate ${name}`);
    const [asset] = found;
    assert.ok(Number.isSafeInteger(asset.id) && asset.state === 'uploaded', `Incomplete ${name}`);
    const bytes = read(`/assets/${asset.id}`, true);
    assert.ok(bytes.length && bytes.equals(files[name]), `Staged ${name} differs from the tested build`);
    downloaded[name] = bytes;
  }
  return { id: draft.id, downloaded };
}

function readDraft(endpoint, binary) {
  const data = execFileSync('gh', ['api', '--hostname', 'github.com', api + endpoint,
    ...(binary ? ['-H', 'Accept: application/octet-stream'] : [])], { maxBuffer: 4 * 1024 * 1024 });
  return binary ? data : JSON.parse(data);
}

// The tag is annotated, but its annotation is not a signature. Verify the signed
// GitHub Actions provenance for the actual downloaded subjects and peeled commit.
export function verifyFiles({ version, commit }, downloaded, { bundle, host } = {}) {
  const ref = `refs/tags/${version}`;
  const dir = mkdtempSync(path.join(tmpdir(), 'quiet-panes-verified-'));
  try {
    for (const name of assets) {
      const file = path.join(dir, name);
      writeFileSync(file, downloaded[name]);
      execFileSync('gh', ['attestation', 'verify', file, '--repo', repo,
        '--cert-identity', `https://github.com/${repo}/.github/workflows/release.yml@${ref}`,
        '--source-ref', ref, '--source-digest', commit, '--signer-digest', commit,
        '--deny-self-hosted-runners', ...(bundle ? ['--bundle', bundle] : [])], { stdio: 'inherit' });
    }
    if (host) {
      const env = { ...process.env, QUIET_PANES_RELEASE: version, QUIET_PANES_VERIFIED_DIR: dir };
      delete env.GH_TOKEN;
      delete env.GITHUB_TOKEN;
      execFileSync(process.execPath, ['scripts/verify-creation.js'], { env, stdio: 'inherit' });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function checkDirectory(manifest, entries, advertised) {
  const listed = entries.some(({ id, repo: path }) => id === manifest.id && path.toLowerCase() === repo.toLowerCase());
  assert.ok(listed && advertised.version === manifest.version && advertised.id === manifest.id,
    'Discovery pending or inconsistent. Recheck the public manifest and Obsidian directory after propagation.');
}

export function checkedBuild(mode, ref) {
  const manifest = json('manifest.json');
  const { version } = manifest;
  const source = { manifest, versions: json('versions.json'), pkg: json('package.json'), lock: json('package-lock.json') };
  assert.ok(['candidate', 'staged', 'ci', 'published', 'discover'].includes(mode), 'Use candidate TAG, staged TAG, ci BASE, published or discover');
  checkMetadata(source, ['candidate', 'staged'].includes(mode) ? ref : version);
  // A release PR may be squash-merged, so compare the advertised files, not commit IDs.
  const tag = `refs/tags/${version}`;
  assert.equal(git('cat-file', '-t', tag), 'tag', `Expected an annotated tag at ${tag}`);
  const commit = git('rev-parse', `${tag}^{commit}`);
  const metadata = ['manifest.json', 'versions.json'];
  assert.equal(git('diff', '--name-only', 'HEAD', '--', ...metadata, 'package.json', 'package-lock.json'), '', 'Dirty release files');
  assert.equal(git('diff', '--name-only', tag, 'HEAD', '--', ...metadata), '', `Release metadata differs from ${tag}`);
  const checkBase = (base) => {
    if (git('ls-tree', '--name-only', base, '--', 'versions.json')) {
      checkHistory(source, JSON.parse(git('show', `${base}:versions.json`)));
    }
  };
  if (mode === 'candidate' || mode === 'staged') {
    assert.equal(commit, git('rev-parse', 'HEAD'));
    const base = git('rev-parse', 'refs/remotes/origin/main');
    if (base !== git('rev-parse', 'HEAD')) {
      assert.equal(git('rev-parse', 'HEAD^'), base, 'Cut the release from current main');
      const allowed = [...metadata, 'package.json', 'package-lock.json', 'CHANGELOG.md'];
      for (const file of git('diff', '--name-only', base, 'HEAD').split('\n')) {
        assert.ok(allowed.includes(file), `Merge ${file} through review on main before tagging`);
      }
      const pkg = JSON.parse(git('show', `${base}:package.json`));
      const lock = JSON.parse(git('show', `${base}:package-lock.json`));
      pkg.version = lock.version = lock.packages[''].version = version;
      assert.deepEqual(source.pkg, pkg, 'Review package changes on main before tagging');
      assert.deepEqual(source.lock, lock, 'Review dependency changes on main before tagging');
      checkBase(base);
    }
    if (mode === 'candidate') return;
  } else if (mode === 'ci') {
    assert.match(ref, /^[0-9a-f]{40}$/);
    if (!/^0+$/.test(ref)) {
      if (!git('diff', '--name-only', ref, 'HEAD', '--', ...metadata)) {
        console.log('No change to the advertised release.');
        return;
      }
      checkBase(ref);
    }
  }
  // Compare build inputs, not commit IDs. Squash merges retain identical inputs.
  const inputs = ['src', 'styles', 'scripts', 'test', 'package.json', 'package-lock.json', '.github/workflows/release.yml'];
  const changed = git('diff', '--name-only', commit, '--', ...inputs);
  assert.equal(changed, '', `Build inputs differ from the tag: ${changed}`);
  const files = Object.fromEntries(assets.map((name) => [name, readFileSync(`dist/${name}`)]));
  assert.deepEqual(JSON.parse(files['manifest.json']), manifest);
  return { manifest, version, commit, files };
}

if (import.meta.filename === process.argv[1]) {
  const [mode, ref] = process.argv.slice(2);
  const build = checkedBuild(mode, ref);
  if (mode === 'candidate') {
    console.log(`Candidate ${ref} matches its tag. Publication is still pending.`);
  } else if (mode === 'staged') {
    const { downloaded } = draftFiles(build);
    verifyFiles(build, downloaded, { bundle: process.env.ATTESTATION_BUNDLE });
    console.log('Verified draft downloads. No public release yet.');
  } else if (build) {
    const { manifest, files, version } = build;
    verifyFiles(build, await verifyPublished(manifest, files));
    console.log(`Verified all three anonymous downloads and signed provenance for ${version}.`);
    if (mode === 'discover') {
      checkVisibility(await metadata('latest'), version, 'GitHub Latest');
      const registry = await get('https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json');
      const advertised = await get(`https://raw.githubusercontent.com/${repo}/main/manifest.json`);
      checkDirectory(manifest, await registry.json(), await advertised.json());
      console.log(`Found ${manifest.id} in the registry and ${version} on main and Latest. Confirm in-app discovery separately.`);
    }
  }
}
