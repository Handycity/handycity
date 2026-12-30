/**
 * Canonicalisation for repair-price entries.
 *
 * The price table is assembled from two sources with different conventions:
 * the curated entries in calculator.yaml ("€70", iPads filed under Apple) and
 * the phone-expert import ("70", a made-up "iPad" brand, a handful of typos).
 * Left alone they produce visibly duplicated devices and mixed price formats
 * in the calculator, so everything is funnelled through here before it is
 * written to content.
 */

// The scrape files iPads under their own "brand"; the curated data has always
// filed them under Apple, which is also what the brand logo map expects.
const BRAND_ALIASES = new Map([
  ['ipad', 'Apple']
]);

// Casing slips in the source data. Applied as whole-word replacements so
// "Apple Iphone 11" and "Apple iPhone 11" stop being two different devices.
const DEVICE_WORD_FIXES = [
  [/\bIphone\b/g, 'iPhone'],
  [/\bIPhone\b/g, 'iPhone'],
  [/\bIpad\b/g, 'iPad'],
  [/\bIPad\b/g, 'iPad'],
  [/\bIpod\b/g, 'iPod']
];

// Typos and spelling variants observed in the imported data. Keys are compared
// case-insensitively after whitespace collapsing.
const REPAIR_ALIASES = new Map([
  ['kameragals', 'Kameraglas'],
  ['laut/leiste taste', 'Laut/Leise Taste'],
  ['ein ausschaltknopf/blitz', 'Ein/Ausschaltknopf/Blitz'],
  ['ein/ausschaltknopf/blitz', 'Ein/Ausschaltknopf/Blitz'],
  ['lcd außen', 'LCD Außen'],
  ['lcd innen', 'LCD Innen']
]);

// Prices the owner writes by hand that must survive untouched.
const PASSTHROUGH_PRICE = /^(?:ab\s+)?€\s?\d+(?:[.,]\d{1,2})?$|^Preis auf Anfrage$/i;

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeBrand(brand) {
  const cleaned = collapse(brand);
  return BRAND_ALIASES.get(cleaned.toLowerCase()) ?? cleaned;
}

export function normalizeDevice(device) {
  let cleaned = collapse(device);
  for (const [pattern, replacement] of DEVICE_WORD_FIXES) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned;
}

export function normalizeRepair(repair) {
  const cleaned = collapse(repair);
  return REPAIR_ALIASES.get(cleaned.toLowerCase()) ?? cleaned;
}

/**
 * Returns the canonical price string, or '' when the entry carries no usable
 * price. Bare numbers from the import get the € the rest of the table uses.
 */
export function normalizePrice(price) {
  const cleaned = collapse(price).replace(/^EUR\s*/i, '€');
  if (!cleaned) return '';
  if (PASSTHROUGH_PRICE.test(cleaned)) return cleaned.replace(/€\s+/, '€');
  if (/^\d+(?:[.,]\d{1,2})?$/.test(cleaned)) return `€${cleaned}`;
  return cleaned;
}

export function entryKey(entry) {
  return [normalizeBrand(entry.brand), normalizeDevice(entry.device), normalizeRepair(entry.repair)]
    .map((part) => part.toLowerCase())
    .join('::');
}

// Record removals by canonical key, so a later import cannot restore them.
// Explicitly re-adding a price through either owner editor clears its exclusion.
export function trackPriceRemovals(calculator, before) {
  const present = new Set(calculator.prices.map(entryKey));
  const exclusions = new Map();
  for (const row of [...(calculator.excludedPrices ?? []), ...before]) {
    const key = entryKey(row);
    if (!present.has(key)) {
      const { brand, device, repair } = row;
      exclusions.set(key, { brand, device, repair });
    }
  }
  if (exclusions.size || calculator.excludedPrices) calculator.excludedPrices = [...exclusions.values()];
}

/**
 * Normalises every entry, drops those without a price, and collapses
 * duplicates. Pass owner entries first so their quotes always take priority.
 *
 * @returns {{ entries: object[], stats: object }}
 */
export function normalizePriceList(entries) {
  const stats = { input: 0, droppedNoPrice: 0, deduped: 0, changed: 0 };
  const byKey = new Map();

  for (const raw of Array.isArray(entries) ? entries : []) {
    stats.input += 1;

    const normalized = {
      brand: normalizeBrand(raw?.brand),
      device: normalizeDevice(raw?.device),
      repair: normalizeRepair(raw?.repair),
      price: normalizePrice(raw?.price),
      ...(raw?.pendingReview === true ? { pendingReview: true } : {})
    };

    if (!normalized.brand || !normalized.device || !normalized.repair || !normalized.price) {
      stats.droppedNoPrice += 1;
      continue;
    }

    if (
      normalized.brand !== collapse(raw?.brand) ||
      normalized.device !== collapse(raw?.device) ||
      normalized.repair !== collapse(raw?.repair) ||
      normalized.price !== collapse(raw?.price)
    ) {
      stats.changed += 1;
    }

    const key = entryKey(normalized);
    if (byKey.has(key)) stats.deduped += 1;
    else byKey.set(key, normalized);
  }

  const entriesOut = [...byKey].sort(([left], [right]) => left.localeCompare(right, 'de')).map(([, row]) => row);

  stats.output = entriesOut.length;
  return { entries: entriesOut, stats };
}
