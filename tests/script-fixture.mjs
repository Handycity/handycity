import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readContent, serializeContent } from '../scripts/lib/content-admin.mjs';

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
  const seed = async (edit) => {
    const content = await read();
    edit(content);
    for (const { fileName, body } of serializeContent(content)) {
      await fs.writeFile(path.join(source, fileName), body);
    }
  };
  return { cwd, run, read, seed };
}

export function listing(code) {
  return {
    title: 'Testangebot', price: '€ 99',
    url: `https://www.willhaben.at/iad/kaufen-und-verkaufen/d/test-${code}/`,
    image: `https://cache.willhaben.at/mmo/0/${code}.jpg`,
    imageAlt: 'Testangebot', listedAt: '01.01.2026', storage: '128 GB',
    unlocked: 'Ja', condition: 'Neu', delivery: 'Selbstabholung'
  };
}
