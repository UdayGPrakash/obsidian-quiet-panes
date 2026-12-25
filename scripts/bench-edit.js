// Synthetic host: report the actual debounce + Store refresh + sidebar/list queries.
// No DOM or host startup. Run npm run bench:edit -- 20000 to change the vault size.
import { fixture } from '../test/store-fixture.js';

const size = Number(process.argv[2] ?? 5000);
const { store, files, events, counts } = fixture(size);
const file = [...files.values()][1];
const samples = [];
let started;
globalThis.window = { clearTimeout, setTimeout: (fn, ms) => setTimeout(() => {
  started = performance.now();
  fn();
}, ms) };
for (let i = 0; i < 35; i++) {
  counts.reads = counts.scans = 0;
  file.stat.mtime = size + i;
  file.frontmatter.pinned = i % 2 === 0;
  const start = performance.now();
  await new Promise((resolve) => {
    const off = store.subscribe(() => {
      const updated = performance.now();
      store.notesIn('Areas');
      store.pinnedNotes();
      store.favouriteNotes();
      const end = performance.now();
      if (i >= 5) samples.push({ reads: counts.reads, scans: counts.scans, refreshMs: updated - started,
        queriesMs: end - updated, includingDebounceMs: end - start });
      off();
      resolve();
    });
    events.modify(file);
    events.changed(file);
    events.resolved();
  });
}
store.stop();
console.log(size, 'notes;', samples.length, 'edits after 5 warmups; no DOM');
for (const key of Object.keys(samples[0])) {
  const values = samples.map((s) => s[key]).sort((a, b) => a - b);
  const p = (q) => values[Math.ceil(q * values.length) - 1].toFixed(3);
  console.log(key, 'p50', p(0.5), 'p95', p(0.95));
}
