// Measures the plugin in a real Obsidian against a large generated vault:
//   npm run bench            5,000 notes
//   npm run bench -- 20000   any other size
// It starts its own Obsidian with a throwaway profile, like the end-to-end test.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { buildPlugin } from './build.js';

const OBSIDIAN = process.env.OBSIDIAN_BIN || '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
const COUNT = Number(process.argv[2]) || 5000;
const root = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WORDS = 'note plan review ship draft idea meeting follow up budget design test release client garden recipe travel health reading list quarter week summary decision risk owner next step'.split(' ');
const words = (n, seed) => Array.from({ length: n }, (_, i) => WORDS[(seed * 31 + i * 17) % WORDS.length]).join(' ');

async function makeVault(dir) {
  const stacks = ['Projects', 'Areas', 'Resources', 'Archive'];
  let made = 0;
  const write = async (rel, text) => {
    await fs.mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await fs.writeFile(path.join(dir, rel), text);
  };
  for (let i = 0; made < COUNT; i++) {
    const stack = stacks[i % stacks.length];
    const folder = `Folder ${String(i % 40).padStart(2, '0')}`;
    const where = i % 50 === 0 ? '' : i % 9 === 0 ? `${stack}/` : `${stack}/${folder}/`;
    const fm = i % 250 === 0 ? '---\npinned: true\n---\n' : i % 180 === 0 ? '---\nfavorite: true\ntags: [a, b]\n---\n' : '';
    // One note in fifty is long, to show what a big file costs.
    const paragraphs = i % 50 === 7 ? 400 : 6;
    const body = Array.from({ length: paragraphs }, (_, p) => (p % 4 === 0 ? `## ${words(3, i + p)}\n\n` : '') + `${words(40, i * 7 + p)}. See [[Note ${(i * 13) % COUNT}]].`).join('\n\n');
    await write(`${where}Note ${i}.md`, `${fm}# Note ${i}\n\n- [ ] ${words(5, i)}\n\n${body}\n`);
    made++;
  }
  await write('.obsidian/app.json', JSON.stringify({ attachmentFolderPath: 'Attachments' }));
  const plugin = path.join(dir, '.obsidian/plugins/quiet-panes');
  await fs.mkdir(plugin, { recursive: true });
  for (const f of ['main.js', 'manifest.json', 'styles.css']) await fs.copyFile(path.join(root, 'dist', f), path.join(plugin, f));
}
const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});
async function waitFor(fn, timeout = 120000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await fn().catch(() => null);
    if (v) return v;
    await sleep(100);
  }
  throw new Error('Timed out');
}

await buildPlugin();
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'quiet-panes-bench-'));
const vault = path.join(tmp, 'Bench');
const profile = path.join(tmp, 'profile');
await makeVault(vault);
await fs.mkdir(profile, { recursive: true });
await fs.writeFile(path.join(profile, 'obsidian.json'), JSON.stringify({ vaults: { bench00000000001: { path: vault, ts: Date.now(), open: true } } }));
const port = await freePort();
const child = spawn(OBSIDIAN, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
let browser;
try {
  browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null));
  const page = await waitFor(async () => browser.contexts()[0]?.pages().find((p) => p.url().startsWith('app://')));
  await waitFor(() => page.evaluate(() => !!window.app?.workspace?.layoutReady));
  await page.keyboard.press('Escape');
  // Let Obsidian finish its own indexing first, so the numbers are the plugin's.
  await waitFor(() => page.evaluate((n) => app.vault.getMarkdownFiles().length >= n && app.metadataCache.initialized !== false && !app.metadataCache.inProgressTaskCount, COUNT));
  await sleep(1500);
  await page.evaluate(() => window.resizeTo(1440, 900));

  const results = {};
  // Typing with the plugin off, to know what Obsidian costs by itself.
  const typing = async () => {
    await page.click('.workspace-leaf.mod-active .cm-content');
    await page.evaluate(() => {
      window.__long = [];
      window.__obs?.disconnect();
      window.__obs = new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration)));
      window.__obs.observe({ entryTypes: ['longtask'] });
    });
    await page.keyboard.type(words(60, 3), { delay: 8 });
    await sleep(3500);
    const long = await page.evaluate(() => window.__long);
    if (process.env.BENCH_TRACE) console.log(await page.evaluate(() => JSON.stringify(window.__qpTrace ?? [])));
    return `${long.length} pauses over 50 ms, worst ${long.length ? Math.round(Math.max(...long)) : 0} ms`;
  };
  await page.evaluate(() => app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Projects/Folder 04/Note 4.md')));
  await sleep(800);
  results['typing, plugin off'] = await typing();
  results['enable to first list (ms)'] = await page.evaluate(async () => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    const t = performance.now();
    await app.plugins.enablePlugin('quiet-panes');
    while (!document.querySelector('.qp-nav .note-row')) await new Promise((r) => setTimeout(r, 4));
    return performance.now() - t;
  });
  await sleep(1500);
  Object.assign(results, await page.evaluate(async () => {
    const p = app.plugins.plugins['quiet-panes'];
    const view = app.workspace.getLeavesOfType('quiet-panes-navigator')[0].view;
    const time = (fn, n = 20) => {
      const t = performance.now();
      for (let i = 0; i < n; i++) fn();
      return (performance.now() - t) / n;
    };
    const out = {};
    out['index the vault (ms)'] = time(() => p.store.rebuild());
    p.store.selectContainer('Projects');
    await new Promise((r) => setTimeout(r, 600));
    out['rows shown for a 1,000+ note stack'] = document.querySelectorAll('.qp-nav .note-row').length;
    out['list a stack: filter and sort (ms)'] = time(() => p.store.notesIn('Projects'));
    out['draw the sidebar (ms)'] = time(() => view.renderSide());
    out['draw the note list (ms)'] = time(() => view.renderList());
    out['one vault change, start to finish (ms)'] = time(() => {
      p.store.rebuild();
      p.store.notify('tree');
    }, 10);
    out['search titles (ms)'] = null;
    return out;
  }));
  // Previews for the first screen of a folder nobody has opened yet.
  results['previews for a fresh folder (ms)'] = await page.evaluate(async () => {
    const p = app.plugins.plugins['quiet-panes'];
    p.store.previews.clear();
    const t = performance.now();
    p.store.selectContainer('Areas');
    while (p.store.previewBusy || p.store.previewQueue.size || !p.store.previews.size) await new Promise((r) => setTimeout(r, 4));
    return performance.now() - t;
  });
  // Opening a note from the list, click to visible.
  results['open a note from the list (ms)'] = await page.evaluate(async () => {
    const row = document.querySelectorAll('.qp-nav .note-row')[5];
    const title = row.querySelector('.note-row-title').textContent;
    const t = performance.now();
    row.click();
    while (app.workspace.getActiveFile()?.basename !== title || !document.querySelector('.workspace-leaf.mod-active .markdown-source-view .cm-content, .workspace-leaf.mod-active .markdown-preview-view')) await new Promise((r) => setTimeout(r, 2));
    return performance.now() - t;
  });
  // Typing: the longest the page was blocked while 300 characters went in and Obsidian saved.
  // The same note as the plugin-off run, so the two typing figures compare like with like.
  await page.evaluate(() => app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Projects/Folder 04/Note 4.md')));
  await sleep(1500);
  if (process.env.BENCH_TRACE) {
    await page.evaluate(() => {
      const p = app.plugins.plugins['quiet-panes'];
      window.__qpTrace = [];
      const wrap = (obj, name, label) => {
        const fn = obj[name];
        obj[name] = function (...a) {
          const t = performance.now();
          try { return fn.apply(this, a); } finally { const d = performance.now() - t; if (d > 4) window.__qpTrace.push(`${label} ${d.toFixed(0)}`); }
        };
      };
      const view = app.workspace.getLeavesOfType('quiet-panes-navigator')[0].view;
      wrap(p.store, 'rebuild', 'rebuild'); wrap(p.store, 'notify', 'notify'); wrap(view, 'render', 'render'); wrap(view, 'renderList', 'list'); wrap(view, 'renderSide', 'side');
      for (const k of Object.keys(p)) if (p[k]?.refresh && p[k]?.decorate) { wrap(p[k], 'refresh', 'chrome'); wrap(p[k], 'formatBar', 'bar'); wrap(p[k], 'dailyNavigation', 'daily-nav'); wrap(p[k], 'actions', 'actions'); }
    });
  }
  results['typing, plugin on'] = await typing();
  results['search titles (ms)'] = await page.evaluate(async () => {
    app.commands.executeCommandById('quiet-panes:search');
    await new Promise((r) => setTimeout(r, 200));
    const input = document.querySelector('.prompt-input');
    const t = performance.now();
    input.value = 'note 42';
    input.dispatchEvent(new Event('input'));
    while (!document.querySelector('.prompt .suggestion-item')) await new Promise((r) => setTimeout(r, 2));
    const ms = performance.now() - t;
    return ms;
  });
  await page.keyboard.press('Escape');
  results['JS heap (MB)'] = await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576);
  console.log(`\nQuiet Panes on ${COUNT.toLocaleString()} notes`);
  for (const [k, v] of Object.entries(results)) console.log(`  ${k.padEnd(42)} ${typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(1)) : v}`);
} finally {
  await browser?.close().catch(() => {});
  child.kill();
  await sleep(500);
  await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
}
