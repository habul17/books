// Reads a date typed into a search box, day first, as the app shows dates (17-12-2026).

export interface SearchDate {
  day: number;
  month: number;
  /** Null when only the day and month were typed: that day in any year. */
  year: number | null;
}

const DAY_MONTH_YEAR = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
const DAY_MONTH = /^(\d{1,2})[-/](\d{1,2})$/;
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

/** True when the day exists in that month (29-02 is allowed when no year is given). */
function exists(day: number, month: number, year: number | null): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const d = new Date(Date.UTC(year ?? 2000, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * One search word as a date, or null when it is not one.
 * Accepts 17-12-2026, 17/12/2026, 17.12.2026, 17-12-26, 2026-12-17, and 17-12 or 17/12 (any year).
 */
export function parseSearchDate(word: string): SearchDate | null {
  const w = word.trim();
  let day: number, month: number, year: number | null;
  let m = ISO.exec(w);
  if (m) [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = DAY_MONTH_YEAR.exec(w))) {
    [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (year < 100) year += 2000;
  } else if ((m = DAY_MONTH.exec(w))) [day, month, year] = [Number(m[1]), Number(m[2]), null];
  else return null;
  if (year != null && (year < 2000 || year > 2099)) return null;
  return exists(day, month, year) ? { day, month, year } : null;
}

/** The date as YYYY-MM-DD, for a date with a year. */
export function isoOf(d: SearchDate & { year: number }): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}
