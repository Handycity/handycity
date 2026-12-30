import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFixture } from './build-fixture.mjs';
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

test('finding 19: a closed or missing day splits groups even when other hours match', () => {
  const hours = ['Mo', 'Mi', 'Do', 'Fr'].map((shortDay) => ({
    shortDay, time: shortDay === 'Do' ? 'Geschlossen' : '9:00–18:00'
  }));
  assert.equal(formatHoursLine(hours), 'Mo 9:00–18:00 • Mi 9:00–18:00 • Fr 9:00–18:00');
});
