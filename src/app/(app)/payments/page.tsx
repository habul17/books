import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";

import { ListToolbar } from "@/components/forms/list-toolbar";
import { PaymentList, PaymentListSkeleton } from "@/components/payments/payment-list";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { monthName } from "@/lib/profit-share/withdrawals";
import { todayInIndia } from "@/server/invoice-writes";
import type { PaymentStatusFilter } from "@/server/payments";

export const metadata: Metadata = { title: "Payments received" };

type Params = Awaited<PageProps<"/payments">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

/** The search box, status chips and month dropdown: this month and the 11 before it, plus an older one from the link. */
async function Toolbar({ searchParams }: { searchParams: Promise<Params> }) {
  const chosen = first((await searchParams).month);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${todayInIndia().slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  if (MONTH.test(chosen) && !months.includes(chosen)) months.push(chosen);
  return (
    <ListToolbar
      path="/payments"
      label="Search payments"
      placeholder="Search nov 26, date, receipt no, customer, mobile…"
      statusLabels={{ all: "All payments", final: "Active only", cancelled: "Cancelled only" }}
      months={months.map((value) => ({ value, label: monthName(value) }))}
    />
  );
}

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  const month = first(params.month);
  return (
    <PaymentList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as PaymentStatusFilter,
        customerId: null,
        month: MONTH.test(month) ? month : undefined,
      }}
    />
  );
}

export default function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Payments received</h1>
        <Link href="/payments/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL, "max-md:w-full")}>
          <PlusIcon /> Receive payment
        </Link>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <Toolbar searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<PaymentListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
