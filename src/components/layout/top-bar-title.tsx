"use client";

import { usePathname } from "next/navigation";

import type { BusinessKind } from "@/lib/customer-words";

import { sectionFor } from "./modules";
import { SectionTip } from "./section-tips";

/** The name of the section on screen, on the left of the phone's top bar. */
export function TopBarTitle({ kind }: { kind: BusinessKind }) {
  const pathname = usePathname();
  const section = sectionFor(pathname, kind);
  if (!section) return null;
  return (
    // The same big title as Items; the longest names step down a size so they fit beside the bell.
    <p
      className={`flex min-w-0 items-center gap-1 leading-tight font-bold tracking-tight ${section.label.length > 17 ? "text-2xl" : "text-[1.75rem]"}`}
    >
      <span className="truncate">{section.label}</span>
      {/* The tip explains the section's main screen, so it shows only there. */}
      {pathname === section.href && <SectionTip href={section.href} />}
    </p>
  );
}
