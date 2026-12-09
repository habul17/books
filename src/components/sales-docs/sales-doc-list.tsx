import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { dayHeading } from "@/lib/day-heading";
import { formatMoney } from "@/lib/format";
import { SALES_DOC_KIND, salesDocHref, type SalesDocKind, type SalesDocStatus } from "@/lib/sales-docs/kinds";
import { todayInIndia } from "@/server/invoice-writes";
import { searchSalesDocs, type SalesDocFilters } from "@/server/sales-docs";

export function SalesDocStatusBadge({ status }: { status: SalesDocStatus }) {
  return (
    <Badge variant={status === "cancelled" ? "destructive" : status === "open" ? "outline" : "secondary"}>{status}</Badge>
  );
}

const STATUS_WORD: Record<SalesDocStatus, string> = { open: "Open", closed: "Closed", cancelled: "Cancelled" };

export async function SalesDocList({ kind, filters }: { kind: SalesDocKind; filters: SalesDocFilters }) {
  const { count, items } = await searchSalesDocs(kind, filters);
  const { noun, plural } = SALES_DOC_KIND[kind];
  const today = todayInIndia();

  // Newest first already, so each day's documents sit together, as on the invoice list.
  const days: { heading: string; rows: typeof items }[] = [];
  for (const d of items) {
    const heading = dayHeading(d.date, today);
    const last = days.at(-1);
    if (last?.heading === heading) last.rows.push(d);
    else days.push({ heading, rows: [d] });
  }

  return (
    <section aria-label={plural} className="flex flex-col gap-3">
      <p className="px-4 text-sm text-muted-foreground" aria-live="polite">
        {count === items.length ? `${count} ${noun}${count === 1 ? "" : "s"}` : `Showing ${items.length} of ${count}`}
      </p>
      {items.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
          {filters.query ? `Nothing matches “${filters.query}”.` : `No ${plural.toLowerCase()} yet. Create your first one.`}
        </p>
      ) : (
        days.map((day) => (
          <div key={day.heading} className="flex flex-col gap-2 pt-3">
            <h2 className="px-4 text-sm font-semibold text-muted-foreground">{day.heading}</h2>
            <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
              {day.rows.map((d) => {
                const cancelled = d.status === "cancelled";
                return (
                  <li key={d.id}>
                    <Link
                      href={salesDocHref(kind, d.id)}
                      className="flex min-h-[4.5rem] items-center gap-3 px-4 py-4 transition-colors hover:bg-foreground/[0.04] sm:px-5"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className={cn("font-medium break-words", cancelled && "text-muted-foreground")}>
                          {d.customerName}
                        </span>
                        <span className="flex flex-wrap items-baseline gap-x-1.5 text-[0.8125rem] text-muted-foreground">
                          <span className="tabular-nums">{d.number}</span>
                          <span aria-hidden>·</span>
                          <span
                            className={cn(
                              d.status === "open" && "font-medium text-foreground",
                              cancelled && "font-medium text-destructive",
                            )}
                          >
                            {STATUS_WORD[d.status]}
                          </span>
                          {d.nonGst && (
                            <>
                              <span aria-hidden>·</span>
                              <span>Non-GST</span>
                            </>
                          )}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 font-semibold tabular-nums",
                          cancelled && "font-normal text-muted-foreground line-through",
                        )}
                      >
                        {formatMoney(d.grandTotal)}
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

export function SalesDocListSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-40" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-3xl" />
      ))}
    </div>
  );
}
