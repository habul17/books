import { PlusIcon, SettingsIcon, Share2Icon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { InvoiceList, InvoiceListSkeleton } from "@/components/invoices/invoice-list";
import { ListToolbar } from "@/components/forms/list-toolbar";
import { buttonVariants } from "@/components/ui/button";
import { INVOICE_STATUS_FILTERS, type InvoiceStatusFilter } from "@/server/invoices";

export const metadata: Metadata = { title: "Invoices" };

type Params = Awaited<PageProps<"/invoices">["searchParams"]>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function List({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const status = first(params.status);
  return (
    <InvoiceList
      filters={{
        query: first(params.q).slice(0, 200),
        status: (INVOICE_STATUS_FILTERS as string[]).includes(status) ? (status as InvoiceStatusFilter) : "all",
        customerId: null,
      }}
    />
  );
}

/** Custom fields are set up once, so the link sits quietly: in the header on a laptop, at the bottom on a phone. */
function FieldsLink({ className }: { className?: string }) {
  return (
    <Link
      href="/invoices/fields"
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full", className)}
    >
      <SettingsIcon /> Custom fields
    </Link>
  );
}

export default function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4">
        <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Invoices</h1>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:grow">
          <FieldsLink className="max-md:hidden" />
          <Link href="/invoices/share" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
            <Share2Icon /> Share many
          </Link>
          <Link
            href="/invoices/new"
            className={cn(buttonVariants({ size: "sm" }), "rounded-full shadow-[0_6px_20px_rgb(0_0_0/0.22)]")}
          >
            <PlusIcon /> New invoice
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <ListToolbar
          path="/invoices"
          label="Search invoices"
          placeholder="Search invoice no, customer or mobile…"
          filterLabel="Show"
          chips
          statusLabels={{
            all: "All",
            due: "Money to come",
            overdue: "Overdue",
            final: "Active",
            cancelled: "Cancelled",
          }}
        />
      </Suspense>
      <Suspense fallback={<InvoiceListSkeleton />}>
        <List searchParams={searchParams} />
      </Suspense>
      <FieldsLink className="w-full md:hidden" />
    </div>
  );
}
