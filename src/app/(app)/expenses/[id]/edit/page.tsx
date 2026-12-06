import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { FreshOnShow } from "@/components/forms/fresh-on-show";
import { EditExpenseForm, ExpenseFormSkeleton } from "@/components/expenses/expense-loaders";

export const metadata: Metadata = { title: "Edit expense" };

async function Form({ params }: { params: PageProps<"/expenses/[id]/edit">["params"] }) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  return <EditExpenseForm id={id} />;
}

export default function EditExpensePage({ params }: PageProps<"/expenses/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Edit expense</h1>
      <FreshOnShow>
        <Suspense fallback={<ExpenseFormSkeleton />}>
          <Form params={params} />
        </Suspense>
      </FreshOnShow>
    </div>
  );
}
