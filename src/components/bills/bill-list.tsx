import Link from "next/link";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { billOwed } from "@/lib/bills/owed";
import { formatDate, formatMoney } from "@/lib/format";
import { searchBills, type BillFilters } from "@/server/bills";

export async function BillList({ filters, limit }: { filters: BillFilters; limit?: number }) {
  const { count, total, items } = await searchBills(filters, limit);
  return (
    <section aria-label="Bills" className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {count === items.length ? `${count} bill${count === 1 ? "" : "s"}` : `Showing ${items.length} of ${count}`}
        {count > 0 && <> · to pay {formatMoney(total)}</>}
      </p>
      {items.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
          {filters.query ? `No bills match “${filters.query}”.` : "No bills yet. Enter one when parts arrive."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-foreground/[0.07] glass rounded-3xl overflow-hidden">
          {items.map((b) => (
            <li key={b.id}>
              <Link
                href={`/bills/${b.id}`}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-4 py-4 sm:px-5 hover:bg-foreground/[0.04]",
                  b.status === "cancelled" && "opacity-60",
                )}
              >
                <span className="font-medium break-words">{b.vendorName}</span>
                <span className={cn("text-right font-medium tabular-nums", b.status === "cancelled" && "line-through")}>
                  {formatMoney(billOwed(b))}
                </span>
                <span className="text-[0.8125rem] leading-snug break-words text-muted-foreground">
                  <span className="font-mono">{b.billNo}</span> · <span className="whitespace-nowrap">{formatDate(b.date)}</span>
                  {b.dueDate && <> · due <span className="whitespace-nowrap">{formatDate(b.dueDate)}</span></>}
                  {b.discount > 0 && <> · less {formatMoney(b.discount)} cash discount</>}
                  {b.nonGst && <> · Non-GST</>}
                </span>
                <span className="flex justify-end">
                  {b.status === "cancelled" && <Badge variant="destructive">cancelled</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function BillListSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-64 rounded-3xl" />
    </div>
  );
}
