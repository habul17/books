import type { ReactNode } from "react";

/**
 * Fades each new screen in. Used as the route `template.tsx`: Next.js mounts a fresh
 * template whenever the screen below it changes, so the CSS animation plays on every screen change,
 * while filters, searches and refreshes on the same screen keep it and do not animate.
 * Plain CSS on purpose: it never holds the screen or delays a tap, unlike view transitions.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="page-in flex flex-1 flex-col">{children}</div>;
}
