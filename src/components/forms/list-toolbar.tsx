"use client";

import { SearchIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "cn";

import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { listHref } from "@/lib/list-href";

const DEBOUNCE_MS = 200;

/** Search box plus an "all / active / cancelled" filter, kept in the URL. */
export function ListToolbar({
  path,
  placeholder,
  label,
  statusLabels,
  filterLabel = "Status",
  chips = true,
  months,
}: {
  path: string;
  placeholder: string;
  label: string;
  /** Status filter options as value → text, starting with "all"; leave out to hide the filter. */
  statusLabels?: Record<string, string>;
  /** What the filter chooses, for screen readers. */
  filterLabel?: string;
  /** Glass look: a round search box and the filter as a row of tap chips instead of a dropdown. */
  chips?: boolean;
  /** Months to choose from as YYYY-MM → text, newest first; adds a month dropdown before the chips. */
  months?: { value: string; label: string }[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(searchParams.get("q") ?? "");
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const status = searchParams.get("status") ?? "all";
  // A chip picked further along the row stays in view after the page reloads the list.
  const chipRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chipRow.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [status]);
  const month = searchParams.get("month") ?? "";
  const go = (next: { q?: string; status?: string; month?: string }) =>
    startTransition(() =>
      router.replace(
        listHref(path, { q: (next.q ?? value).trim(), status: next.status ?? status, month: next.month ?? month }),
        { scroll: false },
      ),
    );

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className={cn("relative min-w-60 flex-1", chips && "basis-full")}>
        <SearchIcon
          className={cn(
            "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground",
            chips && "left-4",
          )}
        />
        <Input
          type="search"
          value={value}
          onChange={(e) => {
            const next = e.target.value;
            setValue(next);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => go({ q: next }), DEBOUNCE_MS);
          }}
          placeholder={placeholder}
          aria-label={label}
          autoComplete="off"
          aria-busy={pending}
          className={chips ? "rounded-full pl-10" : "pl-9"}
        />
      </div>
      {statusLabels && chips && (
        // Scrolls sideways on a narrow phone instead of wrapping, so the list starts at the same height. -mx-5 matches the page edge (px-5).
        <div
          ref={chipRow}
          role="group"
          aria-label={filterLabel}
          className="-mx-5 -my-3 flex basis-[calc(100%+2.5rem)] scroll-px-5 gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none] md:mx-0 md:basis-full md:scroll-px-0 md:px-0"
        >
          {months && (
            <NativeSelect
              aria-label="Month"
              size="sm"
              value={month}
              onChange={(e) => go({ month: e.target.value })}
              className={cn(
                "shrink-0 [&_button]:rounded-full! [&_button]:px-4 [&_button]:text-sm [&_button]:font-medium",
                month && "[&_button]:border-primary [&_button]:bg-primary! [&_button]:text-primary-foreground [&_svg]:text-primary-foreground",
              )}
            >
              <NativeSelectOption value="">All months</NativeSelectOption>
              {months.map((m) => (
                <NativeSelectOption key={m.value} value={m.value}>
                  {m.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          {Object.entries(statusLabels).map(([value, text]) => {
            const on = value === status;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                onClick={() => go({ status: value })}
                className={cn(
                  "h-(--control-h-sm) shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  // No drop shadow: the sideways-scrolling row would cut it off into a dark band.
                  on ? "bg-primary text-primary-foreground" : "glass text-foreground shadow-none! hover:bg-(--glass-hover)",
                )}
              >
                {text}
              </button>
            );
          })}
        </div>
      )}
      {statusLabels && !chips && (
        <NativeSelect aria-label={filterLabel} value={status} onChange={(e) => go({ status: e.target.value })}>
          {Object.entries(statusLabels).map(([value, text]) => (
            <NativeSelectOption key={value} value={value}>
              {text}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </div>
  );
}
