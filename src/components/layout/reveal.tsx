import { Suspense as ReactSuspense, ViewTransition, type ComponentProps } from "react";

/**
 * React's Suspense, with the content fading in when it replaces the loading placeholder
 * (after a screen change or a new search). The first page load shows it straight away.
 */
export function Suspense({ children, ...props }: ComponentProps<typeof ReactSuspense>) {
  return (
    <ReactSuspense {...props}>
      <ViewTransition enter="reveal" default="none">
        {children}
      </ViewTransition>
    </ReactSuspense>
  );
}
