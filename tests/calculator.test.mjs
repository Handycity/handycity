import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { calculatorPrices } from '../src/lib/calculator-prices.mjs';
import { loadContent } from '../src/lib/content-store.mjs';
import { buildFixture } from './build-fixture.mjs';
import { scriptFixture } from './script-fixture.mjs';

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

test('finding 2: Samsung aliases preserve an approved starting price and subsequent owner edits', () => {
  const source = [
    { brand: 'Samsung', device: 'Galaxy S22', repair: 'Akku Tausch', price: 'ab €49' },
    { brand: 'Samsung', device: 'Samsung S22', repair: 'Akku', price: '€100' }
  ];
  assert.deepEqual(calculatorPrices(source).prices.map((row) => row.price), ['ab €49']);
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
  assert.deepEqual(conflicts, []);
  assert.deepEqual(prices.map((row) => row.price), ['ab €69', '€200', '€350', 'ab €149', '€140']);
  assert.deepEqual(calculatorPrices(prices).prices, prices);
});

const request = 'Preis auf Anfrage';
const fixture = [
  ['iPhone 15', 'Akku Tausch', 'ab €69'],
  ['Apple iPhone 15', 'Akku', '€130'],
  ['iPhone 15', 'Kamera Reparatur', 'ab €89'],
  ['Apple iPhone 15', 'Frontkamera', '€160'],
  ['Apple iPhone 15', 'Hauptkamera', '€180'],
  ['Apple iPhone 15 Pro Max', 'LCD', '€490'],
  ['Apple iPhone 15 Pro Max', 'Premium LCD', '€250'],
  ['Apple iPhone 14 Plus', 'Sonstiger Fehler', '€0', true],
  ['iPhone 12', 'Diagnose', 'ab € 0,00'],
  ['iPhone 12', 'Service', 'unbekannt']
].map(([device, repair, price, pendingReview]) => ({ brand: 'Apple', device, repair, price, pendingReview }));

test('a single positive starting amount wins independently of order, with its original spelling', () => {
  const row = { brand: 'Apple', device: 'iPhone 15', repair: 'Akku' };
  for (const price of ['ab €69', 'AB € 69,50', 'ab\u202f€69.50', 'ab 69,50 €', 'ab EUR 69']) {
    const quotes = [{ ...row, price }, { ...row, repair: 'Akku Tausch', price: '€100' }];
    for (const source of [quotes, quotes.toReversed()]) {
      assert.deepEqual(calculatorPrices(source), { prices: [{ ...row, price }], conflicts: [] });
    }
  }
});

test('invalid, missing, held or conflicting prices cannot silently become an offer', () => {
  const row = { brand: 'Apple', device: 'iPhone 15', repair: 'Akku' };
  const start = { ...row, repair: 'Akku Tausch', price: 'ab €69' };
  for (const value of [
    { price: 'ab €80' }, { price: '€59' }, { price: '€130', pendingReview: true }, { price: request },
    ...[undefined, null, '', '  ', 0, '0', '€0', 'EUR 0', 'ab €0.00', '0,00 €', '€-1', '€99–120', '???'].map((price) => ({ price }))
  ]) {
    const other = { ...row, ...value };
    for (const source of [[start, other], [other, start]]) {
      assert.deepEqual(calculatorPrices(source).prices, [{ ...row, price: request }]);
    }
    if (!['ab €80', '€59'].includes(value.price)) {
      assert.deepEqual(calculatorPrices([other]).prices, [{ ...row, price: request }]);
    }
  }
  assert.deepEqual(calculatorPrices([{ ...row, price: '€99' }, { ...start, price: '€120' }]).prices, [{ ...row, price: request }]);
});

test('content validation flags only unclear repair prices, leaving approved starts alone', async (t) => {
  const { cwd, run, seed } = await scriptFixture(t);
  await fs.mkdir(path.join(cwd, 'src/components'));
  await seed(({ calculator }) => { calculator.prices = fixture; });
  const { stderr } = await run('validate-content.mjs');
  assert.deepEqual(stderr.trim().split('\n').sort(), [
    'iPhone 15 Pro Max / Display Reparatur', 'iPhone 14 Plus / Sonstiger Fehler',
    'iPhone 12 / Diagnose', 'iPhone 12 / Service'
  ].map((label) => `Repair estimate needs confirmation: Apple / ${label}. Showing "Preis auf Anfrage".`).sort());
});

test('the generated customer calculator shows starting prices, preserves grades and withholds uncertain estimates', async (t) => {
  const html = await buildFixture(t, ({ calculator }) => { calculator.prices = fixture; });
  const prices = JSON.parse(html.match(/<script id="repair-price-data"[^>]*>(.*?)<\/script>/s)[1]);
  assert.deepEqual(prices.map(({ repair, price }) => [repair, price]), [
    ['Akku', 'ab €69'], ['Kamera Reparatur', 'ab €89'], ['Frontkamera', '€160'], ['Hauptkamera', '€180'],
    ['Display Reparatur', request], ['Premium LCD', '€250'], ['Sonstiger Fehler', request],
    ['Diagnose', request], ['Service', request]
  ]);
});
