import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { parse } from 'acorn';
import { build } from 'esbuild';
import { analyze } from 'eslint-scope';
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

for (const [condition, options, expected] of [
  ['missing host', '', /Obsidian is required/],
  ['no matching tests', '--test-name-pattern=never-match-this-test', /No complete creation proof/],
]) {
  test(`required creation proof fails with ${condition}`, () => {
    const result = spawnSync(process.execPath, ['scripts/verify-creation.js'], {
      cwd: root,
      env: { ...process.env, NODE_OPTIONS: options, OBSIDIAN_BIN: path.join(root, 'missing-obsidian') },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout + result.stderr, expected);
  });
}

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

function* syntaxNodes(tree) {
  const pending = [tree];
  while (pending.length) {
    const node = pending.pop();
    yield node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter((child) => child?.type));
      else if (value?.type) pending.push(value);
    }
  }
}

function assertNoNetwork(code) {
  for (const node of syntaxNodes(parse(code, { ecmaVersion: 'latest', locations: true }))) {
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const name = calleeName(node.callee);
      assert.ok(!networkCalls.has(name), `Unexpected network call to ${name} at line ${node.loc.start.line}`);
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

const domHelper = path.join(root, 'src', 'lib', 'dom.js');

const parseSource = (code) =>
  parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, ranges: true });

function assertNoInlineDOMStyle(tree, file) {
  const { scopes } = analyze(tree, { ecmaVersion: 2024, sourceType: 'module' });
  const bindings = new Map(scopes.flatMap((scope) =>
    scope.references.map((ref) => [ref.identifier, ref.resolved?.defs[0]])));
  const localHelper = file === domHelper && tree.body.find((node) =>
    node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'FunctionDeclaration' &&
    node.declaration.id.name === 'h')?.declaration;

  const isImport = (def, specifier) => {
    const from = def?.parent?.source?.value;
    return def?.type === 'ImportBinding' && def.node.type === specifier &&
      /^\.\.?\//.test(from) && path.resolve(path.dirname(file), from) === domHelper;
  };
  const isDomHelper = (callee) => {
    if (callee.type === 'Identifier') {
      const def = bindings.get(callee);
      return (localHelper && def?.node === localHelper) ||
        (isImport(def, 'ImportSpecifier') && (def.node.imported.name ?? def.node.imported.value) === 'h');
    }
    return callee.type === 'MemberExpression' && calleeName(callee) === 'h' &&
      isImport(bindings.get(callee.object), 'ImportNamespaceSpecifier');
  };

  for (const node of syntaxNodes(tree)) {
    if (node.type !== 'CallExpression' || !isDomHelper(node.callee)) continue;
    const props = node.arguments[1];
    if (props?.type !== 'ObjectExpression') continue;
    for (const prop of props.properties) {
      if (prop.type !== 'Property') continue;
      const key = prop.key.type === 'Literal' ? prop.key.value : !prop.computed && prop.key.name;
      assert.notEqual(key, 'style', `${path.relative(root, file)}:${prop.loc.start.line}: use a CSS class instead of an inline style`);
    }
  }
}

test('rejects style on literal props passed to the Quiet Panes DOM helper', () => {
  const file = path.join(root, 'src', 'dialogs.js');
  for (const code of [
    `import { h } from './lib/dom.js'; h('div', { style: 'color: red' });`,
    `import { h as element } from './lib/dom.js'; element('div', { ['style']: 'color: red' });`,
    `import * as dom from './lib/dom.js'; dom.h?.('div', { "style": 'color: red' });`,
  ]) {
    assert.throws(() => assertNoInlineDOMStyle(parseSource(code), file), /inline style/i);
  }
});

test('only checks style props on the real helper, not unrelated h names or data', () => {
  const file = path.join(root, 'src', 'dialogs.js');
  assert.throws(() => assertNoInlineDOMStyle(
    parseSource(`export function h() {} h('div', { style: 'color: red' });`), domHelper,
  ), /inline style/i);
  assert.doesNotThrow(() => assertNoInlineDOMStyle(parseSource(`
    import { h as element } from './lib/dom.js';
    import { h } from './other.js';
    h('data', { style: 'other' });
    function item(element) { element('data', { style: 'shadowed' }); }
    element('div', { class: 'qp-test', dataset: { style: 'data' } });
    const descriptor = { style: 'other' };
  `), file));
});

const rawDOMMethods = new Set(['createElement', 'createElementNS']);

function assertNoRawDOMCreation(tree, file) {
  if (file === domHelper) return;
  for (const node of syntaxNodes(tree)) {
    if (node.type !== 'CallExpression') continue;
    // Parenthesized syntax is normalized by the parser; use the final callee
    // of a comma expression if a method was detached before being called.
    let callee = node.callee;
    while (callee.type === 'SequenceExpression' || callee.type === 'ChainExpression') {
      callee = callee.type === 'SequenceExpression' ? callee.expressions.at(-1) : callee.expression;
    }
    if (callee.type !== 'MemberExpression' || !rawDOMMethods.has(calleeName(callee))) continue;
    assert.fail(`${path.relative(root, file)}:${node.loc.start.line}: use h() from lib/dom.js`);
  }
}

test('raw DOM creation rejects actual calls, not examples in comments or strings', () => {
  const file = path.join(root, 'src', 'dialogs.js');
  assert.doesNotThrow(() => assertNoRawDOMCreation(parseSource(`
    // Prefer h() over document.createElement('div').
    const help = "Don't use document.createElement('div') here";
  `), file));
  for (const code of [
    `document.createElement('div');`,
    `document.createElementNS('ns', 'path');`,
    `document['createElement']('div');`,
    `document?.createElement?.('div');`,
    `(0, document.createElement)('div');`,
  ]) {
    assert.throws(() => assertNoRawDOMCreation(parseSource(code), file), /use h\(\)/);
  }
  assert.doesNotThrow(() => assertNoRawDOMCreation(parseSource(`document.createElement('div');`), domHelper));
});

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
    const file = path.join(root, 'src', f);
    const src = await fs.readFile(file, 'utf8');
    const tree = parseSource(src);
    assertNoInlineDOMStyle(tree, file);
    assertNoRawDOMCreation(tree, file);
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
