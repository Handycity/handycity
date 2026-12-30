/**
 * Everything the site knows about the Stempari campaign, in one place.
 *
 * The campaign JSON is third-party input from a provider who is also a local
 * competitor. Nothing from it reaches the content store or a page without
 * passing campaignPreviewSchema first, and nothing from it ever overwrites
 * customer-facing copy: differences are reported, a human decides.
 */
import crypto from 'node:crypto';
import { readLimited } from './read-limited.mjs';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { formatEuro, stempariLinks } from '../../src/lib/kundenkarte.mjs';

export const API_BASE = 'https://api.stempari.at/api/v1';
export const SNAPSHOT_PATH = 'src/data/stempari/campaign.json';
// In src/assets rather than public/: the card shows this logo at ~48 px, and
// only files Astro imports go through its image pipeline. The provider's copy
// is 416×360 and ~145 KB; served from public/ it would ship unresized.
export const LOGO_PATH = 'src/assets/kundenkarte/karten-logo.png';

const FETCH_TIMEOUT_MS = Number(process.env.STEMPARI_TIMEOUT_MS) || 8000;
const MAX_JSON_BYTES = 256 * 1024;
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_IMAGE_EDGE = 2048;
const USER_AGENT = 'handycity.at content sync';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb colour');
const text = (max) => z.string().max(max);

// Card images come from the provider's API or its Supabase storage bucket.
// Anything else in logo_url is refused rather than fetched: the URL is chosen
// by whoever controls the campaign, and the bytes end up on our domain.
const IMAGE_HOSTS = [/^[a-z0-9]{20}\.supabase\.co$/, /^api\.stempari\.at$/];

const imageUrl = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && IMAGE_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}, 'must be an https URL on the provider image host allow-list');

const cardField = z.object({
  key: z.string().max(64),
  label: text(200),
  value: text(4000)
});

/** Only the parts of preview.json this site reads. Unknown keys are dropped. */
export const campaignPreviewSchema = z.object({
  campaign_id: z.uuid(),
  status: z.string().max(32),
  organization_name: text(200),
  description: text(200),
  branding: z.object({
    background_color: hexColor,
    foreground_color: hexColor,
    label_color: hexColor,
    logo_url: imageUrl
  }),
  fields: z.object({
    header: z.array(cardField).max(10),
    primary: z.array(cardField).max(10),
    secondary: z.array(cardField).max(10),
    auxiliary: z.array(cardField).max(10),
    back: z.array(cardField).max(30)
  })
});

export class RemoteUnavailableError extends Error {}

export function previewUrl(campaignId) {
  return `${API_BASE}/campaigns/${campaignId}/preview.json`;
}

async function request(url, label) {
  try {
    return await fetch(url, {
      headers: { 'user-agent': USER_AGENT },
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
  } catch (error) {
    const reason = error.name === 'TimeoutError' ? `no answer within ${FETCH_TIMEOUT_MS} ms` : error.message;
    throw new RemoteUnavailableError(`${label}: ${reason}`);
  }
}

/**
 * @returns {Promise<unknown>} parsed but unvalidated JSON.
 * @throws {RemoteUnavailableError} when the provider cannot be reached or does
 *   not answer with JSON — callers fall back to the committed snapshot.
 */
export async function loadPreview(campaignId) {
  // A local file stands in for the API in tests, so they never touch the live
  // campaign and never depend on the network.
  if (process.env.STEMPARI_PREVIEW_FILE) {
    return JSON.parse(await fs.readFile(process.env.STEMPARI_PREVIEW_FILE, 'utf8'));
  }
  if (process.env.STEMPARI_OFFLINE === '1') {
    throw new RemoteUnavailableError('STEMPARI_OFFLINE=1 is set');
  }

  const url = previewUrl(campaignId);
  const response = await request(url, 'campaign preview');
  if (!response.ok) {
    throw new RemoteUnavailableError(`campaign preview: HTTP ${response.status}`);
  }
  // A maintenance page or a proxy error arrives as HTML with status 200.
  if (!/^application\/json\b/i.test(response.headers.get('content-type') || '')) {
    throw new RemoteUnavailableError(`campaign preview: unexpected content type "${response.headers.get('content-type')}"`);
  }

  const body = await readLimited(response, MAX_JSON_BYTES, 'campaign preview');
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new RemoteUnavailableError('campaign preview: body is not valid JSON');
  }
}

function findField(preview, group, key) {
  const field = preview.fields[group].find((entry) => entry.key === key);
  if (!field) {
    throw new Error(`card field ${group}.${key} is missing; the provider changed the card layout`);
  }
  return field;
}

function firstUrl(value) {
  return value.match(/https:\/\/\S+/)?.[0] ?? null;
}

/**
 * Reduces a validated preview to the facts this site compares against. This
 * is also what the snapshot stores, so a snapshot diff in review shows exactly
 * what changed on the card and nothing else.
 */
export function extractFacts(preview) {
  const balance = findField(preview, 'header', 'balance');
  const customer = findField(preview, 'secondary', 'customer');
  const reward = findField(preview, 'secondary', 'reward');
  const remaining = findField(preview, 'auxiliary', 'remaining');
  const about = findField(preview, 'back', 'about');
  const terms = findField(preview, 'back', 'terms');
  const account = findField(preview, 'back', 'account');

  const stampsRequired = Number(balance.value.match(/^\s*\d+\s*\/\s*(\d+)\s*$/)?.[1]);
  if (!Number.isInteger(stampsRequired)) {
    throw new Error(`card balance "${balance.value}" is not in the form "0/6"`);
  }

  return {
    campaignId: preview.campaign_id,
    status: preview.status,
    organizationName: preview.organization_name,
    programName: preview.description,
    colors: {
      label: preview.branding.label_color.toLowerCase(),
      background: preview.branding.background_color.toLowerCase(),
      foreground: preview.branding.foreground_color.toLowerCase()
    },
    stampsRequired,
    reward: reward.value.trim(),
    labels: {
      balance: balance.label,
      customer: customer.label,
      reward: reward.label,
      remaining: remaining.label
    },
    about: about.value,
    terms: terms.value,
    termsUrl: firstUrl(terms.value),
    selfServiceUrl: firstUrl(account.value),
    logoUrl: preview.branding.logo_url
  };
}

// --- Reading the rules out of the provider's prose -------------------------
//
// The provider stores the rules only as owner-written sentences, in two
// places (card back "So funktioniert's" and "Bedingungen") that need not agree
// with each other. This parser recognises the sentence shapes in use. A clause
// that mentions stamps with a number but fits none of them is reported as
// unrecognised, so a reworded rule fails the check instead of passing it.

// Not \b: without the u flag JavaScript treats "ü" as a non-word character, so
// \b never matches in front of "über".
const AMOUNT = /(?:^|\s)(ab|über|ueber)\s+(\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR|Euro)/i;
const STAMPS = /\b(\d+)\s+Stempel(?!n)/i;
const THRESHOLD = /\b(?:bei|ab)\s+(\d+)\s+Stempeln\b/i;

function splitClauses(prose) {
  return prose
    .split(/\n+|[.;]\s+|,\s+/)
    .map((clause) => clause.trim())
    .filter(Boolean);
}

export function parseRules(prose) {
  const rules = { earn: [], thresholds: [], bonuses: {}, unrecognised: [] };

  for (const clause of splitClauses(prose)) {
    const amount = clause.match(AMOUNT);
    const stamps = clause.match(STAMPS);
    const threshold = clause.match(THRESHOLD);

    // Account for every number in a recognised rule. Additional conditions
    // may use different wording, e.g. "3 Extra-Stempel" or "3 weitere".
    const remaining = amount && stamps ? clause.replace(AMOUNT, '').replace(STAMPS, '')
      : threshold ? clause.replace(THRESHOLD, '') : clause.replace(STAMPS, '');
    if ((stamps || threshold) && /\d/.test(remaining)) {
      rules.unrecognised.push(clause);
      continue;
    }

    if (amount && stamps) {
      rules.earn.push({
        comparison: amount[1].toLowerCase() === 'ab' ? 'ab' : 'über',
        amount: Number(amount[2].replace(',', '.')),
        stamps: Number(stamps[1])
      });
    } else if (threshold) {
      rules.thresholds.push(Number(threshold[1]));
    } else if (stamps && /einlad|empfehl|freund/i.test(clause)) {
      rules.bonuses.empfehlung = Number(stamps[1]);
    } else if (stamps && /geburtstag/i.test(clause)) {
      rules.bonuses.geburtstag = Number(stamps[1]);
    } else if (/\d/.test(clause) && /stempel/i.test(clause)) {
      rules.unrecognised.push(clause);
    }
  }

  rules.earn.sort((left, right) => left.amount - right.amount);
  return rules;
}

// --- Comparison -------------------------------------------------------------

function describeEarn(rules) {
  return rules.length
    ? rules.map((rule) => `${rule.comparison} ${formatEuro(rule.amount)} = ${rule.stamps}`).join(', ')
    : '(keine)';
}

function sameEarn(left, right) {
  return JSON.stringify(left.map(({ comparison, amount, stamps }) => [comparison, amount, stamps])) ===
    JSON.stringify(right.map(({ comparison, amount, stamps }) => [comparison, amount, stamps]));
}

const squash = (value) => String(value).replace(/\s+/g, ' ').trim();

/**
 * Compares the published page with what the card says.
 *
 * Errors are differences a customer could hold us to: the rules, the reward,
 * the stamp count, and links that lead to a different campaign. Warnings are
 * presentation (colour, labels, programme name), which a customer cannot be
 * misled by, so they must not block an owner's content update.
 *
 * @returns {{ errors: string[], warnings: string[] }} messages in German, for the owner.
 */
export function compareWithCard(kundenkarte, facts, { brandColor } = {}) {
  const errors = [];
  const warnings = [];

  if (facts.campaignId !== kundenkarte.provider.campaignId) {
    errors.push(`Kampagnen-ID: Seite verweist auf ${kundenkarte.provider.campaignId}, Stempari liefert ${facts.campaignId}.`);
  }
  if (facts.status !== 'active') {
    errors.push(`Die Kampagne ist bei Stempari nicht aktiv (Status „${facts.status}“). Die Seite wirbt für eine Anmeldung, die nicht funktioniert.`);
  }

  if (squash(kundenkarte.reward) !== squash(facts.reward)) {
    errors.push(`Prämie: Seite sagt „${kundenkarte.reward}“, Karte sagt „${facts.reward}“.`);
  }
  if (kundenkarte.stampsRequired !== facts.stampsRequired) {
    errors.push(`Stempel bis zur Prämie: Seite sagt ${kundenkarte.stampsRequired}, Karte sagt ${facts.stampsRequired}.`);
  }

  const pageEarn = [...kundenkarte.stampRules].sort((left, right) => left.amount - right.amount);
  const pageBonuses = Object.fromEntries(kundenkarte.bonusRules.map((rule) => [rule.type, rule.stamps]));

  for (const [label, prose, checkBonuses] of [
    ['„So funktioniert’s“ auf der Karte', facts.about, false],
    ['Bedingungen auf der Karte', facts.terms, true]
  ]) {
    const parsed = parseRules(prose);

    if (!sameEarn(pageEarn, parsed.earn)) {
      errors.push(`Stempelregeln (${label}): Seite sagt ${describeEarn(pageEarn)}, Karte sagt ${describeEarn(parsed.earn)}.`);
    }
    for (const threshold of parsed.thresholds) {
      if (threshold !== kundenkarte.stampsRequired) {
        errors.push(`Stempel bis zur Prämie (${label}): Seite sagt ${kundenkarte.stampsRequired}, Text sagt ${threshold}.`);
      }
    }
    for (const clause of parsed.unrecognised) {
      errors.push(`${label} enthält eine Regel, die der Abgleich nicht versteht: „${clause}“. Bitte prüfen und den Abgleich in scripts/lib/stempari.mjs erweitern.`);
    }
    if (checkBonuses) {
      for (const type of new Set([...Object.keys(pageBonuses), ...Object.keys(parsed.bonuses)])) {
        if (pageBonuses[type] !== parsed.bonuses[type]) {
          errors.push(`Bonus „${type}“ (${label}): Seite sagt ${pageBonuses[type] ?? 'keiner'}, Karte sagt ${parsed.bonuses[type] ?? 'keiner'}.`);
        }
      }
    }
  }

  for (const [key, destination] of Object.entries(stempariLinks(facts.campaignId))) {
    if (kundenkarte.links[key] !== destination) {
      errors.push(`Link „${key}“ führt nicht zur vorgesehenen Seite dieser Stempari-Kampagne.`);
    }
  }
  if (facts.termsUrl && facts.termsUrl !== kundenkarte.links.terms) {
    errors.push(`Link zu den Bedingungen: Seite verlinkt ${kundenkarte.links.terms}, Karte nennt ${facts.termsUrl}.`);
  }
  if (facts.selfServiceUrl && facts.selfServiceUrl !== kundenkarte.links.selfService) {
    errors.push(`Link „Meine Karten“: Seite verlinkt ${kundenkarte.links.selfService}, Karte nennt ${facts.selfServiceUrl}.`);
  }

  if (squash(kundenkarte.programName) !== squash(facts.programName)) {
    warnings.push(`Name der Karte: Seite sagt „${kundenkarte.programName}“, Karte sagt „${facts.programName}“.`);
  }
  for (const [key, label] of Object.entries(kundenkarte.card.labels)) {
    if (squash(label).toLowerCase() !== squash(facts.labels[key]).toLowerCase()) {
      warnings.push(`Beschriftung „${key}“ in der Vorschau: Seite sagt „${label}“, Karte sagt „${facts.labels[key]}“.`);
    }
  }
  if (brandColor && facts.colors.label !== brandColor.toLowerCase()) {
    warnings.push(`Beschriftungsfarbe der Karte ist ${facts.colors.label}, die Markenfarbe ist ${brandColor} (siehe DECISIONS.md). Bitte bei Stempari ändern.`);
  }

  return { errors, warnings };
}

/** The brand colour as the site defines it, so the check cannot disagree with the CSS. */
export async function readBrandColor(cssPath = 'src/styles/global.css') {
  const css = await fs.readFile(cssPath, 'utf8');
  const match = css.match(/--color-brand:\s*(#[0-9a-fA-F]{6})\s*;/);
  if (!match) throw new Error(`--color-brand not found in ${cssPath}`);
  return match[1].toLowerCase();
}

// --- Images -----------------------------------------------------------------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Chunks that affect how the image looks. Text, EXIF and timestamp chunks are
// dropped: they are invisible, but they would be published on our domain
// verbatim, and the sender is not us.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'IDAT', 'IEND']);

/**
 * Validates a PNG and returns it without ancillary metadata.
 * @returns {{ bytes: Buffer, width: number, height: number }}
 */
export function sanitizePng(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('logo is not a PNG (Apple Wallet only accepts PNG, so this is also wrong on the card)');
  }

  const kept = [PNG_SIGNATURE];
  let offset = 8;
  let width = 0;
  let height = 0;
  let sawEnd = false;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > buffer.length) throw new Error(`PNG chunk ${type} is truncated`);

    if (type === 'IHDR') {
      width = buffer.readUInt32BE(offset + 8);
      height = buffer.readUInt32BE(offset + 12);
    }
    if (PNG_KEEP.has(type)) kept.push(buffer.subarray(offset, end));
    offset = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }

  if (!sawEnd) throw new Error('PNG has no IEND chunk');
  if (!width || !height || width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE) {
    throw new Error(`PNG is ${width}×${height}; expected 1–${MAX_IMAGE_EDGE} px per side`);
  }

  return { bytes: Buffer.concat(kept), width, height };
}

/** @returns {Promise<{ bytes: Buffer, sha256: string }>} the image exactly as served. */
export async function downloadImage(url) {
  imageUrl.parse(url);
  const response = await request(url, 'card logo');
  if (!response.ok) throw new RemoteUnavailableError(`card logo: HTTP ${response.status}`);
  if (!/^image\/png\b/i.test(response.headers.get('content-type') || '')) {
    throw new Error(`card logo has content type "${response.headers.get('content-type')}", expected image/png`);
  }
  const bytes = await readLimited(response, MAX_IMAGE_BYTES, 'card logo');
  return { bytes, sha256: sha256(bytes) };
}

export function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
