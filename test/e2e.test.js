// Drives a real Obsidian with the built plugin. It starts its own Obsidian with a throwaway
// profile and a generated vault in a temp folder, so the Obsidian you use and your vaults
// are never involved. Skipped when Obsidian is not installed.
//
//   WORKBOOK_SHOTS=1 npm test      also writes screenshots to docs/screenshots/
//   OBSIDIAN_ASAR=/path/to/obsidian-1.15.1.asar npm test      runs a newer Obsidian
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { makeFixture } from '../scripts/make-vault.js';
import { buildPlugin } from '../scripts/build.js';

const OBSIDIAN = process.env.OBSIDIAN_BIN || '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
const installed = await fs.stat(OBSIDIAN).then(() => true, () => false);
const root = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}
async function waitFor(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(100);
  }
  throw new Error(`Timed out: ${last instanceof Error ? last.message : last}`);
}
async function hashes(dir, rel = '') {
  const out = {};
  for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    const p = path.join(rel, e.name);
    if (e.name === '.obsidian') continue;
    if (e.isDirectory()) Object.assign(out, await hashes(dir, p));
    else out[p] = createHash('sha256').update(await fs.readFile(path.join(dir, p))).digest('hex');
  }
  return out;
}

test('Workbook in Obsidian', { skip: !installed && 'Obsidian is not installed', timeout: 180_000 }, async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'workbook-obsidian-'));
  const vault = path.join(tmp, 'Fixture');
  const profile = path.join(tmp, 'profile');
  const { manifest } = await buildPlugin();
  await makeFixture(vault);
  const dir = path.join(vault, '.obsidian', 'plugins', manifest.id);
  await fs.mkdir(dir, { recursive: true });
  for (const f of ['main.js', 'manifest.json', 'styles.css']) await fs.copyFile(path.join(root, 'dist', f), path.join(dir, f));
  await fs.writeFile(path.join(vault, '.obsidian', 'community-plugins.json'), JSON.stringify(['periodic-notes', manifest.id]));
  await fs.mkdir(profile, { recursive: true });
  // Obsidian's installer runs the newest app package it finds in its profile. Point
  // OBSIDIAN_ASAR at a downloaded obsidian-x.y.z.asar to test against that version.
  if (process.env.OBSIDIAN_ASAR) await fs.copyFile(process.env.OBSIDIAN_ASAR, path.join(profile, path.basename(process.env.OBSIDIAN_ASAR)));
  await fs.writeFile(path.join(profile, 'obsidian.json'), JSON.stringify({ vaults: { fixture00000001: { path: vault, ts: Date.now(), open: true } } }));

  const port = await freePort();
  const child = spawn(OBSIDIAN, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
  let browser;
  t.after(async () => {
    await browser?.close().catch(() => {});
    child.kill();
    await sleep(500);
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  });

  browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null), 30000);
  const page = await waitFor(() => browser.contexts()[0]?.pages().find((p) => p.url().startsWith('app://')));
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && /workbook/i.test(m.text()) && errors.push(m.text()));
  await waitFor(() => page.evaluate(() => !!window.app?.workspace?.layoutReady));
  // A new vault starts in restricted mode behind a trust prompt; accept it the way the
  // "Trust author and enable plugins" button does.
  await page.keyboard.press('Escape');
  await page.evaluate(async (id) => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    await app.plugins.enablePlugin(id);
  }, manifest.id);
  await page.evaluate(() => window.resizeTo(1440, 900));
  await page.waitForSelector('.wb-nav .note-row');
  const version = await page.evaluate(() => {
    try {
      return window.require('electron').ipcRenderer.sendSync('version');
    } catch {
      return document.title.match(/v([\d.]+)/)?.[1] ?? 'unknown';
    }
  });
  t.diagnostic(`Obsidian ${version}`);

  const plugin = (fn, arg) => page.evaluate(`(${fn})(app.plugins.plugins.workbook, ${JSON.stringify(arg ?? null)})`);
  const set = async (patch) => {
    await plugin(async (p, patch) => {
      Object.assign(p.settings, patch);
      await p.saveSettings();
    }, patch);
    await sleep(150);
  };
  const read = (rel) => fs.readFile(path.join(vault, rel), 'utf8');
  const shot = async (name) => {
    if (!process.env.WORKBOOK_SHOTS) return;
    await fs.mkdir(path.join(root, 'docs/screenshots'), { recursive: true });
    await page.screenshot({ path: path.join(root, 'docs/screenshots', `${name}.png`) });
  };
  const openFromList = async (title) => {
    await page.click(`.wb-nav .note-row:has(.note-row-title:text-is("${title}"))`);
    await waitFor(() => page.evaluate((t) => app.workspace.getActiveFile()?.basename === t, title));
    await sleep(250);
  };

  await t.test('the navigator shows the vault as stacks and notebooks, with counts and previews', async () => {
    assert.equal(await page.locator('.wb-nav').count(), 1);
    assert.equal(await page.locator('.side-container[data-container=""] .side-count').textContent(), '3');
    assert.deepEqual(await page.locator('.side-container.level-0 .side-label').allTextContents(), ['Inbox', 'Areas', 'Projects', 'Reference']);
    assert.deepEqual(await page.locator('.side-note.is-pinned .side-label').allTextContents(), ['Backlog to check later', 'Currently working on']);
    assert.deepEqual(await page.locator('.side-period .side-label').allTextContents(), ['Today', 'This Week', 'This Quarter']);
    await waitFor(() => page.locator('.note-row-preview:has-text("Quick thoughts")').count());
    assert.equal(await page.locator('.wb-nav .note-row').count(), 3);
    assert.ok(await page.evaluate(() => document.body.classList.contains('wb-skin')));
  });

  await t.test('opening a note shows the chip, the formatting bar and the pin state', async () => {
    await openFromList('Currently working on');
    assert.deepEqual(await page.locator('.workspace-leaf.mod-active .wb-where .note-chip').allTextContents(), ['Inbox']);
    assert.equal(await page.locator('.workspace-leaf.mod-active .format-bar button').count(), 9);
    assert.equal(await page.locator('.workspace-leaf.mod-active .view-action.wb-action.wb-on').getAttribute('aria-label'), 'Unpin');
    assert.equal(await page.locator('.wb-nav .note-row.is-open .note-row-title').textContent(), 'Currently working on');
    await shot('paper');
  });

  await t.test('clicking and arrowing through every note writes nothing', async () => {
    // Obsidian itself rewrites a note with Windows line endings as LF when you leave it,
    // with or without this plugin, so those notes are left out of the comparison.
    const stable = async () => {
      const all = await hashes(vault);
      for (const rel of Object.keys(all)) if (/\.md$/.test(rel) && (await read(rel)).includes('\r\n')) delete all[rel];
      return all;
    };
    const crlf = Object.keys(await hashes(vault)).filter((k) => /endings\.md$/.test(k));
    const before = Object.fromEntries(Object.entries(await stable()).filter(([k]) => !crlf.includes(k)));
    const paths = await plugin((p) => p.store.visibleNotes().map((n) => n.path));
    assert.ok(paths.length >= 10);
    for (const p of paths) {
      await plugin((pl, path) => pl.actions.openNote(path), p);
      await sleep(250);
      await page.click('.workspace-leaf.mod-active .cm-content', { position: { x: 30, y: 12 } }).catch(() => {});
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'End', 'Home']) await page.keyboard.press(key);
    }
    await sleep(2500);
    const after = Object.fromEntries(Object.entries(await hashes(vault)).filter(([k]) => !crlf.includes(k)));
    assert.deepEqual(after, before);
  });

  await t.test('pin adds one frontmatter line as text, and unpin restores the file byte for byte', async () => {
    const original = await read('Scratch.md');
    assert.ok(!original.startsWith('---') && !original.endsWith('\n'));
    await page.click('.side-container[data-container=""]');
    await openFromList('Scratch');
    await page.click('.workspace-leaf.mod-active .view-action.wb-action[aria-label="Pin"]');
    await waitFor(async () => (await read('Scratch.md')) === `---\npinned: true\n---\n${original}`);
    await waitFor(() => page.locator('.side-note.is-pinned .side-label:text-is("Scratch")').count());
    await page.click('.workspace-leaf.mod-active .view-action.wb-action[aria-label="Unpin"]');
    await waitFor(async () => (await read('Scratch.md')) === original);

    // A note that already has frontmatter keeps every other byte of it.
    const release = (await plugin((p) => p.store.notes.find((n) => n.title === 'Release checklist').path));
    const text = await read(release);
    assert.match(text, /^favorite: true$/m);
    await plugin((p, path) => p.actions.toggleFlag(path, 'favorite'), release);
    await waitFor(async () => (await read(release)) === text.replace(/^favorite: true\r?\n/m, ''));
    // The second toggle reads the note's state from Obsidian's metadata cache; let it catch up.
    await waitFor(() => plugin((p, path) => p.store.byPath.get(path).favorite === false, release));
    await plugin((p, path) => p.actions.toggleFlag(path, 'favorite'), release);
    await waitFor(async () => /^favorite: true$/m.test(await read(release)));
    const again = await read(release);
    assert.equal(again.replace(/^favorite: true\r?\n/m, ''), text.replace(/^favorite: true\r?\n/m, ''));
  });

  await t.test('typing [] starts a task, and the formatting bar edits the text', async () => {
    await plugin((p) => p.actions.createNote('', 'Typing test'));
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.basename === 'Typing test'));
    await page.click('.workspace-leaf.mod-active .cm-content');
    await page.keyboard.type('[]buy milk');
    // Obsidian continues the list on Enter, and ends it on a second Enter.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('plain word');
    await page.click('.workspace-leaf.mod-active .format-bar button[aria-label="Bold"]');
    const doc = () => page.evaluate(() => app.workspace.activeEditor.editor.getValue());
    assert.equal(await doc(), '- [ ] buy milk\nplain **word**');
    await page.click('.workspace-leaf.mod-active .format-bar button[aria-label="Bold"]');
    assert.equal(await doc(), '- [ ] buy milk\nplain word');
    await page.click('.workspace-leaf.mod-active .format-bar button[aria-label="Italic"]');
    await page.click('.workspace-leaf.mod-active .format-bar button[aria-label="Highlight"]');
    assert.equal(await doc(), '- [ ] buy milk\nplain *==word==*');
    await page.click('.workspace-leaf.mod-active .format-bar button[aria-label="Checkbox"]');
    assert.equal(await doc(), '- [ ] buy milk\n- [ ] plain *==word==*');
    // Inside code, [] stays as typed.
    await plugin((p) => p.actions.createNote('', 'Code test'));
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.basename === 'Code test'));
    await page.click('.workspace-leaf.mod-active .cm-content');
    await page.keyboard.type('```');
    await page.keyboard.press('Enter');
    await page.keyboard.type('[]');
    assert.match(await doc(), /^```\n\[\]/);
  });

  await t.test('selecting a notebook lists its notes, and a stack lists its notebooks’ notes too', async () => {
    await page.click('.side-container[data-container="Areas"]');
    await waitFor(async () => (await page.locator('.list-head h2').textContent()) === 'Areas');
    assert.equal(await page.locator('.wb-nav .note-row').count(), 5);
    assert.ok(await page.locator('.side-container[data-container="Areas/Meetings"]').count());
    await page.click('.side-container[data-container="Areas/Meetings"]');
    await waitFor(async () => (await page.locator('.wb-nav .note-row').count()) === 4);
    await shot('notebook');
  });

  await t.test('search finds notes by title and by text', async () => {
    await page.click('.wb-nav [data-key="list-search"]');
    await page.waitForSelector('.prompt-input');
    await page.keyboard.type('release');
    await waitFor(() => page.locator('.wb-result-title:has-text("Release checklist")').count());
    await page.fill('.prompt-input', 'incident review');
    await waitFor(() => page.locator('.wb-result:has-text("Backlog to check later")').count());
    await page.keyboard.press('Escape');
  });

  await t.test('every control can be switched off, and compact density applies', async () => {
    await openFromList(await page.locator('.wb-nav .note-row-title').first().textContent());
    await set({ showPinned: false, showFavourites: false, showPeriods: false, showCounts: false, showNewStack: false, showHeader: false, showSettingsButton: false });
    assert.equal(await page.locator('.wb-nav .side-fold, .wb-nav .side-period, .wb-nav .vault-switch, .wb-nav [data-key="settings"], .wb-nav [data-key="new-stack"]').count(), 0);
    assert.equal((await page.locator('.wb-nav .side-count').allTextContents()).join(''), '');
    await set({ showNewNote: false, showSearch: false, showPreviews: false, showDates: false, showFlags: false, showLocation: false });
    assert.equal(await page.locator('.wb-nav [data-key="new-note"], .wb-nav [data-key="list-search"], .wb-nav .note-row-preview, .wb-nav .note-row time, .wb-nav .note-row-flag, .wb-nav .note-row-from').count(), 0);
    await set({ pinButton: false, favouriteButton: false, chips: false, formatButtons: { heading: true, task: true, list: true, bold: false, italic: false, highlight: false, link: true, table: false, image: false } });
    await waitFor(async () => (await page.locator('.view-action.wb-action, .wb-where').count()) === 0);
    await waitFor(async () => (await page.locator('.workspace-leaf.mod-active .format-bar button').count()) === 4);
    await set({ formatBar: false, ribbonIcon: false, skin: false });
    await waitFor(async () => (await page.locator('.format-bar').count()) === 0);
    assert.equal(await page.locator('.side-dock-ribbon-action[aria-label="Open Workbook"]').count(), 0);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('wb-skin'))));
    await shot('obsidian-theme');
    // Back to the defaults, then compact.
    await plugin(async (p) => {
      const keep = { pinnedOrder: p.settings.pinnedOrder, notebookIcons: p.settings.notebookIcons, firstRunDone: true };
      for (const k of Object.keys(p.settings)) delete p.settings[k];
      await p.saveData(keep);
      await p.onExternalSettingsChange();
    });
    await waitFor(() => page.locator('.wb-nav .side-fold').count());
    assert.ok(!(await page.locator('.wb-nav').evaluate((el) => el.classList.contains('is-compact'))));
    await set({ density: 'compact' });
    await waitFor(() => page.locator('.wb-nav.is-compact').count());
    assert.ok((await page.locator('.wb-nav .side-row').first().evaluate((el) => el.offsetHeight)) <= 26);
    await shot('compact');
    await set({ density: 'auto' });
  });

  await t.test('a narrow sidebar goes compact, then to one pane at a time', async () => {
    const width = (px) => page.evaluate((px) => app.workspace.leftSplit.setSize(px), px);
    await width(500);
    await waitFor(() => page.locator('.wb-nav.is-compact:not(.is-single)').count());
    await width(320);
    await waitFor(() => page.locator('.wb-nav.is-single').count());
    await page.click('.wb-nav [data-key="back"]').catch(() => {});
    await waitFor(() => page.locator('.wb-nav.show-side').count());
    assert.ok(await page.locator('.wb-nav .sidebar').isVisible());
    assert.ok(!(await page.locator('.wb-nav .note-list').isVisible()));
    await page.click('.side-container[data-container=""]');
    await waitFor(() => page.locator('.wb-nav.show-list').count());
    assert.ok(await page.locator('.wb-nav .note-list').isVisible());
    // The one visible pane fills the navigator.
    assert.ok(await page.evaluate(() => document.querySelector('.wb-nav .note-list').offsetWidth >= document.querySelector('.wb-nav').clientWidth - 2));
    await shot('single-pane');
    await width(560);
    await waitFor(() => page.locator('.wb-nav:not(.is-single):not(.is-compact)').count());
  });

  await t.test('renaming a notebook in Obsidian keeps its icon and the pinned order', async () => {
    await plugin(async (p) => {
      p.settings.notebookIcons = { 'Areas/Meetings': 'people' };
      await p.saveSettings();
    });
    await page.evaluate(() => app.fileManager.renameFile(app.vault.getAbstractFileByPath('Areas/Meetings'), 'Areas/Calls'));
    await waitFor(() => plugin((p) => p.settings.notebookIcons['Areas/Calls'] === 'people' && !p.settings.notebookIcons['Areas/Meetings']));
    await waitFor(() => page.locator('.side-container[data-container="Areas/Calls"] .icon-nb-people').count());
  });

  await t.test('dark mode uses the dark palette', async () => {
    await page.evaluate(() => {
      document.body.classList.remove('theme-light');
      document.body.classList.add('theme-dark');
    });
    const bg = await page.locator('.wb-nav .sidebar').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(bg, 'rgb(42, 41, 39)');
    await shot('graphite');
    await page.evaluate(() => {
      document.body.classList.remove('theme-dark');
      document.body.classList.add('theme-light');
    });
  });

  await t.test('disabling the plugin leaves nothing behind', async () => {
    await page.evaluate((id) => app.plugins.disablePlugin(id), manifest.id);
    await sleep(300);
    assert.equal(await page.locator('.wb-where, .wb-format, .view-action.wb-action, .wb-nav').count(), 0);
    assert.equal(await page.evaluate(() => [...document.body.classList].filter((c) => c.startsWith('wb-')).length), 0);
    await page.evaluate((id) => app.plugins.enablePlugin(id), manifest.id);
    await page.waitForSelector('.wb-nav .note-row');
    await sleep(2000);
    assert.equal(await page.locator('.wb-nav').count(), 1);
  });

  assert.deepEqual(errors, []);
});
