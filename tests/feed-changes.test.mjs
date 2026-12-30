import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { listing, scriptFixture } from './script-fixture.mjs';

for (const provider of ['willhaben', 'google']) {
  test(`finding 33: unchanged ${provider} feed preserves the saved files and a real change updates them`, async (t) => {
    const { cwd, run, seed, read } = await scriptFixture(t);
    const offer = listing(1234567890);
    const shop = (await read()).willhaben.url;
    await seed((content) => { content.willhaben.offers = [offer]; });
    await fs.writeFile(path.join(cwd, 'offline.mjs'), `
      const offer = ${JSON.stringify(offer)};
      const title = process.env.TEST_TITLE;
      globalThis.fetch = async (url) => {
        if (new URL(url).hostname === 'maps.googleapis.com') {
          return Response.json({ status: 'OK', result: { reviews: [{ author_name: 'Test', text: title, rating: 4 }] } });
        }
        const data = String(url) === offer.url
          ? { '@type': 'Product', name: title, image: offer.image, offers: { price: 99 } }
          : { '@type': 'ItemList', itemListElement: [offer] };
        return new Response('<script type="application/ld+json">' + JSON.stringify(data) + '</script>');
      };
    `);
    const sync = (TEST_TITLE) => run(provider === 'google' ? 'save-google-reviews-backup.mjs' : 'sync-willhaben-offers.mjs', {
      NODE_OPTIONS: '--import=./offline.mjs', GOOGLE_PLACES_API_KEY: 'offline', GOOGLE_PLACE_ID: 'fixture',
      WILLHABEN_SHOP_URL: shop, TEST_TITLE
    });
    await sync('Erste Fassung');
    await seed((content) => { content.willhaben.verifiedOn = '17. April 2020'; });
    const file = path.join(cwd, 'src/data/content', provider === 'google' ? 'reviews.yaml' : 'sales.yaml');
    await fs.appendFile(file, '\n# Local owner note\n');
    const original = await fs.readFile(file, 'utf8');
    await sync('Erste Fassung');
    assert.ok((await fs.readFile(file, 'utf8')) === original, 'unchanged records should not rewrite the saved file');
    await sync('Neue Fassung');
    const { willhaben, reviews } = await read();
    if (provider === 'google') assert.equal(reviews.items[0].text, 'Neue Fassung');
    else {
      assert.equal(willhaben.offers[0].title, 'Neue Fassung');
      assert.notEqual(willhaben.verifiedOn, '17. April 2020');
    }
  });
}
