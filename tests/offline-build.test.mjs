import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildFixture } from './build-fixture.mjs';
import { scriptFixture } from './script-fixture.mjs';

test('finding 28: provider error details cannot echo a credential into logs', async (t) => {
  const { cwd, run } = await scriptFixture(t);
  await fs.writeFile(path.join(cwd, 'offline.mjs'), `
    globalThis.fetch = async (url) => Response.json({
      status: 'REQUEST_DENIED', error_message: 'Rejected request ' + url
    });
  `);
  await assert.rejects(run('save-google-reviews-backup.mjs', {
    NODE_OPTIONS: '--import=./offline.mjs', GOOGLE_PLACES_API_KEY: 'offline-only-marker'
  }), (error) => !error.stderr.includes('offline-only-marker') && /failed/i.test(error.stderr));
});

test('finding 28: a build uses saved reviews without contacting the provider even with credentials present', async (t) => {
  const { cwd } = await scriptFixture(t);
  const preload = path.join(cwd, 'offline.mjs');
  const marker = path.join(cwd, 'unexpected-request');
  await fs.writeFile(preload, `
    import { writeFileSync } from 'node:fs';
    process.env.GOOGLE_PLACES_API_KEY = 'offline-test-only';
    process.env.GOOGLE_PLACE_ID = 'offline-test-id';
    globalThis.fetch = async () => {
      writeFileSync(${JSON.stringify(marker)}, 'request attempted');
      throw new Error('Offline test');
    };
  `);
  const html = await buildFixture(t, ({ reviews }) => {
    reviews.items = [{ name: 'Test', text: 'Gespeicherte Testbewertung', rating: 4 }];
  }, preload);
  assert.ok(html.includes('Gespeicherte Testbewertung'));
  assert.ok(!html.includes('offline-test-only'));
  await assert.rejects(fs.access(marker), { code: 'ENOENT' });
});
