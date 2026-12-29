import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);

test('overlapping owner tests write only into their own temporary directories', async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'owner-isolation-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const inherited = path.join(tmp, 'inherited');
  await fs.mkdir(inherited);
  const edit = path.join(inherited, 'owner.yaml');
  await fs.writeFile(edit, 'draft: unsaved owner edit\n');
  const env = {
    ...process.env,
    TMPDIR: tmp,
    TEMP: tmp,
    TMP: tmp,
    CONTENT_PATH: inherited,
    STEMPARI_OFFLINE: '1',
    // Apply the same write limit to every child script. Any source, legacy
    // content or shared backup write fails before it can touch the checkout.
    NODE_OPTIONS: `--experimental-permission --allow-child-process --allow-fs-read=* --allow-fs-write="${tmp}"`
  };
  const runOwnerTest = () => run(process.execPath, ['scripts/test-owner-updates.mjs'], { env });
  const results = await Promise.allSettled([runOwnerTest(), runOwnerTest()]);
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
    assert.match(result.value.stdout, /Owner update flow test completed successfully/);
  }
  assert.deepEqual(await fs.readdir(tmp), ['inherited']);
  assert.deepEqual(await fs.readdir(inherited), ['owner.yaml']);
  assert.equal(await fs.readFile(edit, 'utf8'), 'draft: unsaved owner edit\n');
});
