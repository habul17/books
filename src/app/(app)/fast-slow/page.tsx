import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { MovementList } from "@/components/stock/movement-list";
import { Skeleton } from "@/components/ui/skeleton";
import { readPeriod } from "@/lib/stock/movement";
import { stockMovement } from "@/server/movement";
import { SectionTip } from "@/components/layout/section-tips";
import { OwnerOnly } from "@/components/users/user-bits";
import { isOwner, requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Fast & Slow" };

async function Body({ searchParams }: { searchParams: PageProps<"/fast-slow">["searchParams"] }) {
  // Staff never see it in the menu; an opened link gets a plain message instead of an error.
  if (!isOwner(await requireUser())) return <OwnerOnly what="see Fast & Slow" />;
  const days = readPeriod((await searchParams).days);
  const { rows } = await stockMovement(days);
  return <MovementList key={days} rows={rows} days={days} />;
}

export default function FastSlowPage({ searchParams }: PageProps<"/fast-slow">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 md:gap-8">
      <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">
        Fast &amp; Slow <SectionTip href="/fast-slow" />
      </h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
