import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { NewBusinessForm } from "@/components/businesses/business-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OwnerOnly } from "@/components/users/user-bits";
import { requireUser } from "@/server/auth";
import { BUSINESS_KIND_LABELS, GST_MODE_LABELS, loadBusinesses } from "@/server/businesses";

export const metadata: Metadata = { title: "Businesses" };

// Creating a business sets up a whole new database.
export const maxDuration = 60;

async function Body() {
  await connection(); // Always read live data; never prerender at build time.
  const me = await requireUser();
  if (!me.isAdmin) return <OwnerOnly what="manage businesses" />;
  const businesses = await loadBusinesses();
  return (
    <>
      <ul className="glass divide-y divide-border/60 overflow-hidden rounded-3xl">
        {businesses.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5">
            <span className="font-medium">
              {b.name}
              {b.id === me.business.id && <span className="font-normal text-muted-foreground"> (open now)</span>}
            </span>
            <span className="text-sm text-muted-foreground">
              {b.dbName === null ? "Main business · " : ""}
              {BUSINESS_KIND_LABELS[b.kind]} · {GST_MODE_LABELS[b.gstMode]}
            </span>
          </li>
        ))}
      </ul>
      <Card>
        <CardHeader>
          <CardTitle>New business</CardTitle>
        </CardHeader>
        <CardContent>
          <NewBusinessForm />
        </CardContent>
      </Card>
    </>
  );
}

export default function BusinessesPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">Businesses</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Body />
      </Suspense>
    </div>
  );
}
