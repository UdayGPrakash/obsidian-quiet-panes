// Prepare a separate release branch. Even --push sends only the exact version
// tag. The branch goes through a PR after anonymous downloads and a fresh install.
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
if (!dry) {
  run('git', 'fetch', '--tags', 'origin', 'main');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'FETCH_HEAD')) fail('Start from up-to-date origin/main.');
}
// A squash merge leaves the release tag on a sibling commit. Its history
// still excludes everything already shipped from the next changelog.
const current = JSON.parse(fs.readFileSync('manifest.json', 'utf8')).version;
const tag = git('tag', '--list', current) || lastTag();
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
const newest = git('tag', '--sort=-version:refname').split('\n').find((v) => /^\d+\.\d+\.\d+$/.test(v));
const fromTag = newest ? parse(newest) : [0, 0, 0];
const [major, minor, patch] = newer(fromTag, fromPackage) ? fromTag : fromPackage;
// Before 1.0 a breaking change moves the minor version, as semver allows.
const kind = bump === 'major' && major === 0 ? 'minor' : bump;
const next = kind === 'major' ? `${major + 1}.0.0` : kind === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
const section = `## ${next} - ${new Date().toISOString().slice(0, 10)}\n\n${notes(commits) || '- Maintenance release.'}\n`;
console.log(`${tag || 'start'} → ${next}\n\n${section}`);
if (dry) process.exit(0);

if (process.env.QUIET_PANES_RELEASE) fail('Unset QUIET_PANES_RELEASE to test the candidate.');
const branch = `release/${next}`;
const minimum = args.find((a) => a.startsWith('--min-app-version='));
if (minimum && !/^--min-app-version=\d+\.\d+\.\d+$/.test(minimum)) fail('Use --min-app-version=X.Y.Z');
run('git', 'switch', '-c', branch);
if (minimum) {
  const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
  manifest.minAppVersion = minimum.split('=')[1];
  fs.writeFileSync('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
// Sets package.json and package-lock.json, then scripts/version.js syncs the manifest.
run('npm', 'version', next, '--no-git-tag-version');
const log = fs.readFileSync('CHANGELOG.md', 'utf8');
const at = log.indexOf('\n## ');
fs.writeFileSync('CHANGELOG.md', at < 0 ? `${log.trimEnd()}\n\n${section}` : `${log.slice(0, at + 1)}${section}\n${log.slice(at + 1)}`);
run('npm', 'test');
run('npm', 'run', 'verify:creation');
run('git', 'add', 'package.json', 'package-lock.json', 'manifest.json', 'versions.json', 'CHANGELOG.md');
run('git', 'commit', '-m', `chore(release): ${next}`);
run('git', 'tag', '-a', next, '-m', next);
const ref = `refs/tags/${next}`;
if (push) run('git', 'push', '--no-follow-tags', 'origin', ref);
else console.log(`Stage only this tag: git push --no-follow-tags origin ${ref}`);
console.log(`After the draft is verified and publication approved, run npm run build && node scripts/promote-release.js ${next} --publish`);
console.log(`Only after that passes, git push --no-follow-tags -u origin ${branch} and open its PR into main.`);
