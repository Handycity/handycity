/** Expand defaults only at rendering time so owner edits keep their placeholders. */
export function shopText(template: string, company: { phone: string; address: { city: string; street: string } }) {
  const { city, street } = company.address;
  const values = { city, street, shortCity: city.replace(/ am Wörthersee$/, ''), phone: company.phone };
  return template.replace(/\{(city|street|shortCity|phone)\}/g, (_, key: keyof typeof values) => values[key]);
}
