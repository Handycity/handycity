import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { preview } from 'astro';
import { loadContentSync } from '../src/lib/content-store.mjs';
import { absoluteDate } from '../src/lib/saved-dates.mjs';
import { buildFixtureDir } from './build-fixture.mjs';
import { listing } from './script-fixture.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const { reviews, willhaben } = loadContentSync();
const carouselItems = reviews.items.length >= 2 ? reviews.items : [
  { name: 'Test A', text: 'Erste Testbewertung', rating: 4 },
  { name: 'Test B', text: 'Zweite Testbewertung', rating: 5 }
];
let browser;
let server;
let sampleServer;

function startPreview(outDir) {
  return preview({
    outDir,
    server: { host: '127.0.0.1', port: 0 },
    vite: { preview: { strictPort: true } },
    logLevel: 'error'
  });
}

before(async (t) => {
  server = await startPreview(process.env.TEST_DIST || './dist');
  // Keep the rotation and wrapping checks meaningful even when the owner
  // temporarily has no listings or only one review. Never change the release.
  if (reviews.items.length < 2 || !willhaben.offers.length) {
    const dir = await buildFixtureDir(t, (content) => {
      content.reviews.items = carouselItems;
      if (!content.willhaben.offers.length) content.willhaben.offers = [listing(1234567890)];
    });
    sampleServer = await startPreview(dir);
  }
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  await sampleServer?.stop();
  await server?.stop();
});

async function localPage(t, { blockAlpine, at, clockAt, sample, pauseClock, ...options } = {}) {
  const port = sample && sampleServer ? sampleServer.port : server.port;
  const origin = `http://127.0.0.1:${port}`;
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  t.after(() => context.close());
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || (blockAlpine && url.pathname === '/vendor/alpine.min.js')) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  if (at) await page.clock.setFixedTime(new Date(at));
  if (clockAt) await page.clock.install({ time: new Date(clockAt) });
  if (pauseClock) await page.clock.pauseAt(new Date(Date.parse(clockAt) + 1000));
  page.setDefaultTimeout(5000);
  await page.goto(origin);
  return page;
}

const passClock = { clockAt: '2026-12-10T12:00:00Z', pauseClock: true, reducedMotion: 'reduce' };

test('pass invitation counts only visible time, never takes focus, closes with Escape and stays closed', async (t) => {
  const page = await localPage(t, { ...passClock, viewport: { width: 1440, height: 900 } });
  const notice = page.locator('#pass');
  const logo = page.locator('header a').first();
  await logo.focus();
  const visibility = (hidden) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.clock.fastForward(3000);
  await visibility(true);
  await page.clock.fastForward(30000);
  await visibility(false);
  await page.clock.fastForward(3999);
  assert.ok(!(await notice.isVisible()));
  await page.clock.fastForward(1);
  assert.ok(await notice.isVisible());
  assert.ok(await logo.evaluate((a) => a === document.activeElement));
  assert.equal(await notice.getByRole('link').getAttribute('href'), '/kundenkarte');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await notice.getByRole('link').focus();
  await page.keyboard.press('Tab');
  assert.ok(await notice.getByRole('button', { name: 'Hinweis schließen' }).evaluate((b) => b === document.activeElement));
  await page.keyboard.press('Escape');
  assert.ok(!(await notice.isVisible()));
  await page.reload();
  await page.clock.fastForward(9000);
  assert.ok(!(await notice.isVisible()));
});

test('pass invitation waits for space on a phone and does not cover controls', async (t) => {
  const page = await localPage(t, { ...passClock, viewport: { width: 390, height: 844 } });
  const notice = page.locator('#pass');
  await page.evaluate(() => {
    const control = document.createElement('button');
    control.id = 'fixture-control';
    control.style.cssText = 'position:fixed;bottom:40px;right:60px;height:44px;width:44px';
    document.querySelector('main').append(control);
  });
  await page.clock.fastForward(7000);
  assert.ok(!(await notice.isVisible()));
  await page.locator('#fixture-control').evaluate((button) => { button.hidden = true; });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.clock.runFor(100);
  assert.ok(await notice.isVisible());
  assert.ok(await notice.evaluate((el) => el.getBoundingClientRect().right <= innerWidth));
  await notice.getByRole('button').press('Enter');
  assert.ok(!(await notice.isVisible()));
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`pass invitation stays fixed while scrolling until the close button is clicked at ${viewport.width}px`, async (t) => {
    const page = await localPage(t, { ...passClock, viewport });
    const notice = page.locator('#pass');
    await page.clock.fastForward(7000);
    const initial = await notice.boundingBox();
    assert.ok(initial);
    const scrollTo = async (target) => {
      await page.locator(target).evaluate((element) => {
        window.scrollTo({ top: scrollY + element.getBoundingClientRect().top - innerHeight * .8, behavior: 'instant' });
      });
      await page.clock.runFor(100);
    };
    for (const target of ['#preisrechner', '#kontakt form', 'footer', '#preisrechner', 'body']) {
      await scrollTo(target);
      assert.deepEqual(await notice.boundingBox(), initial, `scrolling to ${target} moved or dismissed the invitation`);
    }
    await notice.getByRole('button', { name: 'Hinweis schließen' }).click();
    assert.ok(!(await notice.isVisible()));
    await scrollTo('#kontakt form');
    await scrollTo('body');
    assert.ok(!(await notice.isVisible()));
    await page.reload();
    await page.clock.fastForward(8000);
    assert.ok(!(await notice.isVisible()));
  });
}

test('pass invitation respects another display in this tab while an older homepage was cached', async (t) => {
  const page = await localPage(t, { ...passClock, viewport: { width: 1440, height: 900 } });
  await page.clock.fastForward(3000);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    sessionStorage.setItem('hc-pass-seen', '1');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await page.clock.fastForward(5000);
  assert.ok(!(await page.locator('#pass').isVisible()));
});

for (const state of ['mobile menu', 'contact form', 'calculator', 'back navigation']) {
  test(`pass invitation steps aside after opening for ${state}`, async (t) => {
    const page = await localPage(t, { ...passClock, viewport: { width: 390, height: 844 } });
    const notice = page.locator('#pass');
    await page.clock.fastForward(7000);
    assert.ok(await notice.isVisible());
    if (state === 'mobile menu') await page.locator('header button').press('Enter');
    if (state === 'contact form') await page.locator('form input:not([type="hidden"])').first().focus();
    if (state === 'calculator') await page.locator('#preisrechner button').first().focus();
    if (state === 'back navigation') {
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      });
    }
    await page.clock.runFor(100);
    assert.ok(!(await notice.isVisible()));
    if (state !== 'back navigation') {
      if (state === 'mobile menu') await page.locator('header button').press('Enter');
      else await page.evaluate(() => document.activeElement?.blur());
      await page.clock.runFor(100);
      assert.ok(await notice.isVisible(), 'ending an interaction should restore the open invitation');
      await page.keyboard.press('Escape');
      await page.clock.runFor(100);
      assert.ok(!(await notice.isVisible()));
    }
  });
}

for (const state of ['mobile menu', 'contact form', 'calculator', 'blocked storage']) {
  test(`pass invitation stays out of the way with ${state}`, async (t) => {
    const page = await localPage(t, { ...passClock, viewport: { width: 390, height: 844 } });
    if (state === 'mobile menu') await page.locator('header button').press('Enter');
    if (state === 'contact form') await page.locator('form input:not([type="hidden"])').first().focus();
    if (state === 'calculator') await page.locator('#preisrechner button').first().focus();
    if (state === 'blocked storage') {
      await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
        get() { throw new DOMException('Unavailable', 'SecurityError'); }
      }));
      await page.reload();
    }
    await page.clock.fastForward(8000);
    assert.equal(await page.locator('#pass').count(), 1);
    assert.ok(!(await page.locator('#pass').isVisible()));
  });
}

for (const width of [320, 1440]) {
  test(`pass page works without JavaScript at ${width}px, with all actions and no sticky bar`, async (t) => {
    const page = await localPage(t, { javaScriptEnabled: false, viewport: { width, height: 820 } });
    const { kundenkarte: card } = loadContentSync();
    assert.ok(!(await page.locator('#pass').isVisible()));
    const route = page.locator('footer a[href$="kundenkarte"]').first();
    await route.click();
    await page.waitForURL('**/kundenkarte');
    assert.equal(await page.locator('#kk-sticky, #pass').count(), 0);
    const main = page.locator('main');
    const normalize = (text) => text.replace(/\s+/gu, ' ').trim();
    const heading = normalize(await main.locator('h1').innerText());
    assert.ok(heading.includes(normalize(card.reward)));
    assert.ok(heading.includes(normalize(`${card.stampsRequired} ${card.wording.stamps}`)));
    for (const link of Object.values(card.links)) assert.ok(await main.locator(`a[href="${link}"]`).first().isVisible());
    assert.ok(await page.locator('footer a[href$="datenschutz"]').isVisible());
    const question = main.locator('summary').first();
    await question.press('Enter');
    assert.ok(await main.locator('details[open] p').first().isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
}

for (const state of ['open', 'restored']) {
  test(`finding 3: a tab kept ${state} across midnight stops offering new vouchers`, async (t) => {
    const page = await localPage(t, { clockAt: '2026-12-31T22:59:00Z' });
    const issue = page.getByRole('link', { name: /Bon erstellen/ });
    assert.ok(await issue.isVisible());
    if (state === 'open') await page.clock.fastForward(61_000);
    else {
      await page.clock.setSystemTime(new Date('2027-01-01T10:00:00Z'));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    }
    assert.equal(await issue.count(), 0);
    assert.match(await page.locator('#geraete-retter-praemie').innerText(), /gültigen Bon/);
  });
}

for (const mode of ['JavaScript disabled', 'Alpine missing']) {
  for (const action of ['click', 'Enter']) {
    test(`finding 1: ${action} cannot submit contact data with ${mode}`, async (t) => {
      const page = await localPage(t, { javaScriptEnabled: mode !== 'JavaScript disabled', blockAlpine: mode === 'Alpine missing' });
      const form = page.locator('#kontakt form');
      assert.ok(await page.locator('#kontakt a[href^="mailto:"]').isVisible());
      const navigations = [];
      page.on('request', (request) => {
        if (request.isNavigationRequest()) navigations.push(request.url());
      });
      await form.evaluate((element) => {
        for (const field of element.querySelectorAll('input, textarea')) {
          field.value = field.type === 'email' ? 'test@example.invalid' : 'private-test';
        }
      });
      if (action === 'click') await form.locator('button').click({ force: true });
      else {
        await form.locator('input[name=name]').focus();
        await form.locator('input[name=name]').press('Enter');
      }
      assert.deepEqual(navigations, []);
      assert.ok(await form.locator('button').isDisabled());
      assert.equal(await form.locator('input:enabled, textarea:enabled').count(), 0);
    });
  }
}

test('finding 1: finding 9: an initialized form prepares a complete local email draft', async (t) => {
  const page = await localPage(t);
  await page.evaluate(() => {
    if (!('navigation' in window)) throw new Error('Cannot intercept mail drafts in this browser.');
    const navigation = /** @type {EventTarget} */ (window.navigation);
    navigation.addEventListener('navigate', (event) => {
      if (!event.destination.url.startsWith('mailto:')) return;
      event.preventDefault();
      window.draft = event.destination.url;
    });
  });
  const form = page.locator('#kontakt form');
  const fields = {
    name: 'Local Test', email: 'test@example.invalid', phone: '+43 000 1234',
    device: 'Ä & Plus', message: 'Test message\nPlease call back.'
  };
  for (const [field, value] of Object.entries(fields)) await form.locator(`[name=${field}]`).fill(value);
  await form.locator('button').click();
  const draft = new URL(await page.evaluate(() => window.draft));
  assert.equal(draft.protocol, 'mailto:');
  const body = draft.searchParams.get('body');
  for (const value of Object.values(fields)) assert.ok(body.includes(value), `Missing ${value} in draft`);
  assert.equal(await form.locator('button').innerText(), 'E-Mail vorbereiten');
  const instructions = await form.getByRole('status').innerText();
  assert.ok(instructions.includes(draft.pathname));
  assert.match(instructions, /kein E-Mail-Programm/);
  assert.equal(new URL(page.url()).search, '');
});

async function chooseDevice(page, brand, model) {
  const calculator = page.locator('#preisrechner');
  await calculator.getByText(brand, { exact: true }).first().click();
  await calculator.getByText(model, { exact: true }).first().click();
  await calculator.getByRole('heading', { name: /Was sollen wir reparieren/ }).waitFor();
  return calculator;
}

test('finding 22: the landscape menu scrolls to the final actions and Escape returns focus', async (t) => {
  const page = await localPage(t, { viewport: { width: 667, height: 375 }, reducedMotion: 'reduce' });
  const toggle = page.locator('header button');
  const menu = page.getByRole('navigation', { name: 'Mobile Navigation' });
  assert.equal(await toggle.getAttribute('aria-label'), 'Menü öffnen');
  await toggle.press('Enter');
  await menu.waitFor();
  await menu.evaluate((nav) => { nav.scrollTop = nav.scrollHeight; });
  for (const selector of ['[href$="kundenkarte"]', '[href^="tel:"]']) {
    const box = await menu.locator(selector).boundingBox();
    assert.ok(box.y >= 64 && box.y + box.height <= 375, `${selector} ends at ${box.y + box.height}px`);
  }
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(await toggle.getAttribute('aria-label'), 'Menü schließen');
  await menu.locator('a').last().press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.getAttribute('aria-label'), 'Menü öffnen');
  assert.ok(await toggle.evaluate((button) => button === document.activeElement));
});

for (const path of ['impressum', 'datenschutz']) {
  test(`finding 32: ${path} retains every word, exposes headings and wraps working links`, async (t) => {
    const page = await localPage(t, { viewport: { width: 320, height: 760 }, javaScriptEnabled: false });
    await page.goto(new URL('/' + path + '/', page.url()).href);
    const source = loadContentSync()[path];
    const main = page.locator('main');
    const text = (value) => value.replace(/\s+/g, ' ').trim();
    assert.equal(text(await main.innerText()), text(source.headline + ' ' + source.content));
    const headings = source.content.split('\n').filter((line) => /^(?:\d+\) |Kontakt$|Unternehmensgegenstand$)/.test(line));
    assert.deepEqual(await main.getByRole('heading', { level: 2 }).allTextContents(), headings);
    assert.ok(await main.locator('p').count());
    for (const token of new Set(source.content.match(/https:\/\/[^\s<>"']+/g))) {
      const url = token.replace(/[.,;:!?]+$/, '');
      const parsed = URL.parse(url);
      if (!parsed || parsed.username || parsed.password || url.includes('\\')) continue;
      const link = main.getByRole('link', { name: url, exact: true }).first();
      assert.equal(await link.getAttribute('href'), url);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  });
}

for (const javaScriptEnabled of [false, true]) {
  test(`finding 31: repair FAQ opens and closes by keyboard with JavaScript ${javaScriptEnabled ? 'on' : 'off'}`, async (t) => {
    const page = await localPage(t, { javaScriptEnabled, viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
    const faq = page.locator('#faq');
    const first = loadContentSync().faq.items.find((item) => !item.topic);
    const question = faq.locator('summary, button').first();
    const answer = faq.getByText(first.answer, { exact: true }).first();
    assert.ok(!(await answer.isVisible()));
    await question.press('Enter');
    await answer.waitFor({ state: 'visible', timeout: 1500 });
    await page.keyboard.press('Space');
    await answer.waitFor({ state: 'hidden', timeout: 1500 });
  });
}

test('finding 30: model search filters each brand and handles no results, clear and Back', async (t) => {
  const page = await localPage(t, { viewport: { width: 320, height: 760 }, reducedMotion: 'reduce' });
  const calculator = page.locator('#preisrechner');
  const rows = JSON.parse(await page.locator('#repair-price-data').textContent());
  const brands = Map.groupBy(rows, (row) => row.brand);
  const search = calculator.getByRole('searchbox', { name: 'Modell suchen' });
  for (const [brand, group] of brands) {
    const models = [...new Set(group.map((row) => row.device))];
    await calculator.getByText(brand, { exact: true }).first().click();
    await calculator.locator('h3:focus').filter({ hasText: 'Welches Modell?' }).waitFor();
    assert.ok(await search.isVisible());
    assert.equal(await search.inputValue(), '');
    const choices = calculator.locator('#device-options button');
    assert.equal(await choices.count(), models.length);
    await search.fill('zzzz-kein-treffer');
    assert.equal(await choices.count(), 0);
    assert.match(await calculator.getByRole('status').innerText(), /Kein Modell gefunden/);
    assert.equal(await calculator.getByRole('link', { name: /Kontakt aufnehmen/ }).getAttribute('href'), '#kontakt');
    await calculator.getByRole('button', { name: 'Suche löschen' }).click();
    assert.ok(await search.evaluate((el) => el === document.activeElement));
    assert.equal(await choices.count(), models.length);
    const model = models.at(-1);
    const query = '  ' + model.toUpperCase() + '  ';
    await search.fill(query);
    assert.equal(await choices.count(), models.filter((value) => value.toUpperCase().includes(model.toUpperCase())).length);
    await calculator.getByText(model, { exact: true }).first().click();
    await calculator.getByRole('button', { name: 'Zurück zur Modellwahl', exact: true }).click();
    assert.equal(await search.inputValue(), query);
    assert.ok(await calculator.evaluate((section) => section.scrollWidth <= section.clientWidth));
    await calculator.getByRole('button', { name: 'Zurück zur Markenwahl', exact: true }).click();
  }
});

test('finding 23: keyboard selection and Back focus the active step, then the contact action', async (t) => {
  const page = await localPage(t, { viewport: { width: 390, height: 780 }, reducedMotion: 'reduce' });
  const calculator = page.locator('#preisrechner');
  const select = async (label, key = 'Tab') => {
    await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    const focused = calculator.locator(':focus').filter({ hasText: label });
    await focused.waitFor();
    const box = await focused.boundingBox();
    assert.ok(box.y >= 64 && box.y + box.height <= 780, 'new focus should be immediately visible');
  };
  await calculator.getByRole('button').first().press('Enter');
  await calculator.locator('h3:focus').filter({ hasText: 'Welches Modell?' }).waitFor();
  await select('Welche Marke', 'Shift+Tab');
  await select('Welches Modell?');
  await page.keyboard.press('Tab');
  assert.ok(await calculator.locator('input[type="search"]:focus').isVisible());
  await select('Was sollen wir reparieren?');
  await select('Welches Modell?', 'Shift+Tab');
  await page.keyboard.press('Tab');
  assert.ok(await calculator.locator('input[type="search"]:focus').isVisible());
  await select('Was sollen wir reparieren?');
  await select('Fertig ausgewählt');
  await page.keyboard.press('Tab');
  assert.equal(await calculator.locator('a:focus').getAttribute('href'), '#kontakt');
});

test('finding 24: input edges and keyboard outlines contrast with their surrounding panels', async (t) => {
  const page = await localPage(t, { reducedMotion: 'reduce' });
  const contrast = (element, edge) => {
    let panel = element.parentElement;
    while (getComputedStyle(panel).backgroundColor === 'rgba(0, 0, 0, 0)') panel = panel.parentElement;
    const canvas = document.createElement('canvas').getContext('2d');
    const luminance = (color) => {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(canvas.getImageData(0, 0, 1, 1).data, (value) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(element);
    if (style[edge + 'Style'] === 'none' || !parseFloat(style[edge + 'Width'])) return 1;
    const background = luminance(getComputedStyle(panel).backgroundColor);
    const foreground = luminance(style[edge + 'Color']);
    return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
  };
  await page.keyboard.press('Tab');
  const fields = await page.locator('#kontakt :is(input,textarea)').all();
  assert.ok(fields.length);
  for (const field of fields) {
    const ratio = await field.evaluate(contrast, 'borderTop');
    assert.ok(ratio >= 3, `input edge contrast ${ratio.toFixed(2)}:1`);
  }
  const calculator = page.locator('#preisrechner');
  const firstBrand = calculator.getByRole('button').first();
  await firstBrand.press('Enter');
  await calculator.locator('h3:focus').waitFor();
  await page.keyboard.press('Tab');
  const search = calculator.getByRole('searchbox');
  assert.ok(await search.evaluate(contrast, 'borderTop') >= 3);
  assert.ok(await search.evaluate(contrast, 'outline') >= 3);
  await page.keyboard.press('Tab');
  const model = calculator.locator('button:focus');
  for (const element of [model, ...fields]) {
    await element.focus();
    await element.evaluate((item) => Promise.all(item.getAnimations().map((animation) => animation.finished)));
    const ratio = await element.evaluate(contrast, 'outline');
    assert.ok(ratio >= 3, `focus outline contrast ${ratio.toFixed(2)}:1`);
  }
});

test('finding 25: one rated review is accessible and focus or manual pause stops rotation', async (t) => {
  const page = await localPage(t, { clockAt: '2026-12-01T10:00:00Z', sample: true });
  const section = page.locator('#bewertungen');
  const items = carouselItems;
  assert.equal(await section.locator('article').count(), items.length);
  const active = section.getByRole('article');
  assert.equal(await active.count(), 1);
  const current = async () => {
    const index = await section.locator('article').evaluateAll((slides) =>
      slides.findIndex((slide) => slide.getAttribute('aria-hidden') !== 'true'));
    assert.ok((await active.textContent()).includes(`${items[index].rating} von 5 Sternen`));
    return index;
  };
  const next = section.getByRole('button', { name: 'Nächste Rezension' });
  await next.focus();
  const initial = await current();
  await page.clock.fastForward(6000);
  assert.equal(await current(), initial);
  await next.press('Enter');
  const selected = await current();
  assert.equal(selected, (initial + 1) % items.length);
  const pause = section.getByRole('button', { name: 'Automatisches Weiterblättern pausieren' });
  await pause.press('Enter');
  await page.locator('#kontakt input').first().focus();
  await page.clock.fastForward(6000);
  assert.equal(await current(), selected);
  await section.getByRole('button', { name: 'Rezensionen automatisch weiterblättern' }).press('Enter');
  await page.locator('#kontakt input').first().focus();
  await page.clock.fastForward(6000);
  assert.equal(await current(), (selected + 1) % items.length);
});

test('finding 26: marketplace preview refers visitors to Willhaben for availability', async (t) => {
  const page = await localPage(t, { viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  const offers = page.locator('#handy-kaufen');
  const copy = await offers.textContent();
  assert.equal(await page.locator('#bewertungen article').count(), reviews.items.length);
  assert.equal(await offers.locator('article').count(), willhaben.offers.length);
  assert.doesNotMatch(copy, /Live-Sync|aktuelle Anzeigen|live synchronisiert/i);
  assert.match(copy, /Verfügbarkeit.*auf Willhaben prüfen/);
  const date = absoluteDate(willhaben.verifiedOn);
  if (date) assert.ok(copy.includes('Angebotsstand vom ' + date));
  else assert.ok(!copy.includes('Angebotsstand vom'));
  assert.ok(!copy.includes('Zuletzt geprüft am'));
});

for (const width of [320, 390, 1280]) {
  test(`finding 4: repair and offer prices and delivery text fit at ${width}px`, async (t) => {
    const page = await localPage(t, { viewport: { width, height: 800 }, reducedMotion: 'reduce', sample: true });
    assert.ok(await page.locator('#handy-kaufen article').count());
    const prices = JSON.parse(await page.locator('#repair-price-data').textContent());
    if (sampleServer) {
      const release = await localPage(t, { viewport: { width, height: 800 }, reducedMotion: 'reduce' });
      const published = JSON.parse(await release.locator('#repair-price-data').textContent());
      assert.equal(prices.length, published.length, 'sample preview must retain the release quote count');
      assert.deepEqual(prices, published, 'sample preview must retain every release quote');
    }
    const sample = prices.find((row) => row.device === 'iPhone 11 Pro Max' && row.repair === 'Klingeltonlautsprecher') ?? prices[0];
    const calculator = await chooseDevice(page, sample.brand, sample.device);
    const button = calculator.getByRole('button').filter({ has: page.getByText(sample.repair, { exact: true }) });
    assert.ok((await button.innerText()).includes(sample.price));
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      const failures = [];
      const cards = document.querySelectorAll('#preisrechner button:has([x-text="repair.price"]), #handy-kaufen article');
      for (const card of cards) {
        const bounds = card.getBoundingClientRect();
        for (const part of card.querySelectorAll('h3, p, dd, dt, span')) {
          const range = document.createRange();
          range.selectNodeContents(part);
          if (Array.from(range.getClientRects()).some((line) => line.left < bounds.left - 1 || line.right > bounds.right + 1)
              || part.scrollWidth > part.clientWidth + 1) failures.push(part.textContent.trim());
        }
      }
      return [...new Set(failures)];
    });
    assert.deepEqual(overflow, []);
    await button.click();
    const confirmation = calculator.getByRole('group', { name: /Fertig ausgewählt/i });
    assert.ok((await confirmation.textContent()).includes(sample.repair));
    await confirmation.getByRole('link', { name: /Kontakt aufnehmen/ }).click();
    assert.equal(new URL(page.url()).hash, '#kontakt');
  });
}

for (const [at, issuing] of [['2026-12-31T22:59:59Z', true], ['2026-12-31T23:00:00Z', false]]) {
  test(`finding 3: phone exclusion and tablet voucher guidance at ${at}`, async (t) => {
    const page = await localPage(t, { at });
    const prices = JSON.parse(await page.locator('#repair-price-data').textContent());
    const phone = prices.find((row) => row.device === 'iPhone 15') ?? prices[0];
    const calculator = await chooseDevice(page, phone.brand, phone.device);
    assert.doesNotMatch(await calculator.innerText(), /50\s*%|Geräte-Retter-Prämie/);
    for (const id of ['#geraete-retter-praemie', '#faq']) {
      const copy = await page.locator(id).textContent();
      assert.match(copy, /Smartphones und Mobiltelefone sind ausgeschlossen/);
      assert.match(copy, /Tablets/);
      assert.match(copy, /31\. Dezember 2026/);
      assert.match(copy, /drei Wochen/);
    }
    const details = page.locator('#geraete-retter-praemie');
    assert.equal(await details.getByRole('link', { name: /Bon erstellen/ }).count(), Number(issuing));
    assert.match(await details.innerText(), /gültigen Bon/);
  });
}
