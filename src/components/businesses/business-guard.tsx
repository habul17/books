"use client";

import { useEffect } from "react";

import { BUSINESS_VIEW_COOKIE } from "@/lib/business-cookie";

/**
 * Reloads this page when another tab or the installed app has switched to a
 * different business, so nothing typed here is saved into the wrong one.
 */
export function BusinessGuard({ id }: { id: number }) {
  useEffect(() => {
    const check = () => {
      const match = document.cookie.match(new RegExp(`(?:^|; )${BUSINESS_VIEW_COOKIE}=(\\d+)`));
      if (match && Number(match[1]) !== id) window.location.reload();
    };
    const onVisible = () => document.visibilityState === "visible" && check();
    check();
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id]);
  return null;
}
