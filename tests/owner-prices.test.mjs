import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { scriptFixture } from './script-fixture.mjs';
import { calculatorPrices } from '../src/lib/calculator-prices.mjs';

for (const price of ['92', '€ 92']) {
  test(`finding 14: a direct owner quote of ${price} is canonical before the next check`, async (t) => {
    const { run, read } = await scriptFixture(t);
    await run('update-price-entry.mjs', {
      ACTION: 'upsert', BRAND: 'Test', DEVICE: 'Test Phone', REPAIR: 'Akku', PRICE: price
    });
    assert.equal((await read()).calculator.prices.find((row) => row.device === 'Test Phone').price, '€92');
    await run('normalize-calculator-prices.mjs', {}, ['--check']);
  });
}

test('finding 14: explicit advanced quotes release only the selected held row', async (t) => {
  const { run, read, seed } = await scriptFixture(t);
  const key = { brand: 'A', device: 'Model', repair: 'Akku' };
  await seed(({ calculator }) => {
    calculator.prices = ['Akku', 'Kamera'].map((repair) => ({ ...key, repair, price: '€0', pendingReview: true }));
  });
  const advanced = (action, item) => run('update-content-advanced.mjs', {
    ACTION: action, TARGET_PATH: 'calculator.prices', KEY_FIELDS: 'brand,device,repair', VALUE_JSON: JSON.stringify(item)
  });
  await advanced('list_upsert', { ...key, price: '€75' });
  const quotes = (await read()).calculator.prices;
  assert.deepEqual(calculatorPrices(quotes).prices.map((row) => row.price), ['€75', 'Preis auf Anfrage']);
});

test('finding 14: advanced re-additions are sorted and invalid or duplicate rows cannot erase a quote', async (t) => {
  const { run, read, seed } = await scriptFixture(t);
  const key = { brand: 'A', device: 'Model', repair: 'Akku' };
  await seed(({ calculator }) => {
    calculator.prices = [{ ...key, repair: 'Kamera', price: '€0', pendingReview: true }];
    calculator.excludedPrices = [key];
  });
  const advanced = (action, item) => run('update-content-advanced.mjs', {
    ACTION: action, TARGET_PATH: 'calculator.prices', KEY_FIELDS: 'brand,device,repair', VALUE_JSON: JSON.stringify(item)
  });
  await advanced('list_upsert', { ...key, price: '92' });
  await run('normalize-calculator-prices.mjs', {}, ['--check']);
  const updated = (await read()).calculator;
  assert.deepEqual(updated.prices.map((row) => row.price), ['€92', '€0']);
  assert.ok(updated.prices[1].pendingReview);
  assert.deepEqual(updated.excludedPrices, []);
  await assert.rejects(advanced('list_upsert', { ...key, price: '' }), /validation failed/i);
  await assert.rejects(advanced('set', [
    { ...key, repair: 'Kameragals', price: '€12' }, { ...key, repair: 'Kameraglas', price: '€14' }
  ]), /duplicate/i);
  assert.deepEqual((await read()).calculator, updated);
});

for (const action of ['quote', 'remove', 'advanced removal']) {
  test(`finding 14: owner ${action} survives repeated price imports and checks`, async (t) => {
    const { cwd, run, read } = await scriptFixture(t);
    const row = { brand: 'Test', device: 'Test iPhone 11 Pro Max', repair: 'Akku' };
    const edit = { BRAND: row.brand, DEVICE: row.device, REPAIR: row.repair };
    const findPrice = async () => (await read()).calculator.prices.find((item) => item.device === row.device)?.price;
    await fs.writeFile(path.join(cwd, 'feed.json'), JSON.stringify([{ ...row, device: 'Test Iphone 11 Pro Max', price: 80 }]));
    const refresh = () => run('sync-phone-expert.mjs', { PHONE_EXPERT_SOURCE: 'feed.json' });
    const normalize = (...args) => run('normalize-calculator-prices.mjs', {}, args);
    await refresh();
    await normalize();
    assert.equal(await findPrice(), '€80');
    if (action === 'advanced removal') {
      await run('update-content-advanced.mjs', {
        ACTION: 'list_remove', TARGET_PATH: 'calculator.prices', KEY_FIELDS: 'brand,device,repair', VALUE_JSON: JSON.stringify(row)
      });
    } else {
      await run('update-price-entry.mjs', { ...edit, ACTION: action === 'quote' ? 'upsert' : 'remove', PRICE: 'Preis auf Anfrage' });
    }
    for (let iteration = 0; iteration < 2; iteration++) {
      await refresh();
      await normalize('--check');
      await normalize();
      assert.equal(await findPrice(), action === 'quote' ? 'Preis auf Anfrage' : undefined);
      await normalize('--check');
    }
    await run('update-price-entry.mjs', { ...edit, ACTION: 'upsert', PRICE: '€92' });
    await normalize('--check');
    assert.equal(await findPrice(), '€92');
    assert.ok(!(await read()).calculator.excludedPrices?.some((entry) => entry.device === row.device));
  });
}
