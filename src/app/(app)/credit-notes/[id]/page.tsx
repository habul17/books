import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { deleteCreditNoteAction } from "@/app/(app)/credit-notes/actions";
import { Balance } from "@/components/customers/balance";
import { CancelCreditNoteForm } from "@/components/credit-notes/cancel-credit-note-form";
import { DeleteButton } from "@/components/forms/delete-button";
import { PrintButton, SharePdfButton } from "@/components/invoices/invoice-actions";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { customersHref } from "@/lib/customers/href";
import { formatDate } from "@/lib/format";
import { getCreditNote } from "@/server/credit-notes";
import { getBusiness } from "@/server/settings";
import { OwnerOnlyBlock } from "@/components/layout/owner-gate";

export const metadata: Metadata = { title: "Credit note" };

async function CreditNote({ params }: { params: PageProps<"/credit-notes/[id]">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [note, business] = await Promise.all([getCreditNote(id), getBusiness()]);
  if (!note) notFound();
  const final = note.status === "final";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 print:hidden max-md:*:grow">
        <h1 className="mr-auto flex flex-wrap items-center gap-2 text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          <span className="font-mono">{note.number}</span>
          {!final && <Badge variant="destructive">{note.deletedAt ? "deleted" : "cancelled"}</Badge>}
        </h1>
        <SharePdfButton href={`/credit-notes/${note.id}/pdf`} number={note.number} title={`Credit note ${note.number}`} />
        <PrintButton />
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground print:hidden">
        <span>
          Against invoice{" "}
          <Link href={`/invoices/${note.invoiceId}`} className="font-mono font-medium text-foreground hover:underline">
            {note.invoiceNumber}
          </Link>
        </span>
        <span>{note.refundType === "cash" ? "Money given back" : "Cut from pending amount"}</span>
        <span>{note.restocked ? "Parts put back in stock" : "Not put back in stock"}</span>
        {note.customerId != null && note.balanceNow != null && (
          <span>
            <Link href={customersHref({ id: note.customerId })} className="font-medium text-foreground hover:underline">
              {note.customerName}
            </Link>{" "}
            now: <Balance amount={note.balanceNow} />
          </span>
        )}
        {note.createdByName && <span>Made by {note.createdByName}</span>}
        {!final && note.cancelReason && <span>Cancelled: {note.cancelReason}</span>}
      </p>

      <InvoiceDocument
        invoice={note}
        business={business}
        nonGst={note.invoiceNonGst}
        title="Credit Note"
        numberLabel="Note No"
        user={note.createdByName}
        createdAt={note.createdAt}
        details={[
          { label: "Against Bill", value: `${note.invoiceNumber} of ${formatDate(note.invoiceDate)}` },
          { label: "Reason", value: note.reason },
        ]}
      />

      {note.deletedAt ? (
        <p className="text-sm text-muted-foreground print:hidden">
          This credit note was deleted. It is hidden from lists and reports; its number is kept as cancelled for GST.
        </p>
      ) : (
        <OwnerOnlyBlock>
          <div className="flex flex-col gap-3 print:hidden">
            {final && <CancelCreditNoteForm id={note.id} />}
            <DeleteButton noun="credit note" action={deleteCreditNoteAction.bind(null, note.id)} note="Returned stock comes back off the shelf. Only the newest is removed completely; an older one keeps its number as cancelled for GST." />
          </div>
        </OwnerOnlyBlock>
      )}
    </>
  );
}

export default function CreditNotePage({ params }: PageProps<"/credit-notes/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8 print:max-w-none print:gap-0">
      <Link
        href="/credit-notes"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0 print:hidden"
      >
        <ArrowLeftIcon className="size-4" /> All credit notes
      </Link>
      <Suspense fallback={<Skeleton className="h-[600px] rounded-3xl" />}>
        <CreditNote params={params} />
      </Suspense>
    </div>
  );
}
