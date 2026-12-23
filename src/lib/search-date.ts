// Reads a date or a month typed into a search box: day first, as the app shows dates (17-12-2026), or "nov 26".

export interface SearchDate {
  /** Null when a month was typed (nov 26): every day in it. The year is then always set. */
  day: number | null;
  month: number;
  /** Null when only the day and month were typed: that day in any year. */
  year: number | null;
}

const DAY_MONTH_YEAR = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/;
const DAY_MONTH = /^(\d{1,2})[-/](\d{1,2})$/;
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_YEAR = /^([a-z]{3,9})\.?[-/\s]*(\d{4}|\d{2})$/i;
const MONTH_NUMBER_YEAR = /^(\d{1,2})[-/](\d{4})$/;

/** 1 to 12 for "nov", "sept" or "November" (any case); 0 when it is not a month. */
function monthOf(name: string): number {
  const n = name.toLowerCase();
  return n.length < 3 ? 0 : MONTHS.findIndex((m) => m.startsWith(n)) + 1;
}

/** "nov 26", "nov26", "November 2026", "nov-26", "11-2026" or "11/2026" as that whole month. */
function parseSearchMonth(w: string): SearchDate | null {
  const named = MONTH_YEAR.exec(w);
  const m = named ?? MONTH_NUMBER_YEAR.exec(w);
  if (!m) return null;
  const month = named ? monthOf(m[1]) : Number(m[1]);
  const year = Number(m[2]) < 100 ? Number(m[2]) + 2000 : Number(m[2]);
  return month >= 1 && month <= 12 && year >= 2000 && year <= 2099 ? { day: null, month, year } : null;
}

/** The words of a search, with a month and its year ("nov 26") kept together as one. */
export function searchWords(query: string, max: number): string[] {
  const words: string[] = [];
  for (const word of query.trim().slice(0, 200).split(/\s+/).filter(Boolean)) {
    const last = words.at(-1);
    if (last && /^[a-z]+\.?$/i.test(last) && /^\d+$/.test(word) && parseSearchMonth(`${last} ${word}`)) words[words.length - 1] = `${last} ${word}`;
    else words.push(word);
  }
  return words.slice(0, max);
}

/** True when the day exists in that month (29-02 is allowed when no year is given). */
function exists(day: number, month: number, year: number | null): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const d = new Date(Date.UTC(year ?? 2000, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * One search word as a date or a month, or null when it is neither.
 * Accepts 17-12-2026, 17/12/2026, 17.12.2026, 17-12-26, 2026-12-17, 17-12 or 17/12 (any year),
 * and a month with its year: nov 26, November 2026, 11-2026.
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
  else return parseSearchMonth(w);
  if (year != null && (year < 2000 || year > 2099)) return null;
  return exists(day, month, year) ? { day, month, year } : null;
}

/** The date as YYYY-MM-DD, for a date with a year. */
export function isoOf(d: { day: number; month: number; year: number }): string {
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}
