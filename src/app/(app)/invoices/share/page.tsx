import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";

import { ShareMany } from "@/components/documents/share-many";
import { PeriodCaption } from "@/components/reports/period-caption";
import { PeriodPicker, periodParams, ReportSkeleton } from "@/components/reports/report-parts";
import { readPeriod } from "@/server/reports";
import { invoicesToShare } from "@/server/share-many";
import { InfoTip } from "@/components/ui/info-tip";

export const metadata: Metadata = { title: "Share invoices" };

const PATH = "/invoices/share";

async function Body({ searchParams }: { searchParams: PageProps<"/invoices/share">["searchParams"] }) {
  const period = await readPeriod(periodParams(await searchParams));
  const rows = await invoicesToShare(period);
  return (
    <>
      <PeriodPicker path={PATH} period={period} />
      <PeriodCaption period={period} />
      <ShareMany
        key={`${period.from}-${period.to}`}
        what="invoices"
        rows={rows.map((r) => ({
          id: r.id,
          number: r.number,
          date: r.date,
          name: r.name,
          amount: r.amount,
          pdf: `/invoices/${r.id}/pdf`,
          fileName: r.number,
          cancelled: r.status === "cancelled",
        }))}
      />
    </>
  );
}

export default function ShareInvoicesPage({ searchParams }: PageProps<"/invoices/share">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <Link
        href="/invoices"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Invoices
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
        Share invoices{" "}
        <InfoTip label="About sharing invoices">Pick the dates, tick the invoices, then share them all at once on WhatsApp.</InfoTip>
      </h1>
      <Suspense fallback={<ReportSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
