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

// Keep the owner's source records. Resolve aliases only for the public view
// and leave disputed quotes to the shop instead of picking a winning source.
export function calculatorPrices(source) {
  const models = new Map();
  const conflicts = new Set();
  for (const row of source) {
    const device = modelName(row.brand, row.device);
    const model = JSON.stringify([row.brand, device]).toLowerCase();
    if (!models.has(model)) models.set(model, { device, repairs: new Map() });
    const group = models.get(model);
    const repair = repairAliases.get(row.repair.trim().toLowerCase()) ?? row.repair.trim();
    const key = repair.toLowerCase();
    const existing = group.repairs.get(key);
    if (!existing) group.repairs.set(key, { brand: row.brand, device: group.device, repair, price: row.price });
    if (row.pendingReview || (existing && existing.price !== row.price)) conflicts.add(group.repairs.get(key));
  }

  const prices = [];
  for (const { repairs } of models.values()) {
    // Generic estimates do not identify a part or grade. Keep the specific
    // services and let the shop clarify what the generic request needs.
    for (const [generic, details] of [
      ['display reparatur', ['premium lcd', 'original / pulled lcd']],
      ['kamera reparatur', ['frontkamera', 'hauptkamera']]
    ]) {
      const quote = repairs.get(generic);
      if (quote && details.some((key) => repairs.has(key) && repairs.get(key).price !== quote.price)) {
        conflicts.add(quote);
      }
    }
    prices.push(...repairs.values());
  }
  for (const quote of conflicts) quote.price = 'Preis auf Anfrage';
  return { prices, conflicts: [...conflicts] };
}
