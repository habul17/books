import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { isoOf, parseSearchDate } from "@/lib/search-date";

/**
 * A search word typed as a date matches rows on that date (`17-12` matches 17 December of any year,
 * `nov 26` every day of November 2026).
 * Undefined when the word is not a date, so it can sit inside `or(...)` next to the text matches.
 * `day` is a date column, or a date expression such as a timestamp in India time.
 */
export function onDate(day: SQL | SQL.Aliased | { getSQL(): SQL }, word: string): SQL | undefined {
  const d = parseSearchDate(word);
  if (!d) return undefined;
  if (d.day == null && d.year != null) return inMonth(day, isoOf({ day: 1, month: d.month, year: d.year }).slice(0, 7));
  if (d.day != null && d.year != null) return sql`${day} = ${isoOf({ day: d.day, month: d.month, year: d.year })}::date`;
  return sql`(extract(month from ${day}) = ${d.month} AND extract(day from ${day}) = ${d.day})`;
}

/** Rows whose date is in a month, given as YYYY-MM. */
export function inMonth(day: SQL | SQL.Aliased | { getSQL(): SQL }, month: string): SQL {
  const first = sql`${`${month}-01`}::date`;
  return sql`(${day} >= ${first} AND ${day} < ${first} + interval '1 month')`;
}

/** A timestamp's date in India time, for `onDate`. */
export const indiaDate = (at: { getSQL(): SQL } | SQL) => sql`(${at} AT TIME ZONE 'Asia/Kolkata')::date`;
