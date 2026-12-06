import { PlusIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "@/components/layout/reveal";
import { cn } from "cn";

import { ProductDetailPanel, ProductDetailSkeleton } from "@/components/catalogue/product-detail";
import { ItemsSummary, ItemsTabs, ProductResults, ProductResultsSkeleton } from "@/components/catalogue/product-results";
import { SearchBox } from "@/components/catalogue/search-box";
import { PRIMARY_PILL } from "@/components/ui/button";
import { readShow } from "@/lib/stock/item-status";

export const metadata: Metadata = { title: "Items" };

type Params = { q?: string | string[]; id?: string | string[]; show?: string | string[] };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function Results({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const q = first(params.q);
  const id = Number(first(params.id)) || null;
  const show = readShow(first(params.show));
  return (
    <div className={id ? "hidden lg:flex lg:flex-col lg:gap-5" : "flex flex-col gap-5"}>
      {!q.trim() && <ItemsSummary />}
      <ItemsTabs query={q} show={show} />
      <ProductResults query={q} selectedId={id} show={show} />
    </div>
  );
}

async function Detail({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const id = Number(first(params.id)) || null;
  if (!id) {
    return (
      <p className="hidden rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground lg:block">
        Select a product to see its prices and history.
      </p>
    );
  }
  return <ProductDetailPanel id={id} query={first(params.q)} />;
}

export default function CataloguePage({ searchParams }: PageProps<"/catalogue">) {
  return (
    <div className="flex flex-col gap-5 md:gap-6">
      {/* On the phone this row stands in for the top bar, so the title sits where every other screen has it. */}
      <div className="flex items-center justify-between gap-2 max-md:-mt-4 max-md:h-14">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Items</h1>
        <div className="flex items-center gap-2">
          <Link
            href="/catalogue/rate-list"
            aria-label="Read a rate list"
            title="Read a rate list"
            className="glass flex size-9 items-center justify-center rounded-full transition-colors hover:bg-(--glass-hover)"
          >
            <ScanLineIcon className="size-4" />
          </Link>
          <Link
            href="/catalogue/new"
            aria-label="Add part"
            title="Add part"
            className={cn(
              "flex size-9 items-center justify-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90",
              PRIMARY_PILL,
            )}
          >
            <PlusIcon className="size-4" />
          </Link>
        </div>
      </div>
      <Suspense fallback={<div className="h-(--control-h) rounded-full bg-muted" />}>
        <SearchBox />
      </Suspense>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Suspense fallback={<ProductResultsSkeleton />}>
          <Results searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<ProductDetailSkeleton />}>
          <Detail searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
