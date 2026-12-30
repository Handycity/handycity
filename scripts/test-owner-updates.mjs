import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readContent } from './lib/content-admin.mjs';

const ROOT = path.resolve('.');
const RUN_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'handycity-owner-'));
const CONTENT_DIR = path.join(RUN_DIR, 'src/data/content');

function spawnScript(scriptFile, env, args = []) {
  return spawnSync(process.execPath, [path.join(ROOT, scriptFile), ...args], {
    cwd: RUN_DIR,
    env: {
      ...process.env,
      ...env,
      CONTENT_PATH: CONTENT_DIR,
      GITHUB_ACTIONS: '',
      GITHUB_STEP_SUMMARY: '',
      STEMPARI_OFFLINE: '1'
    },
    encoding: 'utf8'
  });
}

function runScriptExpectingFailure(scriptFile, env, args = []) {
  const result = spawnScript(scriptFile, env, args);
  assert.notEqual(result.status, 0, `${scriptFile} ${args.join(' ')} should have failed but exited 0.\n${result.stdout}`);
  return `${result.stdout}\n${result.stderr}`;
}

/**
 * A campaign response built from the committed snapshot, with the card
 * changed as the test needs. Tests never call the live API: a check against
 * the real campaign would pass or fail depending on what the owner did in the
 * Stempari dashboard that day.
 */
async function writePreviewFixture(change) {
  const snapshot = JSON.parse(await fs.readFile(path.join(RUN_DIR, 'src/data/stempari/campaign.json'), 'utf8'));
  const card = structuredClone(snapshot.facts);
  change(card);
  const preview = {
    campaign_id: card.campaignId,
    status: card.status,
    organization_name: card.organizationName,
    description: card.programName,
    branding: {
      background_color: card.colors.background,
      foreground_color: card.colors.foreground,
      label_color: card.colors.label,
      logo_url: card.logoUrl
    },
    fields: {
      header: [{ key: 'balance', label: card.labels.balance, value: `0/${card.stampsRequired}` }],
      primary: [],
      secondary: [
        { key: 'customer', label: card.labels.customer, value: 'Test' },
        { key: 'reward', label: card.labels.reward, value: card.reward }
      ],
      auxiliary: [{ key: 'remaining', label: card.labels.remaining, value: `${card.stampsRequired} Stempel` }],
      back: [
        { key: 'about', label: 'So funktioniert’s', value: card.about },
        { key: 'terms', label: 'Bedingungen', value: card.terms },
        { key: 'account', label: 'Meine Karten', value: `Link: ${card.selfServiceUrl}` }
      ]
    }
  };
  const file = path.join(RUN_DIR, 'stempari-preview.json');
  await fs.writeFile(file, JSON.stringify(preview));
  return file;
}

function runScript(scriptFile, env, args = []) {
  const result = spawnScript(scriptFile, env, args);

  if (result.status !== 0) {
    throw new Error(
      [
        `Script failed: ${scriptFile}`,
        `Exit code: ${result.status}`,
        result.stdout ? `stdout:\n${result.stdout}` : '',
        result.stderr ? `stderr:\n${result.stderr}` : ''
      ].filter(Boolean).join('\n')
    );
  }
}

async function readCurrentContent() {
  const { content } = await readContent(CONTENT_DIR);
  return content;
}

function findPrice(prices, { brand, device, repair }) {
  return prices.find((item) => item.brand === brand && item.device === device && item.repair === repair);
}

function findFaq(items, question) {
  return items.find((item) => item.question === question);
}

function findOffer(offers, url) {
  return offers.find((item) => item.url === url);
}

try {
  // Keep relative paths (including legacy content cleanup) inside this run.
  for (const source of ['src/data/content', 'src/data/stempari/campaign.json', 'src/styles/global.css']) {
    await fs.cp(path.join(ROOT, source), path.join(RUN_DIR, source), { recursive: true, dereference: true });
  }

  const priceKey = {
    brand: 'ZZ Owner Test',
    device: 'ZZ Device 1',
    repair: 'Display Reparatur'
  };

  runScript('scripts/update-price-entry.mjs', {
    ACTION: 'upsert',
    BRAND: priceKey.brand,
    DEVICE: priceKey.device,
    REPAIR: priceKey.repair,
    PRICE: 'ab €123'
  });

  let content = await readCurrentContent();
  let priceRow = findPrice(content.calculator.prices, priceKey);
  assert(priceRow, 'Price row was not created.');
  assert.equal(priceRow.price, 'ab €123', 'Price row value mismatch after add.');

  runScript('scripts/update-price-entry.mjs', {
    ACTION: 'upsert',
    BRAND: priceKey.brand,
    DEVICE: priceKey.device,
    REPAIR: priceKey.repair,
    PRICE: 'ab €129'
  });

  content = await readCurrentContent();
  priceRow = findPrice(content.calculator.prices, priceKey);
  assert(priceRow, 'Price row disappeared after update.');
  assert.equal(priceRow.price, 'ab €129', 'Price row value mismatch after update.');

  runScript('scripts/update-price-entry.mjs', {
    ACTION: 'remove',
    BRAND: priceKey.brand,
    DEVICE: priceKey.device,
    REPAIR: priceKey.repair
  });

  content = await readCurrentContent();
  priceRow = findPrice(content.calculator.prices, priceKey);
  assert.equal(priceRow, undefined, 'Price row still exists after remove.');

  runScript('scripts/update-offers.mjs', {
    WILLHABEN_HEADLINE: 'ZZ Test Headline'
  });

  content = await readCurrentContent();
  assert.equal(content.willhaben.headline, 'ZZ Test Headline', 'Willhaben section headline was not updated.');

  const offerUrl = 'https://www.willhaben.at/iad/kaufen-und-verkaufen/d/zz-owner-test-angebot-1234567890/';
  runScript('scripts/update-willhaben-offer.mjs', {
    ACTION: 'upsert',
    TITLE: 'ZZ Owner Test Angebot',
    PRICE: '€ 111',
    URL: offerUrl,
    IMAGE: 'https://cache.willhaben.at/mmo/0/test.jpg',
    IMAGE_ALT: 'ZZ Owner Test Angebot von Handycity auf willhaben',
    LISTED_AT: '01.01.2026',
    STORAGE: '128 GB',
    UNLOCKED: 'Ja',
    CONDITION: 'Neu',
    DELIVERY: 'Selbstabholung'
  });

  content = await readCurrentContent();
  let offer = findOffer(content.willhaben.offers, offerUrl);
  assert(offer, 'Willhaben offer was not created.');
  assert.equal(offer.price, '€ 111', 'Willhaben offer price mismatch after add.');

  runScript('scripts/update-willhaben-offer.mjs', {
    ACTION: 'upsert',
    URL: offerUrl,
    PRICE: '€ 119',
    DELIVERY: 'Selbstabholung, Versand',
    NOTE: 'Testnotiz'
  });

  content = await readCurrentContent();
  offer = findOffer(content.willhaben.offers, offerUrl);
  assert(offer, 'Willhaben offer disappeared after update.');
  assert.equal(offer.price, '€ 119', 'Willhaben offer price mismatch after update.');
  assert.equal(offer.delivery, 'Selbstabholung, Versand', 'Willhaben offer delivery mismatch after update.');
  assert.equal(offer.note, 'Testnotiz', 'Willhaben offer note mismatch after update.');

  runScript('scripts/update-willhaben-offer.mjs', {
    ACTION: 'remove',
    URL: offerUrl
  });

  content = await readCurrentContent();
  offer = findOffer(content.willhaben.offers, offerUrl);
  assert.equal(offer, undefined, 'Willhaben offer still exists after remove.');

  const advanced = 'scripts/update-content-advanced.mjs';
  const offers = Array.from({ length: 6 }, (_, index) => ({
    title: index === 0 ? 'Erstes Angebot' : 'Testangebot',
    price: '€ 99',
    url: `https://www.willhaben.at/iad/kaufen-und-verkaufen/d/test-123456789${index}/`,
    image: 'https://cache.willhaben.at/mmo/0/test.jpg',
    imageAlt: 'Testangebot',
    listedAt: '01.01.2026',
    storage: '128 GB',
    unlocked: 'Ja',
    condition: 'Neu',
    delivery: 'Selbstabholung'
  }));
  const offerEdit = (action, fields, value) => ({
    ACTION: action, TARGET_PATH: 'willhaben.offers', KEY_FIELDS: fields, VALUE_JSON: JSON.stringify(value)
  });
  runScript(advanced, offerEdit('set', '', offers));
  for (const action of ['list_remove', 'list_upsert']) {
    for (const [fields, value] of [
      ['urll', { url: offers[2].url }],
      ['url', {}],
      ['url', { url: '  ' }],
      ['', { url: '  ', title: offers[0].title }],
      ['url,title', { title: 'Testangebot' }],
      ['title', { title: 'Testangebot' }]
    ]) {
      assert.match(runScriptExpectingFailure(advanced, offerEdit(action, fields, value)), /KEY_FIELDS/);
      assert.deepEqual((await readCurrentContent()).willhaben.offers, offers);
    }
  }
  runScript(advanced, offerEdit('list_upsert', 'url', { url: offers[2].url, price: '€ 123' }));
  offers[2].price = '€ 123';
  assert.deepEqual((await readCurrentContent()).willhaben.offers, offers);
  runScript(advanced, offerEdit('list_remove', 'url', { url: offers[2].url }));
  offers.splice(2, 1);
  assert.deepEqual((await readCurrentContent()).willhaben.offers, offers);

  const secondOffer = { url: offers[1].url, title: offers[0].title };
  runScript(advanced, offerEdit('list_upsert', '', secondOffer));
  offers[1].title = offers[0].title;
  assert.deepEqual((await readCurrentContent()).willhaben.offers, offers);
  runScript(advanced, offerEdit('list_remove', '', secondOffer));
  offers.splice(1, 1);
  assert.deepEqual((await readCurrentContent()).willhaben.offers, offers);

  const faqQuestion = 'ZZ Owner Test FAQ?';
  runScript('scripts/update-faq-item.mjs', {
    ACTION: 'upsert',
    QUESTION: faqQuestion,
    ANSWER: 'Antwort 1'
  });

  content = await readCurrentContent();
  let faq = findFaq(content.faq.items, faqQuestion);
  assert(faq, 'FAQ item was not created.');
  assert.equal(faq.answer, 'Antwort 1', 'FAQ answer mismatch after add.');

  runScript('scripts/update-faq-item.mjs', {
    ACTION: 'upsert',
    QUESTION: faqQuestion,
    ANSWER: 'Antwort 2'
  });

  content = await readCurrentContent();
  faq = findFaq(content.faq.items, faqQuestion);
  assert(faq, 'FAQ item disappeared after update.');
  assert.equal(faq.answer, 'Antwort 2', 'FAQ answer mismatch after update.');

  runScript('scripts/update-faq-item.mjs', {
    ACTION: 'remove',
    QUESTION: faqQuestion
  });

  content = await readCurrentContent();
  faq = findFaq(content.faq.items, faqQuestion);
  assert.equal(faq, undefined, 'FAQ item still exists after remove.');

  const serviceName = 'ZZ Owner Test Service';
  runScript('scripts/update-service-item.mjs', {
    ACTION: 'upsert',
    NAME: serviceName,
    DESCRIPTION: 'Testbeschreibung',
    ICON: 'truck',
    PRICE: 'Preis auf Anfrage',
    HREF: '#kontakt',
    ACTION_TEXT: 'Anfragen'
  });

  content = await readCurrentContent();
  let service = content.services.items.find((item) => item.name === serviceName);
  assert(service, 'Service item was not created.');

  runScript('scripts/update-service-item.mjs', {
    ACTION: 'remove',
    NAME: serviceName
  });

  content = await readCurrentContent();
  service = content.services.items.find((item) => item.name === serviceName);
  assert.equal(service, undefined, 'Service item still exists after remove.');

  // --- Kundenkarte: the owner edits, the drift check gates publishing -----

  runScript('scripts/update-kundenkarte.mjs', {
    KUNDENKARTE_HEADLINE: 'ZZ Stempel sammeln',
    KUNDENKARTE_REWARD: 'ZZ Hülle gratis',
    KUNDENKARTE_STAMPS_REQUIRED: '6',
    KUNDENKARTE_STAMP_RULES: 'ab 25 = 1 | über 50 = 2',
    KUNDENKARTE_BIRTHDAY_STAMPS: '1',
    KUNDENKARTE_REFERRAL_STAMPS: '1'
  });
  content = await readCurrentContent();
  assert.equal(content.kundenkarte.headline, 'ZZ Stempel sammeln', 'Kundenkarte headline was not updated.');
  assert.equal(content.kundenkarte.reward, 'ZZ Hülle gratis', 'Kundenkarte reward was not updated.');

  // Both sides start with known test rules, independent of the current campaign.
  const originalRules = (card) => {
    card.stampsRequired = 6;
    card.about = '1 Stempel je Einkauf ab 25 €, 2 Stempel bei einem Einkauf über 50 €.';
    card.terms = card.about + ' Freunde einladen: Beide bekommen 1 Stempel. Am Geburtstag 1 Stempel.' +
      '\n\nMehr Infos auf: ' + content.kundenkarte.links.terms;
  };
  // The card still offers the old reward: publishing must be refused.
  let fixture = await writePreviewFixture((card) => { originalRules(card); card.reward = 'ZZ Alte Prämie'; });
  let output = runScriptExpectingFailure('scripts/sync-stempari-campaign.mjs', { STEMPARI_PREVIEW_FILE: fixture }, ['--check']);
  assert.match(output, /Prämie: Seite sagt „ZZ Hülle gratis“/, 'Drift check did not name the reward mismatch.');

  // Once the card says the same, it passes.
  fixture = await writePreviewFixture((card) => { originalRules(card); card.reward = 'ZZ Hülle gratis'; });
  runScript('scripts/sync-stempari-campaign.mjs', { STEMPARI_PREVIEW_FILE: fixture }, ['--check']);

  runScript('scripts/update-kundenkarte.mjs', {
    KUNDENKARTE_STAMPS_REQUIRED: '8',
    KUNDENKARTE_STAMP_RULES: 'ab 30 = 1 | ueber 60,50 € = 3',
    KUNDENKARTE_BIRTHDAY_STAMPS: '0'
  });
  content = await readCurrentContent();
  assert.deepEqual(
    content.kundenkarte.stampRules,
    [{ comparison: 'ab', amount: 30, stamps: 1 }, { comparison: 'über', amount: 60.5, stamps: 3 }],
    'Stamp rules were not parsed as entered.'
  );
  assert.equal(content.kundenkarte.stampsRequired, 8, 'stampsRequired was not updated.');
  assert(!content.kundenkarte.bonusRules.some((rule) => rule.type === 'geburtstag'), 'Birthday bonus was not removed.');

  // The card's terms still mention the old tiers and the birthday stamp.
  output = runScriptExpectingFailure('scripts/sync-stempari-campaign.mjs', { STEMPARI_PREVIEW_FILE: fixture }, ['--check']);
  assert.match(output, /Stempelregeln/, 'Drift check did not report the changed tiers.');
  assert.match(output, /Bonus „geburtstag“/, 'Drift check did not report the removed birthday bonus.');

  fixture = await writePreviewFixture((card) => {
    card.reward = 'ZZ Hülle gratis';
    card.stampsRequired = 8;
    card.about = 'Für jeden Einkauf ab 30 € gibt es 1 Stempel, bei einem Einkauf über 60,50 € 3 Stempel. Bei 8 Stempeln gibt es eine Hülle gratis.';
    card.terms = '1 Stempel je Einkauf ab 30 €, 3 Stempel bei einem Einkauf über 60,50 €. Bei 8 Stempeln gibt es eine Hülle gratis. ' +
      'Freunde einladen: Beide bekommen 1 Stempel.\n\nMehr Infos auf: ' + content.kundenkarte.links.terms;
  });
  runScript('scripts/sync-stempari-campaign.mjs', { STEMPARI_PREVIEW_FILE: fixture }, ['--check']);

  // A rule the parser cannot read must fail, not pass silently.
  fixture = await writePreviewFixture((card) => {
    card.reward = 'ZZ Hülle gratis';
    card.stampsRequired = 8;
    card.about = 'Für jeden Einkauf ab 30 € gibt es 1 Stempel, bei einem Einkauf über 60,50 € 3 Stempel. Am Wochenende 2 Stempel extra.';
  });
  output = runScriptExpectingFailure('scripts/sync-stempari-campaign.mjs', { STEMPARI_PREVIEW_FILE: fixture }, ['--check']);
  assert.match(output, /nicht versteht: „Am Wochenende 2 Stempel extra/, 'Unrecognised rule was not reported.');

  // Owner input the script cannot read is refused with a message in German.
  output = runScriptExpectingFailure('scripts/update-kundenkarte.mjs', { KUNDENKARTE_STAMP_RULES: 'mehr als 25 = 1' });
  assert.match(output, /nicht verstanden/, 'Unparseable rule input was not explained.');

  // A count in prose would outlive the next rule change.
  output = runScriptExpectingFailure('scripts/update-kundenkarte.mjs', { KUNDENKARTE_HEADLINE: '8 Stempel sammeln' });
  assert.match(output, /kundenkarte\.headline: states "8 Stempel"/, 'Number in the headline was not refused.');

  console.log('Owner update flow test completed successfully.');
} finally {
  await fs.rm(RUN_DIR, { recursive: true, force: true });
}
