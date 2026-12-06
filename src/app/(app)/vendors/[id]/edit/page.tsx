import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { FreshOnShow } from "@/components/forms/fresh-on-show";
import { Skeleton } from "@/components/ui/skeleton";
import { VendorForm } from "@/components/vendors/vendor-form";
import { getVendor } from "@/server/vendors";
import { dataKey } from "@/lib/data-key";

export const metadata: Metadata = { title: "Edit vendor" };

async function Form({ params }: { params: PageProps<"/vendors/[id]/edit">["params"] }) {
  const id = Number((await params).id);
  const vendor = await getVendor(id);
  if (!vendor) notFound();
  return <VendorForm key={dataKey(vendor)} vendor={vendor} cancelHref={`/vendors/${vendor.id}`} />;
}

export default function EditVendorPage({ params }: PageProps<"/vendors/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Edit vendor</h1>
      <FreshOnShow>
        <Suspense fallback={<Skeleton className="h-[600px] rounded-3xl" />}>
          <Form params={params} />
        </Suspense>
      </FreshOnShow>
    </div>
  );
}
