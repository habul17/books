import { ViewTransition, type ReactNode } from "react";

/**
 * Fades each new screen in, rising a little, as you move between screens. Used as the route
 * `template.tsx`: Next.js mounts a fresh template whenever the screen below it changes, which plays
 * the enter and exit; filters, searches and refreshes on the same screen keep it and do not animate.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
