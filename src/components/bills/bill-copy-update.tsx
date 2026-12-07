"use client";

import { FileSearchIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { cn } from "cn";

import { applyBillCopyAction, readBillCopyAction } from "@/app/(app)/bills/actions";
import { Button, buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { applyCopy, type CopyChange } from "@/lib/bills/copy-diff";
import { SCAN_MAX_BYTES } from "@/lib/bills/scan";
import { shrinkImage } from "@/lib/bills/shrink-image";
import { formatMoney, formatQty } from "@/lib/format";
import { calcInvoice } from "@/lib/invoices/math";
import type { CopyComparison } from "@/server/bill-copy";

const MAX_PHOTOS = 4;
/** Room left for the rest of the request. */
const ROOM = SCAN_MAX_BYTES - 100 * 1024;

function What({ c }: { c: CopyChange }) {
  if (c.oldQty === 0) {
    return (
      <>
        New on the copy: {formatQty(c.newQty)} at {formatMoney(c.newRate)}
      </>
    );
  }
  if (c.newQty === 0) return <>Not on the copy (was {formatQty(c.oldQty)})</>;
  const parts: string[] = [];
  if (c.newQty !== c.oldQty) parts.push(`Qty ${formatQty(c.oldQty)} → ${formatQty(c.newQty)}`);
  if (c.oldRate != null && c.newRate != null && Math.abs(c.oldRate - c.newRate) >= 0.005) {
    parts.push(`Rate ${formatMoney(c.oldRate)} → ${formatMoney(c.newRate)}`);
  }
  return <>{parts.join(" · ")}</>;
}

/** Reads the vendor's new copy of a saved bill, shows what differs, and makes the chosen changes. */
export function BillCopyUpdate({ billId, billNo, ready }: { billId: number; billNo: string; ready: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<CopyComparison | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [reading, startReading] = useTransition();
  const [applying, startApplying] = useTransition();

  const pick = (list: File[]) => {
    setError(null);
    setResult(null);
    const pdfs = list.filter((f) => f.type === "application/pdf");
    if (pdfs.length > 0 && list.length > 1) return setError("Choose one PDF, or up to 4 photos of the bill.");
    if (list.length > MAX_PHOTOS) return setError(`Choose at most ${MAX_PHOTOS} photos of one bill.`);
    setFiles(list);
  };

  const read = () => {
    setError(null);
    startReading(async () => {
      const form = new FormData();
      const each = Math.floor(ROOM / files.length);
      for (const f of files) {
        const small = f.type.startsWith("image/") ? await shrinkImage(f, each) : f;
        if (small.size > each) return setError("These files are too big together. Use smaller photos, or fewer pages.");
        form.append("file", small);
      }
      try {
        const answer = await readBillCopyAction(billId, form);
        if (answer.error !== undefined) return setError(answer.error);
        setResult(answer.comparison);
        setChosen(new Set(answer.comparison.changes.filter((c) => !c.blocked).map((c) => c.productId)));
      } catch {
        setError("Could not read the new copy. Check your internet and try again.");
      }
    });
  };

  const newTotal = useMemo(() => {
    if (!result) return null;
    const picked = result.changes.filter((c) => chosen.has(c.productId));
    const rows = applyCopy(result.rows, picked, result.newRowDiscount);
    return calcInvoice(rows, result.taxType, { round: result.roundTotal }).totals.grandTotal;
  }, [result, chosen]);

  const apply = () => {
    if (!result) return;
    setError(null);
    const accepted = result.changes
      .filter((c) => chosen.has(c.productId) && !c.blocked)
      .map((c) => ({ productId: c.productId, newQty: c.newQty, newRate: c.newRate, gstRate: c.gstRate }));
    startApplying(async () => {
      try {
        const answer = await applyBillCopyAction(billId, accepted);
        if (answer?.error) setError(answer.error);
      } catch {
        setError("Could not save. Check your internet and try again.");
      }
    });
  };

  if (!ready) {
    return (
      <p className="rounded-3xl border border-dashed border-foreground/15 p-6 text-center text-sm text-muted-foreground">
        Reading bills is not set up yet. Use Edit to change the bill by hand.
      </p>
    );
  }

  const busy = reading || applying;
  const toApply = result ? result.changes.filter((c) => chosen.has(c.productId) && !c.blocked).length : 0;

  return (
    <div className="flex flex-col gap-4">
      <section className="glass flex flex-col gap-3 rounded-3xl p-4 sm:p-5">
        <p className="text-sm text-muted-foreground">
          Take photos of every page of the vendor&rsquo;s new bill (up to 4), or upload its PDF. The app compares it with
          bill <span className="font-mono text-foreground">{billNo}</span> and shows only what is different. Nothing changes
          until you press Apply.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="rounded-full" disabled={busy} onClick={() => inputRef.current?.click()}>
            <UploadIcon /> {files.length ? "Choose again" : "Choose photos or PDF"}
          </Button>
          {files.length > 0 && (
            <Button type="button" className={PRIMARY_PILL} disabled={busy} onClick={read}>
              <FileSearchIcon /> {reading ? "Reading the bill…" : "Compare with the saved bill"}
            </Button>
          )}
        </div>
        {files.length > 0 && (
          <p className="text-sm break-all">
            {files.length === 1 ? files[0].name : `${files.length} photos: ${files.map((f) => f.name).join(", ")}`}
          </p>
        )}
        {reading && (
          <p role="status" className="text-sm text-muted-foreground">
            This can take 1 to 3 minutes for a long bill. Please keep this screen open.
          </p>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,application/pdf"
          className="hidden"
          onChange={(e) => {
            pick(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </section>

      {error && (
        <p role="alert" className="rounded-2xl border border-destructive/30 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {result && (
        <>
          {result.warnings.length > 0 && (
            <div className="flex flex-col gap-1 rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
              {result.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}

          {result.changes.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-foreground/15 p-6 text-center text-sm text-muted-foreground">
              No differences. All {result.unchanged} parts on the new copy match the saved bill.
            </p>
          ) : (
            <section aria-label="Differences" className="flex flex-col gap-2">
              <h2 className="px-4 text-sm font-semibold text-muted-foreground">
                {result.changes.length} {result.changes.length === 1 ? "difference" : "differences"} · {result.unchanged}{" "}
                {result.unchanged === 1 ? "part is" : "parts are"} the same
              </h2>
              <ul className="glass divide-y divide-foreground/[0.07] overflow-hidden rounded-3xl">
                {result.changes.map((c) => {
                  const stock = c.newQty - c.oldQty;
                  return (
                    <li key={c.productId}>
                      <label
                        className={cn(
                          "flex min-h-16 gap-3 px-4 py-3 sm:px-5",
                          c.blocked ? "cursor-not-allowed" : "cursor-pointer hover:bg-foreground/[0.04]",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-1 size-5 shrink-0 accent-primary"
                          disabled={!!c.blocked || busy}
                          checked={!c.blocked && chosen.has(c.productId)}
                          onChange={(e) => {
                            const next = new Set(chosen);
                            if (e.target.checked) next.add(c.productId);
                            else next.delete(c.productId);
                            setChosen(next);
                          }}
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="truncate">
                            <span className="font-semibold">{c.partNo}</span> <span className="text-muted-foreground">{c.description}</span>
                          </span>
                          <span className="text-sm">
                            <What c={c} />
                            {stock !== 0 && (
                              <span className="text-muted-foreground">
                                {" · "}stock {stock > 0 ? "+" : "−"}
                                {formatQty(Math.abs(stock))}
                              </span>
                            )}
                          </span>
                          {c.blocked && <span className="text-sm text-destructive">{c.blocked}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {result.notFound.length > 0 && (
            <div className="flex flex-col gap-1 rounded-2xl border border-foreground/[0.07] p-4 text-sm">
              <p className="font-medium">These rows could not be matched to your parts, so they will not be changed:</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {result.notFound.map((r, i) => (
                  <li key={i}>
                    {r.description}
                    {r.qty > 0 && ` (${formatQty(r.qty)})`}
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground">If one of them should change, use Edit on the bill instead.</p>
            </div>
          )}

          {result.changes.length > 0 && (
            <div className="save-bar sticky z-10 glass glass-bar flex flex-wrap items-center gap-x-2 gap-y-1 rounded-3xl px-3 py-2">
              <Button type="button" className={PRIMARY_PILL} disabled={busy || toApply === 0} onClick={apply}>
                {applying ? "Saving…" : `Apply ${toApply} ${toApply === 1 ? "change" : "changes"}`}
              </Button>
              <Link href={`/bills/${billId}`} className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
              <p className="min-w-24 flex-1 basis-0 text-right text-sm tabular-nums">
                Total {formatMoney(result.grandTotal)} → <span className="font-semibold">{formatMoney(newTotal)}</span>
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
