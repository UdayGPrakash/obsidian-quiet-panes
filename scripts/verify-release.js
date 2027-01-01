// Run from the repository root after building. Only metadata changes need the network
// in PR CI. An ordinary feature branch can legitimately differ from the last release.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const repo = 'UdayGPrakash/obsidian-quiet-panes';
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

export async function verifyPublished(manifest, files, request = fetch) {
  const { version } = manifest;
  const headers = process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {};
  const release = await (await get(`https://api.github.com/repos/${repo}/releases/tags/${version}`, request, headers)).json();
  assert.equal(release.tag_name, version);
  assert.equal(release.draft, false);
  assert.equal(release.prerelease, false);
  // Use the same anonymous paths as a fresh install. A successful API lookup alone
  // doesn't tell us if all downloads resolve to the actual tested bytes.
  for (const name of assets) {
    const url = `https://github.com/${repo}/releases/download/${version}/${name}`;
    const bytes = Buffer.from(await (await get(url, request)).arrayBuffer());
    assert.ok(bytes.length && bytes.equals(files[name]), `${name} differs from the tested build`);
  }
}

export function checkDirectory(manifest, entries, advertised) {
  const listed = entries.some(({ id, repo: path }) => id === manifest.id && path.toLowerCase() === repo.toLowerCase());
  assert.ok(listed && advertised.version === manifest.version && advertised.id === manifest.id,
    'Discovery pending or inconsistent. Recheck the public manifest and Obsidian directory after propagation.');
}

if (import.meta.filename === process.argv[1]) {
  const [mode, ref] = process.argv.slice(2);
  const manifest = json('manifest.json');
  const { version } = manifest;
  const source = { manifest, versions: json('versions.json'), pkg: json('package.json'), lock: json('package-lock.json') };
  assert.ok(['candidate', 'ci', 'published', 'discover'].includes(mode), 'Use candidate TAG, ci BASE, published or discover');
  checkMetadata(source, mode === 'candidate' ? ref : version);
  // A release PR may be squash-merged, so compare the advertised files, not commit IDs.
  const tag = `refs/tags/${version}`;
  const metadata = ['manifest.json', 'versions.json'];
  assert.equal(git('diff', '--name-only', 'HEAD', '--', ...metadata, 'package.json', 'package-lock.json'), '', 'Dirty release files');
  assert.equal(git('diff', '--name-only', tag, 'HEAD', '--', ...metadata), '', `Release metadata differs from ${tag}`);
  const checkBase = (base) => {
    if (git('ls-tree', '--name-only', base, '--', 'versions.json')) {
      checkHistory(source, JSON.parse(git('show', `${base}:versions.json`)));
    }
  };
  if (mode === 'candidate') {
    assert.equal(git('rev-parse', `${tag}^{commit}`), git('rev-parse', 'HEAD'));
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
    console.log(`Candidate ${version} matches its tag. Publication is still pending.`);
  } else {
    if (mode === 'ci') {
      assert.match(ref, /^[0-9a-f]{40}$/);
      if (!/^0+$/.test(ref)) {
        if (!git('diff', '--name-only', ref, 'HEAD', '--', ...metadata)) {
          console.log('No change to the advertised release.');
          process.exit(0);
        }
        checkBase(ref);
      }
    }
    const files = Object.fromEntries(assets.map((name) => [name, readFileSync(`dist/${name}`)]));
    assert.deepEqual(JSON.parse(files['manifest.json']), manifest);
    await verifyPublished(manifest, files);
    console.log(`Verified all three anonymous downloads for ${version}.`);
    if (mode === 'discover') {
      const registry = await get('https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json');
      const advertised = await get(`https://raw.githubusercontent.com/${repo}/main/manifest.json`);
      checkDirectory(manifest, await registry.json(), await advertised.json());
      console.log(`Found ${manifest.id} in the registry and ${version} on main. Confirm in-app discovery separately.`);
    }
  }
}
