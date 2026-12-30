import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readContent, serializeContent } from '../scripts/lib/content-admin.mjs';

export async function buildFixture(t, edit, preload) {
  const out = await buildFixtureDir(t, edit, preload);
  return fs.readFile(path.join(out, 'index.html'), 'utf8');
}

export async function buildFixtureDir(t, edit, preload) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'handycity-site-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  // Start from the release's selected source. Only serialize into our own directory.
  // The content store caches reads. Keep fixture edits out of later tests.
  const content = structuredClone((await readContent()).content);
  edit(content);
  const source = path.join(tmp, 'content');
  await fs.mkdir(source);
  for (const { fileName, body } of serializeContent(content)) {
    await fs.writeFile(path.join(source, fileName), body);
  }
  const out = path.join(tmp, 'dist');
  const options = preload ? ['--import', preload] : [];
  await promisify(execFile)(process.execPath, [...options, 'node_modules/astro/bin/astro.mjs', 'build', '--outDir', out], {
    env: { ...process.env, CONTENT_PATH: source, ASTRO_TELEMETRY_DISABLED: '1', GOOGLE_PLACES_API_KEY: '', GOOGLE_PLACE_ID: '' }
  });
  return out;
}
