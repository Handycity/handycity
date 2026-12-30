import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFixture } from './build-fixture.mjs';
import { scriptFixture } from './script-fixture.mjs';

test('finding 21: owner services render once in their category with repeated or unknown icons', async (t) => {
  const { run, read } = await scriptFixture(t);
  for (const [NAME, ICON] of [
    ['Wasserschaden Diagnose', 'droplets'], ['Testkamera', 'camera'],
    ['Testtransport', 'truck'], ['Testverkauf', 'shopping-bag'], ['ANKAUF', 'shopping-bag']
  ]) {
    await run('update-service-item.mjs', { ACTION: 'upsert', NAME, ICON, DESCRIPTION: 'Test', PRICE: 'Preis auf Anfrage' });
  }
  const { services } = await read();
  services.items.find((item) => item.name === 'ANKAUF').name = ' ANKAUF ';
  const html = await buildFixture(t, (content) => { content.services = services; });
  const section = html.match(/<section id="services"[\s\S]*?<\/section>/)[0];
  const [repair, buy] = section.split('<h3').slice(1);
  for (const name of ['Wasserschaden Diagnose', 'Testkamera', 'Testtransport']) {
    assert.equal(repair.split(name).length, 2, name);
    assert.ok(!buy.includes(name));
  }
  assert.equal(buy.split('Testverkauf').length, 2);
  assert.equal(buy.match(/>\s*ankauf\s*</gi)?.length, 1);
  assert.ok(buy.includes('ANKAUF'));
  assert.ok(!repair.includes('Testverkauf'));
});
