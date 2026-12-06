import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "@/components/layout/reveal";

import { FreshOnShow } from "@/components/forms/fresh-on-show";
import { PartPhotoEditor } from "@/components/catalogue/part-photo-editor";
import { ProductForm } from "@/components/catalogue/product-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getProduct, getProductFormOptions } from "@/server/catalogue";
import { relatedPartsWithoutPhoto } from "@/server/product-photos";
import { getBusiness } from "@/server/settings";
import { dataKey } from "@/lib/data-key";

export const metadata: Metadata = { title: "Edit part" };

async function Form({ params }: { params: PageProps<"/catalogue/[id]/edit">["params"] }) {
  const id = Number((await params).id);
  const [product, options, business] = await Promise.all([getProduct(id), getProductFormOptions(), getBusiness()]);
  if (!product) notFound();
  const back = `/catalogue?q=${encodeURIComponent(product.partNo)}&id=${product.id}`;
  if (!product.canEdit) {
    return (
      <p className="rounded-3xl border border-dashed border-foreground/15 p-8 text-center text-sm text-muted-foreground">
        Only the owner can change a part. Please ask the owner.
      </p>
    );
  }
  const related = await relatedPartsWithoutPhoto(product.id, product.partNo);
  return (
    <>
      <PartPhotoEditor productId={product.id} partNo={product.partNo} photo={product.photo} related={related} />
      <ProductForm key={dataKey(product)} product={product} options={options} defaultGstRate={business.defaultGstRate} cancelHref={back} />
    </>
  );
}

export default function EditProductPage({ params }: PageProps<"/catalogue/[id]/edit">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">Edit part</h1>
      <FreshOnShow>
        <Suspense fallback={<Skeleton className="h-[560px] rounded-3xl" />}>
          <Form params={params} />
        </Suspense>
      </FreshOnShow>
    </div>
  );
}
