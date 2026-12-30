import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listing, scriptFixture } from './script-fixture.mjs';

for (const action of ['upsert', 'remove']) {
  test(`finding 15: ${action} targets only the supplied listing URL`, async (t) => {
    const { run, read, seed } = await scriptFixture(t);
    const first = listing(1234567890);
    const second = listing(1234567891);
    await seed((content) => { content.willhaben.offers = [first, second]; });
    const edit = (url) => run('update-willhaben-offer.mjs', {
      ACTION: action, TITLE: first.title, PRICE: '€ 89', URL: url
    });
    await edit(second.url);
    const expected = action === 'remove' ? [first] : [first, { ...second, price: '€ 89' }];
    assert.deepEqual((await read()).willhaben.offers, expected);
    await seed((content) => { content.willhaben.offers = [first, second]; });
    await assert.rejects(edit(''), /ambiguous/i);
    assert.deepEqual((await read()).willhaben.offers, [first, second]);
    await seed((content) => { content.willhaben.offers = [first]; });
    await edit('');
    assert.deepEqual((await read()).willhaben.offers, action === 'remove' ? [] : [{ ...first, price: '€ 89' }]);
  });
}
