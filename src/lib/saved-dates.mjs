const viennaDate = new Intl.DateTimeFormat('de-AT', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Vienna'
});

export function reviewDate(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds * 1000 > Date.now()) return undefined;
  return viennaDate.format(seconds * 1000);
}

// Old backups can contain a relative age with no date to anchor it to.
export function absoluteDate(value) {
  const date = value?.trim() || '';
  return /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}|(?:\d{1,2}\. )?\p{L}+ \d{4})$/u.test(date) ? date : '';
}
