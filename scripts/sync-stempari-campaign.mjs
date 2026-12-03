#!/usr/bin/env node
/**
 * Keeps the loyalty-card copy on handycity.at and the live Stempari campaign
 * honest with each other.
 *
 *   npm run stempari:sync    # refresh the snapshot and the mirrored card logo
 *   npm run stempari:check   # compare page and card; non-zero on rule drift
 *
 * Neither mode writes customer-facing copy. When the card and the page
 * disagree, the check says so and a human decides which side is right: the
 * card's terms are what a customer is promised at the till, and the provider
 * controls that text, so silently copying it onto our page would let a third
 * party edit our site.
 *
 * Neither mode is part of `npm run build`. The build reads only committed
 * files, so it cannot be broken or slowed by the provider and produces the
 * same site for the same commit. A failed or slow fetch falls back to the
 * committed snapshot, which is the last state a human reviewed.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { readContent } from './lib/content-admin.mjs';
import {
  LOGO_PATH,
  RemoteUnavailableError,
  SNAPSHOT_PATH,
  campaignPreviewSchema,
  compareWithCard,
  downloadImage,
  extractFacts,
  loadPreview,
  previewUrl,
  readBrandColor,
  sanitizePng
} from './lib/stempari.mjs';

const checkOnly = process.argv.includes('--check');
const inActions = process.env.GITHUB_ACTIONS === 'true';
const summary = [];

function annotate(level, message) {
  // Workflow annotations surface on the run page, where the owner looks first.
  if (inActions) console.log(`::${level} title=Kundenkarte::${message.replace(/\r?\n/g, ' ')}`);
  else console[level === 'error' ? 'error' : 'warn'](`${level === 'error' ? 'FEHLER' : 'Hinweis'}: ${message}`);
  summary.push(`- ${level === 'error' ? '❌' : '⚠️'} ${message}`);
}

async function writeSummary(title) {
  if (!process.env.GITHUB_STEP_SUMMARY || !summary.length) return;
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `### ${title}\n\n${summary.join('\n')}\n\n`);
}

async function readSnapshot() {
  try {
    return JSON.parse(await fs.readFile(SNAPSHOT_PATH, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * @returns {Promise<{ facts: object } | { unavailable: string }>}
 * Validation failures are not "unavailable": a provider that answers with a
 * different shape has changed something we rely on, and that needs a person.
 */
async function loadLiveFacts(campaignId) {
  let raw;
  try {
    raw = await loadPreview(campaignId);
  } catch (error) {
    if (error instanceof RemoteUnavailableError) return { unavailable: error.message };
    throw error;
  }

  const parsed = campaignPreviewSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`Stempari campaign JSON failed validation:\n- ${issues.join('\n- ')}`);
  }
  return { facts: extractFacts(parsed.data) };
}

async function mirrorLogo(facts, previous) {
  const { bytes, sha256 } = await downloadImage(facts.logoUrl);
  const target = LOGO_PATH;
  const unchanged = previous?.sourceSha256 === sha256 && (await fs.stat(target).catch(() => null));
  if (unchanged) return previous;

  const { bytes: clean, width, height } = sanitizePng(bytes);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, clean);
  console.log(`stempari: mirrored card logo to ${target} (${width}×${height})`);
  return { path: LOGO_PATH, sourceUrl: facts.logoUrl, sourceSha256: sha256, width, height };
}

async function sync(kundenkarte, snapshot) {
  const live = await loadLiveFacts(kundenkarte.provider.campaignId).catch((error) => ({ invalid: error.message }));

  if (live.unavailable || live.invalid) {
    // Sync never fails a run: whatever runs after it falls back to the
    // committed snapshot, and stempari:check decides whether that is a problem.
    annotate('warning', `Stempari nicht abgeglichen, der gespeicherte Stand bleibt (${live.unavailable || live.invalid}).`);
    return;
  }

  let logo = snapshot?.logo ?? null;
  try {
    logo = await mirrorLogo(live.facts, snapshot?.logo);
  } catch (error) {
    annotate('warning', `Logo der Karte nicht übernommen, das bisherige bleibt (${error.message}).`);
  }

  // capturedAt only moves when something changed, so a sync with nothing new
  // leaves the working tree clean and produces no commit.
  const next = { source: previewUrl(kundenkarte.provider.campaignId), facts: live.facts, logo };
  const previous = snapshot && { source: snapshot.source, facts: snapshot.facts, logo: snapshot.logo };
  if (JSON.stringify(previous) === JSON.stringify(next)) {
    console.log('stempari: snapshot is current.');
    return;
  }

  await fs.mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
  await fs.writeFile(SNAPSHOT_PATH, `${JSON.stringify({ capturedAt: new Date().toISOString(), ...next }, null, 2)}\n`);
  console.log(`stempari: wrote ${SNAPSHOT_PATH}. Review the diff: it is what changed on the card.`);
}

async function check(kundenkarte, snapshot) {
  let live;
  try {
    live = await loadLiveFacts(kundenkarte.provider.campaignId);
  } catch (error) {
    annotate('error', `${error.message} Die Karte kann nicht geprüft werden; bitte scripts/lib/stempari.mjs an das neue Format anpassen.`);
    return 1;
  }
  let facts = live.facts;

  if (live.unavailable) {
    if (!snapshot) {
      annotate('error', `Stempari nicht erreichbar (${live.unavailable}) und kein gespeicherter Stand in ${SNAPSHOT_PATH}.`);
      return 1;
    }
    annotate('warning', `Stempari nicht erreichbar (${live.unavailable}); Abgleich mit dem gespeicherten Stand vom ${snapshot.capturedAt}.`);
    facts = snapshot.facts;
  } else if (snapshot && JSON.stringify(snapshot.facts) !== JSON.stringify(live.facts)) {
    annotate('warning', `Der gespeicherte Stand in ${SNAPSHOT_PATH} ist veraltet. "npm run stempari:sync" ausführen und das Ergebnis committen.`);
  }

  const { errors, warnings } = compareWithCard(kundenkarte, facts, { brandColor: await readBrandColor() });
  for (const message of warnings) annotate('warning', message);
  for (const message of errors) annotate('error', message);

  if (errors.length) {
    console.error(
      '\nSeite und Karte widersprechen sich. Entweder die Karte bei Stempari korrigieren oder die Seite mit ' +
      '"Owner Update Kundenkarte" anpassen. Nichts wurde automatisch geändert.'
    );
    return 1;
  }

  console.log(`stempari: page and card agree (${live.unavailable ? 'snapshot' : 'live campaign'}).`);
  return 0;
}

const { content } = await readContent();
const { kundenkarte } = content;
if (!kundenkarte) throw new Error('The content store has no kundenkarte section.');

if (kundenkarte.provider.name !== 'Stempari') {
  // After a provider change this script has nothing to compare against; the
  // page itself keeps working because it never depended on it.
  console.log(`stempari: provider is "${kundenkarte.provider.name}", nothing to do.`);
  process.exit(0);
}

const snapshot = await readSnapshot();
const status = checkOnly ? await check(kundenkarte, snapshot) : (await sync(kundenkarte, snapshot), 0);
await writeSummary(checkOnly ? 'Abgleich Kundenkarte' : 'Sync Kundenkarte');
process.exit(status);
