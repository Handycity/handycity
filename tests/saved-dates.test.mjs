import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildFixture } from './build-fixture.mjs';
import { listing, scriptFixture } from './script-fixture.mjs';

test('finding 26: review refresh uses the Vienna calendar date and omits unavailable dates', async (t) => {
  const { cwd, run, read } = await scriptFixture(t);
  await fs.writeFile(path.join(cwd, 'offline.mjs'), `
    globalThis.fetch = async () => Response.json({
      status: 'OK', result: {
        reviews: [Date.parse('2025-01-14T23:15Z') / 1000, undefined, 0].map((time, index) => ({
          author_name: 'Test', text: 'Test ' + index, rating: 4, relative_time_description: 'vor einem Monat', time
        }))
      }
    });
  `);
  await run('save-google-reviews-backup.mjs', {
    NODE_OPTIONS: '--import=./offline.mjs', GOOGLE_PLACES_API_KEY: 'offline', GOOGLE_PLACE_ID: 'fixture'
  });
  assert.deepEqual((await read()).reviews.items.map((item) => item.date), ['15.01.2025', undefined, undefined]);
});

for (const verifiedOn of ['', 'gestern']) {
  test(`finding 26: rendered snapshots omit relative ages and unknown check "${verifiedOn}"`, async (t) => {
    const html = await buildFixture(t, ({ reviews, willhaben }) => {
      reviews.items = ['vor einem Monat', '3 weeks ago', '14.02.2025'].map((date) =>
        ({ name: 'Test', text: 'Test', rating: 4, date }));
      willhaben.verifiedOn = verifiedOn;
      willhaben.offers = [{ ...listing(1234567890), listedAt: 'gestern' }];
    });
    assert.ok(html.includes('14.02.2025'));
    assert.ok(!/vor einem Monat|3 weeks ago|Anzeige vom gestern|Angebotsstand vom|Zuletzt geprüft am|Live-Sync|regelmaessig synchronisiert/i.test(html));
  });
}
