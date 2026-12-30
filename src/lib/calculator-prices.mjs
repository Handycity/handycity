import { euroPrice, onRequest } from './euro-price.mjs';

const repairAliases = new Map([
  ['akku tausch', 'Akku'],
  ['ladekonnektor', 'Ladestecker'],
  ['lcd', 'Display Reparatur']
]);

function modelName(brand, device) {
  const name = device.trim().replace(/\s+/g, ' ');
  if (brand === 'Apple') return name.replace(/^Apple (?=iPhone|iPad)/i, '');
  if (brand === 'Samsung') return name.replace(/^Samsung (?:Galaxy )?(?=S\d)/i, 'Galaxy ');
  return name;
}

// An explicit starting price can coexist with higher fixed estimates. Never
// infer a minimum from competing prices, or replace a missing or held quote.
function resolveQuote(rows) {
  const amounts = rows.map((row) => row.pendingReview ? null : euroPrice(row.price));
  if (amounts.some((value) => !value)) return null;
  const quote = amounts.find((value) => value.start) ?? amounts[0];
  return amounts.every((value) => value.cents === quote.cents ||
    (quote.start && !value.start && value.cents > quote.cents)) ? quote : null;
}

// Keep the owner's source records and resolve aliases only for the public view.
export function calculatorPrices(source) {
  const models = new Map();
  for (const row of source) {
    const device = modelName(row.brand, row.device);
    const model = JSON.stringify([row.brand, device]).toLowerCase();
    if (!models.has(model)) models.set(model, { device, repairs: new Map() });
    const group = models.get(model);
    const repair = repairAliases.get(row.repair.trim().toLowerCase()) ?? row.repair.trim();
    const key = repair.toLowerCase();
    if (!group.repairs.has(key)) group.repairs.set(key, { repair, rows: [] });
    group.repairs.get(key).rows.push(row);
  }

  const prices = [];
  const conflicts = [];
  for (const { device, repairs } of models.values()) {
    for (const entry of repairs.values()) entry.quote = resolveQuote(entry.rows);
    // A generic starting amount is a lower bound across the named grades.
    // A fixed amount must agree with them. Specific services keep their prices.
    for (const [generic, details] of [
      ['display reparatur', ['premium lcd', 'original / pulled lcd']],
      ['kamera reparatur', ['frontkamera', 'hauptkamera']]
    ]) {
      const entry = repairs.get(generic);
      if (!entry?.quote) continue;
      const { cents, start } = entry.quote;
      for (const key of details) {
        if (!repairs.has(key)) continue;
        const detail = repairs.get(key).quote;
        if (!detail || (start ? detail.cents < cents : detail.start || detail.cents !== cents)) {
          entry.quote = null;
          break;
        }
      }
    }
    for (const { repair, rows, quote } of repairs.values()) {
      const item = { brand: rows[0].brand, device, repair, price: quote?.price ?? onRequest };
      prices.push(item);
      if (!quote && rows.some((row) => row.pendingReview || row.price !== onRequest)) conflicts.push(item);
    }
  }
  return { prices, conflicts };
}
