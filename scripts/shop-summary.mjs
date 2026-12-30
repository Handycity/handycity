import fs from 'node:fs/promises';
import { loadContentSync } from '../src/lib/content-store.mjs';
import { formatHoursLine } from '../src/lib/hours.mjs';

export async function writeShopSummary({ dir }) {
  const template = await fs.readFile('src/data/llms-template.txt', 'utf8');
  const { company, hours, willhaben } = loadContentSync();
  const { street, zip, city, country } = company.address;
  const values = {
    name: company.name,
    city,
    address: `${company.legalName}, ${street}, ${zip} ${city}, ${country === 'AT' ? 'Österreich' : country}.`,
    phone: company.phone,
    email: company.email,
    hours: formatHoursLine(hours, { separator: ', ' }) || 'Geschlossen',
    map: company.map.placeUrl,
    shop: willhaben.url
  };
  const summary = template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]);
  await fs.writeFile(new URL('llms.txt', dir), summary);
}
