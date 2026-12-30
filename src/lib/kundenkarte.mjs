/**
 * Turns the structured card rules into the words customers read.
 *
 * Shared by the components, the JSON-LD and the drift check so the page, the
 * search-engine description and the check's messages say a rule the same way.
 * In .mjs so the Node scripts can import it as the content schema is imported.
 */

/** Each Stempari action has a single published destination for a campaign. */
export function stempariLinks(campaignId) {
  const origin = 'https://karte.stempari.at';
  return {
    join: `${origin}/join/${campaignId}`,
    terms: `${origin}/bedingungen/${campaignId}`,
    selfService: `${origin}/meine-karten?k=${campaignId}`
  };
}

/**
 * Written the way the provider's terms write it ("ab 25 €"), not the site's
 * usual "€130": a customer comparing page and card should see the same string.
 * @param {number} amount
 */
export function formatEuro(amount) {
  const value = Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace('.', ',');
  return `${value} €`;
}

/**
 * @param {{ comparison: string, amount: number }} rule
 * @param {{ purchase: string }} wording
 */
export function stampRuleCondition(rule, wording) {
  return `${wording.purchase} ${rule.comparison} ${formatEuro(rule.amount)}`;
}

/**
 * @param {number} count
 * @param {{ stamps: string }} wording
 */
export function stampCount(count, wording) {
  return `${count} ${wording.stamps}`;
}

/**
 * One plain sentence per rule, for places that cannot show the table.
 * @param {import('./content-types').Kundenkarte} card
 */
export function summarizeRules(card) {
  return [
    ...card.stampRules.map((rule) => `${stampRuleCondition(rule, card.wording)}: ${stampCount(rule.stamps, card.wording)}`),
    `${stampCount(card.stampsRequired, card.wording)}: ${card.reward}`,
    ...card.bonusRules.map((rule) => `${rule.label}: +${stampCount(rule.stamps, card.wording)}`)
  ].join('. ') + '.';
}
