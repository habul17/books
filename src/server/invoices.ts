import "server-only";

import { and, asc, desc, eq, getTableColumns, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { connection } from "next/server";

import { getDb } from "@/db";
import {
  categories,
  customerGroups,
  customers,
  invoiceLineBatches,
  invoiceLines,
  invoices,
  priceListItems,
  priceLists,
  products,
  users,
} from "@/db/schema";
import { sortByPartNo } from "@/lib/invoices/line-order";
import { shownExtra } from "@/lib/custom-fields";
import { computePrice, highest, type PriceRule } from "@/lib/pricing";
import { priceSteps, rateForQty, type PriceStep } from "@/lib/stock/fifo";
import { col } from "@/db/sql";
import { requireUser } from "@/server/auth";
import { loadStockLots, type StockLots } from "@/server/fifo";
import { invoicesWithPayStatus, loadPayStatus } from "@/server/pay-status";
import { loadBusiness } from "@/server/settings";

import { loadCustomFields } from "./custom-fields";
import { billScanReady } from "./bill-scan";
import { customerBalance } from "./customers";
import { highestPurchasePrice, productSearch, purchasePriceAt, referencePrice } from "./product-search";
import { canChangeToday } from "@/lib/edit-window";
import { onDate } from "@/server/search-date";
import { searchWords } from "@/lib/search-date";

export const INVOICE_LIMIT = 100;
const PICK_LIMIT = 15;
const MAX_WORDS = 8;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** "due": money still to come (unpaid, partly paid or overdue). */
export type InvoiceStatusFilter = "all" | "final" | "cancelled" | "due" | "overdue";
export const INVOICE_STATUS_FILTERS: InvoiceStatusFilter[] = ["all", "final", "cancelled", "due", "overdue"];

export interface InvoiceFilters {
  query: string;
  status: InvoiceStatusFilter;
  customerId: number | null;
}

/** Every word must appear in the invoice number, customer name or mobile, or be its date. */
export async function searchInvoices(filters: InvoiceFilters, limit = INVOICE_LIMIT) {
  await connection(); // Always read live data; never prerender at build time.
  await requireUser();
  const words = searchWords(filters.query, MAX_WORDS);
  const db = await getDb();
  const byPayment =
    filters.status === "due" || filters.status === "overdue"
      ? await invoicesWithPayStatus(db, filters.status === "due" ? ["unpaid", "part-paid", "overdue"] : ["overdue"])
      : null;
  const conditions: (SQL | undefined)[] = [
    isNull(invoices.deletedAt),
    filters.status === "final" || filters.status === "cancelled" ? eq(invoices.status, filters.status) : undefined,
    byPayment ? (byPayment.length ? inArray(invoices.id, byPayment) : sql`false`) : undefined,
    filters.customerId ? eq(invoices.customerId, filters.customerId) : undefined,
  ];
  for (const word of words) {
    const like = `%${escapeLike(word)}%`;
    conditions.push(
      or(onDate(invoices.date, word), ilike(invoices.number, like), ilike(invoices.customerName, like), ilike(invoices.customerMobile, like)),
    );
  }
  const where = and(...conditions);
  const [summary, rows] = await db.batch([
    db
      .select({
        count: sql<number>`count(*)`.mapWith(Number),
        total: sql<number>`coalesce(sum(${invoices.grandTotal}) FILTER (WHERE ${invoices.status} = 'final'), 0)`.mapWith(
          Number,
        ),
      })
      .from(invoices)
      .where(where),
    db
      .select({
        id: invoices.id,
        number: invoices.number,
        date: invoices.date,
        customerId: invoices.customerId,
        customerName: invoices.customerName,
        paymentType: invoices.paymentType,
        nonGst: invoices.nonGst,
        grandTotal: invoices.grandTotal,
        status: invoices.status,
      })
      .from(invoices)
      .where(where)
      .orderBy(desc(invoices.date), desc(invoices.id))
      .limit(Math.min(Math.max(limit, 1), 500)),
  ]);
  const pay = await loadPayStatus(
    db,
    rows.flatMap((r) => (r.customerId != null ? [r.customerId] : [])),
  );
  const items = rows.map((r) => ({ ...r, pay: r.status === "final" ? (pay.get(r.id) ?? null) : null }));
  const due = byPayment ? items.reduce((sum, i) => sum + (i.pay?.due ?? 0), 0) : null;
  return { count: summary[0]?.count ?? 0, total: summary[0]?.total ?? 0, due, items };
}

export type InvoiceListItem = Awaited<ReturnType<typeof searchInvoices>>["items"][number];

/** Line columns without the purchase cost, which never leaves the server. */
const lineColumns = Object.fromEntries(
  Object.entries(getTableColumns(invoiceLines)).filter(([key]) => key !== "cost" && key !== "listRate"),
) as Omit<ReturnType<typeof getTableColumns<typeof invoiceLines>>, "cost" | "listRate">;

/** One invoice with its lines. Profit is only included for the owner. */
export async function getInvoice(id: number) {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const db = await getDb();
  const [heads, lines] = await db.batch([
    db
      .select({ invoice: invoices, priceListName: priceLists.name, createdByName: users.name })
      .from(invoices)
      .leftJoin(priceLists, eq(priceLists.id, invoices.priceListId))
      .leftJoin(users, eq(users.id, invoices.createdBy))
      .where(eq(invoices.id, id)),
    db
      .select({
        line: lineColumns,
        cost: invoiceLines.cost,
        listRate: invoiceLines.listRate,
        stockQty: products.stockQty,
        photo: products.photo,
      })
      .from(invoiceLines)
      .leftJoin(products, eq(products.id, invoiceLines.productId))
      .where(eq(invoiceLines.invoiceId, id))
      .orderBy(asc(invoiceLines.lineNo)),
  ]);
  const head = heads[0];
  if (!head) return null;
  const hasExtra = Object.keys(head.invoice.extra).length > 0;
  const fields = hasExtra ? await loadCustomFields("invoice", db) : [];
  const isOwner = user.role === "owner";
  // Which purchase bill each sold piece came from: owner only, like profit.
  const batches = isOwner
    ? await db
        .select({
          lineNo: invoiceLineBatches.lineNo,
          billId: invoiceLineBatches.billId,
          billNo: invoiceLineBatches.billNo,
          billDate: invoiceLineBatches.billDate,
          qty: invoiceLineBatches.qty,
          cost: invoiceLineBatches.cost,
          short: invoiceLineBatches.short,
        })
        .from(invoiceLineBatches)
        .where(eq(invoiceLineBatches.invoiceId, id))
        .orderBy(asc(invoiceLineBatches.lineNo), asc(invoiceLineBatches.id))
    : null;
  const allCosted = lines.every((l) => l.cost != null);
  const cost = lines.reduce((s, l) => s + (l.cost ?? 0) * l.line.qty, 0);
  return {
    ...head.invoice,
    priceListName: head.priceListName,
    createdByName: head.createdByName,
    /** Filled-in custom fields, as printed on the invoice. */
    shownExtra: shownExtra(fields, head.invoice.extra),
    // Costs stay on the server; only the profit total is shared, and only with the owner.
    // The price-list rate is worked out from the purchase price, so it is owner only too.
    // Sorted here too, so invoices saved before rows were kept in order show and print in order.
    lines: sortByPartNo(
      lines.map(({ line, stockQty, photo, listRate }) => ({
        ...line,
        stockQty,
        photo,
        listRate: isOwner ? listRate : null,
      })),
    ),
    profit: isOwner && allCosted ? Math.round((head.invoice.taxableTotal - cost) * 100) / 100 : null,
    /** Owner only: the purchase bills each row's pieces came from (first in, first out). */
    batches,
    /** Staff may change an invoice only on the day it was made. */
    canChange: canChangeToday(isOwner, head.invoice.createdAt),
    /** Paid, partly paid, unpaid or overdue; null for cash and cancelled invoices. */
    pay:
      head.invoice.status === "final" && head.invoice.paymentType === "credit" && head.invoice.customerId != null
        ? ((await loadPayStatus(db, [head.invoice.customerId])).get(id) ?? null)
        : null,
  };
}

export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;

/** What the invoice editor needs besides the invoice itself. */
export async function getEditorOptions() {
  await connection(); // Always read live data; never prerender at build time.
  const me = await requireUser();
  const db = await getDb();
  const [business, fields, lists] = await Promise.all([
    loadBusiness(db),
    loadCustomFields("invoice", db),
    db
      .select({ id: priceLists.id, name: priceLists.name, enabled: priceLists.enabled })
      .from(priceLists)
      .where(isNull(priceLists.deletedAt))
      .orderBy(asc(priceLists.sort), asc(priceLists.id)),
  ]);
  return {
    businessReady: business.name !== "",
    sellerState: business.stateCode || null,
    defaultGstRate: business.defaultGstRate,
    defaultPriceListId: business.defaultPriceListId,
    allowWalkIn: business.allowWalkIn,
    /** The business has no GST: every bill is a non-GST supply and the choice is hidden. */
    alwaysNonGst: me.business.gstMode === "non_gst",
    /** Reading orders from photos is set up. */
    scanReady: billScanReady(),
    priceLists: lists,
    /** Custom fields that are switched on, in the order they are shown. */
    fields: fields.filter((f) => f.active),
  };
}

export type EditorOptions = Awaited<ReturnType<typeof getEditorOptions>>;

const pickedCustomerColumns = {
  id: customers.id,
  name: customers.name,
  city: customers.city,
  mobile: customers.mobile,
  stateCode: customers.stateCode,
  /** New bills for them start as Non-GST. */
  nonGst: customers.nonGst,
  priceListId: sql<number | null>`coalesce(${customers.priceListId}, ${customerGroups.priceListId})`,
  creditLimit: customers.creditLimit,
  balance: customerBalance,
  /** The shop's own notes on this customer, shown while billing them. */
  notes: customers.notes,
};

/** Customers matching the words, for the invoice's customer picker. */
export async function pickCustomers(query: string) {
  await requireUser();
  const words = query.trim().slice(0, 200).split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  const conditions: (SQL | undefined)[] = [eq(customers.active, true)];
  for (const word of words) {
    const like = `%${escapeLike(word)}%`;
    conditions.push(
      or(ilike(customers.name, like), ilike(customers.mobile, like), ilike(customers.city, like), ilike(customers.gstin, like)),
    );
  }
  return (await getDb())
    .select(pickedCustomerColumns)
    .from(customers)
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(and(...conditions))
    .orderBy(sql`lower(${customers.name})`)
    .limit(PICK_LIMIT);
}

/** One customer as the invoice editor shows them (also switched-off ones, for old invoices). */
export async function pickCustomerById(id: number) {
  await requireUser();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [row] = await (await getDb())
    .select(pickedCustomerColumns)
    .from(customers)
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(eq(customers.id, id));
  return row ?? null;
}

export type PickedCustomer = Awaited<ReturnType<typeof pickCustomers>>[number];

async function loadList(listId: number | null) {
  if (listId == null) return null;
  const [list] = await (await getDb())
    .select()
    .from(priceLists)
    .where(and(eq(priceLists.id, listId), isNull(priceLists.deletedAt)));
  return list ?? null;
}

const itemColumns = (listId: number) => ({
  id: products.id,
  partNo: products.partNo,
  description: products.description,
  photo: products.photo,
  unit: products.unit,
  gstRate: products.gstRate,
  stockQty: products.stockQty,
  list: products.listPrice,
  purchase: purchasePriceAt(0),
  previousPurchase: purchasePriceAt(1),
  highestPurchase: highestPurchasePrice,
  reference: referencePrice,
  manualPrice: sql<number | null>`(
    SELECT ${col(priceListItems.manualPrice)} FROM ${priceListItems}
    WHERE ${col(priceListItems.productId)} = ${col(products.id)} AND ${col(priceListItems.priceListId)} = ${listId}
  )`.mapWith(Number),
});

interface ItemRow {
  id: number;
  partNo: string;
  description: string;
  photo: string | null;
  unit: string;
  gstRate: number | null;
  stockQty: number;
  list: number | null;
  purchase: number | null;
  previousPurchase: number | null;
  highestPurchase: number | null;
  /** The supplier's price-list rate (the imported Excel); used only to estimate quotes. */
  reference: number | null;
  manualPrice: number | null;
}

/**
 * Selling price from the list (or the product's list price without one).
 * First in, first out: `steps` give the price as a sale reaches newer purchase bills; `price` is for one piece.
 * Purchase prices (`newestCost`, `highestCost`) are sent to the owner only.
 * With `estimate` (quotes only), a part never bought is priced from the supplier's price list.
 */
function toPickedItem(
  p: ItemRow,
  list: PriceRule | null,
  defaultGstRate: number,
  stock: StockLots | undefined,
  owner: boolean,
  estimate = false,
): PickedItem {
  const priceFor = (purchase: number | null) =>
    list ? computePrice(
          list,
          { purchase, previous_purchase: p.previousPurchase, highest_purchase: highest(p.highestPurchase, purchase), list: p.list },
          p.manualPrice,
        ).price : p.list;
  let steps = stock ? priceSteps(stock.lots, stock.shortCost, priceFor) : [{ from: 0, price: priceFor(p.purchase) }];
  // No purchase bill yet: a quote may use the supplier's price list as a rough purchase price.
  const estimated = estimate && p.purchase == null && p.reference != null && rateForQty(steps, 1) == null;
  if (estimated) steps = [{ from: 0, price: priceFor(p.reference) }];
  return {
    id: p.id,
    partNo: p.partNo,
    description: p.description,
    photo: p.photo,
    unit: p.unit,
    gstRate: p.gstRate ?? defaultGstRate,
    stockQty: p.stockQty,
    price: rateForQty(steps, 1),
    steps,
    ...(estimated ? { estimated: true } : {}),
    ...(owner
      ? {
          newestCost: p.purchase,
          highestCost: highest(p.highestPurchase, p.purchase, stock?.shortCost, ...(stock?.lots.map((l) => l.cost) ?? [])),
          nextCost: stock?.lots[0]?.cost ?? stock?.shortCost ?? p.purchase,
        }
      : {}),
  };
}

export interface PickedItem {
  id: number;
  partNo: string;
  description: string;
  /** Photo id, for `/photos/<id>`; null when the part has none. */
  photo: string | null;
  unit: string;
  gstRate: number;
  stockQty: number;
  /** Selling price of one piece; null when it has none. */
  price: number | null;
  /** Selling price steps as a sale reaches newer purchase bills (first in, first out). Sales only. */
  steps?: PriceStep[];
  /** Quotes only: the price is worked out from the supplier's price list, as the part was never bought. */
  estimated?: true;
  /** Owner only: the price on the newest purchase bill. */
  newestCost?: number | null;
  /** Owner only: the highest price paid for this part on any purchase bill. */
  highestCost?: number | null;
  /** Owner only: what the next piece sold costs (first in, first out). */
  nextCost?: number | null;
}

/** Products matching the search, priced for the chosen price list. */
export async function pickItems(query: string, priceListId: number | null, estimate = false) {
  const db = await getDb();
  const { where, rank } = productSearch(query);
  const search = (listId: number) =>
    db
      .select(itemColumns(listId))
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(where)
      .orderBy(rank, asc(products.sort), asc(products.id))
      .limit(PICK_LIMIT);
  // One round trip instead of three: none of these needs another's answer. Nothing is
  // returned until the sign-in check has passed.
  const [user, list, business, found] = await Promise.all([
    requireUser(),
    loadList(priceListId),
    loadBusiness(db),
    search(priceListId ?? 0),
  ]);
  const owner = user.role === "owner";
  // A deleted price list must not lend its prices; search again without it (rare).
  const rows = priceListId != null && !list ? await search(0) : found;
  const stock = await loadStockLots(db, rows.map((r) => r.id));
  return rows.map((r) => toPickedItem(r, list, business.defaultGstRate, stock.get(r.id), owner, estimate));
}

/** Current prices of the given products in a price list, for re-pricing the lines of an invoice. */
export async function priceItems(
  productIds: number[],
  priceListId: number | null,
  markupPct: number | null = null,
  estimate = false,
) {
  const owner = (await requireUser()).role === "owner";
  const ids = [...new Set(productIds)].filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 300);
  if (!ids.length) return [];
  const db = await getDb();
  const [saved, business] = await Promise.all([markupPct == null ? loadList(priceListId) : null, loadBusiness(db)]);
  // A markup typed on the bill: purchase price (first in, first out) plus that %, to the paisa, no fixed prices.
  const list: (PriceRule & { id: number }) | null =
    markupPct == null ? saved : { id: 0, base: "purchase", adjustType: "markup", adjustPct: markupPct, discountPct: 0, roundTo: 0 };
  const rows = await db
    .select(itemColumns(list?.id ?? 0))
    .from(products)
    .where(inArray(products.id, ids));
  const stock = await loadStockLots(db, ids);
  return rows.map((r) => toPickedItem(r, list, business.defaultGstRate, stock.get(r.id), owner, estimate));
}
