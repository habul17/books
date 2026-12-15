import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { getDb, withTransaction, type Tx } from "@/db";
import { billLines, bills, invoiceLineBatches, invoices, products } from "@/db/schema";
import {
  applyCopy,
  blockedReason,
  compareCopy,
  describeChange,
  usualDiscount,
  type BillRow,
  type CopyChange,
  type CopyRow,
  type SoldFromBill,
} from "@/lib/bills/copy-diff";
import type { BillInput } from "@/lib/bills/validation";
import { formatDate } from "@/lib/format";

import { scanBill, type BillFile } from "./bill-scan";
import { BillInputError, updateBillIn } from "./bill-writes";
import { todayInIndia } from "./invoice-writes";

type Db = Awaited<ReturnType<typeof getDb>> | Tx;

/** What the update screen needs: the bill as saved, and how the new copy differs. */
export interface CopyComparison {
  billId: number;
  billNo: string;
  taxType: "intra" | "inter";
  roundTotal: boolean;
  /** The bill's total as saved. */
  grandTotal: number;
  rows: BillRow[];
  changes: CopyChange[];
  unchanged: number;
  notFound: { description: string; qty: number }[];
  warnings: string[];
  /** Discount for parts that are new on the copy: the one most rows of the bill have. */
  newRowDiscount: number;
}

const normalBillNo = (s: string) => s.replace(/[\s/-]/g, "").toLowerCase();

async function loadBill(db: Db, id: number, lock = false) {
  const query = db
    .select({
      id: bills.id,
      billNo: bills.billNo,
      status: bills.status,
      vendorId: bills.vendorId,
      date: bills.date,
      dueDate: bills.dueDate,
      taxType: bills.taxType,
      updatePrices: bills.updatePrices,
      nonGst: bills.nonGst,
      notes: bills.notes,
      roundOff: bills.roundOff,
      grandTotal: bills.grandTotal,
      discount: bills.discount,
    })
    .from(bills)
    .where(eq(bills.id, id));
  const [bill] = lock ? await query.for("update") : await query;
  if (!bill || bill.status !== "final") throw new BillInputError("This bill is cancelled or not found.");
  const rows: BillRow[] = await db
    .select({
      productId: billLines.productId,
      partNo: billLines.partNo,
      description: billLines.description,
      qty: billLines.qty,
      rate: billLines.rate,
      discountPct: billLines.discountPct,
      gstRate: billLines.gstRate,
    })
    .from(billLines)
    .where(eq(billLines.billId, id))
    .orderBy(asc(billLines.lineNo));
  return { bill, rows };
}

/** Pieces of each part already sold from this bill, and on which invoices. */
async function soldFromBill(db: Db, billId: number): Promise<Map<number, SoldFromBill>> {
  const rows = await db
    .select({
      productId: invoiceLineBatches.productId,
      qty: sql<number>`sum(${invoiceLineBatches.qty})`.mapWith(Number),
      invoices: sql<string[]>`array_agg(distinct ${invoices.number} order by ${invoices.number})`,
    })
    .from(invoiceLineBatches)
    .innerJoin(invoices, eq(invoices.id, invoiceLineBatches.invoiceId))
    .where(and(eq(invoiceLineBatches.billId, billId), eq(invoices.status, "final")))
    .groupBy(invoiceLineBatches.productId);
  return new Map(rows.map((r) => [r.productId, { qty: r.qty, invoices: r.invoices }]));
}

async function stockOf(db: Db, productIds: number[], lock = false): Promise<Map<number, number>> {
  if (!productIds.length) return new Map();
  const query = db
    .select({ id: products.id, stock: products.stockQty })
    .from(products)
    .where(inArray(products.id, productIds))
    .orderBy(products.id);
  const rows = lock ? await query.for("update") : await query;
  return new Map(rows.map((r) => [r.id, r.stock]));
}

const roundsTotal = (grandTotal: number) => Number.isInteger(Math.round(grandTotal * 100) / 100);

/**
 * Reads the vendor's new copy of a bill and compares it with the bill as saved.
 * Nothing is saved. The caller must have checked that the user is the owner.
 */
export async function compareBillCopy(billId: number, files: BillFile[]): Promise<CopyComparison> {
  const db = await getDb();
  const { bill, rows } = await loadBill(db, billId);
  const scan = await scanBill(files);
  const copy: CopyRow[] = [];
  const notFound: { description: string; qty: number }[] = [];
  for (const l of scan.lines) {
    const qty = Number(l.qty);
    const rate = Number(l.rate);
    const label = [l.printedPartNo, l.description].filter(Boolean).join(" ") || "Unreadable row";
    if (l.productId == null || !(qty > 0) || !(rate >= 0)) {
      notFound.push({ description: label, qty: qty > 0 ? qty : 0 });
      continue;
    }
    copy.push({ productId: l.productId, partNo: l.partNo, description: l.description, qty, rate, gstRate: l.gstRate });
  }

  const ids = [...new Set([...rows, ...copy].flatMap((r) => (r.productId == null ? [] : [r.productId])))];
  const [sold, stock] = await Promise.all([soldFromBill(db, billId), stockOf(db, ids)]);
  const { changes, unchanged } = compareCopy(rows, copy, sold, stock);

  const warnings: string[] = [];
  if (scan.billNo && normalBillNo(scan.billNo) !== normalBillNo(bill.billNo)) {
    warnings.push(`This copy says bill ${scan.billNo}, but this is bill ${bill.billNo}. Check that it is the same bill.`);
  }
  if (copy.length === 0) warnings.push("No parts could be read from this copy. Try clearer photos.");
  else if (rows.length > 0 && unchanged === 0 && changes.length >= rows.length) {
    warnings.push("Nothing on this copy matches the saved bill. Check that it is the right bill.");
  }

  return {
    billId: bill.id,
    billNo: bill.billNo,
    taxType: bill.taxType,
    roundTotal: roundsTotal(bill.grandTotal),
    grandTotal: bill.grandTotal,
    rows,
    changes,
    unchanged,
    notFound,
    warnings,
    newRowDiscount: usualDiscount(rows),
  };
}

/** A change the owner accepted on the update screen. Untrusted: it is checked again here. */
export interface AcceptedChange {
  productId: number;
  newQty: number;
  newRate: number | null;
  gstRate: number;
}

/**
 * Applies the accepted changes to the bill in one go: rows, totals, stock and purchase
 * prices, with a note of what changed. Every change is checked again against what has
 * been sold and what is in stock now; if any fails, nothing is saved.
 */
export async function applyBillCopy(billId: number, accepted: AcceptedChange[], userId: number): Promise<string[]> {
  if (!accepted.length) throw new BillInputError("Choose at least one change to make.");
  return withTransaction(async (tx) => {
    const { bill, rows } = await loadBill(tx, billId, true);
    const ids = [...new Set([...rows.flatMap((r) => (r.productId == null ? [] : [r.productId])), ...accepted.map((a) => a.productId)])];
    const [sold, stock] = await Promise.all([soldFromBill(tx, billId), stockOf(tx, ids, true)]);
    const known = await tx
      .select({ id: products.id, partNo: products.partNo, description: products.description, active: products.active })
      .from(products)
      .where(inArray(products.id, ids));
    const partOf = new Map(known.map((p) => [p.id, p]));

    const changes: CopyChange[] = accepted.map((a) => {
      const part = partOf.get(a.productId);
      if (!part) throw new BillInputError("A part on this update no longer exists. Read the copy again.");
      const mine = rows.filter((r) => r.productId === a.productId);
      const oldQty = Math.round(mine.reduce((s, r) => s + r.qty, 0) * 1000) / 1000;
      if (oldQty === 0 && !part.active) throw new BillInputError(`${part.partNo} is switched off. Turn it on in Items first.`);
      const change = {
        productId: a.productId,
        partNo: mine[0]?.partNo ?? part.partNo,
        description: mine[0]?.description ?? part.description,
        oldQty,
        newQty: a.newQty,
        oldRate: mine[0]?.rate ?? null,
        newRate: a.newRate,
        gstRate: mine[0]?.gstRate ?? a.gstRate,
      };
      const blocked = blockedReason(change, sold.get(a.productId), stock.get(a.productId) ?? 0);
      if (blocked) throw new BillInputError(`${change.partNo ?? change.description}: ${blocked}`);
      return { ...change, blocked: null };
    });

    const lines = applyCopy(rows, changes, usualDiscount(rows));
    if (!lines.length) throw new BillInputError("A bill needs at least one item. Cancel the bill instead.");
    const said = changes.map(describeChange);
    const note = `Updated from the vendor's new copy on ${formatDate(todayInIndia())}: ${said.join("; ")}.`;
    const notes = [bill.notes, note].filter(Boolean).join("\n").slice(0, 2000);
    const input: BillInput = {
      vendorId: bill.vendorId,
      billNo: bill.billNo,
      date: bill.date,
      dueDate: bill.dueDate,
      updatePrices: bill.updatePrices,
      nonGst: bill.nonGst,
      roundTotal: roundsTotal(bill.grandTotal),
      // A round off over 50 paise means the supplier's printed total was used; it no longer applies.
      printedTotal: null,
      notes,
      // The vendor's discount carries over; saving checks it still fits the new total.
      discount: bill.discount,
      fromOrderId: null,
      lines: lines.map((l) => ({
        productId: l.productId,
        description: l.description,
        qty: l.qty,
        rate: l.rate,
        discountPct: l.discountPct,
        gstRate: l.gstRate,
      })),
    };
    await updateBillIn(tx, billId, input, userId);
    return said;
  });
}
