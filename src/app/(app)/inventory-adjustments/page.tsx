import { ClipboardCheckIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { AdjustmentList, AdjustmentListSkeleton } from "@/components/adjustments/adjustment-list";
import { ListToolbar } from "@/components/forms/list-toolbar";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import type { AdjustmentStatusFilter } from "@/server/adjustments";

export const metadata: Metadata = { title: "Inventory adjustments" };

type Params = Awaited<PageProps<"/inventory-adjustments">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <AdjustmentList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as AdjustmentStatusFilter,
      }}
    />
  );
}

export default function AdjustmentsPage({ searchParams }: PageProps<"/inventory-adjustments">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Inventory adjustments</h1>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:grow">
          <Link href="/inventory-adjustments/stock-check" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")}>
            <ClipboardCheckIcon /> Stock check
          </Link>
          <Link href="/inventory-adjustments/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
            <PlusIcon /> New adjustment
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <ListToolbar
          path="/inventory-adjustments"
          label="Search adjustments"
          placeholder="Search reason, number, part no or name…"
          statusLabels={{ all: "All adjustments", final: "Active only", cancelled: "Cancelled only" }}
        />
      </Suspense>
      <Suspense fallback={<AdjustmentListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
