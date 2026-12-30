import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildFixtureDir } from './build-fixture.mjs';

test('finding 32: legal copy remains escaped and only validated destinations become links', async (t) => {
  const dir = await buildFixtureDir(t, ({ datenschutz }) => {
    datenschutz.content = [
      '1) Kontakt', 'https://example.invalid/privacy, siehe unten.',
      'javascript:alert(1) https://bad@host.invalid/ https://[invalid',
      '<img src=x onerror=alert(1)>'
    ].join('\n');
  });
  const page = await fs.readFile(path.join(dir, 'datenschutz/index.html'), 'utf8');
  const main = page.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.ok(!main.includes('<img'));
  assert.deepEqual([...main.matchAll(/href="([^"]+)"/g)].map((hit) => hit[1]), ['https://example.invalid/privacy']);
});
