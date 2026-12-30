const CLOSED = 'Geschlossen';
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/**
 * Builds the short "Mo–Fr 9:00–18:00 • Sa 9:00–13:00" summary line.
 *
 * Deliberately has no hard-coded fallback times: if a day is missing from the
 * content store, its segment is dropped. Showing nothing is recoverable;
 * showing opening hours the shop does not keep is not.
 *
 * @param {{ day: string, time: string, shortDay: string }[]} hours
 * @param {{ separator?: string }} [options]
 * @returns {string}
 */
export function formatHoursLine(hours, { separator = ' • ' } = {}) {
  const list = Array.isArray(hours) ? hours : [];
  const times = DAYS.map((day) => list.find((entry) => entry?.shortDay === day)?.time?.trim());
  const groups = [];
  for (let i = 0; i < DAYS.length; i++) {
    const time = times[i];
    if (!time || time === CLOSED) continue;
    const first = i;
    while (times[i + 1] === time) i++;
    const days = first === i ? DAYS[i] : `${DAYS[first]}–${DAYS[i]}`;
    groups.push(`${days} ${time}`);
  }
  return groups.join(separator);
}
