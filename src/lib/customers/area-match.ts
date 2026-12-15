// Finds the areas a search means, even when it is spelt a little differently:
// "sundrapuram" finds "Sundarapuram", "rs puram" finds "R.S. Puram".

/** Lower case letters and digits only, so spaces, dots and case never matter. */
export const areaKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** How many letters may differ: none for short words, more for long ones. */
const allowedSlips = (length: number) => (length >= 7 ? 2 : length >= 4 ? 1 : 0);

/** Fewest single-letter changes (add, remove, swap one letter) turning `a` into `b`. */
export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/**
 * True when the typed text names this area: the same, a close spelling, or the
 * start of it (so "sundar" already finds it while typing).
 */
export function areaMatches(typed: string, area: string): boolean {
  const t = areaKey(typed);
  const a = areaKey(area);
  if (t.length < 3 || a.length === 0) return false;
  if (a.startsWith(t)) return true;
  const slips = allowedSlips(t.length);
  if (slips === 0) return false;
  if (editDistance(t, a) <= slips) return true;
  // While still typing: a close spelling of the name's start (one letter longer or shorter is fine).
  // Only from five letters, so a short word like "raja" does not pull in "Ramanathapuram".
  if (t.length < 5) return false;
  for (const n of [t.length - 1, t.length, t.length + 1]) {
    if (n < a.length && editDistance(t, a.slice(0, n)) <= slips) return true;
  }
  return false;
}

/** The known areas this text names. */
export const matchingAreas = (typed: string, areas: readonly string[]) => areas.filter((a) => areaMatches(typed, a));
