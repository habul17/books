import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { OwnerGate } from "@/components/layout/owner-gate";
import { WithdrawalForm } from "@/components/profit-share/withdrawal-form";
import { Skeleton } from "@/components/ui/skeleton";
import { todayInIndia } from "@/server/invoice-writes";
import { leftToTake, loadPartners, loadShareExpenses } from "@/server/profit-share";

export const metadata: Metadata = { title: "Mark withdrawal" };

async function Form({ searchParams }: { searchParams: PageProps<"/profit-share/withdrawals/new">["searchParams"] }) {
  await connection(); // Today's date must be read per request, not at build time.
  const { partner } = await searchParams;
  const today = todayInIndia();
  const [left, expenses, partners] = await Promise.all([leftToTake(today), loadShareExpenses(), loadPartners()]);
  return (
    <WithdrawalForm
      partner={partners.find((p) => p.id === partner)?.id}
      expenses={expenses}
      today={today}
      left={left}
      partners={partners}
    />
  );
}

export default function NewWithdrawalPage({ searchParams }: PageProps<"/profit-share/withdrawals/new">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <Link
        href="/profit-share#withdrawals"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Profit Share
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Mark withdrawal</h1>
      <OwnerGate what="mark withdrawals" fallback={<Skeleton className="h-80 rounded-3xl" />}>
        <Form searchParams={searchParams} />
      </OwnerGate>
    </div>
  );
}
