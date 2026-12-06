import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";

import { PeriodCaption } from "@/components/reports/period-caption";
import { EmptyReport, PeriodPicker, periodParams, ReportHeader, ReportPage, ReportSkeleton } from "@/components/reports/report-parts";
import { formatMoney } from "@/lib/format";
import { readPeriod, salesByCustomer } from "@/server/reports";

export const metadata: Metadata = { title: "Sales by Customer" };

const PATH = "/reports/sales-by-customer";

async function Body({ searchParams }: { searchParams: PageProps<"/reports/sales-by-customer">["searchParams"] }) {
  const period = await readPeriod(periodParams(await searchParams));
  const { items, totals } = await salesByCustomer(period);
  return (
    <>
      <PeriodPicker path={PATH} period={period} />
      <PeriodCaption period={period} />
      {items.length === 0 ? (
        <EmptyReport>No sales in this period.</EmptyReport>
      ) : (
        <div className="overflow-x-auto glass rounded-3xl">
          <table className="w-full text-sm">
            <thead className="bg-foreground/[0.03] text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Customer</th>
                <th className="px-2 py-2 text-right font-medium max-md:hidden">Sales</th>
                <th className="px-2 py-2 text-right font-medium max-md:hidden">Returns</th>
                <th className="px-4 py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/[0.07] tabular-nums">
              {items.map((r) => (
                <tr key={r.customerId ?? "walk-in"}>
                  <td className="px-4 py-2.5 md:max-w-48">
                    {r.customerId == null ? (
                      <span className="text-muted-foreground">{r.name}</span>
                    ) : (
                      <Link href={`/customers?id=${r.customerId}`} className="font-medium hover:underline">
                        {r.name}
                      </Link>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {r.count} invoice{r.count === 1 ? "" : "s"}
                      {/* A phone has no room for these columns, so they sit under the name. */}
                      <span className="md:hidden">
                        {" · "}sales {formatMoney(r.sales)}
                        {r.returns ? ` · returns ${formatMoney(r.returns)}` : ""}
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-right whitespace-nowrap max-md:hidden">{formatMoney(r.sales)}</td>
                  <td className="px-2 py-2.5 text-right whitespace-nowrap text-muted-foreground max-md:hidden">{r.returns ? formatMoney(r.returns) : "—"}</td>
                  <td className="px-4 py-2.5 text-right font-medium whitespace-nowrap">{formatMoney(r.net)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-foreground/[0.07] bg-foreground/[0.03] font-semibold tabular-nums">
              <tr>
                <td className="px-4 py-2.5">
                  Total
                  <span className="block text-xs font-normal text-muted-foreground md:hidden">
                    sales {formatMoney(totals.sales)} · returns {formatMoney(totals.returns)}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right whitespace-nowrap max-md:hidden">{formatMoney(totals.sales)}</td>
                <td className="px-2 py-2.5 text-right whitespace-nowrap max-md:hidden">{formatMoney(totals.returns)}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">{formatMoney(totals.net)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}

export default function SalesByCustomerPage({ searchParams }: PageProps<"/reports/sales-by-customer">) {
  return (
    <ReportPage>
      <ReportHeader title="Sales by Customer">Invoice totals with GST, less returns. Biggest buyers first.</ReportHeader>
      <Suspense fallback={<ReportSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </ReportPage>
  );
}
