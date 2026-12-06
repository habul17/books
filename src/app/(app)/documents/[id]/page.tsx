import { ArrowLeftIcon, DownloadIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { DeleteDocumentButton } from "@/components/documents/delete-document-button";
import { DocumentDetailsForm } from "@/components/documents/document-details-form";
import { ReplaceDocumentButton } from "@/components/documents/replace-document-button";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes } from "@/lib/documents/documents";
import { formatDate } from "@/lib/format";
import { viewerIsOwner } from "@/server/auth";
import { getDocument } from "@/server/documents";

export const metadata: Metadata = { title: "Document" };

async function Document({ params }: { params: PageProps<"/documents/[id]">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [doc, owner] = await Promise.all([getDocument(id), viewerIsOwner()]);
  if (!doc) notFound();
  const file = `/documents/${doc.id}/file`;
  const isPdf = doc.mimeType === "application/pdf";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 max-md:*:grow">
        <h1 className="mr-auto min-w-0 truncate text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">{doc.title}</h1>
        <a href={file} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ExternalLinkIcon /> Open
        </a>
        <a href={`${file}?download`} className={buttonVariants({ size: "sm" })}>
          <DownloadIcon /> Download
        </a>
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>
          {isPdf ? "PDF" : "Photo"} · {formatBytes(doc.size)}
        </span>
        <span>
          Added {formatDate(doc.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))}
          {doc.uploadedByName && ` by ${doc.uploadedByName}`}
        </span>
        {doc.replacedAt && (
          <span>
            File replaced {formatDate(doc.replacedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))}
            {doc.replacedByName && ` by ${doc.replacedByName}`}
          </span>
        )}
        {doc.billId != null && doc.billNo && (
          <span>
            Bill{" "}
            <Link href={`/bills/${doc.billId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.billNo}
            </Link>
          </span>
        )}
        {doc.expenseId != null && doc.expenseNumber && (
          <span>
            Expense{" "}
            <Link href={`/expenses/${doc.expenseId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.expenseNumber}
            </Link>
          </span>
        )}
        {doc.paymentId != null && doc.paymentNumber && (
          <span>
            Payment{" "}
            <Link href={`/payments/${doc.paymentId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.paymentNumber}
            </Link>
          </span>
        )}
        {doc.vendorPaymentId != null && doc.vendorPaymentNumber && (
          <span>
            Payment made{" "}
            <Link href={`/payments-made/${doc.vendorPaymentId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.vendorPaymentNumber}
            </Link>
          </span>
        )}
        {doc.purchaseReturnId != null && doc.purchaseReturnNumber && (
          <span>
            Purchase return{" "}
            <Link href={`/purchase-returns/${doc.purchaseReturnId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.purchaseReturnNumber}
            </Link>
          </span>
        )}
        {doc.invoiceId != null && doc.invoiceNumber && (
          <span>
            Invoice{" "}
            <Link href={`/invoices/${doc.invoiceId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.invoiceNumber}
            </Link>
          </span>
        )}
        {doc.purchaseOrderId != null && doc.purchaseOrderNumber && (
          <span>
            Purchase order{" "}
            <Link href={`/purchase-orders/${doc.purchaseOrderId}`} className="font-mono font-medium text-foreground hover:underline">
              {doc.purchaseOrderNumber}
            </Link>
          </span>
        )}
      </p>

      {isPdf ? (
        <a
          href={file}
          target="_blank"
          rel="noreferrer"
          className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground hover:bg-foreground/[0.04]"
        >
          This is a PDF. Press here to open it.
        </a>
      ) : (
        <a href={file} target="_blank" rel="noreferrer" className="overflow-hidden glass rounded-3xl">
          {/* A private file served by this app; the image optimiser must not cache it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file} alt={doc.title} className="mx-auto max-h-[70vh] w-auto max-w-full" />
        </a>
      )}

      <DocumentDetailsForm doc={doc} canHide={owner} />

      {owner && (
        <div className="flex flex-col gap-3">
          <ReplaceDocumentButton id={doc.id} />
          <DeleteDocumentButton id={doc.id} />
        </div>
      )}
    </>
  );
}

export default function DocumentPage({ params }: PageProps<"/documents/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <Link href="/documents" className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0">
        <ArrowLeftIcon className="size-4" /> All documents
      </Link>
      <Suspense fallback={<Skeleton className="h-[480px] rounded-3xl" />}>
        <Document params={params} />
      </Suspense>
    </div>
  );
}
