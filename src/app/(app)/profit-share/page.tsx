import { ChevronRightIcon, PlusIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";

import { SectionTip } from "@/components/layout/section-tips";
import { OwnerGate } from "@/components/layout/owner-gate";
import { ScrollHere } from "@/components/profit-share/scroll-here";
import { CardLink, ShareCard } from "@/components/profit-share/share-card";
import { PeriodCaption } from "@/components/reports/period-caption";
import { PeriodPicker, periodParams, ReportSkeleton } from "@/components/reports/report-parts";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { formatDate, formatMoney } from "@/lib/format";
import { amountFor, hasEnded, partnerList, partnerName, scheduleLabel, type PartnerDef } from "@/lib/profit-share/share";
import { PAID_BY_LABELS } from "@/lib/profit-share/withdrawals";
import { PERIOD_PRESETS_WITH_6_MONTHS } from "@/lib/reports/period";
import { todayInIndia } from "@/server/invoice-writes";
import { getProfitShare, type ProfitShareData } from "@/server/profit-share";
import { readPeriod } from "@/server/reports";

export const metadata: Metadata = { title: "Profit Share" };

const PATH = "/profit-share";
const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (ym: string) => MONTH.format(new Date(`${ym}-01T00:00:00Z`));

/** One line per month of the period; each opens that month in full. */
function Months({ months, partners }: { months: ProfitShareData["months"]; partners: PartnerDef[] }) {
  const cell = "px-2 py-2.5 text-right whitespace-nowrap tabular-nums sm:px-4";
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-4 text-sm font-semibold text-muted-foreground">Month by month</h2>
      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full text-xs sm:text-sm">
          <caption className="sr-only">Money received, profit, and each partner&apos;s final profit, by month</caption>
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="px-2 py-2.5 text-left font-medium sm:px-4">
                Month
              </th>
              <th scope="col" className={`${cell} font-medium max-sm:hidden`}>
                Received
              </th>
              <th scope="col" className={`${cell} font-medium`}>
                Profit
              </th>
              {partners.map((p) => (
                <th key={p.id} scope="col" className={`${cell} font-medium`}>
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-foreground/[0.07]">
            {months.map((m) => (
              <tr key={m.month}>
                <th scope="row" className="px-2 py-2.5 text-left font-medium whitespace-nowrap sm:px-4">
                  <Link href={`${PATH}?from=${m.from}&to=${m.to}`} className="underline-offset-2 hover:underline">
                    {monthName(m.month)}
                  </Link>
                </th>
                <td className={`${cell} max-sm:hidden`}>{formatMoney(m.received)}</td>
                <td className={`${cell} ${m.profit < 0 ? "text-destructive" : ""}`}>{formatMoney(m.profit)}</td>
                {partners.map((p) => {
                  const final = m.shares[p.id]?.final ?? 0;
                  return (
                    <td key={p.id} className={`${cell} font-medium ${final < 0 ? "text-destructive" : ""}`}>
                      {formatMoney(final)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-xs text-muted-foreground">
        {partnerList(partners)}: final profit, after expenses. Tap a month to see it in full.
      </p>
    </section>
  );
}

/** The expenses taken from the partners' halves, with how often each fell in the dates on screen. */
function Expenses({ data, today }: { data: ProfitShareData; today: string }) {
  return (
    <section id="expenses" className="flex scroll-mt-20 flex-col gap-2">
      <ScrollHere id="expenses" />
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="text-sm font-semibold text-muted-foreground">Expenses from profit</h2>
        <Link href={`${PATH}/new`} className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
          <PlusIcon /> Add expense
        </Link>
      </div>
      {data.expenses.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-6 text-center text-sm text-muted-foreground">
          No expenses yet. Add one to take it off a partner&apos;s share, like {formatMoney(1500)} every month.
        </p>
      ) : (
        <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
          {data.expenses.map((e) => {
            const times = data.counted[e.id] ?? 0;
            return (
              <li key={e.id}>
                <Link
                  href={`${PATH}/${e.id}/edit`}
                  className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-foreground/[0.04] sm:px-6"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-medium break-words">{e.name}</span>
                    <span className="text-sm tabular-nums">
                      {data.partners
                        .filter((p) => amountFor(e, p.id) > 0)
                        .map((p) => `${p.name} ${formatMoney(amountFor(e, p.id))}`)
                        .join(" · ")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {scheduleLabel(e)}
                      {hasEnded(e, today) ? " · ended" : ""}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {times === 0
                        ? "Not taken off in these dates"
                        : times === 1
                          ? "Taken off once in these dates"
                          : `Taken off ${times} times in these dates`}
                    </span>
                    {times > 0 && (
                      <span className="text-xs text-muted-foreground">
                        Withdrawn:{" "}
                        {data.partners
                          .filter((p) => amountFor(e, p.id) > 0)
                          .map((p) => {
                            const took = data.expenseTaken[e.id]?.[p.id] ?? 0;
                            return `${p.name} ${took > 0 ? formatMoney(took) : "not yet"}`;
                          })
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Money each partner took out in the dates on screen, newest first; each opens to change or delete it. */
function Withdrawals({ data }: { data: ProfitShareData }) {
  const expenseName = new Map(data.expenses.map((e) => [e.id, e.name]));
  return (
    <section id="withdrawals" className="flex scroll-mt-20 flex-col gap-2">
      <ScrollHere id="withdrawals" />
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="text-sm font-semibold text-muted-foreground">Withdrawals</h2>
        <Link href={`${PATH}/withdrawals/new`} className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
          <PlusIcon /> Mark withdrawal
        </Link>
      </div>
      {data.withdrawals.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-foreground/15 p-6 text-center text-sm text-muted-foreground">
          No withdrawals in these dates. When {partnerList(data.partners, "or")} takes out profit, mark it here.
        </p>
      ) : (
        <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
          {data.withdrawals.map((w) => (
            <li key={w.id}>
              <Link
                href={`${PATH}/withdrawals/${w.id}/edit`}
                className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-foreground/[0.04] sm:px-6"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium break-words">
                      {partnerName(data.partners, w.partner)}
                      {w.expenseId != null && (
                        <span className="font-normal text-muted-foreground"> · for {expenseName.get(w.expenseId) ?? "a deleted expense"}</span>
                      )}
                    </span>
                    <span className="font-semibold tabular-nums">{formatMoney(w.amount)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {w.forMonth ? `${monthName(w.forMonth)} profit · taken on ${formatDate(w.date)}` : formatDate(w.date)} ·{" "}
                    {PAID_BY_LABELS[w.paidBy]}
                  </span>
                  {w.note && <span className="text-sm break-words">{w.note}</span>}
                </span>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Body({ searchParams }: { searchParams: PageProps<"/profit-share">["searchParams"] }) {
  const period = await readPeriod(periodParams(await searchParams), PERIOD_PRESETS_WITH_6_MONTHS);
  const data = await getProfitShare(period);
  return (
    <>
      <PeriodPicker path={PATH} period={period} presets={PERIOD_PRESETS_WITH_6_MONTHS} />
      <PeriodCaption period={period} />
      <ShareCard
        figures={data}
        share={data}
        withdrawn={data.withdrawn}
        footer={
          <CardLink href={`${PATH}/partners`}>
            <span className="inline-flex items-center gap-2">
              <UsersIcon className="size-4" aria-hidden /> Partners and their %
            </span>
          </CardLink>
        }
      />
      {data.months.length > 1 && <Months months={data.months} partners={data.partners} />}
      <Withdrawals data={data} />
      <Expenses data={data} today={todayInIndia()} />
    </>
  );
}

export default function ProfitSharePage({ searchParams }: PageProps<"/profit-share">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">
        Profit Share <SectionTip href={PATH} />
      </h1>
      <OwnerGate what="see Profit Share" fallback={<ReportSkeleton />}>
        <Suspense fallback={<ReportSkeleton />}>
          <Body searchParams={searchParams} />
        </Suspense>
      </OwnerGate>
    </div>
  );
}
