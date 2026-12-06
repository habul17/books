import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { FreshOnShow } from "@/components/forms/fresh-on-show";
import { BillEditorSkeleton, EditPurchaseOrderForm } from "@/components/bills/bill-loaders";

export const metadata: Metadata = { title: "Edit purchase order" };

async function Form({ params }: { params: PageProps<"/purchase-orders/[id]/edit">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  return <EditPurchaseOrderForm id={id} />;
}

export default function EditPurchaseOrderPage({ params }: PageProps<"/purchase-orders/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Edit purchase order</h1>
      <FreshOnShow>
        <Suspense fallback={<BillEditorSkeleton />}>
          <Form params={params} />
        </Suspense>
      </FreshOnShow>
    </div>
  );
}
