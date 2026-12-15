import type { Metadata } from "next";
import { Suspense } from "react";

import { BackTitle, OwnerOnly } from "@/components/users/user-bits";
import { NewUserForm } from "@/components/users/user-forms";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/auth";
import { loadBusinesses } from "@/server/businesses";

export const metadata: Metadata = { title: "Add user" };

async function Body() {
  const me = await requireUser();
  if (!me.isAdmin) return <OwnerOnly what="add users" />;
  return <NewUserForm businesses={await loadBusinesses()} />;
}

export default function NewUserPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackTitle href="/users" label="Back to Users" title="Add user" />
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <Body />
      </Suspense>
    </div>
  );
}
