import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";

import { formatDateTime, OwnerOnly } from "@/components/users/user-bits";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionTip } from "@/components/layout/section-tips";
import { ROLE_LABELS } from "@/lib/auth/user-validation";
import { listUsers } from "@/server/users";

export const metadata: Metadata = { title: "Users" };

function Title() {
  return (
    <h1 className="px-1 text-[2.125rem] leading-tight font-bold tracking-tight max-md:sr-only">
      Users <SectionTip href="/users" />
    </h1>
  );
}

async function Users() {
  const data = await listUsers();
  if (!data) {
    return (
      <>
        <Title />
        <OwnerOnly what="manage users" />
      </>
    );
  }
  return (
    <>
      {/* The title and its one action share a row on a laptop, as on every list page. */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4">
        <Title />
        <Link href="/users/new" className={cn(buttonVariants({ size: "sm" }), PRIMARY_PILL, "max-md:w-full")}>
          <PlusIcon /> Add user
        </Link>
      </div>
      <ul className="flex flex-col divide-y divide-foreground/[0.07] glass rounded-3xl overflow-hidden">
        {data.items.map((u) => (
          <li key={u.id}>
            <Link
              href={`/users/${u.id}`}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-4 py-4 sm:px-5 hover:bg-foreground/[0.04]",
                !u.active && "opacity-60",
              )}
            >
              <span className="font-medium break-words">
                {u.name}
                {u.id === data.me.id && <span className="font-normal text-muted-foreground"> (you)</span>}
              </span>
              <span className="flex justify-end gap-1">
                {!u.active && <Badge variant="outline">switched off</Badge>}
                {u.lockedUntil && u.lockedUntil > new Date() && <Badge variant="destructive">locked</Badge>}
                <Badge variant={u.role === "owner" ? "default" : "secondary"}>{ROLE_LABELS[u.role]}</Badge>
              </span>
              <span className="col-span-2 text-[0.8125rem] leading-snug break-words text-muted-foreground">
                <span className="font-mono">{u.username}</span> · last signed in <span className="whitespace-nowrap">{formatDateTime(u.lastLoginAt)}</span>
                {data.businesses.length > 1 && (
                  <span className="block">
                    {data.businesses
                      .flatMap((b) => {
                        const a = u.access.find((x) => x.orgId === b.id);
                        return a ? [`${b.name}: ${ROLE_LABELS[a.role]}`] : [];
                      })
                      .join(" · ") || "No business"}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function UsersPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 md:gap-8">
      <Suspense
        fallback={
          <>
            <Title />
            <Skeleton className="h-48 rounded-3xl" />
          </>
        }
      >
        <Users />
      </Suspense>
    </div>
  );
}
