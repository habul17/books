import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "@/components/layout/reveal";

import { PurchaseReturnForm } from "@/components/purchase-returns/purchase-return-form";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoTip } from "@/components/ui/info-tip";
import { getBillEditorOptions } from "@/server/bills";
import { todayInIndia } from "@/server/invoice-writes";
import { pickVendorById } from "@/server/vendors";

export const metadata: Metadata = { title: "New purchase return" };

async function Form({ searchParams }: { searchParams: PageProps<"/purchase-returns/new">["searchParams"] }) {
  await connection(); // Today's date must be read per request, not at build time.
  const raw = (await searchParams).vendor;
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  const vendorId = Number.isSafeInteger(n) && n > 0 ? n : null;
  const [options, vendor] = await Promise.all([getBillEditorOptions(), vendorId ? pickVendorById(vendorId) : null]);
  return <PurchaseReturnForm key={vendor?.id ?? 0} today={todayInIndia()} vendor={vendor} sellerState={options.sellerState} scanReady={options.scanReady} />;
}

export default function NewPurchaseReturnPage({ searchParams }: PageProps<"/purchase-returns/new">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <div>
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          New purchase return{" "}
          <InfoTip label="About purchase returns">
            For damaged or wrong parts going back to the vendor. You get a debit note to send with them.
          </InfoTip>
        </h1>
      </div>
      <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
