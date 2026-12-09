// The information model: stacks (top-level folders) and notebooks (their subfolders).
import { dirname } from './links.js';

export function makeHiddenTest({ attachmentsFolder = '', hiddenFolders = [] } = {}) {
  const hidden = hiddenFolders.map((f) => f.replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  let attachRoot = '';
  let attachName = '';
  const a = attachmentsFolder.trim();
  if (a.startsWith('./')) attachName = a.slice(2).replace(/\/+$/, '').toLowerCase();
  else attachRoot = a.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (attachRoot === '.') attachRoot = '';
  // `dir` is a vault-relative folder path, '' for the root.
  return function isHiddenDir(dir) {
    if (!dir) return false;
    const segs = dir.split('/');
    if (segs.some((s) => s.startsWith('.'))) return true;
    const l = dir.toLowerCase();
    if (attachRoot && (l === attachRoot || l.startsWith(attachRoot + '/'))) return true;
    if (attachName && segs.some((s) => s.toLowerCase() === attachName)) return true;
    return hidden.some((h) => l === h || l.startsWith(h + '/'));
  };
}

// Where a note appears: '' is the Inbox, 'Stack' is a stack's loose notes, 'Stack/Notebook'
// is a notebook. Notes in deeper folders belong to the notebook above them and carry a label.
export function containerOf(path) {
  const dir = dirname(path);
  if (!dir) return { container: '', from: '' };
  const segs = dir.split('/');
  if (segs.length <= 2) return { container: dir, from: '' };
  return { container: segs.slice(0, 2).join('/'), from: `${segs[1]} / ${segs.slice(2).join(' / ')}` };
}

export function buildTree(notePaths, dirs) {
  const stacks = new Map();
  const stack = (name) => {
    if (!stacks.has(name)) stacks.set(name, { name, path: name, loose: 0, total: 0, notebooks: new Map() });
    return stacks.get(name);
  };
  const notebook = (s, name) => {
    if (!s.notebooks.has(name)) s.notebooks.set(name, { name, path: `${s.path}/${name}`, count: 0 });
    return s.notebooks.get(name);
  };
  for (const d of dirs) {
    const segs = d.split('/');
    const s = stack(segs[0]);
    if (segs.length >= 2) notebook(s, segs[1]);
  }
  let inbox = 0;
  for (const p of notePaths) {
    const { container } = containerOf(p);
    if (!container) {
      inbox++;
      continue;
    }
    const segs = container.split('/');
    const s = stack(segs[0]);
    s.total++;
    if (segs.length === 1) s.loose++;
    else notebook(s, segs[1]).count++;
  }
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  return {
    inbox,
    stacks: [...stacks.values()].sort(byName).map((s) => ({ ...s, notebooks: [...s.notebooks.values()].sort(byName) })),
  };
}
