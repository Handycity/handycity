import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { listing, scriptFixture } from './script-fixture.mjs';
import { calculatorPrices } from '../src/lib/calculator-prices.mjs';

test('finding 13: a model number cannot substitute for a repair price', async (t) => {
  const { cwd, run } = await scriptFixture(t);
  const rows = [
    { description: 'iPhone 15 Akku 99 €' },
    { description: 'iPhone 15 Akku' },
    { description: 'Akku 99 € oder 130 €' },
    { price: 0, description: 'iPhone 15' },
    { description: 'iPhone 15 Akku EUR 79,90' },
    { description: 'Akku 1.299,90 €' },
    { description: 'iPhone 15 € 99' }
  ].map((row, i) => ({ brand: 'Test', device: 'Model', repair: String(i), ...row }));
  await fs.writeFile(path.join(cwd, 'input.json'), JSON.stringify(rows));
  await run('sync-phone-expert.mjs', { PHONE_EXPERT_SOURCE: 'input.json' });
  const output = JSON.parse(await fs.readFile(path.join(cwd, 'src/data/phone-expert/prices.json'), 'utf8'));
  const unknown = 'Preis auf Anfrage';
  assert.deepEqual(output.map((row) => row.price), ['€99', unknown, unknown, '€0', '€79,90', unknown, unknown]);
});

test('finding 13: missing listing prices are distinct from explicit zero', async (t) => {
  const { cwd, run, read, seed } = await scriptFixture(t);
  const offers = [1234567890, 1234567891, 1234567892].map(listing);
  await seed((content) => { content.willhaben.offers = offers; });
  const response = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const pages = { [(await read()).willhaben.url]: response({ '@type': 'ItemList', itemListElement: offers }) };
  for (const [index, offer] of offers.entries()) {
    pages[offer.url] = '<span data-testid="sticky-header-price">&nbsp;</span>' + response({
      '@type': 'Product', name: offer.title, image: offer.image, offers: { price: [undefined, ' ', 0][index] }
    });
  }
  await fs.writeFile(path.join(cwd, 'offline.mjs'), `
    const pages = ${JSON.stringify(pages)};
    globalThis.fetch = async (url) => new Response(pages[url] ?? '', { status: pages[url] ? 200 : 404 });
  `);
  await run('sync-willhaben-offers.mjs', { NODE_OPTIONS: '--import=./offline.mjs' });
  const synced = (await read()).willhaben.offers;
  assert.deepEqual(synced.map((row) => row.price), ['Preis auf Anfrage', 'Preis auf Anfrage', '€ 0']);
});

test('finding 13: unsupported or ambiguous amounts never become partial prices', async (t) => {
  const { cwd, run } = await scriptFixture(t);
  const descriptions = [
    'iPhone 15 € 99,-',
    ...['–', '—', ' bis ', ' oder '].flatMap((separator) => [
      `Akku 99${separator}130 €`, `Akku € 99${separator}130`
    ]),
    ...[' ', '\u00a0', '\u202f', "'", '’'].flatMap((separator) => [
      `Akku 1${separator}299,90 €`, `Akku € 1${separator}299,90`
    ])
  ];
  const rows = descriptions.map((description, i) => ({ brand: 'Test', device: 'Model', repair: String(i), description }));
  await fs.writeFile(path.join(cwd, 'input.json'), JSON.stringify(rows));
  await run('sync-phone-expert.mjs', { PHONE_EXPERT_SOURCE: 'input.json' });
  const output = JSON.parse(await fs.readFile(path.join(cwd, 'src/data/phone-expert/prices.json'), 'utf8'));
  assert.deepEqual(output.map((row) => row.price), descriptions.map(() => 'Preis auf Anfrage'));
});

test('finding 13: only the unconfirmed original zero is withheld from the calculator', () => {
  const original = { brand: 'Apple', device: 'Apple iPhone 14 Plus', repair: 'Sonstiger Fehler', price: '€0' };
  const source = [{ ...original, pendingReview: true }, { ...original, repair: 'Diagnose' }];
  assert.deepEqual(calculatorPrices(source).prices.map((row) => row.price), ['Preis auf Anfrage', '€0']);
  assert.equal(source[0].price, '€0');
});
