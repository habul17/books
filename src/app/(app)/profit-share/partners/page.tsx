import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { OwnerGate } from "@/components/layout/owner-gate";
import { PartnersForm } from "@/components/profit-share/partners-form";
import { Skeleton } from "@/components/ui/skeleton";
import { dataKey } from "@/lib/data-key";
import { loadPartners } from "@/server/profit-share";

export const metadata: Metadata = { title: "Partners" };

async function Form() {
  await connection();
  const partners = await loadPartners();
  return <PartnersForm key={dataKey(partners)} partners={partners} />;
}

export default function PartnersPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <Link
        href="/profit-share"
        className="-my-2.5 flex w-fit items-center gap-1 py-2.5 text-sm text-muted-foreground hover:text-foreground md:my-0 md:py-0"
      >
        <ArrowLeftIcon className="size-4" /> Profit Share
      </Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Partners</h1>
      <OwnerGate what="set the partners" fallback={<Skeleton className="h-60 rounded-3xl" />}>
        <Form />
      </OwnerGate>
    </div>
  );
}
