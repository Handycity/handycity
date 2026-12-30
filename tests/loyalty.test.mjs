import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../src/lib/content-store.mjs';
import { formatEuro } from '../src/lib/kundenkarte.mjs';
import { collectContentErrors } from '../src/lib/content-schema.mjs';
import { compareWithCard, parseRules } from '../scripts/lib/stempari.mjs';
import { buildFixtureDir } from './build-fixture.mjs';

const { facts } = JSON.parse(await fs.readFile('src/data/stempari/campaign.json', 'utf8'));

test('pass invitation and page reflect changed rewards, thresholds, stamp counts and bonuses', async (t) => {
  const baseline = structuredClone((await loadContent()).kundenkarte);
  const dir = await buildFixtureDir(t, ({ kundenkarte: card, faq }) => {
    faq.items.push({
      topic: card.page.faqTopic,
      question: 'Kann ich beim Kauf von Panzerglas für 25 € sammeln?',
      answer: 'Zum Geburtstag gelten dieselben Einkaufsgrenzen.'
    });
    card.stampsRequired = 8;
    card.wording.stamps = 'Stempel';
    card.reward = 'Ein Ladekabel gratis';
    card.headline = 'Im Geschäft sammeln';
    card.highlights = ['Mein Vorteil'];
    card.rulesHeadline = 'Meine Sammelregeln';
    card.stampRules = [
      { comparison: 'über', amount: 30.5, stamps: 2 },
      { comparison: 'ab', amount: 60, stamps: 3 },
      { comparison: 'über', amount: 90, stamps: 4 }
    ];
    card.bonusRules = [{ type: 'empfehlung', label: 'Empfehlung', note: 'Beim ersten Einkauf.', stamps: 3 }];
  });
  const text = (value) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/gu, ' ').trim();
  const home = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
  const card = await fs.readFile(path.join(dir, 'kundenkarte.html'), 'utf8');
  assert.deepEqual((await loadContent()).kundenkarte, baseline);
  const invitation = text(home.match(/<aside id="pass"[^>]*>.*?(<p\b.*?<\/a>).*?<\/aside>/s)[1]);
  const hero = text(card.match(/(<h1 id="kk-title".*?<\/h1>\s*<p\b.*?<\/p>)/s)[1]);
  const bonuses = text(card.match(/<section aria-labelledby="bonus"[^>]*>(.*?)<\/section>/s)[1]);
  const signup = text(card.match(/<section class="help"[^>]*>(.*?)<\/section>/s)[1]);
  const questions = text(card.match(/<section [^>]*aria-labelledby="fragen"[^>]*>(.*?)<\/section>/s)[1]);
  assert.match(questions, /Panzerglas für 25 €.*Zum Geburtstag/);
  for (const copy of [invitation, hero]) {
    assert.match(copy, /8 Stempel/);
    assert.match(copy, /Ein Ladekabel gratis/);
    assert.match(copy, /über 30,50 €/i);
    assert.doesNotMatch(copy, /6 Stempel|25 €|über 50 €|Panzerglas/);
  }
  assert.match(hero, /über 30,50 €.*2 Stempel.*ab 60 €.*3 Stempel.*über 90 €.*4 Stempel/);
  assert.doesNotMatch(hero, /bei ab /);
  assert.match(hero, /Im Geschäft sammeln.*Meine Sammelregeln/);
  assert.match(signup, /Mein Vorteil/);
  assert.match(bonuses, /Empfehlung.*3 Stempel.*Beim ersten Einkauf/);
  assert.doesNotMatch(bonuses, /Zum Geburtstag/);
});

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
