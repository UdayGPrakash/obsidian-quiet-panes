// Conventional Commits, without a dependency: the check used by the commit-msg hook and
// CI, and the grouping used for the changelog. https://www.conventionalcommits.org
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export const TYPES = {
  feat: 'Added', fix: 'Fixed', perf: 'Changed', refactor: null, docs: null, test: null,
  build: null, ci: null, chore: null, style: null, revert: 'Changed',
};
const HEADER = new RegExp(`^(${Object.keys(TYPES).join('|')})(\\([a-z0-9-]+\\))?(!)?: (.+)$`);

export function parse(subject) {
  const m = HEADER.exec(subject);
  return m ? { type: m[1], scope: m[2]?.slice(1, -1) ?? '', breaking: !!m[3], text: m[4] } : null;
}

// Returns a reason the subject line is not acceptable, or null.
export function problem(subject) {
  if (/^(Merge |Revert "|fixup! |squash! )/.test(subject)) return null;
  const c = parse(subject);
  if (!c) return `expected "<type>(<scope>)?: <summary>" with type one of ${Object.keys(TYPES).join(', ')}`;
  if (subject.length > 100) return 'the first line is longer than 100 characters';
  if (/\.$/.test(c.text)) return 'the summary should not end with a full stop';
  return null;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
export const lastTag = () => {
  try {
    return git('describe', '--tags', '--abbrev=0', '--match', '[0-9]*.[0-9]*.[0-9]*');
  } catch {
    return '';
  }
};
export function commitsSince(ref) {
  const out = git('log', '--format=%H%x1f%s%x1f%b%x1e', ...(ref ? [`${ref}..HEAD`] : []));
  return out.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [hash, subject, body = ''] = r.split('\x1f');
    return { hash, subject, body };
  });
}

// What the next version should be, going by the commits since the last release.
export function bumpFor(commits) {
  let bump = null;
  for (const { subject, body } of commits) {
    const c = parse(subject);
    if (!c) continue;
    if (c.breaking || /^BREAKING CHANGE: /m.test(body)) return 'major';
    if (c.type === 'feat') bump = 'minor';
    else if (!bump && (c.type === 'fix' || c.type === 'perf' || c.type === 'revert')) bump = 'patch';
  }
  return bump;
}

// The changelog section for a release: user-facing changes only, grouped.
export function notes(commits) {
  const groups = { Breaking: [], Added: [], Fixed: [], Changed: [] };
  for (const { subject, body } of commits) {
    const c = parse(subject);
    if (!c) continue;
    const line = `- ${c.text[0].toUpperCase()}${c.text.slice(1)}`;
    if (c.breaking || /^BREAKING CHANGE: /m.test(body)) groups.Breaking.push(line);
    else if (TYPES[c.type]) groups[TYPES[c.type]].push(line);
  }
  return Object.entries(groups).filter(([, l]) => l.length).map(([h, l]) => `### ${h}\n\n${l.join('\n')}`).join('\n\n');
}

// CLI: `node scripts/commits.js --hook <file>` checks one message (commit-msg hook);
// `node scripts/commits.js --since <ref>` checks every commit after ref (CI).
if (import.meta.filename === process.argv[1]) {
  const [mode, arg] = process.argv.slice(2);
  const subjects = mode === '--hook'
    ? [fs.readFileSync(arg, 'utf8').split('\n').find((l) => l && !l.startsWith('#')) ?? '']
    : commitsSince(arg ?? lastTag()).map((c) => c.subject);
  const bad = subjects.map((s) => [s, problem(s)]).filter(([, p]) => p);
  for (const [s, p] of bad) console.error(`✖ ${s}\n  ${p}`);
  if (bad.length) {
    console.error('\nCommit messages follow Conventional Commits, e.g. "feat(list): sort by created date". See CONTRIBUTING.md.');
    process.exit(1);
  }
  if (mode !== '--hook') console.log(`${subjects.length} commit message(s) OK.`);
}
