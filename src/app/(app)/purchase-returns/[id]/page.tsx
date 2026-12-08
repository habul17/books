import { ArrowLeftIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";

import { deletePurchaseReturnAction } from "@/app/(app)/purchase-returns/actions";
import { DeleteButton } from "@/components/forms/delete-button";
import { PrintButton, SharePdfButton } from "@/components/invoices/invoice-actions";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { OwnerOnlyBlock } from "@/components/layout/owner-gate";
import { CancelPurchaseReturnForm } from "@/components/purchase-returns/cancel-purchase-return-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { DocumentAttachments } from "@/components/documents/document-attachments";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/format";
import { getPurchaseReturn } from "@/server/purchase-returns";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Purchase return" };

async function PurchaseReturn({ params }: { params: PageProps<"/purchase-returns/[id]">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [pr, business] = await Promise.all([getPurchaseReturn(id), getBusiness()]);
  if (!pr) notFound();
  const final = pr.status === "final";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 print:hidden max-md:*:grow">
        <h1 className="mr-auto flex flex-wrap items-center gap-2 text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          <span className="font-mono">{pr.number}</span>
          {pr.nonGst && <Badge variant="outline">Non-GST</Badge>}
          {!final && <Badge variant="destructive">{pr.deletedAt ? "deleted" : "cancelled"}</Badge>}
        </h1>
        <SharePdfButton href={`/purchase-returns/${pr.id}/pdf`} number={pr.number} title={`Purchase return ${pr.number}`} />
        <PrintButton />
        <Link href="/purchase-returns/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
          <PlusIcon /> Another return
        </Link>
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground print:hidden">
        <span>Parts taken out of stock</span>
        <span>
          <Link href={`/vendors/${pr.vendorId}`} className="font-medium text-foreground hover:underline">
            {pr.vendorName}
          </Link>{" "}
          now: you owe {formatMoney(pr.balanceNow)}
        </span>
        {pr.createdByName && <span>Made by {pr.createdByName}</span>}
        {!final && pr.cancelReason && <span>Cancelled: {pr.cancelReason}</span>}
      </p>

      <InvoiceDocument
        invoice={pr}
        business={business}
        nonGst={pr.nonGst}
        title="Debit Note"
        numberLabel="Note No"
        user={pr.createdByName}
        createdAt={pr.createdAt}
        details={[
          ...(pr.billRef ? [{ label: "Against Bill", value: pr.billRef }] : []),
          { label: "Reason", value: pr.reason },
        ]}
      />

      <DocumentAttachments link={{ purchaseReturnId: pr.id }} folder="returns" hint="Keep a photo of the return slip or the supplier's credit note here." />

      {pr.deletedAt ? (
        <p className="text-sm text-muted-foreground print:hidden">
          This purchase return was deleted. It is hidden from lists and reports; its number is kept as cancelled for GST.
        </p>
      ) : (
        <OwnerOnlyBlock>
          <div className="flex flex-col gap-3 print:hidden">
            {final && <CancelPurchaseReturnForm id={pr.id} />}
            <DeleteButton noun="purchase return" action={deletePurchaseReturnAction.bind(null, pr.id)} note="The returned pieces come back on the shelf. Only the newest is removed completely; an older one keeps its number as cancelled for GST." />
          </div>
        </OwnerOnlyBlock>
      )}
    </>
  );
}

export default function PurchaseReturnPage({ params }: PageProps<"/purchase-returns/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8 print:max-w-none print:gap-0">
      <Link
        href="/purchase-returns"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0 print:hidden"
      >
        <ArrowLeftIcon className="size-4" /> All purchase returns
      </Link>
      <Suspense fallback={<Skeleton className="h-[600px] rounded-3xl" />}>
        <PurchaseReturn params={params} />
      </Suspense>
    </div>
  );
}
