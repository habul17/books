import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { FreshOnShow } from "@/components/forms/fresh-on-show";
import { EditInvoiceEditor, EditorSkeleton } from "@/components/invoices/editor-loaders";

export const metadata: Metadata = { title: "Edit invoice" };

async function Editor({ params }: { params: PageProps<"/invoices/[id]/edit">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  return <EditInvoiceEditor id={id} />;
}

export default function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Edit invoice</h1>
      <FreshOnShow>
        <Suspense fallback={<EditorSkeleton />}>
          <Editor params={params} />
        </Suspense>
      </FreshOnShow>
    </div>
  );
}
