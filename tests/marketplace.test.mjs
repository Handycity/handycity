import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { collectContentErrors } from '../src/lib/content-schema.mjs';
import { loadContent } from '../src/lib/content-store.mjs';
import { listing, scriptFixture } from './script-fixture.mjs';

test('finding 16: owner links are restricted to the correct HTTPS destinations', async () => {
  const content = await loadContent();
  const offer = listing(1234567890);
  const shop = 'https://www.willhaben.at/iad/shop/test';
  for (const [field, value] of [
    ['url', 'https://example.invalid/ad'], ['url', offer.url.replace('https:', 'http:')],
    ['url', shop], ['image', 'https://cache.willhaben.at.example.invalid/mmo/0/test.jpg'],
    ['image', offer.image.replace('https://', 'https://user@')], ['image', offer.url]
  ]) {
    const data = structuredClone(content);
    data.willhaben.offers = [{ ...offer, [field]: value }];
    assert.ok(collectContentErrors(data).some((error) => error.includes(`willhaben.offers.0.${field}`)), value);
  }
  for (const section of ['willhaben', 'social']) {
    const data = structuredClone(content);
    data[section][section === 'social' ? 'willhaben' : 'url'] = 'https://example.invalid/iad/shop/test';
    assert.ok(collectContentErrors(data).length, section);
  }
});

for (const [scenario, error] of [
  ['shop', /Willhaben shop/i], ['listing', /Willhaben listing/i], ['redirect', /redirect/i],
  ['timeout', /TimeoutError/], ['declared', /byte limit/i], ['streamed', /byte limit/i],
  ['limit', /WILLHABEN_MAX_OFFERS/], ['canonical', /Willhaben listing/i], ['image', /Willhaben image/i]
]) {
  test(`finding 16: reject ${scenario} before replacing saved listings`, async (t) => {
    const { cwd, run, seed } = await scriptFixture(t);
    const offer = listing(1234567890);
    await seed((content) => { content.willhaben.offers = [offer]; });
    const sales = path.join(cwd, 'src/data/content/sales.yaml');
    const before = await fs.readFile(sales, 'utf8');
    await fs.writeFile(path.join(cwd, 'offline.mjs'), `
      const scenario = ${JSON.stringify(scenario)};
      const offer = ${JSON.stringify(offer)};
      const outside = 'https://example.invalid/iad/kaufen-und-verkaufen/d/test-1234567890/';
      const timeout = AbortSignal.timeout;
      AbortSignal.timeout = (ms) => {
        if (!(ms > 0 && ms <= 10000)) throw Error('unbounded timeout');
        return timeout(25);
      };
      globalThis.fetch = async (url, options) => {
        if (new URL(url).origin !== 'https://www.willhaben.at') throw Error('untrusted request attempted');
        if (scenario === 'redirect' && options.redirect === 'error') throw Error('redirect rejected');
        if (scenario === 'timeout') await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('missing abort signal')), 250);
          options.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(options.signal.reason); });
        });
        const data = String(url).includes('/iad/shop/')
          ? { '@type': 'ItemList', itemListElement: [{ url: scenario === 'listing' ? outside : offer.url }] }
          : { '@type': 'Product', name: 'Altered', url: scenario === 'canonical' ? outside : offer.url,
              sku: '1234567890', image: scenario === 'image' ? outside : offer.image, offers: { price: 99 } };
        const body = '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';
        const headers = scenario === 'declared' ? { 'content-length': '50000000' } : {};
        return new Response(body + (scenario === 'streamed' ? ' '.repeat(6 * 1024 * 1024) : ''), { headers });
      };
    `);
    await assert.rejects(run('sync-willhaben-offers.mjs', {
      NODE_OPTIONS: '--import=./offline.mjs',
      WILLHABEN_SHOP_URL: scenario === 'shop' ? 'https://example.invalid/iad/shop/test' : '',
      WILLHABEN_MAX_OFFERS: scenario === 'limit' ? '99999' : '12'
    }), error);
    assert.equal(await fs.readFile(sales, 'utf8'), before);
  });
}
