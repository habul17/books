import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { BillCopyUpdate } from "@/components/bills/bill-copy-update";
import { OwnerGate } from "@/components/layout/owner-gate";
import { Skeleton } from "@/components/ui/skeleton";
import { billScanReady } from "@/server/bill-scan";
import { getBill } from "@/server/bills";

export const metadata: Metadata = { title: "Update bill from new copy" };

async function Update({ params }: { params: PageProps<"/bills/[id]/new-copy">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const bill = await getBill(id);
  if (!bill || bill.status !== "final") notFound();
  return (
    <>
      <Link
        href={`/bills/${bill.id}`}
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Bill <span className="font-mono">{bill.billNo}</span>
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Update from new copy</h1>
      <BillCopyUpdate billId={bill.id} billNo={bill.billNo} ready={billScanReady()} />
    </>
  );
}

export default function BillNewCopyPage({ params }: PageProps<"/bills/[id]/new-copy">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <OwnerGate what="Updating a bill from a new copy" fallback={<Skeleton className="h-64 rounded-3xl" />}>
        <Suspense fallback={<Skeleton className="h-64 rounded-3xl" />}>
          <Update params={params} />
        </Suspense>
      </OwnerGate>
    </div>
  );
}
