import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { deleteWithdrawal } from "@/app/(app)/profit-share/actions";
import { OwnerGate } from "@/components/layout/owner-gate";
import { DeleteShareExpenseButton } from "@/components/profit-share/delete-expense-button";
import { WithdrawalForm } from "@/components/profit-share/withdrawal-form";
import { Skeleton } from "@/components/ui/skeleton";
import { dataKey } from "@/lib/data-key";
import { todayInIndia } from "@/server/invoice-writes";
import { getWithdrawal, leftToTake, loadPartners, loadShareExpenses } from "@/server/profit-share";

export const metadata: Metadata = { title: "Change withdrawal" };

async function Form({ params }: { params: PageProps<"/profit-share/withdrawals/[id]/edit">["params"] }) {
  await connection();
  const { id } = await params;
  const withdrawal = await getWithdrawal(id);
  if (!withdrawal) notFound();
  return (
    <>
      <WithdrawalForm
        key={dataKey(withdrawal)}
        withdrawal={withdrawal}
        expenses={await loadShareExpenses()}
        partners={await loadPartners()}
        today={todayInIndia()}
        left={await leftToTake(todayInIndia(), withdrawal.id)}
      />
      <div className="border-t pt-4">
        <DeleteShareExpenseButton
          id={withdrawal.id}
          action={deleteWithdrawal}
          label="Delete withdrawal"
          note="Only for one marked by mistake. It comes off the withdrawn total straight away."
        />
      </div>
    </>
  );
}

export default function EditWithdrawalPage({ params }: PageProps<"/profit-share/withdrawals/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <Link
        href="/profit-share#withdrawals"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Profit Share
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Change withdrawal</h1>
      <OwnerGate what="change withdrawals" fallback={<Skeleton className="h-80 rounded-3xl" />}>
        <Form params={params} />
      </OwnerGate>
    </div>
  );
}
