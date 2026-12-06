import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { ExpenseList, ExpenseListSkeleton } from "@/components/expenses/expense-list";
import { ListToolbar } from "@/components/forms/list-toolbar";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import type { ExpenseStatusFilter } from "@/server/expenses";

export const metadata: Metadata = { title: "Expenses" };

type Params = Awaited<PageProps<"/expenses">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <ExpenseList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (["final", "cancelled"].includes(status) ? status : "all") as ExpenseStatusFilter,
      }}
    />
  );
}

export default function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Expenses</h1>
        <Link href="/expenses/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL, "max-md:w-full")}>
          <PlusIcon /> New expense
        </Link>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <ListToolbar
          path="/expenses"
          label="Search expenses"
          placeholder="Search category, paid to, number or notes…"
          statusLabels={{ all: "All expenses", final: "Active only", cancelled: "Cancelled only" }}
        />
      </Suspense>
      <Suspense fallback={<ExpenseListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
