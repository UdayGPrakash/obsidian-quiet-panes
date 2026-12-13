// Build the plugin into dist/: main.js, manifest.json and styles.css, the three files
// Obsidian (and its updater) expect in a release.
//
//   node scripts/build.js            build only
//   node scripts/build.js --dev      build, then install into the test vault in .dev/vault
//   node scripts/build.js --dev --reset   the same, with the test vault generated afresh
//
// --dev only ever writes inside this repository's .dev/ folder. A real vault is never
// touched; to use the plugin in one, copy the three files yourself (see the README).
import { build, transform } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { THEMES, THEME_IDS } from '../src/lib/themes.js';
import { makeFixture } from './make-vault.js';

const root = path.resolve(import.meta.dirname, '..');
export const out = path.join(root, 'dist');
export const TEST_VAULT = path.join(root, '.dev', 'vault');

// Modules Obsidian provides at run time. Bundling a second copy of CodeMirror would break
// editor extensions, so these must stay external.
const external = ['obsidian', 'electron', '@codemirror/autocomplete', '@codemirror/collab', '@codemirror/commands', '@codemirror/language', '@codemirror/lint', '@codemirror/search', '@codemirror/state', '@codemirror/view', '@lezer/common', '@lezer/highlight', '@lezer/lr'];

function paletteCss() {
  let css = '/* Generated from src/lib/themes.js */\n';
  for (const id of THEME_IDS) {
    const t = THEMES[id];
    const vars = Object.entries(t).filter(([k]) => k !== 'label' && k !== 'scheme').map(([k, v]) => `  --qp-${k}: ${v};`).join('\n');
    css += `body.qp-skin.theme-${t.scheme}.qp-${t.scheme}-${id} {\n${vars}\n}\n`;
  }
  return css;
}

export async function buildPlugin() {
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'));

  const { metafile } = await build({
    metafile: true,
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true,
    format: 'cjs',
    platform: 'browser',
    target: 'es2021',
    external,
    outfile: path.join(out, 'main.js'),
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
    banner: { js: `/* Quiet Panes for Obsidian ${manifest.version}. Built from the sources in src/. */` },
  });

  // Only host APIs may be external, and no package code may be bundled.
  for (const input of Object.keys(metafile.inputs)) {
    const rel = path.relative(path.join(root, 'src'), path.resolve(input));
    if (rel.split(path.sep).some((part) => part === '..' || part === 'node_modules') || path.isAbsolute(rel)) {
      throw new Error(`Unexpected plugin source: ${input}`);
    }
  }
  for (const output of Object.values(metafile.outputs)) {
    for (const dep of output.imports) {
      if (dep.external && !external.includes(dep.path)) throw new Error(`Unexpected host module: ${dep.path}`);
    }
  }

  // The pane styles are written flat and nested under .quiet-panes here, so none of them
  // can reach Obsidian's own interface.
  let panes = '';
  for (const f of ['base.css', 'sidebar.css', 'list.css', 'note.css']) panes += `/* ${f} */\n${await fs.readFile(path.join(root, 'styles', f), 'utf8')}\n`;
  const own = await fs.readFile(path.join(root, 'styles/plugin.css'), 'utf8');
  const nested = `${paletteCss()}\n.quiet-panes {\n${panes}\n}\n${own}`;
  const { code } = await transform(nested, { loader: 'css', target: ['chrome108', 'safari15'], legalComments: 'none' });
  await fs.writeFile(path.join(out, 'styles.css'), code);

  await fs.copyFile(path.join(root, 'manifest.json'), path.join(out, 'manifest.json'));
  return { out, manifest };
}

async function installInTestVault(manifest) {
  await fs.mkdir(path.dirname(TEST_VAULT), { recursive: true });
  const fresh = !(await fs.stat(path.join(TEST_VAULT, '.obsidian')).catch(() => null));
  if (fresh || process.argv.includes('--reset')) await makeFixture(TEST_VAULT);
  const dir = path.join(TEST_VAULT, '.obsidian', 'plugins', manifest.id);
  await fs.mkdir(dir, { recursive: true });
  for (const f of ['main.js', 'manifest.json', 'styles.css']) await fs.copyFile(path.join(out, f), path.join(dir, f));
  const listFile = path.join(TEST_VAULT, '.obsidian', 'community-plugins.json');
  const list = JSON.parse(await fs.readFile(listFile, 'utf8').catch(() => '[]'));
  if (!list.includes(manifest.id)) await fs.writeFile(listFile, JSON.stringify([...list, manifest.id]));
  console.log(`Installed ${manifest.id} ${manifest.version} into ${path.relative(root, TEST_VAULT)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { manifest } = await buildPlugin();
  console.log(`Built ${path.relative(root, out)} (${manifest.version})`);
  if (process.argv.includes('--dev')) await installInTestVault(manifest);
}
