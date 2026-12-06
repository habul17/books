import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";

import { Figures, ReportHeader, ReportPage, ReportSkeleton, type FigureRow } from "@/components/reports/report-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { asOfPresets } from "@/lib/reports/statements";
import { balanceSheet, readAsOf } from "@/server/statements";

export const metadata: Metadata = { title: "Balance Sheet" };

const PATH = "/reports/balance-sheet";

/** Quick dates plus a date box. Works without JavaScript (a plain GET form). */
function DatePicker({ asOf, today }: { asOf: string; today: string }) {
  return (
    <div className="flex flex-col gap-3 print:hidden">
      <nav aria-label="Date" className="flex flex-wrap gap-2">
        {asOfPresets(today).map((p) => (
          <Link
            key={p.label}
            href={p.date === today ? PATH : `${PATH}?date=${p.date}`}
            aria-current={p.date === asOf ? "page" : undefined}
            className={buttonVariants({ variant: p.date === asOf ? "default" : "outline", size: "sm" })}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <form action={PATH} method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          As on
          <Input type="date" name="date" required max={today} defaultValue={asOf} className="w-40" />
        </label>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/reports/balance-sheet">["searchParams"] }) {
  const raw = (await searchParams).date;
  const { asOf, today } = await readAsOf(Array.isArray(raw) ? raw[0] : raw);
  const b = await balanceSheet(asOf);
  const isToday = asOf === today;
  /** Balances reports show today's figures, so they are linked only for today. */
  const linked = (label: string, href: string) =>
    isToday ? (
      <Link href={href} className="hover:underline">
        {label}
      </Link>
    ) : (
      label
    );

  const assets: FigureRow[] = [
    { label: linked("Cash in hand", "/banking"), hint: "Opening cash plus cash in, less cash out", value: b.assets.cashInHand },
    { label: linked("Bank", "/banking"), hint: "Opening balance plus UPI, card, cheque and bank transfers", value: b.assets.bank },
    { label: linked("Customers owe you", "/reports/customer-balances"), value: b.assets.receivables },
    ...(b.assets.vendorAdvances ? [{ label: "Paid in advance to vendors", value: b.assets.vendorAdvances }] : []),
    { label: "Stock in hand", hint: "At purchase price, before GST", value: b.assets.stock },
    ...(b.assets.equipment ? [{ label: "Equipment", hint: "At what was paid for it", value: b.assets.equipment }] : []),
    ...(b.assets.gstCredit
      ? [{ label: "GST credit", hint: "GST paid beyond GST charged on sales", value: b.assets.gstCredit }]
      : []),
    ...(b.assets.loansOverpaid
      ? [{ label: "Loans paid back beyond what was entered", hint: "Check the loans in Banking", value: b.assets.loansOverpaid }]
      : []),
    { label: "Total assets", value: b.totalAssets, strong: true },
  ];
  const liabilities: FigureRow[] = [
    { label: linked("You owe vendors", "/reports/vendor-balances"), value: b.liabilities.payables },
    ...(b.liabilities.customerAdvances
      ? [{ label: "Advances from customers", value: b.liabilities.customerAdvances }]
      : []),
    ...(b.liabilities.gstPayable
      ? [{ label: "GST to pay", hint: "GST charged on sales, less GST on purchases and GST already paid", value: b.liabilities.gstPayable }]
      : []),
    ...(b.liabilities.loans ? [{ label: "Loans", hint: "Taken, less paid back", value: b.liabilities.loans }] : []),
    { label: "Total liabilities", value: b.totalLiabilities, strong: true },
  ];
  const capital: FigureRow[] = [
    {
      label: "Profit this financial year",
      hint: `${formatDate(b.fyFrom)} to ${formatDate(asOf)}`,
      value: b.capital.profitThisYear,
    },
    ...(b.capital.ownerMoney
      ? [{ label: "Owner's money", hint: "Put in, less taken out", value: b.capital.ownerMoney }]
      : []),
    { label: "Capital and earlier profit", hint: "The balancing figure", value: b.capital.earlier },
    { label: "Owner's capital", value: b.capital.total, strong: true },
  ];

  return (
    <>
      <DatePicker asOf={asOf} today={today} />
      <p className="text-sm font-medium" aria-live="polite">
        As on {formatDate(asOf)}
      </p>
      <Figures title="What the business has (assets)" rows={assets} />
      <Figures title="What the business owes (liabilities)" rows={liabilities} />
      <Figures title="What is left for the owner (capital)" rows={capital} />
      <Figures
        rows={[
          {
            label: "Liabilities and capital",
            hint: "Always equal to total assets",
            value: b.totalLiabilities + b.capital.total,
            strong: true,
          },
        ]}
      />
      {(!b.openingSet || b.stockWithoutPrice > 0 || b.stockBelowZero > 0) && (
        <p className="rounded-3xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm dark:text-amber-100">
          {!b.openingSet && (
            <>
              The opening cash and bank balances are ₹0. If the shop had money on the day it started using ASM Books,
              add it in{" "}
              <Link href="/banking#opening" className="underline">
                Banking
              </Link>{" "}
              so the cash and bank figures are right.{" "}
            </>
          )}
          {b.stockWithoutPrice > 0 && (
            <>
              {b.stockWithoutPrice} part{b.stockWithoutPrice === 1 ? "" : "s"} in stock {b.stockWithoutPrice === 1 ? "has" : "have"} no
              purchase price and {b.stockWithoutPrice === 1 ? "is" : "are"} counted as ₹0.{" "}
            </>
          )}
          {b.stockBelowZero > 0 && (
            <>
              {b.stockBelowZero} part{b.stockBelowZero === 1 ? "" : "s"} with stock below zero {b.stockBelowZero === 1 ? "is" : "are"}{" "}
              counted as ₹0.
            </>
          )}
        </p>
      )}
    </>
  );
}

export default function BalanceSheetPage({ searchParams }: PageProps<"/reports/balance-sheet">) {
  return (
    <ReportPage>
      <ReportHeader title="Balance Sheet">
        What the business has and what it owes on a date. Enter your own money, loans, equipment and GST paid in{" "}
        <Link href="/banking">Banking</Link>, or the figures can be off. Ask your accountant before using it for tax or a
        loan.
      </ReportHeader>
      <Suspense fallback={<ReportSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </ReportPage>
  );
}
