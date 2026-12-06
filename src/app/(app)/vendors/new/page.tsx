import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "@/components/layout/reveal";

import { Skeleton } from "@/components/ui/skeleton";
import { VendorForm } from "@/components/vendors/vendor-form";
import { requireUser } from "@/server/auth";
import { billScanReady } from "@/server/bill-scan";

export const metadata: Metadata = { title: "New vendor" };

// Reading a card photo can take a few minutes when the reading service is busy.
export const maxDuration = 300;

async function Form() {
  await connection(); // Whether scanning is set up is read per request, not baked in at build time.
  await requireUser();
  return <VendorForm vendor={null} cancelHref="/vendors" scanReady={billScanReady()} />;
}

export default function NewVendorPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">New vendor</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Form />
      </Suspense>
    </div>
  );
}
