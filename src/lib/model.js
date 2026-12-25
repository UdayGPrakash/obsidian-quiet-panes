// Folders can be nested at any depth; internal top-level groups are called stacks.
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

// A note belongs to its exact folder. Root notes belong to the Inbox.
export const containerOf = dirname;

export function folderAncestors(path) {
  const parts = path ? path.split('/') : [];
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

export function containsFolder(parent, folder) {
  return folder === parent || (parent !== '' && folder.startsWith(parent + '/'));
}

export function buildTree(notePaths, dirs) {
  const stacks = [];
  const folders = new Map();
  function ensureFolder(path) {
    const existing = folders.get(path);
    if (existing) return existing;
    const parent = dirname(path);
    const node = { name: path.slice(parent ? parent.length + 1 : 0), path, count: 0, children: [] };
    folders.set(path, node);
    (parent ? ensureFolder(parent).children : stacks).push(node);
    return node;
  }

  for (const dir of dirs) if (dir) ensureFolder(dir);
  let inbox = 0;
  for (const path of notePaths) {
    const dir = containerOf(path);
    if (!dir) inbox++;
    else for (const ancestor of folderAncestors(dir)) ensureFolder(ancestor).count++;
  }

  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  stacks.sort(byName);
  for (const folder of folders.values()) folder.children.sort(byName);
  return { inbox, stacks, folders };
}
