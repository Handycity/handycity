export const onRequest = 'Preis auf Anfrage';

// Only accept one explicit euro amount. Keep the original label for display
// and use integer cents when comparing estimates across sources.
export function euroPrice(price) {
  if (typeof price !== 'string') return null;
  const match = price.trim().match(/^(ab\s*)?(?:(?:€|EUR)(.+)|(.+)(?:€|EUR))$/i);
  if (!match) return null;
  let number = (match[2] ?? match[3]).trim().replace(/,[-–—]$/, ',00');
  // Austrian listings can group thousands with dots or (non-breaking) spaces.
  if (/^[1-9]\d{0,2}([. \u00a0\u202f])\d{3}(?:\1\d{3})*(?:,\d{1,2})?$/.test(number)) {
    number = number.replace(/[.\s]/g, '');
  }
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(number)) return null;
  const [whole, fraction = ''] = number.split(/[.,]/);
  const cents = Number(whole + fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return { price, cents, start: Boolean(match[1]) };
}
