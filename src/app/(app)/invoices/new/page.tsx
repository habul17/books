import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { EditorSkeleton, NewInvoiceEditor } from "@/components/invoices/editor-loaders";

export const metadata: Metadata = { title: "New invoice" };

// Reading an order photo can take a few minutes when the reading service is busy.
export const maxDuration = 300;

async function Editor({ searchParams }: { searchParams: PageProps<"/invoices/new">["searchParams"] }) {
  const query = await searchParams;
  const positive = (raw: string | string[] | undefined) => {
    const n = Number(Array.isArray(raw) ? raw[0] : raw);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  };
  // `from` starts the invoice from a quote, sales order or delivery challan; `repeat` from a recurring invoice.
  return (
    <NewInvoiceEditor
      customerId={positive(query.customer)}
      fromDocId={positive(query.from)}
      repeatId={positive(query.repeat)}
    />
  );
}

export default function NewInvoicePage({ searchParams }: PageProps<"/invoices/new">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">New invoice</h1>
      <Suspense fallback={<EditorSkeleton />}>
        <Editor searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
