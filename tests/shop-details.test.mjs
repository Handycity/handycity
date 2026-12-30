import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildFixture, buildFixtureDir } from './build-fixture.mjs';
import { scriptFixture } from './script-fixture.mjs';
import { formatHoursLine } from '../src/lib/hours.mjs';

test('finding 19: all opening-hour summaries and search data include a short Friday and open Sunday', async (t) => {
  const html = await buildFixture(t, (content) => {
    const times = ['9:00–18:00', '9:00–18:00', '9:00–18:00', '9:00–18:00', '9:00–13:00', '9:00–13:00', '11:00–15:00'];
    content.hours = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
      .map((day, i) => ({ day, shortDay: day.slice(0, 2), time: times[i] }));
  });
  assert.ok(html.includes('Mo–Do 9:00–18:00 • Fr–Sa 9:00–13:00 • So 11:00–15:00'));
  assert.ok(html.includes('Mo–Do 9:00–18:00, Fr–Sa 9:00–13:00, So 11:00–15:00'));
  const location = html.match(/<section id="standort"[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, ' ');
  assert.match(location, /Freitag\s+9:00–13:00/);
  assert.match(location, /Sonntag\s+11:00–15:00/);
  const { openingHoursSpecification: hours } = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s)[1]);
  assert.equal(hours.find((item) => item.dayOfWeek === 'Friday').closes, '13:00');
  assert.equal(hours.find((item) => item.dayOfWeek === 'Sunday').opens, '11:00');
});

test('finding 20: a move updates map, directions, address and the public shop summary together', async (t) => {
  const { run, read, seed } = await scriptFixture(t);
  await seed(({ hero, company }) => {
    hero.ctaPrimary.href = 'tel:' + company.phone.replace(/\s/g, '');
  });
  const address = { COMPANY_STREET: 'Testgasse 32', COMPANY_ZIP: '8010', COMPANY_CITY: 'Graz' };
  await run('update-business-info.mjs', {
    ...address, COMPANY_LAT: '47.07', COMPANY_LNG: '15.43',
    COMPANY_PHONE: '+43 000 111', COMPANY_EMAIL: 'info@example.invalid'
  });
  await run('update-hours.mjs', { HOURS_SO: '10:00–12:30' });
  const data = await read();
  assert.equal(data.company.phoneDisplay, '+43 000 111');
  assert.equal(data.hero.ctaPrimary.href, 'tel:+43000111');
  const dir = await buildFixtureDir(t, (content) => Object.assign(content, data));
  const html = await fs.readFile(path.join(dir, 'index.html'), 'utf8');
  const summary = await fs.readFile(path.join(dir, 'llms.txt'), 'utf8');
  const loyalty = await fs.readFile(path.join(dir, 'kundenkarte.html'), 'utf8');
  for (const page of [html, loyalty]) {
    assert.ok(!/Klagenfurt|918\s*559|\{(?:shortCity|phone)\}/.test(page), 'stale location or number');
    assert.ok(/<title>[^<]*Graz/.test(page));
  }
  assert.ok(html.includes('tel:+43000111'));
  assert.ok(html.includes('Selbstabholung in Graz'));
  assert.ok(/<h1[^>]*>[^<]*Graz/.test(html));
  for (const value of Object.values(address)) {
    assert.ok(html.includes(value), value);
    assert.ok(summary.includes(value), value);
  }
  assert.ok(html.includes('maps?q=47.07,15.43'));
  assert.ok(html.includes('destination=47.07,15.43'));
  assert.ok(html.includes('query=47.07,15.43'));
  assert.doesNotMatch(html, /Kardinalplatz/);
  for (const value of ['+43 000 111', 'info@example.invalid', '10:00–12:30', 'query=47.07,15.43']) {
    assert.ok(summary.includes(value), value);
  }
});

test('finding 20: explicit display, wording and custom hero links survive phone updates', async (t) => {
  const { run, read } = await scriptFixture(t);
  await run('update-business-info.mjs', {
    COMPANY_PHONE: '+43 000 111', COMPANY_PHONE_DISPLAY: '+43 000 1 11',
    HERO_HEADLINE: 'Wir reparieren Ihr Handy', HERO_PRIMARY_HREF: '#kontakt'
  });
  const { company, hero } = await read();
  assert.equal(company.phoneDisplay, '+43 000 1 11');
  assert.equal(hero.ctaPrimary.href, '#kontakt');
  assert.equal(hero.headline, 'Wir reparieren Ihr Handy');
});

test('finding 20: an incomplete or invalid coordinate pair leaves the old address intact', async (t) => {
  const { run, read } = await scriptFixture(t);
  const original = (await read()).company;
  for (const coordinates of [{}, { COMPANY_LAT: '47' }, { COMPANY_LAT: '91', COMPANY_LNG: '15' },
    { COMPANY_LAT: '-5', COMPANY_LNG: '181' }, { COMPANY_LAT: 'x', COMPANY_LNG: '15' }]) {
    await assert.rejects(run('update-business-info.mjs', { COMPANY_STREET: 'Testgasse 32', ...coordinates }), /coordinates/i);
    assert.deepEqual((await read()).company, original);
  }
});

test('finding 19: a closed or missing day splits groups even when other hours match', () => {
  const hours = ['Mo', 'Mi', 'Do', 'Fr'].map((shortDay) => ({
    shortDay, time: shortDay === 'Do' ? 'Geschlossen' : '9:00–18:00'
  }));
  assert.equal(formatHoursLine(hours), 'Mo 9:00–18:00 • Mi 9:00–18:00 • Fr 9:00–18:00');
});
