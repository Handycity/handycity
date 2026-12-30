import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readContent } from '../scripts/lib/content-admin.mjs';

export async function scriptFixture(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'handycity-scripts-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const source = path.join(cwd, 'src/data/content');
  await fs.cp('src/data/content', source, { recursive: true, dereference: true });
  const run = (script, env = {}, args = []) => promisify(execFile)(process.execPath, [
    path.resolve('scripts', script), ...args
  ], {
    cwd,
    env: { ...env, CONTENT_PATH: source, STEMPARI_OFFLINE: '1' }
  });
  const read = async () => (await readContent(source)).content;
  return { cwd, run, read };
}
