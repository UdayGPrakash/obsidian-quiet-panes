// Drives a real Obsidian with the built plugin. It starts its own Obsidian with a throwaway
// profile and a generated vault in a temp folder, so the Obsidian you use and your vaults
// are never involved. Skipped when Obsidian is not installed.
//
//   QUIET_PANES_SHOTS=1 npm test      also writes screenshots to docs/screenshots/
//   QUIET_PANES_RELEASE=0.1.1 npm test    installs the published release instead of the local build
//   OBSIDIAN_ASAR=/path/to/obsidian-1.15.1.asar npm test      runs a newer Obsidian
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { makeFixture } from '../scripts/make-vault.js';
import { buildPlugin } from '../scripts/build.js';

const REPO = 'UdayGPrakash/obsidian-quiet-panes';
const OBSIDIAN = process.env.OBSIDIAN_BIN || '/Applications/Obsidian.app/Contents/MacOS/Obsidian';
const proofDir = process.env.QUIET_PANES_CREATION_DIR;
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
    if (e.isDirectory()) {
      out[p + '/'] = null; // Include empty folders, not just the files under them.
      Object.assign(out, await hashes(dir, p));
    } else out[p] = createHash('sha256').update(await fs.readFile(path.join(dir, p))).digest('hex');
  }
  return out;
}

test('Quiet Panes in Obsidian', { skip: !proofDir && !installed && 'Obsidian is not installed', timeout: 300_000 }, async (t) => {
  assert.ok(installed, 'Obsidian is required. Set OBSIDIAN_BIN to the desktop executable.');
  const { chromium } = await import('playwright-core');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'obsidian-quiet-panes-'));
  const vault = path.join(tmp, 'Fixture');
  const profile = path.join(tmp, 'profile');
  const { manifest } = await buildPlugin();
  await makeFixture(vault);
  const dir = path.join(vault, '.obsidian', 'plugins', manifest.id);
  await fs.mkdir(dir, { recursive: true });
  // QUIET_PANES_RELEASE=0.1.1 tests the files published on GitHub for that version, the
  // same ones Obsidian downloads on install, instead of the local build.
  const release = process.env.QUIET_PANES_RELEASE;
  const verified = process.env.QUIET_PANES_VERIFIED_DIR;
  if (release && verified) {
    assert.equal(release, manifest.version);
    for (const name of ['main.js', 'manifest.json', 'styles.css']) {
      const bytes = await fs.readFile(path.join(verified, name));
      assert.ok(bytes.equals(await fs.readFile(path.join(root, 'dist', name))), `Unexpected ${name} before launch`);
      await fs.writeFile(path.join(dir, name), bytes);
    }
    t.diagnostic(`Installed verified downloads for ${release}`);
  } else if (release) {
    execFileSync('gh', ['release', 'download', release, '--repo', REPO, '--dir', dir, '--pattern', 'main.js', '--pattern', 'manifest.json', '--pattern', 'styles.css']);
    assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')).version, release);
    t.diagnostic(`Installed from the published release ${release}`);
  } else {
    for (const f of ['main.js', 'manifest.json', 'styles.css']) await fs.copyFile(path.join(root, 'dist', f), path.join(dir, f));
  }
  const installedHashes = proofDir && await hashes(dir);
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
  page.on('console', (m) => m.type() === 'error' && /quiet.panes/i.test(m.text()) && errors.push(m.text()));
  await waitFor(() => page.evaluate(() => !!window.app?.workspace?.layoutReady));
  const opened = await page.evaluate(() => app.vault.adapter.getBasePath());
  assert.equal(await fs.realpath(opened), await fs.realpath(vault), 'Expected the generated test vault');
  // A new vault starts in restricted mode behind a trust prompt; accept it the way the
  // "Trust author and enable plugins" button does.
  await page.keyboard.press('Escape');
  await page.evaluate(async (id) => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    await app.plugins.enablePlugin(id);
  }, manifest.id);
  // macOS shows native menus, which the page cannot see; use Obsidian's own for the test.
  await page.evaluate(() => app.vault.setConfig('nativeMenus', false));
  await page.evaluate(() => window.resizeTo(1440, 900));
  await page.waitForSelector('.qp-nav .note-row');
  const version = await page.evaluate(() => {
    try {
      return window.require('electron').ipcRenderer.sendSync('version');
    } catch {
      return document.title.match(/v([\d.]+)/)?.[1] ?? 'unknown';
    }
  });
  t.diagnostic(`Obsidian ${version}`);

  const plugin = (fn, arg) => page.evaluate(`(${fn})(app.plugins.plugins['quiet-panes'], ${JSON.stringify(arg ?? null)})`);
  const set = async (patch) => {
    await plugin(async (p, patch) => {
      Object.assign(p.settings, patch);
      await p.saveSettings();
    }, patch);
    await sleep(150);
  };
  const read = (rel) => fs.readFile(path.join(vault, rel), 'utf8');
  const shot = async (name) => {
    if (!proofDir && !process.env.QUIET_PANES_SHOTS) return;
    const out = proofDir || path.join(root, 'docs/screenshots');
    await fs.mkdir(out, { recursive: true });
    await page.screenshot({ path: path.join(out, `${name}.png`) });
  };
  const openFromList = async (title) => {
    await page.click(`.qp-nav .note-row:has(.note-row-title:text-is("${title}"))`);
    await waitFor(() => page.evaluate((t) => app.workspace.getActiveFile()?.basename === t, title));
    await sleep(250);
  };

  const exists = (rel) => fs.stat(path.join(vault, rel)).then(() => true, () => false);
  const menuItem = (label) => page.locator('.menu .menu-item').filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
  const selectContainer = async (c) => {
    await page.click(`.side-container[data-container="${c}"]`);
    await waitFor(() => plugin((p, c) => p.store.ui.container === c, c));
  };
  const row = (title) => page.locator(`.qp-nav .note-row:has(.note-row-title:text-is("${title}"))`);
  const fill = async (value, button) => {
    await page.waitForSelector('.modal .qp-dialog-input');
    await page.fill('.modal .qp-dialog-input', value);
    if (button) await page.click(`.modal button:text-is("${button}")`);
    else await page.keyboard.press('Enter');
  };

  if (proofDir) {
    await page.click('.qp-nav [data-key="welcome-close"]');
    const { cases, inventory } = await checkCreation();
    assert.deepEqual(errors, []);
    const receipt = {
      revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      release: release || null,
      obsidian: version,
      installedSha256: installedHashes,
      cases,
      unchangedInventory: inventory,
    };
    await fs.writeFile(path.join(proofDir, 'creation.json'), JSON.stringify(receipt, null, 2) + '\n');
    return;
  }

  await t.test('a first run shows the welcome card once, and every icon is drawn by Obsidian', async () => {
    await page.waitForSelector('.qp-nav .qp-welcome');
    assert.match(await page.locator('.qp-nav .qp-welcome').textContent(), /Pin what needs your attention/);
    assert.match(await page.locator('.qp-nav .qp-welcome').textContent(), /Folders are your vault folders/);
    assert.doesNotMatch(await page.locator('.qp-nav .qp-welcome').textContent(), /\bnotebooks?\b|\bstacks?\b/i);
    await page.click('.qp-nav [data-key="welcome-close"]');
    await waitFor(async () => (await page.locator('.qp-nav .qp-welcome').count()) === 0);
    assert.equal(await plugin((p) => p.settings.showWelcome), false);
    assert.equal(JSON.parse(await read('.obsidian/plugins/quiet-panes/data.json')).showWelcome, false);
    const icons = await page.evaluate(() => [...document.querySelectorAll('.quiet-panes .icon')].map((e) => !!e.querySelector('svg.svg-icon')));
    assert.ok(icons.length > 8 && icons.every(Boolean), 'an icon was left empty');
  });

  await t.test('the navigator shows the vault as folders and subfolders, with counts and previews', async () => {
    assert.equal(await page.locator('.qp-nav').count(), 1);
    assert.equal(await page.locator('.side-container[data-container=""] .side-count').textContent(), '3');
    assert.deepEqual(await page.locator('.side-container.level-0 .side-label').allTextContents(), ['Inbox', 'Areas', 'Projects', 'Reference']);
    assert.deepEqual(await page.locator('.side-note.is-pinned .side-label').allTextContents(), ['Backlog to check later', 'Currently working on']);
    assert.deepEqual(await page.locator('.side-period .side-label').allTextContents(), ['Today', 'This Week', 'This Quarter']);
    await waitFor(() => page.locator('.note-row-preview:has-text("Quick thoughts")').count());
    assert.equal(await page.locator('.qp-nav .note-row').count(), 3);
    // Pinned notes lead their folder's list; the rest follow, newest first.
    assert.deepEqual((await page.locator('.qp-nav .note-row').evaluateAll((els) => els.map((e) => !!e.querySelector('.note-row-flag')))), [true, true, false]);
    assert.ok(await page.evaluate(() => document.body.classList.contains('qp-skin')));
  });

  await t.test('opening an ordinary note has no folder chips or daily controls, but keeps formatting and pin state', async () => {
    await openFromList('Currently working on');
    assert.equal(await page.locator('.workspace-leaf.mod-active .note-chip, .workspace-leaf.mod-active .daily-nav, .workspace-leaf.mod-active .qp-where, .workspace-leaf.mod-active .qp-daily-nav').count(), 0);
    assert.equal(await page.locator('.workspace-leaf.mod-active .format-bar button').count(), 9);
    assert.equal(await page.locator('.workspace-leaf.mod-active .view-action.qp-action.qp-on').getAttribute('aria-label'), 'Unpin');
    assert.equal(await page.locator('.qp-nav .note-row.is-open .note-row-title').textContent(), 'Currently working on');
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
    await page.click('.workspace-leaf.mod-active .view-action.qp-action[aria-label="Pin"]');
    await waitFor(async () => (await read('Scratch.md')) === `---\npinned: true\n---\n${original}`);
    await waitFor(() => page.locator('.side-note.is-pinned .side-label:text-is("Scratch")').count());
    await page.click('.workspace-leaf.mod-active .view-action.qp-action[aria-label="Unpin"]');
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

  await t.test('selecting a folder lists its notes and notes in subfolders', async () => {
    await page.click('.side-container[data-container="Areas"]');
    await waitFor(async () => (await page.locator('.list-head h2').textContent()) === 'Areas');
    assert.equal(await page.locator('.qp-nav .note-row').count(), 5);
    assert.ok(await page.locator('.side-container[data-container="Areas/Meetings"]').count());
    await page.click('.side-container[data-container="Areas/Meetings"]');
    await waitFor(async () => (await page.locator('.qp-nav .note-row').count()) === 4);
    await shot('folder');
  });

  await t.test('nested folders expand and parent lists include notes below them', async () => {
    const row = (folder) => page.locator(`.side-container[data-container="${folder}"]`);
    await row('Projects').click();
    await row('Projects/Workbook').click();
    await waitFor(() => page.locator('.qp-nav .note-row-title').filter({ hasText: /^Old plan$/ }).count());
    const archive = row('Projects/Workbook/Archive');
    assert.equal(await archive.locator('.side-count').textContent(), '1');
    const deep = row('Projects/Workbook/Archive/2023');
    // Opening every note earlier can reveal this path with Follow Open enabled.
    if ((await archive.getAttribute('aria-expanded')) === 'true') {
      await archive.locator('.twisty').click();
    }
    await waitFor(async () => (await archive.getAttribute('aria-expanded')) === 'false');
    assert.equal(await deep.count(), 0);
    await archive.locator('.twisty').click();
    if (process.env.QUIET_PANES_SHOTS) {
      await openFromList('Design notes');
      await waitFor(async () => (await page.locator('.list-head h2').textContent()) === 'Workbook');
      await page.locator('.qp-nav .note-row:has(.note-row-title:text-is("Old plan")) .note-row-from').waitFor();
      await shot('nested-folders');
    }
    await deep.click();
    await waitFor(async () => (await page.locator('.list-head h2').textContent()) === '2023');
    assert.deepEqual(await page.locator('.qp-nav .note-row-title').allTextContents(), ['Old plan']);
    await archive.locator('.twisty').click();
    await waitFor(async () => !(await deep.count()));
    assert.deepEqual(await page.locator('.qp-nav .note-row-title').allTextContents(), ['Old plan']);
  });

  await t.test('list search follows the folder and descendants, with a clear global switch', async () => {
    await selectContainer('Projects');
    await page.click('.qp-nav [data-key="list-search"]');
    await page.waitForSelector('.prompt-input');
    assert.match(await page.locator('.qp-search-scope').textContent(), /In Projects/);
    await page.fill('.prompt-input', 'r');
    await waitFor(async () => (await page.locator('.qp-search-status').textContent()).includes('at least 2 characters'));
    await page.fill('.prompt-input', 'release');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Release checklist$/ }).count());
    await page.fill('.prompt-input', 'old plan');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Old plan$/ }).count());
    await page.fill('.prompt-input', 'incident review');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Create “incident review”$/ }).count());
    assert.equal(await page.locator('.qp-result-title').filter({ hasText: /^Backlog to check later$/ }).count(), 0);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Search all visible notes');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.activeElement?.matches('.prompt-input')));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Backlog to check later$/ }).count());
    assert.ok(await page.evaluate(() => document.activeElement?.matches('.prompt-input')));
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Search Projects');
    await page.keyboard.press('Space');
    assert.ok(await page.evaluate(() => document.activeElement?.matches('.prompt-input')));
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Create “incident review”$/ }).count());
    assert.equal(await page.locator('.qp-result-title').filter({ hasText: /^Backlog to check later$/ }).count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await exists('Projects/incident review.md'), false);

    await selectContainer('');
    await page.click('.qp-nav [data-key="list-search"]');
    await page.fill('.prompt-input', 'incident review');
    assert.match(await page.locator('.qp-search-scope').textContent(), /In Inbox/);
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Backlog to check later$/ }).count());
    await page.fill('.prompt-input', 'old plan');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Create “old plan”$/ }).count());
    assert.equal(await page.locator('.qp-result-title').filter({ hasText: /^Old plan$/ }).count(), 0);
    await page.keyboard.press('Escape');

    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:search'));
    await page.waitForSelector('.prompt-input');
    assert.match(await page.locator('.qp-search-scope').textContent(), /All visible notes/);
    await page.fill('.prompt-input', 'Ignored note');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Create “Ignored note”$/ }).count());
    assert.equal(await page.locator('.qp-result-title').filter({ hasText: /^Ignored note$/ }).count(), 0);
    await page.fill('.prompt-input', 'Release checklist');
    await waitFor(() => page.locator('.qp-result-title').filter({ hasText: /^Release checklist$/ }).count());
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.path === 'Projects/Release checklist.md'));
  });

  await t.test('every control can be switched off, and compact density applies', async () => {
    await openFromList(await page.locator('.qp-nav .note-row-title').first().textContent());
    await set({ showPinned: false, showFavourites: false, showPeriods: false, showCounts: false, showNewStack: false, showHeader: false, showSettingsButton: false });
    assert.equal(await page.locator('.qp-nav .side-fold, .qp-nav .side-period, .qp-nav .vault-switch, .qp-nav [data-key="settings"], .qp-nav [data-key="new"]').count(), 0);
    assert.equal((await page.locator('.qp-nav .side-count').allTextContents()).join(''), '');
    await set({ showNewNote: false, showSearch: false, showPreviews: false, showDates: false, showFlags: false, showLocation: false });
    assert.equal(await page.locator('.qp-nav [data-key="new-note"], .qp-nav [data-key="list-search"], .qp-nav .note-row-preview, .qp-nav .note-row time, .qp-nav .note-row-flag, .qp-nav .note-row-from').count(), 0);
    await set({ pinButton: false, favouriteButton: false, dailyNav: false, formatButtons: { heading: true, task: true, list: true, bold: false, italic: false, highlight: false, link: true, table: false, image: false } });
    await waitFor(async () => (await page.locator('.view-action.qp-action, .qp-daily-nav').count()) === 0);
    await waitFor(async () => (await page.locator('.workspace-leaf.mod-active .format-bar button').count()) === 4);
    await set({ formatBar: false, ribbonIcon: false, skin: false });
    await waitFor(async () => (await page.locator('.format-bar').count()) === 0);
    assert.equal(await page.locator('.side-dock-ribbon-action[aria-label="Open Quiet Panes"]').count(), 0);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('qp-skin'))));
    await shot('obsidian-theme');
    // Back to the defaults, then compact.
    await plugin(async (p) => {
      const keep = { pinnedOrder: p.settings.pinnedOrder, notebookIcons: p.settings.notebookIcons, firstRunDone: true };
      for (const k of Object.keys(p.settings)) delete p.settings[k];
      await p.saveData(keep);
      await p.onExternalSettingsChange();
    });
    await waitFor(() => page.locator('.qp-nav .side-fold').count());
    assert.ok(!(await page.locator('.qp-nav').evaluate((el) => el.classList.contains('is-compact'))));
    await set({ density: 'compact' });
    await waitFor(() => page.locator('.qp-nav.is-compact').count());
    assert.ok((await page.locator('.qp-nav .side-row').first().evaluate((el) => el.offsetHeight)) <= 26);
    await shot('compact');
    await set({ density: 'auto' });
  });

  await t.test('a narrow sidebar goes compact, then to one pane at a time', async () => {
    const width = (px) => page.evaluate((px) => app.workspace.leftSplit.setSize(px), px);
    await width(500);
    await waitFor(() => page.locator('.qp-nav.is-compact:not(.is-single)').count());
    await width(320);
    await waitFor(() => page.locator('.qp-nav.is-single').count());
    await page.click('.qp-nav [data-key="back"]').catch(() => {});
    await waitFor(() => page.locator('.qp-nav.show-side').count());
    assert.ok(await page.locator('.qp-nav .sidebar').isVisible());
    assert.ok(!(await page.locator('.qp-nav .note-list').isVisible()));
    await page.click('.side-container[data-container=""]');
    await waitFor(() => page.locator('.qp-nav.show-list').count());
    assert.ok(await page.locator('.qp-nav .note-list').isVisible());
    // The one visible pane fills the navigator.
    assert.ok(await page.evaluate(() => document.querySelector('.qp-nav .note-list').offsetWidth >= document.querySelector('.qp-nav').clientWidth - 2));
    await shot('single-pane');
    await width(560);
    await waitFor(() => page.locator('.qp-nav:not(.is-single):not(.is-compact)').count());
  });

  await t.test('renaming a folder in Obsidian keeps its icon and the pinned order', async () => {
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
    const bg = await page.locator('.qp-nav .sidebar').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(bg, 'rgb(42, 41, 39)');
    await shot('graphite');
    await page.evaluate(() => {
      document.body.classList.remove('theme-dark');
      document.body.classList.add('theme-light');
    });
  });

  // ---- everyday actions, driven through the interface ---------------------------------
  await t.test('the list works from the keyboard and opens notes in a new tab', async () => {
    await selectContainer('');
    await row('Backlog to check later').click();
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.basename === 'Backlog to check later'));
    await row('Backlog to check later').focus();
    const first = await page.locator('.qp-nav .note-row .note-row-title').first().textContent();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await waitFor(() => page.evaluate((t) => app.workspace.getActiveFile()?.basename === t, first));
    const tabs = () => page.evaluate(() => app.workspace.getLeavesOfType('markdown').length);
    const before = await tabs();
    await row('Scratch').click({ button: 'right' });
    await menuItem('Open in new tab').click();
    await waitFor(async () => (await tabs()) === before + 1);
    await page.evaluate(() => app.workspace.activeLeaf?.detach());
  });

  await t.test('a note can be renamed, moved and deleted from its menu', async () => {
    await selectContainer('');
    await row('Scratch').click({ button: 'right' });
    await menuItem('Rename…').click();
    await fill('bad/name');
    await waitFor(async () => (await page.locator('.modal .qp-dialog-error').textContent()).length > 0);
    assert.ok(await exists('Scratch.md'));
    await fill('Loose thought', 'Rename');
    await waitFor(() => exists('Loose thought.md'));
    assert.ok(!(await exists('Scratch.md')));
    await waitFor(() => row('Loose thought').count());

    await row('Loose thought').click({ button: 'right' });
    await menuItem('Move to…').click();
    await page.waitForSelector('.prompt-input');
    await page.keyboard.type('Workbook');
    await waitFor(() => page.locator('.suggestion-item.is-selected:has-text("Workbook")').count());
    await page.keyboard.press('Enter');
    await waitFor(() => exists('Projects/Workbook/Loose thought.md'));
    assert.equal(await read('Projects/Workbook/Loose thought.md'), 'Quick thoughts, no frontmatter, no trailing newline');
    await waitFor(async () => (await row('Loose thought').count()) === 0);

    await selectContainer('Projects/Workbook');
    await row('Loose thought').click({ button: 'right' });
    await menuItem('Delete…').click();
    await page.click('.modal button:text-is("Cancel")');
    assert.ok(await exists('Projects/Workbook/Loose thought.md'));
    await row('Loose thought').click({ button: 'right' });
    await menuItem('Delete…').click();
    await page.click('.modal button:text-is("Move to trash")');
    await waitFor(async () => !(await exists('Projects/Workbook/Loose thought.md')));
    await waitFor(async () => (await row('Loose thought').count()) === 0);
  });

  await t.test('folders and subfolders can be created, given an icon, renamed and deleted', async () => {
    await selectContainer('');
    await page.click('.qp-nav [data-key="new"]');
    await menuItem('New top-level folder…').click();
    await page.getByText('New top-level folder', { exact: true }).waitFor();
    await fill('Trials', 'Create');
    await waitFor(() => exists('Trials'));
    const stack = page.locator('.side-container[data-container="Trials"]');
    await stack.click({ button: 'right' });
    await menuItem('New subfolder…').click();
    await page.getByText('New subfolder in Trials', { exact: true }).waitFor();
    await fill('First', 'Create');
    await waitFor(() => exists('Trials/First'));
    const nb = page.locator('.side-container[data-container="Trials/First"]');
    await waitFor(() => nb.count());
    await nb.click({ button: 'right' });
    await menuItem('New note here').click();
    await waitFor(() => exists('Trials/First/Untitled.md'));
    await waitFor(async () => (await nb.locator('.side-count').textContent()) === '1');

    await nb.click({ button: 'right' });
    await menuItem('Change icon…').click();
    await page.click('.qp-icon-grid .qp-icon-choice >> nth=3');
    const chosen = await waitFor(() => plugin((p) => p.settings.notebookIcons['Trials/First']));
    await waitFor(() => nb.locator(`.icon-nb-${chosen}`).count());

    await nb.click({ button: 'right' });
    await menuItem('Rename…').click();
    await page.getByText('Rename folder', { exact: true }).waitFor();
    await fill('Second', 'Rename');
    await waitFor(() => exists('Trials/Second/Untitled.md'));
    await waitFor(() => plugin((p, c) => p.settings.notebookIcons['Trials/Second'] === c, chosen));

    // Dragging a note onto a folder moves it there.
    await selectContainer('');
    await page.evaluate(() => {
      const from = [...document.querySelectorAll('.qp-nav .note-row')].find((r) => r.querySelector('.note-row-title').textContent === 'Typing test');
      const to = document.querySelector('.side-container[data-container="Trials/Second"]');
      const dataTransfer = new DataTransfer();
      const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
      fire(from, 'dragstart');
      fire(to, 'dragover');
      fire(to, 'drop');
      fire(from, 'dragend');
    });
    await waitFor(() => exists('Trials/Second/Typing test.md'));

    await waitFor(async () => (await stack.locator('.side-count').textContent()) === '2');
    // The question counts everything that goes, not only the notes the navigator shows.
    await fs.writeFile(path.join(vault, 'Trials/Second/diagram.png'), Buffer.from('iVBORw0KGgo=', 'base64'));
    await waitFor(() => page.evaluate(() => !!app.vault.getAbstractFileByPath('Trials/Second/diagram.png')));
    assert.equal(await stack.locator('.side-count').textContent(), '2');
    await stack.click({ button: 'right' });
    await menuItem('Delete…').click();
    assert.match(await page.locator('.modal').textContent(), /Delete the folder “Trials”/);
    assert.match(await page.locator('.modal').textContent(), /everything inside it: 2 notes and 1 other file\./);
    await page.click('.modal button:text-is("Move to trash")');
    await waitFor(async () => !(await exists('Trials')));
    await waitFor(async () => (await stack.count()) === 0);
    await waitFor(() => plugin((p) => !Object.keys(p.settings.notebookIcons).some((k) => k.startsWith('Trials'))));
  });

  await t.test('the Folders + creates folders, never notes', checkCreation);

  async function checkCreation() {
    const cases = [];
    const plus = page.locator('.qp-nav [data-key="new"]');
    const menuItems = page.locator('.menu .menu-item');
    const newTopLevel = menuItem('New top-level folder…');
    const before = await hashes(vault);
    // Reveal the nested fixture path explicitly; a fresh profile may start collapsed.
    await selectContainer('Projects');
    await selectContainer('Projects/Workbook');
    for (const [selected, folder] of [
      ['Projects/Workbook/Archive', 'Inside Archive'],
      ['Projects', 'From Projects'],
      ['Projects/Workbook', 'Inside Workbook'],
      ['', ''],
    ]) {
      await selectContainer(selected);
      assert.equal(await plus.locator('..').locator('h2').textContent(), 'Folders');
      assert.equal(await plus.getAttribute('aria-label'), 'New folder');
      await plus.click();
      await newTopLevel.waitFor();
      assert.equal(await menuItems.count(), 2);
      const labels = await menuItems.allTextContents();
      const expected = selected ? `New subfolder in ${selected}…` : 'New subfolder (select a folder first)';
      assert.deepEqual(labels, [expected, 'New top-level folder…']);
      const paths = [];
      const result = { selected };
      if (!selected) {
        assert.match(await menuItem(expected).getAttribute('class'), /is-disabled/);
        result.folderDisabled = true;
      } else {
        if (selected.endsWith('/Archive')) await shot('folders-create-menu');
        await menuItem(expected).click();
        await page.getByText(`New subfolder in ${selected}`, { exact: true }).waitFor();
        await fill(folder, 'Create');
        const child = `${selected}/${folder}`;
        await waitFor(() => exists(child));
        // Old behavior created beside the selected folder, not inside it.
        const parent = selected.includes('/') ? selected.slice(0, selected.lastIndexOf('/')) : '';
        assert.equal(await exists(parent ? `${parent}/${folder}` : folder), false);
        assert.equal(await exists(folder), false);
        paths.push(child);
        result.folder = child;

        if (selected.endsWith('/Archive')) {
          // Invalid, cancelled, and duplicate names never create anything else.
          await selectContainer(selected);
          await plus.click();
          await menuItem(expected).click();
          await fill('Bad/name', 'Create');
          await page.waitForFunction(() => !!document.querySelector('.qp-dialog-error')?.textContent);
          await page.fill('.modal .qp-dialog-input', 'Cancelled child');
          await page.click('.modal button:text-is("Cancel")');
          assert.equal(await exists(`${selected}/Bad`), false);
          assert.equal(await exists(`${selected}/Cancelled child`), false);
          await selectContainer(selected);
          await plus.click();
          await menuItem(expected).click();
          await fill(folder, 'Create');
          await page.getByText(`There is already a folder called “${folder}” here.`, { exact: true }).waitFor();
          assert.equal(await exists(child), true);

          // Existing context-menu command still creates directly under its selected folder.
          await page.locator(`.side-container[data-container="${selected}"]`).click({ button: 'right' });
          await menuItem('New subfolder…').click();
          await page.getByText('New subfolder in Archive', { exact: true }).waitFor();
          await fill('Via context menu', 'Create');
          const context = `${selected}/Via context menu`;
          await waitFor(() => exists(context));
          assert.equal(await exists(`${parent}/Via context menu`), false);
          paths.push(context);
          result.contextFolder = context;
          result.validationCancelAndDuplicate = true;
        }
        await selectContainer(selected);
        await plus.click();
      }
      // Root creation is available even while a nested folder is selected or Inbox is open.
      await newTopLevel.click();
      const topLevel = `Folder from ${selected ? selected.replaceAll('/', ' ') : 'Inbox'}`;
      await fill(topLevel, 'Create');
      await waitFor(() => exists(topLevel));
      if (selected) assert.equal(await exists(`${selected}/${topLevel}`), false);
      result.topLevel = topLevel;
      paths.push(topLevel);
      cases.push(result);
      await plugin(async (p, paths) => {
        for (const path of paths) await p.app.vault.delete(p.app.vault.getAbstractFileByPath(path), true);
      }, paths);
    }
    assert.deepEqual(await hashes(vault), before);
    return { cases, inventory: before };
  }

  await t.test('daily notes retain previous, next and Today independently of folder chips', async () => {
    const date = (offset) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const [previous, today, next] = [-1, 0, 1].map(date);
    await plugin(async (p, dates) => {
      for (const date of dates) await p.app.vault.create(`${date}.md`, 'Daily fixture');
    }, [previous, next]);
    const active = page.locator('.workspace-leaf.mod-active');
    const nav = active.locator('.daily-nav');
    const button = (label) => nav.getByRole('button', { name: label, exact: true });
    const open = (name) => waitFor(() => page.evaluate((n) => app.workspace.getActiveFile()?.basename === n, name));
    await page.click('.qp-nav .side-period[data-period="day"]');
    await open(today);
    assert.ok(await exists(`${today}.md`));
    await waitFor(async () => (await nav.locator('button').count()) === 2);
    assert.equal(await active.locator('.note-chip, .note-chips').count(), 0);
    assert.ok(await page.locator('.qp-nav .side-period[data-period="day"][aria-current="true"]').count());
    await waitFor(async () => await button('Previous daily note').isEnabled() && await button('Next daily note').isEnabled());
    await button('Previous daily note').click();
    await open(previous);
    await waitFor(() => button('Open today’s daily note').count());
    assert.equal(await button('Previous daily note').isEnabled(), false);
    assert.equal(await button('Next daily note').isEnabled(), true);
    await button('Next daily note').click();
    await open(today);
    await waitFor(async () => (await button('Open today’s daily note').count()) === 0 && await button('Next daily note').isEnabled());
    await button('Next daily note').click();
    await open(next);
    await waitFor(() => button('Open today’s daily note').count());
    assert.equal(await button('Next daily note').isEnabled(), false);
    await button('Open today’s daily note').click();
    await open(today);
    // Opening it again must not make a second note.
    await page.click('.qp-nav .side-period[data-period="day"]');
    await sleep(300);
    assert.ok(!(await exists(`${today} 1.md`)));

  });

  await t.test('daily navigation can be hidden and restored without leaving an empty host', async () => {
    const today = await plugin((p) => p.store.todayPath());
    await plugin((p, path) => p.actions.openNote(path), today);
    await waitFor(() => page.evaluate((path) => app.workspace.getActiveFile()?.path === path, today));
    const active = page.locator('.workspace-leaf.mod-active');
    try {
      await set({ dailyNav: false });
      await sleep(350);
      assert.equal(await active.locator('.daily-nav, .qp-daily-nav, .qp-where').count(), 0);
    } finally {
      await set({ dailyNav: true });
    }
    await waitFor(async () => (await active.locator('.daily-nav button').count()) === 2);
  });

  await t.test('a previously disabled chips setting does not suppress daily arrows', async () => {
    const today = await plugin((p) => p.store.todayPath());
    await plugin((p, path) => p.actions.openNote(path), today);
    await waitFor(() => page.evaluate((path) => app.workspace.getActiveFile()?.path === path, today));
    const active = page.locator('.workspace-leaf.mod-active');
    // A synced legacy setting explicitly hiding folder chips must not hide daily arrows.
    await plugin(async (p) => {
      await p.saveData({ ...p.settings, chips: false, dailyNav: true });
      await p.onExternalSettingsChange();
    });
    await sleep(350);
    assert.equal(await active.locator('.daily-nav button').count(), 2);
    assert.equal(await active.locator('.note-chip, .note-chips').count(), 0);
    assert.equal(JSON.parse(await read('.obsidian/plugins/quiet-panes/data.json')).chips, false);
    await plugin((p) => p.actions.openNote('Projects/Workbook/Design notes.md'));
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.path === 'Projects/Workbook/Design notes.md'));
    await waitFor(async () => (await active.locator('.daily-nav, .qp-daily-nav, .qp-where').count()) === 0);
  });

  await t.test('the formatting bar menus, link, table and image all write what they should', async () => {
    await plugin((p) => p.actions.createNote('', 'Bar test'));
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.basename === 'Bar test'));
    const bar = '.workspace-leaf.mod-active .format-bar';
    const doc = () => page.evaluate(() => app.workspace.activeEditor.editor.getValue());
    await page.click('.workspace-leaf.mod-active .cm-content');
    await page.keyboard.type('Title line');
    await page.click(`${bar} button[aria-label="Heading"]`);
    await menuItem('Heading 2').click();
    assert.equal(await doc(), '## Title line');
    await page.click(`${bar} button[aria-label="Heading"]`);
    await menuItem('Normal text').click();
    assert.equal(await doc(), 'Title line');
    await page.click(`${bar} button[aria-label="List"]`);
    await menuItem('Numbered list').click();
    assert.equal(await doc(), '1. Title line');
    await page.click(`${bar} button[aria-label="List"]`);
    await menuItem('Bulleted list').click();
    assert.equal(await doc(), '- Title line');
    await page.click(`${bar} button[aria-label="List"]`);
    await menuItem('Bulleted list').click();
    assert.equal(await doc(), 'Title line');

    await page.keyboard.press('End');
    await page.keyboard.type(' docs');
    await page.keyboard.press('Shift+Alt+ArrowLeft');
    await page.click(`${bar} button[aria-label="Link"]`);
    await fill('not a link');
    await waitFor(async () => (await page.locator('.modal .qp-dialog-error').textContent()).length > 0);
    await fill('https://example.com/docs', 'Add link');
    await waitFor(async () => (await doc()) === 'Title line [docs](https://example.com/docs)');

    await page.keyboard.press('End');
    await page.click(`${bar} button[aria-label="Table"]`);
    assert.match(await doc(), /\[docs\]\(https:\/\/example\.com\/docs\)\n\n\| Column 1 \| Column 2 \|\n\| --- \| --- \|\n\|  \|  \|/);

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles(`${bar} input[type="file"]`, { name: 'pixel.png', mimeType: 'image/png', buffer: png });
    await waitFor(() => exists('Attachments/pixel.png'));
    await waitFor(async () => /!\[\[.*pixel\.png\]\]|!\[.*\]\(.*pixel\.png\)/.test(await doc()));
    assert.deepEqual(await fs.readFile(path.join(vault, 'Attachments/pixel.png')), png);

    // Reading view on an ordinary note has neither formatting bar nor inserted navigation.
    await page.evaluate(async () => {
      const view = app.workspace.activeLeaf.view;
      await view.setState({ ...view.getState(), mode: 'preview' }, { history: false });
    });
    await waitFor(async () => (await page.locator(bar).count()) === 0);
    assert.equal(await page.locator('.workspace-leaf.mod-active .note-chip, .workspace-leaf.mod-active .daily-nav, .workspace-leaf.mod-active .qp-where, .workspace-leaf.mod-active .qp-daily-nav').count(), 0);
    await page.evaluate(async () => {
      const view = app.workspace.activeLeaf.view;
      await view.setState({ ...view.getState(), mode: 'source' }, { history: false });
    });
    await waitFor(() => page.locator(bar).count());
  });

  await t.test('search can create a note, and every command is registered and works', async () => {
    await selectContainer('Reference');
    await page.click('.qp-nav [data-key="list-search"]');
    await page.waitForSelector('.prompt-input');
    await page.keyboard.type('Zebra crossing rules');
    await page.getByRole('button', { name: 'Search all visible notes', exact: true }).click();
    await waitFor(() => page.locator('.qp-result-title:has-text("Create “Zebra crossing rules”")').count());
    await page.locator('.suggestion-item:has-text("Create “Zebra crossing rules”")').click();
    await waitFor(() => exists('Reference/Zebra crossing rules.md'));
    await waitFor(() => page.evaluate(() => app.workspace.getActiveFile()?.basename === 'Zebra crossing rules'));

    const ids = await page.evaluate(() => Object.keys(app.commands.commands).filter((c) => c.startsWith('quiet-panes:')).sort());
    assert.deepEqual(ids, ['daily-next', 'daily-previous', 'move-note', 'new-note', 'open-navigator', 'open-today', 'reveal-note', 'search', 'toggle-favourite', 'toggle-pin'].map((c) => `quiet-panes:${c}`));
    assert.deepEqual(await page.evaluate(() => Object.values(app.commands.commands).filter((c) => c.id.startsWith('quiet-panes:') && c.hotkeys?.length).map((c) => c.id)), []);
    const folderCommands = await page.evaluate(() => ['new-note', 'move-note', 'reveal-note'].map(id => app.commands.commands[`quiet-panes:${id}`].name));
    assert.deepEqual(folderCommands.map(name => name.replace(/^Quiet Panes: /, '')), ['New note in the current folder', 'Move this note to another folder', 'Show this note’s folder in the navigator']);
    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:toggle-pin'));
    await waitFor(async () => (await read('Reference/Zebra crossing rules.md')) === '---\npinned: true\n---\n');
    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:toggle-favourite'));
    await waitFor(async () => (await read('Reference/Zebra crossing rules.md')) === '---\npinned: true\nfavorite: true\n---\n');
    await waitFor(() => page.locator('.side-note:not(.is-pinned) .side-label:text-is("Zebra crossing rules")').count());
    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:toggle-pin'));
    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:toggle-favourite'));
    await waitFor(async () => (await read('Reference/Zebra crossing rules.md')) === '');
    await selectContainer('');
    await page.evaluate(() => app.commands.executeCommandById('quiet-panes:reveal-note'));
    await waitFor(() => plugin((p) => p.store.ui.container === 'Reference'));
  });

  await t.test('the settings page switches controls, and choices survive a restart of the plugin', async () => {
    await page.click('.qp-nav [data-key="settings"]');
    // Obsidian 1.8 shows settings in a dialog; newer versions open them in their own window.
    const NAME = '.setting-item-name:text-is("Use Quiet Panes colours")';
    const sp = await waitFor(async () => {
      for (const p of browser.contexts()[0].pages()) if (await p.locator(NAME).count().catch(() => 0)) return p;
      return null;
    });
    const item = (name) => sp.locator(`.setting-item:has(.setting-item-name:text-is("${name}"))`);
    assert.equal(await item('Pinned').count(), 1);
    assert.equal(await item('Folder labels').count(), 1);
    assert.equal(await item('Folder chips under the title').count(), 0);
    assert.equal(await item('Daily note arrows').count(), 1);
    assert.match(await item('Daily note arrows').textContent(), /Show inline title/);
    assert.match(await item('New button').textContent(), /Folders/);
    await item('Pinned').locator('.checkbox-container').click();
    await waitFor(async () => (await page.locator('.qp-nav .side-fold:has-text("Pinned")').count()) === 0);
    await item('Density').locator('select:not(.is-measuring)').selectOption('compact');
    await waitFor(() => page.locator('.qp-nav.is-compact').count());
    await item('Use Quiet Panes colours').locator('.checkbox-container').click();
    await waitFor(async () => (await item('Light palette').count()) === 0);
    assert.ok(!(await page.evaluate(() => document.body.classList.contains('qp-skin'))));
    await item('Use Quiet Panes colours').locator('.checkbox-container').click();
    await item('Light palette').locator('select:not(.is-measuring)').selectOption('sand');
    await waitFor(() => page.evaluate(() => document.body.classList.contains('qp-light-sand')));
    await item('Bold').locator('.checkbox-container').click();
    if (sp === page) await page.keyboard.press('Escape');
    else await page.evaluate(() => app.setting.close());
    await waitFor(async () => (await page.locator('.workspace-leaf.mod-active .format-bar button[aria-label="Bold"]').count()) === 0);
    await shot('settings-applied');

    const saved = JSON.parse(await read('.obsidian/plugins/quiet-panes/data.json'));
    assert.deepEqual([saved.showPinned, saved.density, saved.lightTheme, saved.formatButtons.bold], [false, 'compact', 'sand', false]);
    await page.evaluate((id) => app.plugins.disablePlugin(id).then(() => app.plugins.enablePlugin(id)), manifest.id);
    await page.waitForSelector('.qp-nav.is-compact .note-row');
    assert.equal(await page.locator('.qp-nav .side-fold:has-text("Pinned")').count(), 0);
    assert.ok(await page.evaluate(() => document.body.classList.contains('qp-light-sand')));
    await set({ showPinned: true, density: 'auto', lightTheme: 'paper', formatButtons: Object.fromEntries(['heading', 'task', 'list', 'bold', 'italic', 'highlight', 'link', 'table', 'image'].map((k) => [k, true])) });
    assert.ok(await page.locator('.qp-nav [data-key="vault"]').count());
  });

  await t.test('a normal note in its own window gets the palette and formatting bar without duplicate navigation', async () => {
    await page.evaluate(() => app.workspace.openPopoutLeaf().openFile(app.vault.getAbstractFileByPath('Projects/Workbook/Design notes.md')));
    const pop = await waitFor(async () => {
      for (const p of browser.contexts()[0].pages()) if (p !== page && (await p.locator('.qp-format').count().catch(() => 0))) return p;
      return null;
    });
    const seen = await pop.evaluate(() => ({ skin: document.body.classList.contains('qp-skin'), navigation: document.querySelectorAll('.note-chip, .daily-nav, .qp-where, .qp-daily-nav').length, bar: document.querySelectorAll('.qp-format').length }));
    assert.deepEqual(seen, { skin: true, navigation: 0, bar: 1 });
    await set({ skin: false });
    assert.equal(await pop.evaluate(() => document.body.classList.contains('qp-skin')), false);
    await set({ skin: true });
    await page.evaluate(() => app.workspace.floatingSplit?.children?.slice().forEach((w) => w.win?.close()));
    await sleep(500);
  });

  await t.test('disabling the plugin leaves nothing behind', async () => {
    await page.evaluate((id) => app.plugins.disablePlugin(id), manifest.id);
    await sleep(300);
    assert.equal(await page.locator('.qp-daily-nav, .qp-where, .qp-format, .view-action.qp-action, .qp-nav').count(), 0);
    assert.equal(await page.evaluate(() => [...document.body.classList].filter((c) => c.startsWith('qp-')).length), 0);
    await page.evaluate((id) => app.plugins.enablePlugin(id), manifest.id);
    await page.waitForSelector('.qp-nav .note-row');
    await sleep(2000);
    assert.equal(await page.locator('.qp-nav').count(), 1);
  });

  assert.deepEqual(errors, []);
});
