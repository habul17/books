"use client";

import { EllipsisIcon, LogOutIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";

import { signOut } from "@/app/login/actions";

import type { BusinessKind } from "@/lib/customer-words";

import { isActive, isFormPage, moduleGroupsFor, tabModulesFor } from "./modules";

/** Pages reached from the "More" tab, so that tab lights up on them. */
const MORE_PATHS = ["/more", "/reminders", "/notes", "/banking", "/profit-share", "/reports", "/business", "/settings", "/price-lists", "/payments", "/recurring", "/credit-notes", "/sales", "/eway-bills", "/vendors", "/purchase-orders", "/bills", "/payments-made", "/purchase-returns", "/expenses", "/stock", "/fast-slow", "/inventory-adjustments", "/users", "/businesses", "/documents", "/backup", "/account"];

const sideLink = "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors";
const sideLinkIdle = "hover:bg-white/55 dark:hover:bg-white/[0.07] plain:hover:bg-foreground/[0.05]";
/** The current page: a raised white pill, like the selected row in a Mac sidebar. */
// The plain look has a white sidebar, so there it is a soft grey pill.
// In dark mode it is a faint white pill with white words.
const sideLinkActive =
  "bg-white text-tint shadow-[0_1px_3px_rgb(15_23_42/0.08)] dark:bg-white/10 dark:text-foreground dark:shadow-none plain:bg-tint/10 plain:shadow-none plain:dark:bg-tint/25";

/**
 * Desktop sidebar: the built modules, grouped. `pathname` marks the current
 * page (null while it is not known yet, e.g. as a Suspense fallback).
 */
export function SidebarLinks({
  pathname,
  isOwner,
  kind = "parts",
}: {
  pathname: string | null;
  isOwner: boolean;
  kind?: BusinessKind;
}) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-4">
      {moduleGroupsFor(isOwner, kind).map((group) => {
        const ready = group.modules.filter((m) => m.href != null);
        if (ready.length === 0) return null;
        return (
          <div key={group.title ?? "top"} className="flex flex-col gap-1">
            {group.title && (
              <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {group.title}
              </p>
            )}
            {ready.map((m) => {
              const active = isActive(pathname, m.href);
              return (
                <Link
                  key={m.label}
                  href={m.href!}
                  aria-current={active ? "page" : undefined}
                  className={cn(sideLink, active ? sideLinkActive : sideLinkIdle)}
                >
                  <m.icon className={cn("size-4 shrink-0", active ? "text-tint" : "text-muted-foreground")} aria-hidden />
                  {m.label}
                </Link>
              );
            })}
          </div>
        );
      })}
      {/* On the computer, Sign out sits at the end of the menu (the phone has it under More). */}
      <form action={signOut}>
        <button type="submit" className={cn(sideLink, sideLinkIdle, "w-full")}>
          <LogOutIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          Sign out
        </button>
      </form>
    </nav>
  );
}

/** Reads the current URL, so render it inside <Suspense> with `<SidebarLinks pathname={null} isOwner={false} />` as the fallback. */
export function Sidebar({ isOwner, kind }: { isOwner: boolean; kind: BusinessKind }) {
  return <SidebarLinks pathname={usePathname()} isOwner={isOwner} kind={kind} />;
}

const MORE_TAB = { label: "More", icon: EllipsisIcon, href: "/more" };

/** Phone bottom tab bar, like a native app. Hidden on full-screen forms. */
export function BottomTabsView({ pathname, kind = "parts" }: { pathname: string | null; kind?: BusinessKind }) {
  if (isFormPage(pathname)) return null;
  const moreActive = pathname != null && MORE_PATHS.some((p) => isActive(pathname, p));
  return (
    <nav
      aria-label="Tabs"
      className="glass-bar fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 rounded-full border border-(--glass-border) p-1 shadow-[0_10px_30px_rgb(15_23_42/0.12)] md:hidden dark:shadow-[0_10px_30px_rgb(0_0_0/0.5)] print:hidden"
    >
      {[...tabModulesFor(kind), MORE_TAB].map((t) => {
        const active = t.href === "/more" ? moreActive : isActive(pathname, t.href);
        return (
          <Link
            key={t.label}
            href={t.href!}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-full py-1.5 text-xs font-medium text-muted-foreground transition-colors",
              active && "font-semibold text-tint",
            )}
          >
            <t.icon className="size-5" aria-hidden />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Reads the current URL, so render it inside <Suspense> with `<BottomTabsView pathname={null} />` as the fallback. */
export function BottomTabs({ kind }: { kind: BusinessKind }) {
  return <BottomTabsView pathname={usePathname()} kind={kind} />;
}
