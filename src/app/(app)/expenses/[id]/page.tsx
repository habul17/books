import { ArrowLeftIcon, PencilIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { deleteExpenseAction } from "@/app/(app)/expenses/actions";
import { DocumentAttachments } from "@/components/documents/document-attachments";
import { CancelExpenseForm } from "@/components/expenses/cancel-expense-form";
import { ExpenseVoucher } from "@/components/expenses/expense-voucher";
import { DeleteButton } from "@/components/forms/delete-button";
import { PrintButton, SharePdfButton } from "@/components/invoices/invoice-actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getExpense } from "@/server/expenses";
import { getBusiness } from "@/server/settings";
import { OwnerOnlyBlock } from "@/components/layout/owner-gate";

export const metadata: Metadata = { title: "Expense" };

async function Expense({ params }: { params: PageProps<"/expenses/[id]">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const [expense, business] = await Promise.all([getExpense(id), getBusiness()]);
  if (!expense) notFound();
  const final = expense.status === "final";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 print:hidden max-md:*:grow">
        <h1 className="mr-auto flex flex-wrap items-center gap-2 text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          <span className="font-mono">{expense.number}</span>
          {!final && <Badge variant="destructive">cancelled</Badge>}
        </h1>
        <SharePdfButton href={`/expenses/${expense.id}/pdf`} number={expense.number} title={`Expense ${expense.number}`} />
        <PrintButton />
        {final && (
          <Link href={`/expenses/${expense.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <PencilIcon /> Edit
          </Link>
        )}
        <Link href="/expenses/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL)}>
          <PlusIcon /> Another expense
        </Link>
      </div>

      {(expense.createdByName || (!final && expense.cancelReason)) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground print:hidden">
          {expense.createdByName && <span>Recorded by {expense.createdByName}</span>}
          {!final && expense.cancelReason && <span>Cancelled: {expense.cancelReason}</span>}
        </p>
      )}

      {/* Clips the tilted CANCELLED stamp on narrow screens so the page never scrolls sideways; print is untouched. */}
      <div className="overflow-x-clip print:overflow-visible">
        <ExpenseVoucher expense={expense} business={business} />
      </div>

      <DocumentAttachments
        link={{ expenseId: expense.id }}
        folder="receipts"
        hint="Keep a photo or PDF of the receipt here."
      />

      <OwnerOnlyBlock>
        <div className="flex flex-col gap-3">
          {final && <CancelExpenseForm id={expense.id} />}
          <DeleteButton noun="expense" action={deleteExpenseAction.bind(null, expense.id)} />
        </div>
      </OwnerOnlyBlock>
    </>
  );
}

export default function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8 print:max-w-none">
      <Link
        href="/expenses"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0 print:hidden"
      >
        <ArrowLeftIcon className="size-4" /> All expenses
      </Link>
      <Suspense fallback={<Skeleton className="h-[480px] rounded-3xl" />}>
        <Expense params={params} />
      </Suspense>
    </div>
  );
}
