import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { ListToolbar } from "@/components/forms/list-toolbar";
import { PaymentList, PaymentListSkeleton } from "@/components/payments/payment-list";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import type { PaymentStatusFilter } from "@/server/payments";

export const metadata: Metadata = { title: "Payments received" };

type Params = Awaited<PageProps<"/payments">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <PaymentList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as PaymentStatusFilter,
        customerId: null,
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
        <ListToolbar
          path="/payments"
          label="Search payments"
          placeholder="Search receipt no, customer, mobile or reference…"
          statusLabels={{ all: "All payments", final: "Active only", cancelled: "Cancelled only" }}
        />
      </Suspense>
      <Suspense fallback={<PaymentListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
