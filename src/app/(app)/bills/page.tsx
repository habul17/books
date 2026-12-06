import { PlusIcon, Share2Icon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { BillList, BillListSkeleton } from "@/components/bills/bill-list";
import { ListToolbar } from "@/components/forms/list-toolbar";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import type { BillStatusFilter } from "@/server/bills";

export const metadata: Metadata = { title: "Bills" };

type Params = Awaited<PageProps<"/bills">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <BillList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as BillStatusFilter,
        vendorId: null,
      }}
    />
  );
}

export default function BillsPage({ searchParams }: PageProps<"/bills">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Bills</h1>
        <div className="flex gap-2 max-md:w-full max-md:*:grow">
          <Link href="/bills/share" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
            <Share2Icon /> Share many
          </Link>
          <Link href="/bills/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
            <PlusIcon /> New bill
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <ListToolbar
          path="/bills"
          label="Search bills"
          placeholder="Search bill no, vendor or mobile…"
          statusLabels={{ all: "All bills", final: "Active only", cancelled: "Cancelled only" }}
        />
      </Suspense>
      <Suspense fallback={<BillListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
