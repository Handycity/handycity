/**
 * Owner update for the loyalty card: headline, intro, reward and rules.
 *
 * Empty inputs leave a field unchanged, as in the other owner scripts. The
 * rules are entered in the words the card's terms use, so the owner types what
 * they see in the Stempari dashboard:
 *
 *   KUNDENKARTE_STAMP_RULES="ab 25 = 1 | über 50 = 2"
 *
 * The owner workflow runs `npm run stempari:check` after this script and only
 * publishes when page and card agree, so a typo here cannot reach customers.
 */
import { applyIfSet, failOnValidationErrors, parseListInput, readContent, writeContent } from './lib/content-admin.mjs';

// Used only when the owner switches a bonus back on after removing it; the
// texts can be refined afterwards with "Owner Update Content Advanced".
const DEFAULT_BONUS_TEXT = {
  empfehlung: {
    label: 'Freunde einladen',
    note: 'Gilt für Sie und die eingeladene Person – für Sie, sobald die neue Karte zum ersten Mal bei uns einkauft.'
  },
  geburtstag: {
    label: 'Geburtstag',
    note: 'Wenn Sie Ihren Geburtstag freiwillig angeben, an Ihrem Geburtstag geschenkt.'
  }
};

function parseCount(raw, name, { allowZero = false } = {}) {
  if (raw === undefined || String(raw).trim() === '') return undefined;
  const value = Number(String(raw).trim());
  if (!Number.isInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new Error(`${name} muss eine ganze Zahl ${allowZero ? 'ab 0' : 'ab 1'} sein, erhalten: "${raw}".`);
  }
  return value;
}

const RULE = /^(ab|über|ueber|uber)\s*(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euro)?\s*=\s*(\d+)\s*(?:stempel)?$/i;

function parseStampRules(raw) {
  const lines = parseListInput(raw);
  if (!lines.length) return undefined;

  return lines.map((line) => {
    const match = line.match(RULE);
    if (!match) {
      throw new Error(
        `Regel "${line}" nicht verstanden. Erwartet z. B. "ab 25 = 1" oder "über 50 = 2", mehrere Regeln mit | getrennt.`
      );
    }
    return {
      comparison: match[1].toLowerCase() === 'ab' ? 'ab' : 'über',
      amount: Number(match[2].replace(',', '.')),
      stamps: Number(match[3])
    };
  });
}

function applyBonus(card, type, stamps) {
  if (stamps === undefined) return;
  const index = card.bonusRules.findIndex((rule) => rule.type === type);

  if (stamps === 0) {
    if (index !== -1) card.bonusRules.splice(index, 1);
    return;
  }
  if (index === -1) {
    card.bonusRules.push({ type, ...DEFAULT_BONUS_TEXT[type], stamps });
  } else {
    card.bonusRules[index].stamps = stamps;
  }
}

const { content } = await readContent();
const card = content.kundenkarte;
if (!card) throw new Error('The content store has no kundenkarte section.');

applyIfSet(card, 'headline', process.env.KUNDENKARTE_HEADLINE);
applyIfSet(card, 'intro', process.env.KUNDENKARTE_INTRO);
applyIfSet(card, 'reward', process.env.KUNDENKARTE_REWARD);

const stampsRequired = parseCount(process.env.KUNDENKARTE_STAMPS_REQUIRED, 'Stempel bis zur Prämie');
if (stampsRequired !== undefined) card.stampsRequired = stampsRequired;

const stampRules = parseStampRules(process.env.KUNDENKARTE_STAMP_RULES);
if (stampRules) card.stampRules = stampRules;

applyBonus(card, 'empfehlung', parseCount(process.env.KUNDENKARTE_REFERRAL_STAMPS, 'Stempel fürs Einladen', { allowZero: true }));
applyBonus(card, 'geburtstag', parseCount(process.env.KUNDENKARTE_BIRTHDAY_STAMPS, 'Geburtstagsstempel', { allowZero: true }));

failOnValidationErrors(content);
await writeContent(content);
console.log('Updated kundenkarte content.');
