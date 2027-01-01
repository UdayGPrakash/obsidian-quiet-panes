import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promote } from '../scripts/promote-release.js';
import { checkMetadata, checkHistory, verifyPublished, checkDirectory } from '../scripts/verify-release.js';

const manifest = { id: 'quiet-panes', version: '0.6.1', minAppVersion: '1.8.7' };
const versions = { '0.6.0': '1.8.7', '0.6.1': '1.8.7' };
const source = {
  manifest, versions, pkg: { version: '0.6.1' },
  lock: { version: '0.6.1', packages: { '': { version: '0.6.1' } } },
};
const files = {
  'manifest.json': Buffer.from(JSON.stringify(manifest)),
  'main.js': Buffer.from('module.exports = class Plugin {}'),
  'styles.css': Buffer.from('.quiet-panes {}'),
};
const release = { tag_name: '0.6.1', draft: false, prerelease: false };
const serve = (assets, info = release) => async (url, options) => {
  if (url.startsWith('https://api.github.com/')) {
    assert.ok(url.endsWith('/releases/tags/0.6.1'));
    return info ? Response.json(info) : new Response(null, { status: 404 });
  }
  assert.ok(url.startsWith('https://github.com/UdayGPrakash/obsidian-quiet-panes/releases/download/0.6.1/'));
  assert.equal(options?.headers?.Authorization, undefined);
  const data = assets[url.split('/').at(-1)];
  return data ? new Response(data) : new Response(null, { status: 404 });
};

test('a first or subsequent candidate needs consistent metadata before a release exists', () => {
  checkMetadata({ ...source, versions: { '0.6.1': '1.8.7' } }, '0.6.1');
  checkMetadata(source, '0.6.1');
  for (const tag of ['', 'v0.6.1', '0.6.0']) assert.throws(() => checkMetadata(source, tag));
  for (const change of [
    (s) => { s.pkg.version = '0.6.0'; },
    (s) => { s.lock.version = '0.6.0'; },
    (s) => { s.lock.packages[''].version = '0.6.0'; },
    (s) => { s.manifest.id = 'other'; },
    (s) => { s.versions['0.6.1'] = '1.9.0'; },
    (s) => { s.versions['0.6.2'] = '1.8.7'; },
  ]) {
    const copy = structuredClone(source);
    change(copy);
    assert.throws(() => checkMetadata(copy, '0.6.1'));
  }
});

test('a green local build is insufficient without the exact public stable release', async () => {
  await verifyPublished(manifest, files, serve(files));
  for (const info of [null, { ...release, tag_name: 'v0.6.1' }, { ...release, draft: true }, { ...release, prerelease: true }]) {
    await assert.rejects(verifyPublished(manifest, files, serve(files, info)));
  }
  for (const name of Object.keys(files)) {
    for (const bad of [null, Buffer.alloc(0), 'error page', JSON.stringify({ ...manifest, version: '0.6.0' })]) {
      await assert.rejects(verifyPublished(manifest, files, serve({ ...files, [name]: bad })), new RegExp(name));
    }
  }
});

test('directory visibility is independent of publishing and may lag', () => {
  const listing = { id: 'quiet-panes', repo: 'udaygprakash/obsidian-quiet-panes' };
  checkDirectory(manifest, [listing], manifest);
  assert.throws(() => checkDirectory(manifest, [], manifest), /pending/i);
  assert.throws(() => checkDirectory(manifest, [{ ...listing, repo: 'other/repo' }], manifest), /pending/i);
  assert.throws(() => checkDirectory(manifest, [listing], { ...manifest, version: '0.6.0' }), /pending/i);
});

test('promotion preserves the compatibility history', () => {
  checkHistory({ ...source, versions: { '0.6.1': '1.8.7' } }, {});
  checkHistory(source, { '0.6.0': '1.8.7' });
  assert.throws(() => checkHistory(source, { '0.6.0': '1.9.0' }));
  assert.throws(() => checkHistory(source, { '0.5.0': '1.8.7', '0.6.0': '1.8.7' }));
  assert.throws(() => checkHistory(source, versions));
});

// Exercise the real read-only CLI. The fake gh accepts only this workflow identity,
// tag commit and file content, emulating a signed subject without real credentials.
function fixture(t, { lightweight = false, differentSource = false } = {}) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'quiet-panes-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (name, data, options) => writeFileSync(path.join(cwd, name), data, options);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  write('versions.json', JSON.stringify({ '0.6.0': '1.8.7' }));
  write('package.json', JSON.stringify({ version: '0.6.0' }));
  write('package-lock.json', JSON.stringify({ version: '0.6.0', packages: { '': { version: '0.6.0' } } }));
  mkdirSync(path.join(cwd, 'styles'));
  write('styles/list.css', 'original');
  git('add', '.');
  git('commit', '-qm', 'chore: previous release');
  const base = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', base);
  git('switch', '-qc', 'release/0.6.1');
  write('manifest.json', files['manifest.json']);
  write('versions.json', JSON.stringify(versions));
  write('package.json', JSON.stringify(source.pkg));
  write('package-lock.json', JSON.stringify(source.lock));
  if (differentSource) write('styles/list.css', 'different tagged styles');
  git('add', '.');
  git('commit', '-qm', 'chore(release): 0.6.1');
  const commit = git('rev-parse', 'HEAD');
  git('tag', 'v0.6.1');
  mkdirSync(path.join(cwd, 'dist'));
  for (const [name, data] of Object.entries(files)) write('dist/' + name, data);
  write('offline.mjs', `
    import { readFileSync } from 'node:fs';
    const manifest = ${JSON.stringify(manifest)};
    const release = ${JSON.stringify(release)};
    globalThis.fetch = async (url, options) => {
      const mock = process.env.MOCK;
      if (mock === 'offline') throw Error('Unexpected network');
      if (mock === 'absent') return new Response(null, { status: 404 });
      if (url.endsWith('/releases/latest')) {
        if (mock === 'no latest') return new Response(null, { status: 404 });
        if (mock === 'stale') return Response.json({ ...release, tag_name: '0.6.0' });
        if (mock === 'preview') return Response.json({ ...release, prerelease: true });
        return Response.json(release);
      }
      if (url.endsWith('/releases/tags/0.6.1')) return Response.json(release);
      if (url.endsWith('community-plugins.json')) return Response.json([{ id: manifest.id, repo: 'udaygprakash/obsidian-quiet-panes' }]);
      if (url.endsWith('/main/manifest.json')) return Response.json(manifest);
      if (options?.headers?.Authorization) throw Error('Unexpected authenticated download');
      return new Response(readFileSync('dist/' + url.split('/').at(-1)));
    };
  `);
  write('gh', `#!/usr/bin/env node
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const args = process.argv.slice(2);
    const flag = (name) => { assert.ok(args.includes(name), name); return args[args.indexOf(name) + 1]; };
    const mock = process.env.MOCK;
    assert.deepEqual(args.slice(0, 2), ['attestation', 'verify']);
    const filename = require('node:path').basename(args[2]);
    assert.deepEqual(fs.readFileSync(args[2]), fs.readFileSync('dist/' + filename));
    const repo = 'UdayGPrakash/obsidian-quiet-panes';
    assert.equal(flag('--repo'), repo);
    assert.equal(flag('--signer-digest'), '${commit}');
    assert.ok(args.includes('--deny-self-hosted-runners'));
    assert.equal(flag('--source-ref'), 'refs/tags/0.6.1');
    assert.equal(flag('--source-digest'), mock === 'wrong commit' ? '${base}' : '${commit}');
    const workflow = mock === 'wrong workflow' ? 'ci.yml' : 'release.yml';
    assert.equal(flag('--cert-identity'), 'https://github.com/' + repo + '/.github/workflows/' + workflow + '@refs/tags/0.6.1');
    assert.notEqual(mock, 'missing proof for ' + filename);
    fs.appendFileSync('verified.log', filename + '\\n');
  `, { mode: 0o755 });
  return {
    base, git, write,
    tag: () => git('tag', ...(lightweight ? ['0.6.1'] : ['-a', '0.6.1', '-m', '0.6.1'])),
    squash() {
      git('switch', '-q', 'main');
      git('merge', '-q', '--squash', 'release/0.6.1');
      write('styles/list.css', 'original');
      git('commit', '-qam', 'chore(release): 0.6.1 (#20)');
      assert.notEqual(git('rev-parse', 'HEAD'), commit);
    },
    verify(mode, mock = 'valid', ref = base) {
      return spawnSync(process.execPath, [
        '--import', './offline.mjs', path.resolve(import.meta.dirname, '../scripts/verify-release.js'), mode, ref,
      ], { cwd, encoding: 'utf8', env: { ...process.env, MOCK: mock, PATH: cwd + path.delimiter + process.env.PATH } });
    },
    verified: () => readFileSync(path.join(cwd, 'verified.log'), 'utf8').trim().split('\n').sort(),
  };
}

test('a version-only PR fails before publication, but its isolated tag can build first', (t) => {
  const f = fixture(t);
  const missing = f.verify('ci');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /refs\/tags\/0\.6\.1/);
  f.tag();
  const candidate = f.verify('candidate', 'offline', '0.6.1');
  assert.equal(candidate.status, 0, candidate.stderr);
  const pending = f.verify('ci', 'absent');
  assert.equal(pending.status, 1);
  assert.match(pending.stderr, /HTTP 404/);
  f.squash();
  const promoted = f.verify('ci', 'stale');
  assert.equal(promoted.status, 0, promoted.stderr);
  assert.deepEqual(f.verified(), Object.keys(files).sort());
  const ordinary = f.verify('ci', 'offline', f.git('rev-parse', 'HEAD'));
  assert.equal(ordinary.status, 0, ordinary.stderr);
});

test('a lightweight tag cannot authorize a candidate or promotion', (t) => {
  const f = fixture(t, { lightweight: true });
  f.tag();
  for (const result of [f.verify('candidate', 'offline', '0.6.1'), f.verify('ci')]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /annotated tag/i);
  }
});

test('identical metadata and matching PR assets cannot hide different tagged CSS', (t) => {
  const f = fixture(t, { differentSource: true });
  f.tag();
  f.squash();
  const result = f.verify('ci');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /styles\/list.css/);
});

test('promotion needs proof for every asset from the tagged release workflow', (t) => {
  const f = fixture(t);
  f.tag();
  for (const failure of ['wrong commit', 'wrong workflow', ...Object.keys(files).map((name) => 'missing proof for ' + name)]) {
    assert.equal(f.verify('ci', failure).status, 1, failure);
  }
});

test('only post-merge discovery waits for the stable Latest pointer', (t) => {
  const f = fixture(t);
  f.tag();
  assert.equal(f.verify('published', 'stale').status, 0);
  for (const failure of ['stale', 'preview', 'no latest']) {
    const result = f.verify('discover', failure);
    assert.equal(result.status, 1, failure);
    assert.match(result.stderr, /latest/i);
  }
  assert.equal(f.verify('discover').status, 0);
});

test('the tag workflow stages a draft and cannot publish a stable release', () => {
  const workflow = readFileSync(path.resolve(import.meta.dirname, '../.github/workflows/release.yml'), 'utf8');
  assert.match(workflow, /gh release create [^\n]*--draft\b/);
  assert.match(workflow, /node scripts\/verify-release.js staged/);
  assert.doesNotMatch(workflow, /gh release edit|promote-release.js/);
});

// In-memory draft and release API. No credentials, checkout writes or publication.
function promotion(fault) {
  const names = Object.keys(files);
  const info = {
    ...release, id: 42, draft: true, prerelease: true,
    assets: names.map((name, id) => ({ id: id + 1, name, state: 'uploaded' })),
  };
  const events = [];
  let replaced = false;
  const stage = () => info.draft ? 'draft' : info.prerelease ? 'preview' : 'stable';
  const run = () => promote({ version: manifest.version, manifest, files }, {
    read(endpoint, binary) {
      if (!binary) return [info];
      const name = names.find((_, i) => endpoint === '/assets/' + (i + 1));
      return fault === 'bad ' + name || (replaced && name === 'main.js') ? Buffer.from('wrong bytes') : files[name];
    },
    release(id, change) {
      assert.equal(id, 42);
      if (change) {
        assert.equal(change.make_latest, 'false');
        Object.assign(info, change);
        events.push(stage());
      }
      return info;
    },
    async request(url, options) {
      if (url.startsWith('https://api.github.com/')) {
        assert.ok(url.endsWith('/releases/tags/0.6.1'));
        return Response.json(info);
      }
      assert.equal(options.headers.Authorization, undefined);
      if (fault === stage() + ' 404') return new Response(null, { status: 404 });
      return new Response(files[url.split('/').at(-1)]);
    },
    check(build, installed, options) {
      assert.ok(options.host);
      assert.deepEqual(installed, files);
      events.push(stage() + ' host');
      if (fault === 'replaced during proof') replaced = true;
      if (fault === stage() + ' host') throw Error('Missing fresh proof');
    },
  });
  if (fault === 'missing upload') info.assets.pop();
  return { run, events, info };
}

test('neither incomplete drafts nor failed staged host proof go public', async () => {
  for (const failure of ['missing upload', 'replaced during proof', ...Object.keys(files).map((n) => 'bad ' + n), 'draft host']) {
    const { run, info, events } = promotion(failure);
    await assert.rejects(run, /Missing|differs/);
    assert.equal(info.draft, true);
    assert.ok(!events.includes('preview'));
  }
});

test('a public download or host failure quarantines the same release without moving Latest', async () => {
  for (const failure of ['preview 404', 'preview host', 'stable 404']) {
    const { run, info, events } = promotion(failure);
    await assert.rejects(run, /404|Missing fresh proof/);
    assert.ok(info.draft && info.prerelease);
    assert.equal(events.at(-1), 'draft');
    if (failure !== 'stable 404') assert.ok(!events.includes('stable'));
  }
});

test('stable promotion requires both host checks and leaves Latest for after merge', async () => {
  const { run, events } = promotion();
  await run();
  assert.deepEqual(events, ['draft host', 'preview', 'preview host', 'stable']);
});
