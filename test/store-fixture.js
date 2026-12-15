// Real Store, synthetic host only. No filesystem or Obsidian profile is involved.
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: { contents: "export { Store } from './src/store.js'; export * from 'obsidian';", resolveDir: process.cwd() },
  bundle: true, format: 'esm', write: false, alias: { obsidian: './test/obsidian.js' },
});
const { Store, TFile, TFolder } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));

export function fixture(size) {
  const events = {};
  const on = (name, fn) => { events[name] = fn; };
  const files = new Map();
  const folders = new Map();
  const counts = { scans: 0, reads: 0, notifications: 0 };
  const add = (path) => {
    const file = Object.assign(new TFile(), {
      path, basename: path.split('/').at(-1).slice(0, -3), stat: { mtime: files.size }, frontmatter: {},
    });
    files.set(path, file);
    return file;
  };
  for (let i = 0; i < size; i++) {
    const stack = ['Projects', 'Areas', 'Resources', 'Archive'][i % 4];
    const dir = i % 50 === 0 ? '' : i % 9 === 0 ? stack : stack + '/Notebook ' + String(i % 40).padStart(2, '0');
    for (const path of [stack, dir]) if (path && !folders.has(path)) folders.set(path, Object.assign(new TFolder(), { path }));
    const file = add((dir ? dir + '/' : '') + 'Note ' + i + '.md');
    file.frontmatter = { pinned: i % 250 === 0, favorite: i % 180 === 0 };
  }
  const vault = {
    on, getMarkdownFiles: () => { counts.scans++; return [...files.values()]; },
    getAllLoadedFiles: () => [...files.values(), ...folders.values()],
    getAbstractFileByPath: (path) => files.get(path),
  };
  const metadataCache = { on, getFileCache: (file) => { counts.reads++; return file; } };
  const settings = { hiddenFolders: [], pinnedFirst: true, pinnedOrder: [], notebookIcons: {} };
  const store = new Store({
    app: { vault, metadataCache, workspace: { on, getActiveFile: () => null } },
    settings, registerEvent() {}, saveSettings() {},
  });
  store.loadPeriodic = () => {};
  store.start();
  store.subscribe(() => counts.notifications++);
  return { store, settings, events, files, counts, add, vault };
}
