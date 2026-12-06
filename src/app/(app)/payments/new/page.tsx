import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { NewPaymentForm, PaymentFormSkeleton } from "@/components/payments/payment-loaders";

export const metadata: Metadata = { title: "Receive payment" };

// Reading a payment slip can take a few minutes when the reading service is busy.
export const maxDuration = 300;

async function Form({ searchParams }: { searchParams: PageProps<"/payments/new">["searchParams"] }) {
  const query = await searchParams;
  const raw = query.customer;
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return <NewPaymentForm customerId={Number.isSafeInteger(n) && n > 0 ? n : null} query={query} />;
}

export default function NewPaymentPage({ searchParams }: PageProps<"/payments/new">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Receive payment</h1>
      <Suspense fallback={<PaymentFormSkeleton />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
