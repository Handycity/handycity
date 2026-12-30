import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../src/lib/content-store.mjs';
import { formatEuro } from '../src/lib/kundenkarte.mjs';
import { collectContentErrors } from '../src/lib/content-schema.mjs';
import { compareWithCard, parseRules } from '../scripts/lib/stempari.mjs';

const { facts } = JSON.parse(await fs.readFile('src/data/stempari/campaign.json', 'utf8'));

test('finding 18: combined earning and bonus conditions require review', async () => {
  const { kundenkarte } = await loadContent();
  const combined = '1 Stempel je Einkauf ab 25 € und am Wochenende 3 Stempel extra';
  const card = { ...facts, terms: facts.terms.replace(/^[^,\n]+/, combined) };
  assert.ok(compareWithCard(kundenkarte, card).errors.some((error) => error.includes(combined)));
  for (const clause of [
    combined,
    '1 Stempel je Einkauf ab 25 € und am Wochenende 3 Extra-Stempel',
    '1 Stempel je Einkauf ab 25 € und am Wochenende 3 Bonusstempel',
    '1 Stempel je Einkauf ab 25 € und am Wochenende 3 weitere Stempel',
    '1 Stempel je Einkauf ab 25,50 € und am Wochenende 3',
    'Ab 25 € gibt es 1 Stempel und bei 6 Stempeln ein Geschenk',
    'Am Geburtstag 1 Stempel und für Freunde 2 Stempel',
    'Ab 25 € oder über 50 € gibt es 1 Stempel'
  ]) {
    assert.deepEqual(parseRules(clause).unrecognised, [clause]);
  }
  assert.deepEqual(parseRules('Ab 25,50 € gibt es 1 Stempel.').earn, [{ amount: 25.5, comparison: 'ab', stamps: 1 }]);
});

for (const key of ['join', 'terms', 'selfService']) {
  test(`finding 17: both checks enforce the destination and campaign for ${key}`, async () => {
    const data = structuredClone(await loadContent());
    const card = data.kundenkarte;
    const original = card.links[key];
    assert.deepEqual(collectContentErrors(data), []);
    assert.deepEqual(compareWithCard(card, facts).errors, []);
    for (const wrong of [
      key === 'join' ? card.links.terms : card.links.join,
      original.replace('karte.stempari.at', 'example.invalid'),
      original.replace('https://', 'http://'),
      original.replace(card.provider.campaignId, 'other') + '#' + card.provider.campaignId,
      original + (key === 'selfService' ? '&k=other' : '?other=true')
    ]) {
      card.links[key] = wrong;
      assert.ok(collectContentErrors(data).some((error) => error.includes(`kundenkarte.links.${key}`)));
      const copied = { ...facts, termsUrl: card.links.terms, selfServiceUrl: card.links.selfService };
      assert.ok(compareWithCard(card, copied).errors.length, key);
    }
  });
}

test('finding 10: the card introduction and search description state the first purchase threshold', async () => {
  const { kundenkarte: card } = await loadContent();
  const html = await fs.readFile(path.join(process.env.TEST_DIST || 'dist', 'kundenkarte.html'), 'utf8');
  const first = card.stampRules[0];
  for (const copy of [html.match(/<h1 id="kk-title".*?<\/h1>\s*<p[^>]*>(.*?)<\/p>/s)[1], html.match(/<meta name="description" content="([^"]+)"/)[1]]) {
    assert.doesNotMatch(copy, /bei jedem Einkauf/i);
    assert.ok(copy.includes(`${first.comparison} ${formatEuro(first.amount)}`), copy);
  }
});
