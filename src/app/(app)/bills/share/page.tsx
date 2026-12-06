import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";

import { ShareMany } from "@/components/documents/share-many";
import { PeriodCaption } from "@/components/reports/period-caption";
import { PeriodPicker, periodParams, ReportSkeleton } from "@/components/reports/report-parts";
import { readPeriod } from "@/server/reports";
import { billsToShare } from "@/server/share-many";
import { InfoTip } from "@/components/ui/info-tip";

export const metadata: Metadata = { title: "Share bills" };

const PATH = "/bills/share";

async function Body({ searchParams }: { searchParams: PageProps<"/bills/share">["searchParams"] }) {
  const period = await readPeriod(periodParams(await searchParams));
  const rows = await billsToShare(period);
  return (
    <>
      <PeriodPicker path={PATH} period={period} />
      <PeriodCaption period={period} />
      <ShareMany
        key={`${period.from}-${period.to}`}
        what="bills"
        rows={rows.map((r) => ({
          id: r.id,
          number: r.number,
          date: r.date,
          name: r.name,
          amount: r.amount,
          pdf: `/bills/${r.id}/pdf`,
          fileName: `${r.name} bill ${r.number}`,
          blocked: r.files === 0 ? "No file attached" : undefined,
          cancelled: r.status === "cancelled",
        }))}
      />
    </>
  );
}

export default function ShareBillsPage({ searchParams }: PageProps<"/bills/share">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <Link
        href="/bills"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Bills
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
        Share bills{" "}
        <InfoTip label="About sharing bills">Pick the dates, tick the bills, then share them all at once on WhatsApp.</InfoTip>
      </h1>
      <Suspense fallback={<ReportSkeleton />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
