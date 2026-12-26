import test from 'node:test';
import assert from 'node:assert/strict';
import { SearchSession } from '../src/lib/search.js';

const note = (title, container = '', mtime = 0) => ({ title, container, mtime, path: (container ? container + '/' : '') + title + '.md' });
const fixture = [
  note('Root match'), note('Folder match', 'Work'), note('Child match', 'Work/Nested'),
  note('Prefix match', 'Workspace'), { ...note('Hidden match', 'Work/Hidden'), hidden: true },
];
const store = {
  visibleNotes: () => fixture.filter(n => !n.hidden),
  notesIn: (scope) => fixture.filter(n => !n.hidden && (n.container === scope || scope && n.container.startsWith(scope + '/'))),
  containerExists: (scope) => ['', 'Work', 'Work/Nested', 'Workspace'].includes(scope),
};
const names = (result) => result.items.filter(i => i.kind !== 'create').map(i => i.note.title).sort();

test('search follows exact folder scope including descendants, Inbox root-only, and global remains visible only', async () => {
  const session = new SearchSession(store, async () => 'body key', 'Work');
  assert.deepEqual(names(await session.suggest('Work', 'match')), ['Child match', 'Folder match']);
  assert.deepEqual(names(await session.suggest('', 'body key')), ['Root match']);
  assert.deepEqual(names(await session.suggest(null, 'match')), ['Child match', 'Folder match', 'Prefix match', 'Root match']);
  assert.deepEqual(names(await session.suggest('Work/Nested', '')), ['Child match']);
});

test('body search requires all query terms, regardless of order or case', async () => {
  const entries = [
    [note('Entry one', 'Work'), 'Alpha comes before beta'],
    [note('Entry two', 'Work'), 'BETA arrives before ALPHA'],
    [note('Entry three', 'Work'), 'Only alpha here'],
    [note('Entry four', 'Work'), 'Only beta here'],
    [note('Entry five', 'Work'), 'Neither term here'],
  ];
  const bodies = new Map(entries.map(([n, body]) => [n.path, body]));
  const session = new SearchSession(
    { notesIn: () => entries.map(([n]) => n), containerExists: () => true },
    async n => bodies.get(n.path),
    'Work',
  );
  const result = await session.suggest('Work', 'alpha beta');
  assert.deepEqual(
    result.items.filter(item => item.kind === 'text').map(item => item.note.path).sort(),
    ['Work/Entry one.md', 'Work/Entry two.md'],
  );
});

test('text cap is explicit; title matching considers files outside newest 4000', async () => {
  const old = note('ancient needle', '', -1);
  const notes = [old, ...Array.from({ length: 4001 }, (_, i) => note('file ' + i, '', i))];
  let reads = 0;
  const session = new SearchSession({ visibleNotes: () => notes, containerExists: () => true }, async () => { reads++; return 'unrelated'; }, '');
  const result = await session.suggest(null, 'ancient needle');
  assert.equal(result.items[0].note, old);
  assert.equal(reads, 4000);
  assert.match(result.status, /4,000/);
  assert.match(result.status, /Titles.*all/i);
});

test('truncated body results and read failures are disclosed; old requests cannot supersede new scope', async () => {
  const many = Array.from({ length: 25 }, (_, i) => note('File ' + i, 'Work', i));
  const readStore = { visibleNotes: () => many, containerExists: () => true };
  const session = new SearchSession(readStore, async n => { if (n === many.at(-1)) throw Error('read'); return 'needle'; }, 'Work');
  const result = await session.suggest(null, 'needle');
  assert.equal(result.items.filter(i => i.kind === 'text').length, 20);
  assert.match(result.status, /20.*more may exist/i);
  assert.match(result.status, /1 note.*not be read/i);

  let unblock;
  const deferred = new Promise(resolve => { unblock = resolve; });
  const slow = new SearchSession(store, n => n.container === 'Work' ? deferred : Promise.resolve('body'), 'Work');
  const old = slow.suggest('Work', 'needle');
  slow.invalidate();
  const latest = slow.suggest('', 'Root match');
  const fresh = await latest;
  unblock('needle');
  assert.equal(await old, fresh, 'stale promise must settle to latest result, not clear it');
  assert.deepEqual(names(fresh), ['Root match']);
});

test('creation uses captured visible folder; cancellation stops reads and deleted folders cannot create', async () => {
  let exists = true;
  let reads = 0, unblock;
  const deferred = new Promise(resolve => { unblock = resolve; });
  const session = new SearchSession({ ...store, containerExists: () => exists }, async () => { reads++; return deferred; }, 'Work');
  const pending = session.suggest('Work', 'new name');
  session.cancel();
  unblock('body');
  assert.deepEqual((await pending).items, []);
  assert.equal(reads, 1);

  const other = new SearchSession({ ...store, containerExists: () => exists }, async () => '', 'Work');
  const created = await other.suggest(null, 'new name');
  assert.equal(created.items.at(-1).container, 'Work');
  exists = false;
  assert.ok(!(await other.suggest(null, 'unused')).items.some(i => i.kind === 'create'));
});
