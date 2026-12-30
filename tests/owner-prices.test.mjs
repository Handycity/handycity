import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { scriptFixture } from './script-fixture.mjs';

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
