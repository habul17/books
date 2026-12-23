import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

import { Skeleton } from "@/components/ui/skeleton";
import { dayHeading } from "@/lib/day-heading";
import { formatMoney } from "@/lib/format";
import { PAYMENT_MODE_LABELS } from "@/lib/payments/validation";
import { todayInIndia } from "@/server/invoice-writes";
import { monthName } from "@/lib/profit-share/withdrawals";
import { searchPayments, type PaymentFilters } from "@/server/payments";

export async function PaymentList({ filters, limit }: { filters: PaymentFilters; limit?: number }) {
  const { count, total, profit, items } = await searchPayments(filters, limit, {
    withProfit: true,
  });
  const today = todayInIndia();
  // Newest first already, so each day's payments sit together, like the invoice list.
  const days: { heading: string; rows: typeof items }[] = [];
  for (const p of items) {
    const heading = dayHeading(p.date, today);
    const last = days.at(-1);
    if (last?.heading === heading) last.rows.push(p);
    else days.push({ heading, rows: [p] });
  }
  return (
    <section aria-label="Payments received" className="flex flex-col gap-3">
      {/* The totals in one glass box: the count on top, then one figure per column, so each reads
          at a glance and a lakh-sized total still fits on a phone. */}
      <div aria-live="polite" className="glass flex flex-col gap-3 rounded-3xl py-4">
        <span className="px-4 text-xs text-muted-foreground">
          {count === items.length
            ? `${count} payment${count === 1 ? "" : "s"}`
            : `Showing ${items.length} of ${count} payments`}
        </span>
        <div
          className={cn("grid divide-x divide-foreground/[0.07]", profit && count > 0 ? "grid-cols-2" : "grid-cols-1")}
        >
          <Figure label="Received">{formatMoney(count > 0 ? total : 0)}</Figure>
          {count > 0 && profit && <Figure label="Profit">{formatMoney(profit.amount)}</Figure>}
        </div>
      </div>
      {count > 0 && profit && profit.untraced > 0 && (
        <p className="px-4 text-xs text-muted-foreground">
          {formatMoney(profit.untraced)} was for old dues or advance, so it is not in the profit.
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
          {filters.query ? `No payments match “${filters.query}”.` : filters.month
              ? `No payments in ${monthName(filters.month)}.`
              : "No payments recorded yet."}
        </p>
      ) : (
        days.map((day) => (
          <div key={day.heading} className="flex flex-col gap-2 pt-3">
            <h2 className="px-4 text-sm font-semibold text-muted-foreground">{day.heading}</h2>
            <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
              {day.rows.map((p) => {
                const cancelled = p.status === "cancelled";
                return (
                  <li key={p.id}>
                    <Link
                      href={`/payments/${p.id}`}
                      className="flex min-h-[4.5rem] items-center gap-3 px-4 py-4 transition-colors hover:bg-foreground/[0.04] sm:px-5"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className={cn("font-medium break-words", cancelled && "text-muted-foreground")}>
                          {p.customerName}
                        </span>
                        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] text-muted-foreground">
                          <span className="tabular-nums">{p.number}</span>
                          <span aria-hidden>·</span>
                          {cancelled ? (
                            <span className="font-medium text-destructive">Cancelled</span>
                          ) : (
                            <span>{PAYMENT_MODE_LABELS[p.mode]}</span>
                          )}
                        </span>
                        {((p.profit != null && !cancelled) || p.invoices.length > 0) && (
                          // Own lines, so a narrow phone never breaks an invoice number in two.
                          <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                            {p.profit != null && !cancelled && (
                              <span>
                                Profit{" "}
                                <span className="font-medium text-foreground tabular-nums">{formatMoney(p.profit)}</span>
                              </span>
                            )}
                            {p.invoices.length > 0 && (
                              <span className="break-words">For {p.invoices.map((inv) => inv.number).join(", ")}</span>
                            )}
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 font-semibold tabular-nums",
                          cancelled && "font-normal text-muted-foreground line-through",
                        )}
                      >
                        {formatMoney(p.amount)}
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/70 md:hidden" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

/** One total in the summary box: a small label over the figure. */
function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4">
      <span className="truncate text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-lg font-semibold tabular-nums sm:text-xl">{children}</span>
    </div>
  );
}

export function PaymentListSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-[6.5rem] rounded-3xl" />
      <Skeleton className="h-64 rounded-3xl" />
    </div>
  );
}
