import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFixture } from './build-fixture.mjs';

test('finding 12: embedded prices and structured data preserve text containing HTML delimiters', async (t) => {
  const label = 'A < B & "</script><b id="fixture-tag">value</b>"';
  const html = await buildFixture(t, (content) => {
    content.calculator.prices[0].repair = label;
    content.company.name = label;
    content.faq.items.unshift({ question: 'Testfrage?', answer: label });
  });
  assert.equal(html.includes('<b id="fixture-tag">'), false);
  const prices = JSON.parse(html.match(/<script id="repair-price-data"[^>]*>(.*?)<\/script>/s)[1]);
  const structured = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map((match) => JSON.parse(match[1]));
  assert.equal(prices[0].repair, label);
  assert.equal(structured.find((data) => data['@type'] === 'LocalBusiness').name, label);
  assert.equal(structured.find((data) => data['@type'] === 'FAQPage').mainEntity[0].acceptedAnswer.text, label);
});
