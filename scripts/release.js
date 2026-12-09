// Cut a release: `npm run release` picks the version from the commits since the last tag
// (feat → minor, fix → patch, "!" or BREAKING CHANGE → major); `npm run release -- minor`
// forces one. It tests, bumps package.json, manifest.json and versions.json, writes the
// changelog, commits and tags. Pushing the tag is what publishes (see release.yml);
// `--push` does that too. `--dry-run` only prints what would happen.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { bumpFor, commitsSince, lastTag, notes, problem } from './commits.js';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const push = args.includes('--push');
const forced = args.find((a) => ['patch', 'minor', 'major'].includes(a));
const run = (cmd, ...a) => execFileSync(cmd, a, { stdio: 'inherit' });
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('Releases are cut from main.');
if (git('status', '--porcelain') && !dry) fail('The working tree has uncommitted changes.');
const tag = lastTag();
const commits = commitsSince(tag);
if (!commits.length) fail(`Nothing has changed since ${tag}.`);
const bad = commits.filter((c) => problem(c.subject));
if (bad.length) fail(`These commits are not Conventional Commits:\n${bad.map((c) => `  ${c.subject}`).join('\n')}`);
const bump = forced ?? bumpFor(commits);
if (!bump) fail(`No feat or fix since ${tag}, so there is nothing to release. Pass patch, minor or major to release anyway.`);

// The next version follows the newer of package.json and the last tag, so a tag that was
// pushed without its version bump is stepped over instead of being reused.
const parse = (v) => String(v).split('.').map(Number);
const newer = (a, b) => (a.find((n, i) => n !== b[i]) ?? 0) > (b[a.findIndex((n, i) => n !== b[i])] ?? 0);
const fromPackage = parse(JSON.parse(fs.readFileSync('package.json', 'utf8')).version);
const fromTag = /^\d+\.\d+\.\d+$/.test(tag ?? '') ? parse(tag) : [0, 0, 0];
const [major, minor, patch] = newer(fromTag, fromPackage) ? fromTag : fromPackage;
// Before 1.0 a breaking change moves the minor version, as semver allows.
const kind = bump === 'major' && major === 0 ? 'minor' : bump;
const next = kind === 'major' ? `${major + 1}.0.0` : kind === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
const section = `## ${next} - ${new Date().toISOString().slice(0, 10)}\n\n${notes(commits) || '- Maintenance release.'}\n`;
console.log(`${tag || 'start'} → ${next}\n\n${section}`);
if (dry) process.exit(0);

run('npm', 'test');
// Sets package.json and package-lock.json, then scripts/version.js syncs the manifest.
run('npm', 'version', next, '--no-git-tag-version');
const log = fs.readFileSync('CHANGELOG.md', 'utf8');
const at = log.indexOf('\n## ');
fs.writeFileSync('CHANGELOG.md', at < 0 ? `${log.trimEnd()}\n\n${section}` : `${log.slice(0, at + 1)}${section}\n${log.slice(at + 1)}`);
run('git', 'add', 'package.json', 'package-lock.json', 'manifest.json', 'versions.json', 'CHANGELOG.md');
run('git', 'commit', '-m', `chore(release): ${next}`);
run('git', 'tag', '-a', next, '-m', next);
if (push) run('git', 'push', '--follow-tags', 'origin', 'main');
else console.log(`\nTagged ${next}. Publish it with:  git push --follow-tags origin main`);
