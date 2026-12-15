// A normal npm test may skip Obsidian. This check needs a fresh receipt from inside
// the creation scenario, even if node:test exited successfully with no tests run.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, '.dev');
await fs.mkdir(output, { recursive: true });
const dir = await fs.mkdtemp(path.join(output, 'creation-'));
const result = spawnSync(process.execPath, ['test/e2e.test.js'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, QUIET_PANES_CREATION_DIR: dir },
});
if (result.error) throw result.error;
if (result.status !== 0) {
  process.exitCode = 1;
} else {
  const receipt = path.join(dir, 'creation.json');
  const proof = JSON.parse(await fs.readFile(receipt, 'utf8').catch(() => 'null'));
  const screenshot = await fs.stat(path.join(dir, 'notebooks-create-menu.png')).catch(() => null);
  if (proof?.cases?.length !== 4 || !screenshot?.size) {
    console.error('No complete creation proof: did the Notebooks + scenario run?');
    process.exitCode = 1;
  } else {
    console.log('Creation proof:', receipt);
  }
}
if (process.exitCode) await fs.rmdir(dir).catch(() => {}); // Keep any partial screenshots for diagnosis.
