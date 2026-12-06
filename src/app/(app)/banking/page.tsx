import { PlusIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { MoneyEntryList, MoneyEntryListSkeleton } from "@/components/banking/money-entry-list";
import { OpeningBalancesForm } from "@/components/business/business-forms";
import { ListToolbar } from "@/components/forms/list-toolbar";
import { OwnerGate } from "@/components/layout/owner-gate";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoTip } from "@/components/ui/info-tip";
import { SectionTip } from "@/components/layout/section-tips";
import { formatDate, formatMoney } from "@/lib/format";
import type { MoneyEntryStatusFilter } from "@/server/money-entries";
import { getBusiness } from "@/server/settings";
import { moneyToday } from "@/server/statements";

export const metadata: Metadata = { title: "Banking" };

type Params = Awaited<PageProps<"/banking">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Balances() {
  const m = await moneyToday();
  const cards = [
    { label: "Cash in hand", value: m.cash, hint: "What should be in the shop's cash box" },
    { label: "In the bank", value: m.bank, hint: "UPI, card, cheque and bank transfers" },
    { label: "Total", value: m.total, hint: `As on ${formatDate(m.today)}` },
  ];
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="glass rounded-3xl px-4 py-3">
            <dt className="text-sm text-muted-foreground">{c.label}</dt>
            <dd className={`text-2xl font-semibold tabular-nums ${c.value < 0 ? "text-destructive" : ""}`}>
              {formatMoney(c.value)}
            </dd>
            <dd className="text-xs text-muted-foreground">{c.hint}</dd>
          </div>
        ))}
      </dl>
      {!m.openingSet && (
        <p className="rounded-3xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm dark:text-amber-100">
          The opening cash and bank balances are ₹0. Enter what the shop had on the day it started using the app under{" "}
          <a href="#opening" className="underline">
            Opening balances
          </a>{" "}
          at the bottom of this page, so these figures match your cash box and your bank passbook.
        </p>
      )}
    </>
  );
}

async function Opening() {
  return <OpeningBalancesForm b={await getBusiness()} />;
}

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <MoneyEntryList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as MoneyEntryStatusFilter,
      }}
    />
  );
}

export default function BankingPage({ searchParams }: PageProps<"/banking">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">
          Banking{" "}
          <SectionTip href="/banking" />
        </h1>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:grow">
          <Link href="/banking/statement" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")}>
            <ScanLineIcon /> Check bank statement
          </Link>
          <Link href="/banking/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
            <PlusIcon /> New entry
          </Link>
        </div>
      </div>
      <OwnerGate what="see Banking" fallback={<Skeleton className="h-24 rounded-3xl" />}>
        <Suspense fallback={<Skeleton className="h-24 rounded-3xl" />}>
          <Balances />
        </Suspense>
        <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
          <ListToolbar
            path="/banking"
            label="Search entries"
            placeholder="Search name, reference or notes…"
            statusLabels={{ all: "All entries", final: "Active only", cancelled: "Cancelled only" }}
          />
        </Suspense>
        <Suspense fallback={<MoneyEntryListSkeleton />}>
          <List searchParams={searchParams} />
        </Suspense>
        <section id="opening" className="flex scroll-mt-20 flex-col gap-2 pt-2">
          <h2 className="px-1 text-sm font-semibold text-muted-foreground">
            Opening balances{" "}
            <InfoTip label="About opening balances">
              The cash and bank money you had on the day you started the app. Banking and the reports count from here.
              Set them once.
            </InfoTip>
          </h2>
          <div className="glass rounded-3xl p-4 sm:p-6">
            <Suspense fallback={<Skeleton className="h-24 rounded-3xl" />}>
              <Opening />
            </Suspense>
          </div>
        </section>
      </OwnerGate>
    </div>
  );
}
