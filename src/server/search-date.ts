import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { isoOf, parseSearchDate } from "@/lib/search-date";

/**
 * A search word typed as a date matches rows on that date (`17-12` matches 17 December of any year).
 * Undefined when the word is not a date, so it can sit inside `or(...)` next to the text matches.
 * `day` is a date column, or a date expression such as a timestamp in India time.
 */
export function onDate(day: SQL | SQL.Aliased | { getSQL(): SQL }, word: string): SQL | undefined {
  const d = parseSearchDate(word);
  if (!d) return undefined;
  if (d.year != null) return sql`${day} = ${isoOf({ ...d, year: d.year })}::date`;
  return sql`(extract(month from ${day}) = ${d.month} AND extract(day from ${day}) = ${d.day})`;
}

/** A timestamp's date in India time, for `onDate`. */
export const indiaDate = (at: { getSQL(): SQL } | SQL) => sql`(${at} AT TIME ZONE 'Asia/Kolkata')::date`;
