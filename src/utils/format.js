/** Shared display formatting. */

const RUPEES = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** `1234.5` -> `"₹1,234.5"` */
export function rupees(value) {
  return `₹${RUPEES.format(Number(value) || 0)}`;
}

export function dateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-IN');
}

/** `yyyy-mm-dd` in local time - `toISOString` would shift the day for IST. */
export function toDateInput(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}


/**
 * The footer's copyright line with its years kept current. The `credit`
 * setting holds the first year ("© D2W 2026"); from the next year on it
 * reads "© D2W 2026 - 2027" and so on, with no yearly edit. A range already
 * in the setting has its end year brought up to date.
 */
export function creditLine(text, year = new Date().getFullYear()) {
  return String(text || '').replace(
    /\b(\d{4})(?:\s*[-–]\s*\d{4})?\b/,
    (match, start) => (Number(start) < year ? `${start} - ${year}` : start),
  );
}
