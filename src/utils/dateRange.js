/**
 * The longest range one report or backup may cover: 6 months (184 days, so
 * 1 Jul - 31 Dec fits). The API checks the same limit (server/timeutil.py).
 */
export const MAX_RANGE_DAYS = 184;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Why a `yyyy-mm-dd` From / To pair cannot be used, or '' if it can. */
export function rangeProblem(from, to) {
  if (!from || !to) return 'Pick both dates.';
  if (from > to) return 'The From date must come first.';
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days > MAX_RANGE_DAYS) return 'Pick at most 6 months at a time.';
  return '';
}
