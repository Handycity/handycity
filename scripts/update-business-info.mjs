import { applyIfSet, failOnValidationErrors, readContent, writeContent } from './lib/content-admin.mjs';

const { content } = await readContent();

applyIfSet(content.hero, 'kicker', process.env.HERO_KICKER);
applyIfSet(content.hero, 'headline', process.env.HERO_HEADLINE);
applyIfSet(content.hero, 'subheadline', process.env.HERO_SUBHEADLINE);
applyIfSet(content.hero.ctaPrimary, 'text', process.env.HERO_PRIMARY_TEXT);
applyIfSet(content.hero.ctaPrimary, 'href', process.env.HERO_PRIMARY_HREF);
applyIfSet(content.hero.ctaSecondary, 'text', process.env.HERO_SECONDARY_TEXT);
applyIfSet(content.hero.ctaSecondary, 'href', process.env.HERO_SECONDARY_HREF);

const previousPhone = content.company.phone;
applyIfSet(content.company, 'phone', process.env.COMPANY_PHONE);
if (previousPhone !== content.company.phone) {
  content.company.phoneDisplay = content.company.phone;
  for (const cta of [content.hero.ctaPrimary, content.hero.ctaSecondary]) {
    if (cta.href === `tel:${previousPhone.replace(/\s/g, '')}`) {
      cta.href = `tel:${content.company.phone.replace(/\s/g, '')}`;
    }
  }
}
applyIfSet(content.company, 'phoneDisplay', process.env.COMPANY_PHONE_DISPLAY);
applyIfSet(content.company, 'email', process.env.COMPANY_EMAIL);
const original = { ...content.company.address };
applyIfSet(content.company.address, 'street', process.env.COMPANY_STREET);
applyIfSet(content.company.address, 'zip', process.env.COMPANY_ZIP);
applyIfSet(content.company.address, 'city', process.env.COMPANY_CITY);
const moved = ['street', 'zip', 'city'].some((key) => original[key] !== content.company.address[key]);
const lat = process.env.COMPANY_LAT?.trim();
const lng = process.env.COMPANY_LNG?.trim();
if (moved || lat || lng) {
  if (!lat || !lng || ![lat, lng].every((n) => /^-?\d+(?:\.\d+)?$/.test(n))
      || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) {
    throw new Error('Provide both valid map coordinates (COMPANY_LAT and COMPANY_LNG) when changing the address.');
  }
  content.company.geo = { lat: Number(lat), lng: Number(lng) };
  content.company.map.placeUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
applyIfSet(content.company.map, 'placeUrl', process.env.COMPANY_MAP_URL);

applyIfSet(content.site, 'title', process.env.SITE_TITLE);
applyIfSet(content.site, 'description', process.env.SITE_DESCRIPTION);

failOnValidationErrors(content);
await writeContent(content);
console.log('Updated business and hero content.');
