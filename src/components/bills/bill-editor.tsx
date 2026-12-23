"use client";

import { CheckIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { findBillItems, lastBillPricesAction, saveBill } from "@/app/(app)/bills/actions";
import { savePurchaseOrder } from "@/app/(app)/purchase-orders/actions";
import { PartyNotes } from "@/components/forms/party-notes";
import { Field } from "@/components/forms/save-form";
import { ItemPicker } from "@/components/invoices/item-picker";
import { Button, buttonVariants, PRIMARY_PILL } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { VendorPicker } from "@/components/vendors/vendor-picker";

import { type PricedLine, PriceCheckBar, PriceCheckDialog, PriceHint } from "./price-check";
import { AddScannedPart, AddScannedVendor } from "./scan-adds";
import { InfoTip } from "@/components/ui/info-tip";
import { comparePrice, type LastBillPrice, netRate, summarizePrices } from "@/lib/bills/price-check";
import { billOwed } from "@/lib/bills/owed";
import type { ScanFlag } from "@/lib/bills/scan";
import { formatMoney, formatQty } from "@/lib/format";
import { calcInvoice, taxTypeFor } from "@/lib/invoices/math";
import { GST_RATES } from "@/lib/settings/business";
import type { PickedItem } from "@/server/invoices";
import type { PickedVendor } from "@/server/vendors";

export interface BillLineDraft {
  key: string;
  productId: number | null;
  partNo: string | null;
  description: string;
  unit: string;
  qty: string;
  rate: string;
  discountPct: string;
  gstRate: number;
  /** Things to check on a row that was filled in from a scanned bill. */
  flags?: ScanFlag[];
  /** On a scanned row: the part no and HSN as printed, to add a part that is not in the list yet. */
  printedPartNo?: string | null;
  hsn?: string | null;
}

export interface BillDraft {
  id: number | null;
  vendor: PickedVendor | null;
  billNo: string;
  date: string;
  /** On a purchase order this is the date the parts are expected. */
  dueDate: string;
  /** The purchase order a new bill is for. */
  fromOrderId: number | null;
  updatePrices: boolean;
  roundTotal: boolean;
  /** The vendor charged no GST: every line counts at 0%. */
  nonGst?: boolean;
  notes: string;
  /** Rupees off what is owed to the vendor (bills only). */
  discount?: number;
  lines: BillLineDraft[];
}

const num = (s: string) => {
  const n = Number(s.replace(/[,\s₹]/g, ""));
  return s.trim() === "" || !Number.isFinite(n) ? null : n;
};

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

let nextKey = 0;
const newKey = () => `l${++nextKey}`;

/**
 * Enter a vendor's bill: parts go into stock and, if ticked, their purchase prices update.
 * With `kind="order"` it writes a purchase order instead, which changes nothing in stock.
 */
export function BillEditor({
  initial,
  sellerState,
  cancelHref,
  printedTotal = null,
  scannedSupplier = null,
  scanDocumentId,
  kind = "bill",
  priceCheckOnOpen = false,
}: {
  /** The scanned paper kept for Documents, attached to the bill when it is saved. */
  scanDocumentId?: number;
  /** Just scanned: show how the rates compare with the last bills as soon as that is known. */
  priceCheckOnOpen?: boolean;
  kind?: "bill" | "order";
  initial: BillDraft;
  sellerState: string | null;
  cancelHref: string;
  /** For a scanned bill: the total printed on the paper bill, to compare with the total worked out here. */
  printedTotal?: number | null;
  /** For a scanned bill whose supplier is not a saved vendor: the supplier as printed. */
  scannedSupplier?: { name: string | null; gstin: string | null } | null;
}) {
  const [vendor, setVendor] = useState(initial.vendor);
  const [billNo, setBillNo] = useState(initial.billNo);
  const [date, setDate] = useState(initial.date);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [updatePrices, setUpdatePrices] = useState(initial.updatePrices);
  const [roundTotal, setRoundTotal] = useState(initial.roundTotal);
  const [nonGst, setNonGst] = useState(initial.nonGst ?? false);
  const [notes, setNotes] = useState(initial.notes);
  const [firstNet, setFirstNet] = useState<ReadonlyMap<string, number>>(new Map());
  const [discount, setDiscount] = useState(initial.discount ? String(initial.discount) : "");
  const [lines, setLines] = useState(initial.lines);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const pickerRef = useRef<HTMLInputElement>(null);
  const isOrder = kind === "order";

  // Each part's rate on the last saved bill, looked up as parts are added.
  const [lastBills, setLastBills] = useState<Record<number, LastBillPrice | null>>({});
  const [checkOpen, setCheckOpen] = useState(false);
  const asked = useRef(new Set<number>());
  // After a scan, the price check opens by itself once the scanned parts are looked up.
  const autoCheck = useRef(priceCheckOnOpen);
  const exceptBillId = isOrder ? null : initial.id;
  const idsKey = [...new Set(lines.map((l) => l.productId).filter((id): id is number => id != null))]
    .sort((a, b) => a - b)
    .join(",");
  useEffect(() => {
    const missing = idsKey ? idsKey.split(",").map(Number).filter((id) => !asked.current.has(id)) : [];
    if (missing.length === 0) {
      // A scan that matched no parts: do not pop up later as parts are picked one by one.
      autoCheck.current = false;
      return;
    }
    for (const id of missing) asked.current.add(id);
    lastBillPricesAction(missing, exceptBillId).then(
      (found) => {
        setLastBills((known) => ({ ...known, ...found }));
        if (autoCheck.current) {
          autoCheck.current = false;
          if (missing.some((id) => found[id] != null)) setCheckOpen(true);
        }
      },
      () => {
        for (const id of missing) asked.current.delete(id);
      },
    );
  }, [idsKey, exceptBillId]);

  const priced: PricedLine[] = lines.map((l) => {
    const rate = num(l.rate);
    const net = rate == null ? null : netRate(rate, num(l.discountPct) ?? 0);
    return {
      key: l.key,
      description: l.description,
      partNo: l.partNo,
      productId: l.productId ?? null,
      net,
      change: l.productId == null ? null : comparePrice(net, lastBills[l.productId]),
    };
  });
  const priceSummary = summarizePrices(priced.map((p) => p.change));

  // Each row's price when it first appeared (scanned, picked or saved), so lowering it shows as a discount.
  // A row that arrives without a price has nothing to compare with, so typing one in is not a discount.
  // Kept as 0 for such a row, so it is not looked at again.
  const newRows = lines.filter((l) => !firstNet.has(l.key));
  if (newRows.length > 0) {
    setFirstNet(
      new Map([
        ...firstNet,
        ...newRows.map((l) => [l.key, (num(l.rate) ?? 0) * (1 - (num(l.discountPct) ?? 0) / 100)] as const),
      ]),
    );
  }
  const lowered = Math.round(
    lines.reduce((sum, l) => {
      const net = (num(l.rate) ?? 0) * (1 - (num(l.discountPct) ?? 0) / 100);
      const gst = nonGst ? 0 : l.gstRate / 100;
      return sum + (num(l.qty) ?? 0) * ((firstNet.get(l.key) || net) - net) * (1 + gst);
    }, 0) * 100,
  ) / 100;

  const taxType = taxTypeFor(sellerState, vendor?.stateCode || sellerState);
  const { lines: amounts, totals } = calcInvoice(
    lines.map((l) => ({
      qty: num(l.qty) ?? 0,
      rate: num(l.rate) ?? 0,
      discountPct: num(l.discountPct) ?? 0,
      gstRate: nonGst ? 0 : l.gstRate,
    })),
    taxType,
    { round: roundTotal, printedTotal: isOrder ? null : printedTotal },
  );

  const chooseVendor = (v: PickedVendor | null) => {
    setVendor(v);
    // Fill the due date from the vendor's terms, unless the user already set one.
    if (!isOrder && v?.paymentTermsDays != null && !dueDate) setDueDate(addDays(date, v.paymentTermsDays));
  };

  const update = (key: string, patch: Partial<BillLineDraft>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addItem = (item: PickedItem) => {
    setError(null);
    setLines((ls) => [
      ...ls,
      {
        key: newKey(),
        productId: item.id,
        partNo: item.partNo,
        description: item.description,
        unit: item.unit,
        qty: "1",
        rate: item.price != null ? String(Math.round(item.price * 10000) / 10000) : "",
        discountPct: "",
        gstRate: item.gstRate,
      },
    ]);
  };

  /** Sets the part of a scanned row that could not be matched; the scanned qty and rate stay. */
  const choosePart = (key: string, item: Pick<PickedItem, "id" | "partNo" | "description" | "unit">) =>
    setLines((ls) =>
      ls.map((l) =>
        l.key === key
          ? {
              ...l,
              productId: item.id,
              partNo: item.partNo,
              description: item.description,
              unit: item.unit,
              flags: l.flags?.filter((f) => f.kind !== "part"),
            }
          : l,
      ),
    );

  /** The cash discount typed so far; the total at the bottom follows it at once. */
  const discountOff = isOrder ? 0 : Math.max(0, num(discount) ?? 0);
  const gap = printedTotal == null ? null : Math.round((totals.grandTotal - printedTotal) * 100) / 100;
  // A total below the printed one by about what the lowered prices took off is that discount, not a misread.
  const totalGap = gap != null && lowered >= 0.01 && Math.abs(gap + lowered) < 1 ? 0 : gap;

  const save = () => {
    setError(null);
    if (!vendor) return setError("Choose a vendor");
    // A scanned row without a part would not reach stock or prices.
    const noPart = lines.findIndex((l) => l.productId == null && l.flags?.some((f) => f.kind === "part"));
    if (noPart >= 0) return setError(`Item ${noPart + 1}: pick the part, or remove this row`);
    if (!isOrder && discount.trim() !== "" && num(discount) == null) return setError("Cash discount: enter an amount in rupees, like 500");
    const bad = lines.findIndex((l) => num(l.qty) == null || num(l.rate) == null);
    if (bad >= 0) return setError(`Item ${bad + 1}: enter the quantity and rate`);
    const items = lines.map((l) => ({
      productId: l.productId,
      description: l.description,
      qty: num(l.qty) ?? 0,
      rate: num(l.rate) ?? 0,
      discountPct: num(l.discountPct) ?? 0,
      gstRate: l.gstRate,
    }));
    startSaving(async () => {
      const result = isOrder
        ? await savePurchaseOrder(initial.id, {
            vendorId: vendor.id,
            date,
            expectedDate: dueDate || null,
            nonGst,
            notes,
            lines: items,
            scanDocumentId,
          })
        : await saveBill(initial.id, {
            vendorId: vendor.id,
            billNo,
            date,
            dueDate: dueDate || null,
            updatePrices,
            nonGst,
            roundTotal,
            printedTotal,
            fromOrderId: initial.fromOrderId,
            notes,
            discount: num(discount) ?? 0,
            lines: items,
            scanDocumentId,
          });
      if (result?.error) setError(result.error);
    });
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Vendor</span>
        <VendorPicker value={vendor} onChange={chooseVendor} />
        <PartyNotes notes={vendor?.notes} label="Vendor notes" />
        {!vendor && scannedSupplier && <AddScannedVendor supplier={scannedSupplier} onAdded={chooseVendor} />}
      </div>

      <div className={isOrder ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-3"}>
        {!isOrder && (
          <Field label="Vendor's bill no" htmlFor="b-no">
            <Input
              id="b-no"
              required
              maxLength={50}
              autoComplete="off"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="As printed on their bill"
            />
          </Field>
        )}
        <Field label={isOrder ? "Order date" : "Bill date"} htmlFor="b-date">
          <Input id="b-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={isOrder ? "Expected by (optional)" : "Due date (optional)"} htmlFor="b-due">
          <Input id="b-due" type="date" min={date} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={nonGst}
          onChange={(e) => setNonGst(e.target.checked)}
          className="mt-0.5 size-5 accent-primary md:size-4"
        />
        <span>
          <span className="font-medium">Non-GST {isOrder ? "order" : "bill"}</span>
          <span className="block text-xs text-muted-foreground">
            The vendor charges no GST, so every item counts at 0% and there is no GST to claim back.
          </span>
        </span>
      </label>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-muted-foreground">
          Items · {nonGst ? "no GST" : taxType === "inter" ? "IGST (other state)" : "CGST + SGST (same state)"}{" "}
          <InfoTip label="About the rate">
            {isOrder
              ? "The rate starts at the part's last purchase price. Change it if the vendor quoted another rate."
              : "The rate starts at the part's last purchase price. Change it to match the bill."}
          </InfoTip>
        </h2>
        <PriceCheckBar summary={priceSummary} onOpen={() => setCheckOpen(true)} />
        {lines.length > 0 && (
          <ul className="flex flex-col divide-y divide-foreground/[0.07] glass rounded-3xl overflow-hidden">
            {lines.map((l, i) => (
              <li key={l.key} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      <span className="text-muted-foreground">{i + 1}. </span>
                      {l.description}
                    </p>
                    {l.partNo && <p className="font-mono text-xs text-muted-foreground">{l.partNo}</p>}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${l.description}`}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                {l.flags && l.flags.length > 0 && (
                  <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    <ul className="flex flex-col gap-1">
                      {l.flags.map((f) => (
                        <li key={f.kind + f.text} className="flex items-start gap-1.5">
                          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                          <span>{f.text}</span>
                        </li>
                      ))}
                    </ul>
                    {l.productId == null ? (
                      <>
                        <LinePartPicker onPick={(item) => choosePart(l.key, item)} />
                        <AddScannedPart
                          printedPartNo={l.printedPartNo ?? null}
                          description={l.description}
                          hsn={l.hsn ?? null}
                          unit={l.unit}
                          gstRate={l.gstRate}
                          onAdded={(part) => choosePart(l.key, part)}
                        />
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        onClick={() => update(l.key, { flags: [] })}
                      >
                        <CheckIcon /> I checked this row
                      </Button>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-[1fr_1.4fr_1fr_1fr] gap-2">
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Qty ({l.unit})
                    <Input
                      inputMode="decimal"
                      value={l.qty}
                      onChange={(e) => update(l.key, { qty: e.target.value })}
                      className="text-right tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Rate ₹
                    <Input
                      inputMode="decimal"
                      value={l.rate}
                      onChange={(e) => update(l.key, { rate: e.target.value })}
                      className="text-right tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Disc %
                    <Input
                      inputMode="decimal"
                      value={l.discountPct}
                      placeholder="0"
                      onChange={(e) => update(l.key, { discountPct: e.target.value })}
                      className="text-right tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    GST %
                    <NativeSelect
                      value={nonGst ? "0" : String(l.gstRate)}
                      disabled={nonGst}
                      onChange={(e) => update(l.key, { gstRate: Number(e.target.value) })}
                      className="w-full"
                    >
                      {GST_RATES.map((r) => (
                        <NativeSelectOption key={r} value={r}>
                          {r}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </label>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <PriceHint change={priced[i]?.change ?? null} />
                  <p className="ml-auto text-right text-sm tabular-nums">
                    <span className="text-muted-foreground">
                      {formatQty(num(l.qty) ?? 0)} × {l.rate || "0"} = {formatMoney(amounts[i]?.taxable ?? 0)} + GST →{" "}
                    </span>
                    <span className="font-medium">{formatMoney(amounts[i]?.total ?? 0)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <ItemPicker search={findBillItems} onPick={addItem} inputRef={pickerRef} />
        <PriceCheckDialog open={checkOpen} onOpenChange={setCheckOpen} lines={priced} vendorName={vendor?.name ?? null} exceptBillId={exceptBillId} />
      </section>

      {!isOrder && (
        <>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={updatePrices}
          onChange={(e) => setUpdatePrices(e.target.checked)}
          className="mt-0.5 size-5 accent-primary md:size-4"
        />
        <span>
          <span className="font-medium">Update purchase prices</span>{" "}
          <InfoTip label="About Update purchase prices">
            These rates (after discount, before GST) become the parts&apos; purchase prices, so your price lists follow
            them.
          </InfoTip>
        </span>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={roundTotal}
          onChange={(e) => setRoundTotal(e.target.checked)}
          className="mt-0.5 size-5 accent-primary md:size-4"
        />
        <span>
          <span className="font-medium">Round total to whole rupees</span>{" "}
          <InfoTip label="About Round total">Untick when the supplier&apos;s bill keeps the paise, like ₹1,234.56.</InfoTip>
        </span>
      </label>
        </>
      )}

      {!isOrder && (
        <Field
          label="Cash discount (₹, optional)"
          htmlFor="b-discount"
          hint="Taken off what you owe this vendor. The GST and the parts' cost stay as on the bill."
        >
          <Input
            id="b-discount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            className="tabular-nums sm:max-w-48"
          />
        </Field>
      )}

      <Field label="Notes (optional)" htmlFor="b-notes">
        <Textarea id="b-notes" maxLength={2000} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      {/* Save first, then Cancel, the total on the right; floats above the phone's tab bar. */}
      <div className="save-bar sticky z-10 glass glass-bar flex flex-wrap items-center gap-x-2 gap-y-1 rounded-3xl px-3 py-2">
        <Button type="submit" className={PRIMARY_PILL} disabled={saving || lines.length === 0}>
          {saving ? "Saving…" : initial.id != null ? "Save changes" : isOrder ? "Save purchase order" : "Save bill"}
        </Button>
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
        <div className="min-w-32 flex-1 text-right text-sm">
          <span className="text-muted-foreground">{isOrder ? "Order total " : discountOff > 0 ? "To pay " : "Bill total "}</span>
          <span className="text-lg font-semibold tabular-nums">
            {formatMoney(billOwed({ grandTotal: totals.grandTotal, discount: discountOff }))}
          </span>
          {discountOff > 0 && (
            <span className="block text-xs font-medium">
              Bill {formatMoney(totals.grandTotal)} − {formatMoney(discountOff)} cash discount
            </span>
          )}
          {lines.length > 0 && (
            <span className="block text-xs text-muted-foreground">
              Taxable {formatMoney(totals.taxableTotal)} + GST{" "}
              {formatMoney(totals.cgstTotal + totals.sgstTotal + totals.igstTotal)}
              {totals.roundOff !== 0 && <> · round off {formatMoney(totals.roundOff)}</>}
            </span>
          )}
          {!isOrder && lowered >= 0.01 && (
            <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Lowered prices took {formatMoney(lowered)} off the bill
            </span>
          )}
          {totalGap != null && lines.length > 0 && (
            <span
              className={`block text-xs font-medium ${Math.abs(totalGap) < 0.01 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}
            >
              {Math.abs(totalGap) < 0.01
                ? gap !== totalGap
                  ? `The bill's printed total ${formatMoney(printedTotal)}, less your lowered prices`
                  : `Matches the total printed on the bill (${formatMoney(printedTotal)})`
                : `The bill's printed total is ${formatMoney(printedTotal)}. This is ${formatMoney(Math.abs(totalGap))} ${totalGap > 0 ? "more" : "less"}. Check the rows.`}
            </span>
          )}
        </div>
        {error && (
          <p role="alert" className="basis-full text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

/** Search box that sets the part of one scanned row. */
function LinePartPicker({ onPick }: { onPick: (item: PickedItem) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <ItemPicker search={findBillItems} onPick={onPick} inputRef={ref} />;
}
