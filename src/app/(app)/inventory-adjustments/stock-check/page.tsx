import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { StockCheck } from "@/components/adjustments/stock-check";
import { Skeleton } from "@/components/ui/skeleton";
import { stockList } from "@/server/adjustments";
import { InfoTip } from "@/components/ui/info-tip";

export const metadata: Metadata = { title: "Stock check" };

async function Body() {
  return <StockCheck parts={await stockList()} />;
}

export default function StockCheckPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight md:text-[2.125rem]">
        Stock check{" "}
        <InfoTip label="About the stock check">
          Compare each part with the shelf. Type the shelf count only where it is different, then save. Parts you leave
          empty are not changed. Stock found for a part never bought or sold in the app is saved as opening stock.
        </InfoTip>
      </h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Body />
      </Suspense>
    </div>
  );
}
