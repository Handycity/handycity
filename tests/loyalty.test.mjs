import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadContent } from '../src/lib/content-store.mjs';
import { formatEuro } from '../src/lib/kundenkarte.mjs';

test('finding 10: the card introduction and search description state the first purchase threshold', async () => {
  const { kundenkarte: card } = await loadContent();
  const html = await fs.readFile(path.join(process.env.TEST_DIST || 'dist', 'kundenkarte.html'), 'utf8');
  const first = card.stampRules[0];
  for (const copy of [html.match(/<h1 id="kk-title".*?<\/h1>\s*<p[^>]*>(.*?)<\/p>/s)[1], html.match(/<meta name="description" content="([^"]+)"/)[1]]) {
    assert.doesNotMatch(copy, /bei jedem Einkauf/i);
    assert.ok(copy.includes(`${first.comparison} ${formatEuro(first.amount)}`), copy);
  }
});
