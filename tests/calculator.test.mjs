import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { calculatorPrices } from '../src/lib/calculator-prices.mjs';

test('finding 2: the built calculator publishes one model without competing estimates', async () => {
  const html = await fs.readFile(path.join(process.env.TEST_DIST || 'dist', 'index.html'), 'utf8');
  const prices = JSON.parse(html.match(/<script id="repair-price-data"[^>]*>(.*?)<\/script>/s)[1]);
  assert.ok(prices.length > 0);
  for (const [brand, model, aliases] of [
    ['Apple', 'iPhone 15', ['Apple iPhone 15', 'iPhone 15']],
    ['Samsung', 'Galaxy S22', ['Samsung S22', 'Galaxy S22', 'Samsung Galaxy S22']]
  ]) {
    const rows = prices.filter((row) => row.brand === brand && aliases.includes(row.device));
    assert.ok(rows.every((row) => row.device === model));
    assert.ok(rows.filter((row) => /^(Akku|Akku Tausch)$/.test(row.repair)).length <= 1);
  }
});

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
