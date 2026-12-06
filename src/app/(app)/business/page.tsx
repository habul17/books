import { BanknoteIcon, ReceiptTextIcon, StoreIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { ModuleList } from "@/components/layout/module-list";
import { OwnerGate } from "@/components/layout/owner-gate";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionTip } from "@/components/layout/section-tips";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Business details" };

const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");

async function Parts() {
  const b = await getBusiness();
  return (
    <ModuleList
      rows={[
        {
          label: "Shop details",
          icon: StoreIcon,
          href: "/business/shop",
          note: join(b.name, b.city, b.gstin) || "Name, address, GSTIN, phone",
        },
        {
          label: "Bills",
          icon: ReceiptTextIcon,
          href: "/business/bills",
          note: join(b.invoiceTitle, `GST ${b.defaultGstRate}%`, `Numbers ${b.invoicePrefix}/…`),
        },
        {
          label: "Bank and UPI",
          icon: BanknoteIcon,
          href: "/business/bank",
          note: join(b.bankName, b.bankBranch, b.upiId && "UPI") || "Printed on bills so customers can pay",
        },
      ]}
    />
  );
}

export default function BusinessPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div className="flex flex-col gap-1 max-md:sr-only">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
          Business details{" "}
          <SectionTip href="/business" />
        </h1>
      </div>
      <OwnerGate what="see business details" fallback={<Skeleton className="h-48 rounded-3xl" />}>
        <Suspense fallback={<Skeleton className="h-48 rounded-3xl" />}>
          <Parts />
        </Suspense>
      </OwnerGate>
    </div>
  );
}
