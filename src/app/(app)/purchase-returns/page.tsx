import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { ListToolbar } from "@/components/forms/list-toolbar";
import { PurchaseReturnList, PurchaseReturnListSkeleton } from "@/components/purchase-returns/purchase-return-list";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { SectionTip } from "@/components/layout/section-tips";
import type { PurchaseReturnStatusFilter } from "@/server/purchase-returns";

export const metadata: Metadata = { title: "Purchase returns" };

type Params = Awaited<PageProps<"/purchase-returns">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <PurchaseReturnList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as PurchaseReturnStatusFilter,
        vendorId: null,
      }}
    />
  );
}

export default function PurchaseReturnsPage({ searchParams }: PageProps<"/purchase-returns">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-md:sr-only">
          <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
            Purchase returns{" "}
            <SectionTip href="/purchase-returns" />
          </h1>
        </div>
        <Link href="/purchase-returns/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL, "max-md:w-full")}>
          <PlusIcon /> New return
        </Link>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <ListToolbar
          path="/purchase-returns"
          label="Search purchase returns"
          placeholder="Search debit note no, vendor or bill no…"
          statusLabels={{ all: "All returns", final: "Active only", cancelled: "Cancelled only" }}
        />
      </Suspense>
      <Suspense fallback={<PurchaseReturnListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
