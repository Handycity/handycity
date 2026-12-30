import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { calculatorPrices } from '../src/lib/calculator-prices.mjs';
import { loadContent } from '../src/lib/content-store.mjs';

test('finding 2: the built calculator publishes one model without competing estimates', async () => {
  const html = await fs.readFile(path.join(process.env.TEST_DIST || 'dist', 'index.html'), 'utf8');
  const prices = JSON.parse(html.match(/<script id="repair-price-data"[^>]*>(.*?)<\/script>/s)[1]);
  assertPublished(prices, (await loadContent()).calculator.prices);
});

function assertPublished(prices, source) {
  assert.ok(prices.length > 0);
  const key = ({ brand, device, repair }) => JSON.stringify([brand, device, repair]).toLowerCase();
  // Normalize each source row alone so losing an entire group in the full
  // projection cannot erase the same group from our expectations.
  const expected = new Set(source.map((row) => key(calculatorPrices([row]).prices[0])));
  const actual = new Set(prices.map(key));
  for (const id of expected) assert.ok(actual.has(id), `Missing model or repair: ${id}`);
  assert.equal(prices.length, expected.size, 'unexpected duplicate or extra quotes');
  for (const [brand, model, aliases] of [
    ['Apple', 'iPhone 15', ['Apple iPhone 15', 'iPhone 15']],
    ['Samsung', 'Galaxy S22', ['Samsung S22', 'Galaxy S22', 'Samsung Galaxy S22']]
  ]) {
    const rows = prices.filter((row) => row.brand === brand && aliases.includes(row.device));
    assert.ok(rows.every((row) => row.device === model));
    assert.ok(rows.filter((row) => /^(Akku|Akku Tausch)$/.test(row.repair)).length <= 1);
  }
}

for (const missing of ['model', 'repair']) {
  test(`finding 29: the built calculator gate catches a missing ${missing} while allowing an owner removal`, () => {
    const source = [
      { brand: 'Apple', device: 'iPhone 15', repair: 'Display', price: '€100' },
      { brand: 'Apple', device: 'iPhone 15', repair: 'Akku', price: '€60' },
      { brand: 'Samsung', device: 'Galaxy S22', repair: 'Akku', price: '€65' }
    ];
    const damaged = source.filter((row) => missing === 'model' ? row.device !== 'iPhone 15' : row.repair !== 'Display');
    assert.throws(() => assertPublished(damaged, source), /missing/i);
    assertPublished(damaged, damaged);
  });
}

test('finding 2: Samsung aliases show the approved price once the conflict is resolved', () => {
  const source = [
    { brand: 'Samsung', device: 'Galaxy S22', repair: 'Akku Tausch', price: 'ab €49' },
    { brand: 'Samsung', device: 'Samsung S22', repair: 'Akku', price: '€100' }
  ];
  assert.deepEqual(calculatorPrices(source).prices.map((row) => row.price), ['Preis auf Anfrage']);
  source[0].price = '€100';
  const { prices, conflicts } = calculatorPrices(source);
  assert.deepEqual(prices, [{ brand: 'Samsung', device: 'Galaxy S22', repair: 'Akku', price: '€100' }]);
  assert.deepEqual(conflicts, []);
});

test('finding 2: repeated projection preserves original records, grades and model variants', () => {
  const source = [
    ['Apple iPhone 15', 'Akku', '€130'],
    ['iPhone 15', 'Akku Tausch', 'ab €69'],
    ['iPhone 15', 'Premium LCD', '€200'],
    ['iPhone 15', 'Original / Pulled LCD', '€350'],
    ['iPhone 15', 'Display Reparatur', 'ab €149'],
    ['iPhone 15 Pro', 'Akku', '€140']
  ].map(([device, repair, price]) => ({ brand: 'Apple', device, repair, price }));
  const original = structuredClone(source);
  const { prices, conflicts } = calculatorPrices(source);
  assert.deepEqual(source, original);
  assert.deepEqual(conflicts.map((row) => row.repair), ['Akku', 'Display Reparatur']);
  assert.deepEqual(prices.map((row) => row.price), ['Preis auf Anfrage', '€200', '€350', 'Preis auf Anfrage', '€140']);
  assert.deepEqual(calculatorPrices(prices).prices, prices);
});
