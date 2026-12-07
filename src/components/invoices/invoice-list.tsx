import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/format";
import { dayHeading } from "@/lib/day-heading";
import { PAY_STATUS_LABELS } from "@/lib/invoices/pay-status";
import { todayInIndia } from "@/server/invoice-writes";
import { searchInvoices, type InvoiceFilters } from "@/server/invoices";

type Row = Awaited<ReturnType<typeof searchInvoices>>["items"][number];

const EMPTY: Record<InvoiceFilters["status"], string> = {
  all: "No invoices yet. Create your first one.",
  due: "No money to come. Every credit bill is paid.",
  overdue: "Nothing is overdue.",
  final: "No active invoices.",
  cancelled: "No cancelled invoices.",
};

/** Paid or not, in words; colour only backs the word up. */
function Status({ inv }: { inv: Row }) {
  if (inv.status === "cancelled") return <span className="font-medium text-destructive">Cancelled</span>;
  if (!inv.pay) return <span>Cash</span>;
  const { status, due } = inv.pay;
  return (
    <span
      className={cn(
        // Only paid and overdue stand out, so a long list of unpaid bills stays calm.
        status === "paid" && "font-medium text-good",
        status === "overdue" && "font-medium text-destructive",
      )}
    >
      {PAY_STATUS_LABELS[status]}
      {(status === "part-paid" || status === "overdue") && <> · {formatMoney(due)} due</>}
    </span>
  );
}

/** `pickForReturn` makes each row open the return form for that invoice. */
export async function InvoiceList({ filters, pickForReturn }: { filters: InvoiceFilters; pickForReturn?: boolean }) {
  const { count, total, due, items } = await searchInvoices(filters);
  const today = todayInIndia();

  // Newest first already, so each day's bills sit together.
  const days: { heading: string; rows: Row[] }[] = [];
  for (const inv of items) {
    const heading = dayHeading(inv.date, today);
    const last = days.at(-1);
    if (last?.heading === heading) last.rows.push(inv);
    else days.push({ heading, rows: [inv] });
  }

  return (
    <section aria-label="Invoices" className="flex flex-col gap-3">
      <p className="px-4 text-sm text-muted-foreground md:truncate" aria-live="polite">
        {count === items.length
          ? `${count} invoice${count === 1 ? "" : "s"}`
          : `Showing the latest ${items.length} of ${count} — search to find older bills`}
        {count > 0 && (
          <>
            {" · "}
            <span className="font-medium text-foreground tabular-nums">{formatMoney(total)}</span> billed
          </>
        )}
        {due != null && count > 0 && (
          <>
            {" · "}
            <span className="font-medium text-foreground tabular-nums">{formatMoney(due)}</span> to come
          </>
        )}
      </p>
      {items.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
          {filters.query ? `No invoices match “${filters.query}”.` : EMPTY[filters.status]}
        </p>
      ) : (
        days.map((day) => (
          <div key={day.heading} className="flex flex-col gap-2.5 pt-4">
            <h2 className="px-4 text-sm font-semibold text-muted-foreground">{day.heading}</h2>
            <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
              {day.rows.map((inv) => {
                const cancelled = inv.status === "cancelled";
                return (
                  <li key={inv.id}>
                    <Link
                      href={pickForReturn ? `/credit-notes/new?invoice=${inv.id}` : `/invoices/${inv.id}`}
                      className="flex min-h-20 items-center gap-4 px-4 py-5 transition-colors hover:bg-foreground/[0.04] sm:px-5"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className={cn("font-medium break-words", cancelled && "text-muted-foreground")}>
                            {inv.customerName}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 font-semibold tabular-nums",
                              cancelled && "font-normal text-muted-foreground line-through",
                            )}
                          >
                            {formatMoney(inv.grandTotal)}
                          </span>
                        </span>
                        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] text-muted-foreground">
                          <span className="tabular-nums">{inv.number}</span>
                          <span aria-hidden>·</span>
                          <Status inv={inv} />
                          {inv.nonGst && (
                            <>
                              <span aria-hidden>·</span>
                              <span>Non-GST</span>
                            </>
                          )}
                        </span>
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

export function InvoiceListSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="mx-1 h-4 w-48" />
      <Skeleton className="mx-1 mt-1 h-4 w-20" />
      <Skeleton className="h-[26rem] rounded-3xl" />
    </div>
  );
}
