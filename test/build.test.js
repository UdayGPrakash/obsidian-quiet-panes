import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'acorn';
import { build } from 'esbuild';
import { buildPlugin } from '../scripts/build.js';

const root = path.resolve(import.meta.dirname, '..');
const json = async (f) => JSON.parse(await fs.readFile(path.join(root, f), 'utf8'));

test('the release is three files that Obsidian can install and update', async () => {
  await buildPlugin();
  assert.deepEqual((await fs.readdir(path.join(root, 'dist'))).sort(), ['main.js', 'manifest.json', 'styles.css']);
  const manifest = await json('manifest.json');
  const versions = await json('versions.json');
  const pkg = await json('package.json');
  assert.deepEqual(await json('dist/manifest.json'), manifest);
  assert.equal(manifest.version, pkg.version);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(versions[manifest.version], manifest.minAppVersion);
  assert.ok(!/obsidian/i.test(manifest.id) && !/plugin$/i.test(manifest.id));
  assert.ok(manifest.description.length <= 250 && manifest.description.endsWith('.'));
});

test('runtime packages are supplied by Obsidian, not npm', async () => {
  const pkg = await json('package.json');
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundledDependencies', 'bundleDependencies']) {
    assert.deepEqual(Object.keys(pkg[field] ?? {}), [], field);
  }
});

const networkCalls = new Set([
  'requestUrl', 'request', 'WebSocket', 'EventSource', 'sendBeacon', 'WebTransport', 'fetch', 'XMLHttpRequest',
]);

function calleeName(node) {
  switch (node.type) {
    case 'Identifier':
      return node.name;
    case 'MemberExpression':
      if (!node.computed) return node.property.name;
      return node.property.type === 'Literal' ? node.property.value : undefined;
    case 'SequenceExpression':
      // esbuild detaches host methods, e.g. (0, import_obsidian.requestUrl)(...).
      return calleeName(node.expressions.at(-1));
    case 'ChainExpression':
      return calleeName(node.expression);
    default:
      return undefined;
  }
}

function assertNoNetwork(code) {
  const pending = [parse(code, { ecmaVersion: 'latest', locations: true })];
  while (pending.length) {
    const node = pending.pop();
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const name = calleeName(node.callee);
      assert.ok(!networkCalls.has(name), `Unexpected network call to ${name} at line ${node.loc.start.line}`);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter((child) => child?.type));
      else if (value?.type) pending.push(value);
    }
  }
}

test('matches network syntax without interpreting comments or string contents', () => {
  assert.doesNotThrow(() => assertNoNetwork(`
    // requestUrl('not called');
    const text = "fetch('not called'); new XMLHttpRequest()";
    const template = \`request('still text')\`;
  `));
  for (const code of [
    'globalThis["fetch"]("https://example.invalid")',
    'navigator?.sendBeacon?.("https://example.invalid")',
    'new WebSocket("wss://example.invalid")',
    'new XMLHttpRequest()',
    '\`\${request("https://example.invalid")}\`',
  ]) {
    assert.throws(() => assertNoNetwork(code), /network call/i);
  }
});

for (const api of ['request', 'requestUrl']) {
  test(`rejects an esbuild-transformed Obsidian ${api} call`, async () => {
    const { outputFiles } = await build({
      stdin: { contents: `import { ${api} as hostRequest } from "obsidian"; hostRequest("https://example.invalid");` },
      bundle: true, external: ['obsidian'], platform: 'browser', format: 'cjs', write: false,
    });
    const code = outputFiles[0].text;
    assert.ok(code.includes(`(0, import_obsidian.${api})(`), code);
    assert.throws(() => assertNoNetwork(code), /network call/i);
  });
}

test('the bundle follows Obsidian’s plugin rules', async () => {
  const main = await fs.readFile(path.join(root, 'dist/main.js'), 'utf8');
  assert.match(main, /require\(["']obsidian["']\)/);
  // CodeMirror must be Obsidian's own copy, never a second one inside the bundle.
  assert.match(main, /require\(["']@codemirror\/state["']\)/);
  assert.ok(main.length < 400_000, `main.js is ${main.length} bytes`);
  for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'eval(', 'new Function', 'detachLeavesOfType', '.style.']) {
    assert.ok(!main.includes(banned), `main.js contains ${banned}`);
  }
  assertNoNetwork(main);
  assert.doesNotMatch(main, /\.style\s*(?:=|\[)|\.setAttribute\(\s*['"]style['"]/);
  for (const f of await fs.readdir(path.join(root, 'src'), { recursive: true })) {
    if (!f.endsWith('.js')) continue;
    const src = await fs.readFile(path.join(root, 'src', f), 'utf8');
    if (path.normalize(f) !== path.join('lib', 'dom.js')) {
      assert.doesNotMatch(src, /\.createElement(?:NS)?\s*\(/, `${f}: use h() from lib/dom.js`);
    }
    assert.ok(!/hotkeys\s*:/.test(src), `${f} sets a default hotkey`);
  }
});

test('the stylesheet only styles Quiet Panes’s own parts', async () => {
  const css = await fs.readFile(path.join(root, 'dist/styles.css'), 'utf8');
  assert.ok(!/@import|url\(\s*["']?https?:/.test(css));
  // Nothing insists: reduced motion shortens the two duration variables instead.
  assert.ok(!css.includes('!important'));
  assert.match(css, /prefers-reduced-motion: reduce[^}]*\{[^}]*--qp-dur: 0?\.01ms/);
  assert.ok(!/transition:[^;}]*\d+ms/.test(css.replace(/var\(--qp-dur(-fast)?, \d+ms\)/g, '')), 'a transition has a fixed duration');
  assert.ok(!css.includes('.cm-'));
  const stray = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim())
    .filter((sel) => sel && !sel.startsWith('@') && !/^(from|to|\d+%)/.test(sel))
    .flatMap((sel) => sel.split(/,(?![^(]*\))/)).map((s) => s.trim())
    .filter((s) => s && !/\.quiet-panes|\.qp-|body\.qp-skin/.test(s));
  assert.deepEqual(stray, []);
});
