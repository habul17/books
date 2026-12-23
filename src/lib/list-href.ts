/** Link to a list page with its search, status and month filters. Empty values are left out. */
export function listHref(path: string, { q, status, month }: { q?: string; status?: string; month?: string }) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status && status !== "all") params.set("status", status);
  if (month) params.set("month", month);
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}
