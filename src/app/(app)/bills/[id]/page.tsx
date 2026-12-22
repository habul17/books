import { ArrowLeftIcon, EyeIcon, FileDiffIcon, PencilIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { deleteBillAction } from "@/app/(app)/bills/actions";
import { CancelBillForm } from "@/components/bills/cancel-bill-form";
import { DocumentAttachments } from "@/components/documents/document-attachments";
import { DeleteButton } from "@/components/forms/delete-button";
import { SharePdfButton } from "@/components/invoices/invoice-actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VendorBalance } from "@/components/vendors/vendor-balance";
import { billOwed } from "@/lib/bills/owed";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { getBill } from "@/server/bills";
import { searchDocuments } from "@/server/documents";
import { OwnerOnlyBlock } from "@/components/layout/owner-gate";

export const metadata: Metadata = { title: "Bill" };

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between border-t pt-2 text-base font-semibold" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatMoney(value)}</dd>
    </div>
  );
}

async function Bill({
  params,
  searchParams,
}: {
  params: PageProps<"/bills/[id]">["params"];
  searchParams: PageProps<"/bills/[id]">["searchParams"];
}) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [b, attached] = await Promise.all([getBill(id), searchDocuments({ query: "", folder: "all", billId: id }, 1)]);
  if (!b) notFound();
  const final = b.status === "final";
  const inter = b.taxType === "inter";
  const fromCopy = (await searchParams).updated === "copy";

  return (
    <>
      {fromCopy && (
        <p role="status" className="glass rounded-3xl p-4 text-sm">
          Bill updated from the new copy. To swap the attached file too, open it under Attached files and tap Replace file.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 max-md:*:grow">
        <h1 className="mr-auto flex flex-wrap items-center gap-2 text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          Bill <span className="font-mono">{b.billNo}</span>
          {b.nonGst && <Badge variant="outline">Non-GST</Badge>}
          {!final && <Badge variant="destructive">cancelled</Badge>}
        </h1>
        {attached.count > 0 && (
          <>
            {/* The vendor's bill, all its files as one PDF, in the phone's own viewer. */}
            <a href={`/bills/${b.id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <EyeIcon /> View bill
            </a>
            <SharePdfButton href={`/bills/${b.id}/pdf`} number={`${b.vendorName} bill ${b.billNo}`} title={`${b.vendorName} bill ${b.billNo}`} />
          </>
        )}
        {final && (
          <Link href={`/bills/${b.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <PencilIcon /> Edit
          </Link>
        )}
        {final && (
          <OwnerOnlyBlock>
            <Link href={`/bills/${b.id}/new-copy`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <FileDiffIcon /> Update from new copy
            </Link>
          </OwnerOnlyBlock>
        )}
        <Link href={`/bills/new?vendor=${b.vendorId}`} className={buttonVariants({ size: "sm" })}>
          <PlusIcon /> Another bill
        </Link>
      </div>

      <div className="grid gap-4 glass rounded-3xl p-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Vendor</span>
          <Link href={`/vendors/${b.vendorId}`} className="font-medium hover:underline">
            {b.vendorName}
          </Link>
          <span className="text-xs text-muted-foreground">
            {[b.vendorCity, b.vendorMobile, b.vendorGstin].filter(Boolean).join(" · ")}
          </span>
          <span className="text-sm">
            Now: <VendorBalance amount={b.balanceNow} />
          </span>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Bill date</dt>
          <dd>{formatDate(b.date)}</dd>
          <dt className="text-muted-foreground">Due</dt>
          <dd>{b.dueDate ? formatDate(b.dueDate) : "—"}</dd>
          <dt className="text-muted-foreground">Tax</dt>
          <dd>{inter ? "IGST (other state)" : "CGST + SGST"}</dd>
          <dt className="text-muted-foreground">Prices</dt>
          <dd>{b.updatePrices ? "Purchase prices updated" : "Purchase prices not changed"}</dd>
          {b.purchaseOrderId != null && b.purchaseOrderNumber && (
            <>
              <dt className="text-muted-foreground">Order</dt>
              <dd>
                <Link href={`/purchase-orders/${b.purchaseOrderId}`} className="font-mono hover:underline">
                  {b.purchaseOrderNumber}
                </Link>
              </dd>
            </>
          )}
          {b.createdByName && (
            <>
              <dt className="text-muted-foreground">Entered by</dt>
              <dd>{b.createdByName}</dd>
            </>
          )}
          {!final && b.cancelReason && (
            <>
              <dt className="text-muted-foreground">Cancelled</dt>
              <dd>{b.cancelReason}</dd>
            </>
          )}
        </dl>
      </div>

      <ul className="flex flex-col divide-y divide-foreground/[0.07] glass rounded-3xl overflow-hidden">
        {b.lines.map((l) => (
          <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-3">
            <span className="truncate font-medium">{l.description}</span>
            <span className="text-right font-medium tabular-nums">{formatMoney(l.total)}</span>
            <span className="truncate text-xs text-muted-foreground">
              {l.partNo && <span className="font-mono">{l.partNo} · </span>}
              {formatQty(l.qty)} {l.unit} × ₹{l.rate}
              {l.discountPct > 0 && <> − {l.discountPct}%</>} · GST {l.gstRate}%
            </span>
            <span className="text-right text-xs text-muted-foreground tabular-nums">{formatMoney(l.taxable)}</span>
          </li>
        ))}
      </ul>

      <dl className="ml-auto flex w-full max-w-xs flex-col gap-1 text-sm">
        <Row label="Taxable value" value={b.taxableTotal} />
        {inter ? (
          <Row label="IGST" value={b.igstTotal} />
        ) : (
          <>
            <Row label="CGST" value={b.cgstTotal} />
            <Row label="SGST" value={b.sgstTotal} />
          </>
        )}
        {b.roundOff !== 0 && <Row label="Round off" value={b.roundOff} />}
        <Row label={b.discount > 0 ? "Bill total" : "Total"} value={b.grandTotal} strong={b.discount === 0} />
        {b.discount > 0 && (
          <>
            <Row label="Less: cash discount" value={-b.discount} />
            <Row label="To pay" value={billOwed(b)} strong />
          </>
        )}
      </dl>

      {b.notes && <p className="text-sm whitespace-pre-line text-muted-foreground">Note: {b.notes}</p>}

      <DocumentAttachments
        link={{ billId: b.id }}
        folder="bills"
        hint="Keep a photo or PDF of the vendor's paper bill here."
      />

      <OwnerOnlyBlock>
        <div className="flex flex-col gap-3">
          {final && <CancelBillForm id={b.id} />}
          <DeleteButton noun="bill" action={deleteBillAction.bind(null, b.id)} note="Its stock comes off the shelf count." />
        </div>
      </OwnerOnlyBlock>
    </>
  );
}

export default function BillPage({ params, searchParams }: PageProps<"/bills/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:gap-8">
      <Link href="/bills" className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0">
        <ArrowLeftIcon className="size-4" /> All bills
      </Link>
      <Suspense fallback={<Skeleton className="h-[480px] rounded-3xl" />}>
        <Bill params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
