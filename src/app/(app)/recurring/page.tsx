import { FilePlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { RecurringActions } from "@/components/recurring/recurring-actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionTip } from "@/components/layout/section-tips";
import { formatDate, formatMoney } from "@/lib/format";
import { FREQUENCY_LABELS, isDue } from "@/lib/recurring/schedule";
import { listRecurring } from "@/server/recurring";

export const metadata: Metadata = { title: "Recurring Invoices" };

async function List() {
  const { today, items } = await listRecurring();
  if (items.length === 0) {
    return (
      <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
        Nothing repeats yet. Open an invoice you bill again and again, and press <strong>Repeat</strong>.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((r) => {
        const due = isDue(r, today);
        return (
          <li key={r.id} className={`glass flex flex-col gap-3 rounded-3xl p-4 sm:p-5 ${r.active ? "" : "opacity-70"}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
              <Link href={`/customers?id=${r.customerId}`} className="truncate font-medium hover:underline">
                {r.customerName}
              </Link>
              <span className="text-right font-medium tabular-nums">{formatMoney(r.grandTotal)}</span>
              <span className="text-sm text-muted-foreground">
                {FREQUENCY_LABELS[r.frequency]} · like{" "}
                <Link href={`/invoices/${r.invoiceId}`} className="font-mono hover:underline">
                  {r.invoiceNumber}
                </Link>
              </span>
              <span className="flex justify-end">
                {!r.active ? (
                  <Badge variant="secondary">stopped</Badge>
                ) : due ? (
                  <Badge variant="destructive">due</Badge>
                ) : (
                  <Badge variant="outline">waiting</Badge>
                )}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {r.active && <>Next invoice: {formatDate(r.nextDate)} · </>}
              {r.made} made
              {r.lastInvoiceId != null && r.lastInvoiceNumber && (
                <>
                  , last{" "}
                  <Link href={`/invoices/${r.lastInvoiceId}`} className="font-mono hover:underline">
                    {r.lastInvoiceNumber}
                  </Link>
                </>
              )}
              {r.endDate && <> · stops after {formatDate(r.endDate)}</>}
              {r.notes && <> · {r.notes}</>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {due && (
                <Link href={`/invoices/new?repeat=${r.id}`} className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
                  <FilePlusIcon /> Create invoice
                </Link>
              )}
              <RecurringActions id={r.id} active={r.active} due={due} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function RecurringPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">
        Recurring Invoices{" "}
        <SectionTip href="/recurring" />
      </h1>
      <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
        <List />
      </Suspense>
    </div>
  );
}
