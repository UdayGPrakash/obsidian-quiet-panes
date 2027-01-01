import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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

test('a version-only PR fails before publication, but its isolated tag can build first', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'quiet-panes-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (name, data) => writeFileSync(path.join(cwd, name), data);
  const verify = (...args) => spawnSync(process.execPath, [
    '--import', './offline.mjs', path.resolve(import.meta.dirname, '../scripts/verify-release.js'), ...args,
  ], { cwd, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write('versions.json', JSON.stringify({ '0.6.0': '1.8.7' }));
  write('package.json', JSON.stringify({ version: '0.6.0' }));
  write('package-lock.json', JSON.stringify({ version: '0.6.0', packages: { '': { version: '0.6.0' } } }));
  git('add', '.');
  git('commit', '-qm', 'chore: previous release');
  const base = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', base);
  write('manifest.json', files['manifest.json']);
  write('versions.json', JSON.stringify(versions));
  write('package.json', JSON.stringify(source.pkg));
  write('package-lock.json', JSON.stringify(source.lock));
  git('add', '.');
  git('commit', '-qm', 'chore(release): 0.6.1');
  mkdirSync(path.join(cwd, 'dist'));
  for (const [name, data] of Object.entries(files)) write('dist/' + name, data);
  write('offline.mjs', 'globalThis.fetch = async () => new Response(null, { status: 404 });');
  git('tag', 'v0.6.1');
  const missing = verify('ci', base);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /refs\/tags\/0\.6\.1/);
  git('tag', '0.6.1');
  const candidate = verify('candidate', '0.6.1');
  assert.equal(candidate.status, 0, candidate.stderr);
  const pending = verify('ci', base);
  assert.equal(pending.status, 1);
  assert.match(pending.stderr, /HTTP 404/);
  write('offline.mjs', `
    import { readFileSync } from 'node:fs';
    globalThis.fetch = async (url) => url.startsWith('https://api.github.com/')
      ? Response.json(${JSON.stringify(release)})
      : new Response(readFileSync('dist/' + url.split('/').at(-1)));
  `);
  const promoted = verify('ci', base);
  assert.equal(promoted.status, 0, promoted.stderr);
  assert.match(promoted.stdout, /Verified all three/);
});
