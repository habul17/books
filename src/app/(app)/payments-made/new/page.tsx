import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { NewVendorPaymentForm, VendorPaymentFormSkeleton } from "@/components/payments-made/vendor-payment-loaders";

export const metadata: Metadata = { title: "Pay a vendor" };

// Reading a payment slip can take a few minutes when the reading service is busy.
export const maxDuration = 300;

async function Form({ searchParams }: { searchParams: PageProps<"/payments-made/new">["searchParams"] }) {
  const query = await searchParams;
  const raw = query.vendor;
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return <NewVendorPaymentForm vendorId={Number.isSafeInteger(n) && n > 0 ? n : null} query={query} />;
}

export default function NewVendorPaymentPage({ searchParams }: PageProps<"/payments-made/new">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Pay a vendor</h1>
      <Suspense fallback={<VendorPaymentFormSkeleton />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
