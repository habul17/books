import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "@/components/layout/reveal";

import { AdjustmentForm } from "@/components/adjustments/adjustment-form";
import { Skeleton } from "@/components/ui/skeleton";
import { ADJUSTMENT_REASONS } from "@/lib/adjustments/validation";
import { requireUser } from "@/server/auth";
import { billScanReady } from "@/server/bill-scan";
import { todayInIndia } from "@/server/invoice-writes";

export const metadata: Metadata = { title: "New adjustment" };

// Reading a count sheet photo can take a few minutes when the reading service is busy.
export const maxDuration = 300;

async function Form() {
  await connection(); // Today's date must be read per request, not at build time.
  await requireUser();
  return (
    <AdjustmentForm
      initial={{ id: null, date: todayInIndia(), reason: ADJUSTMENT_REASONS[0], notes: "", lines: [] }}
      scanReady={billScanReady()}
    />
  );
}

export default function NewAdjustmentPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">New adjustment</h1>
      <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
        <Form />
      </Suspense>
    </div>
  );
}
