import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

test('finding 27: generated styles, optimized images and each local image candidate must exist', async (t) => {
  // The vendor check also supports a fixture one level below node_modules.
  const cwd = await fs.mkdtemp(path.resolve('.asset-fixture-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const file = (name, body = '') => fs.writeFile(path.join(cwd, 'dist', name), body);
  const check = () => promisify(execFile)(process.execPath, [path.resolve('scripts/validate-assets.mjs')], { cwd });
  await fs.cp('public/vendor', path.join(cwd, 'public/vendor'), { recursive: true });
  await fs.cp('scripts/sync-vendor-assets.mjs', path.join(cwd, 'scripts/sync-vendor-assets.mjs'));
  for (const dir of ['images', '_astro']) await fs.mkdir(path.join(cwd, 'dist', dir), { recursive: true });
  await file('images/base.jpg');
  await file('index.html', `
    <link rel="stylesheet" href="/_astro/site.7.css?v=1">
    <img src='/_astro/logo.1.webp' alt="">
    <img src="/images/base.jpg" srcset="/images/base.jpg 1x, /images/large.jpg 2x">
    <source srcset='https://example.invalid/ignore.jpg 300w, /_astro/card.webp 480w'>
    <link rel="preload" imagesrcset="/images/preload.jpg 1x, //example.invalid/external.jpg 2x">
  `);
  const missing = ['_astro/site.7.css', '_astro/logo.1.webp', 'images/large.jpg', '_astro/card.webp', 'images/preload.jpg'];
  await assert.rejects(check(), (error) => {
    for (const asset of missing) assert.ok(error.stderr.includes('/' + asset), asset);
    return true;
  });
  for (const asset of missing) await file(asset);
  assert.match((await check()).stdout, /6 referenced assets resolved/);
});
