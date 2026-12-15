import "server-only";

import { connection } from "next/server";

import { and, asc, desc, eq, isNull, not, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import { col } from "@/db/sql";
import { isOwner, requireUser } from "@/server/auth";
import {
  billLines,
  bills,
  brands,
  categories,
  creditNoteLines,
  creditNotes,
  invoiceLines,
  invoices,
  priceListFolders,
  priceListItems,
  priceLists,
  products,
  purchasePrices,
  purchaseReturnLines,
  purchaseReturns,
  stockMovements,
} from "@/db/schema";
import { folderPathResolver } from "@/lib/price-lists/folders";
import { computePrice, highest, type ComputedPrice } from "@/lib/pricing";

import { itemStatus, PACE_DAYS, type ItemStatus, type ItemsShow, BUY_SOON_DAYS } from "@/lib/stock/item-status";

import { loadStockLots } from "./fifo";
import { priceItems } from "./invoices";
import { todayInIndia } from "./invoice-writes";
import { shift, soldBetween } from "./movement";
import { productSearch, realPurchasePrice } from "./product-search";
import { slowStockWhere } from "./reports";
import { loadBusiness } from "./settings";

export const SEARCH_LIMIT = 50;

const group = alias(categories, "category_group");

export interface ProductSearchResult {
  total: number;
  items: {
    id: number;
    partNo: string;
    description: string;
    photo: string | null;
    category: string | null;
    categoryGroup: string | null;
    unit: string;
    stockQty: number;
    /** Selling price of one piece on the default price list. */
    price: number | null;
    /** Owner only: what the next piece sold costs. Null for staff. */
    cost: number | null;
    status: ItemStatus;
    active: boolean;
  }[];
}

/**
 * Products matching the search box; see `productSearch` for the rules. The owner also sees switched-off parts.
 * `show` narrows to parts to buy soon, out of stock, or slow.
 */
/** How many parts are in use, and how many need buying soon or are out: the Items summary. */
export async function itemCounts(): Promise<{ total: number; buy: number; out: number }> {
  await connection();
  await requireUser();
  const today = todayInIndia();
  const sold = soldBetween(shift(today, -(PACE_DAYS - 1)), today);
  // Same rules as the Buy soon and Out chips, over the parts staff can see.
  const { where } = productSearch("", [], { includeOff: false });
  const [row] = await (await getDb())
    .select({
      total: sql<number>`count(*)`.mapWith(Number),
      out: sql<number>`count(*) filter (where ${products.stockQty} <= 0)`.mapWith(Number),
      buy: sql<number>`count(*) filter (where ${products.stockQty} > 0 and ${sold} > 0 and ${products.stockQty} * ${PACE_DAYS} < ${BUY_SOON_DAYS} * ${sold})`.mapWith(Number),
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(where);
  return { total: row?.total ?? 0, buy: row?.buy ?? 0, out: row?.out ?? 0 };
}

export async function searchProducts(query: string, limit = SEARCH_LIMIT, show: ItemsShow = "all"): Promise<ProductSearchResult> {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  const owner = isOwner(user);
  const today = todayInIndia();
  const sold = soldBetween(shift(today, -(PACE_DAYS - 1)), today);
  const filter =
    show === "out"
      ? sql`${products.stockQty} <= 0`
      : show === "buy"
        ? sql`${sold} > 0 AND ${products.stockQty} * ${PACE_DAYS} < ${BUY_SOON_DAYS} * ${sold}`
        : show === "slow"
          ? slowStockWhere(today)
          : undefined;
  const { where, rank } = productSearch(query, [filter], { includeOff: owner && show === "all" });
  const db = await getDb();

  const [countRows, rows, business] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(where),
    db
      .select({
        id: products.id,
        partNo: products.partNo,
        description: products.description,
        photo: products.photo,
        category: categories.name,
        categoryGroup: group.name,
        unit: products.unit,
        stockQty: products.stockQty,
        active: products.active,
        sold,
        slow: sql<boolean>`coalesce((${slowStockWhere(today)}), false)`,
      })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(group, eq(group.id, categories.parentId))
      .where(where)
      .orderBy(rank, asc(products.sort), asc(products.id))
      .limit(Math.min(Math.max(limit, 1), 200)),
    loadBusiness(db),
  ]);

  const priced = new Map((await priceItems(rows.map((r) => r.id), business.defaultPriceListId)).map((p) => [p.id, p]));
  return {
    total: countRows[0]?.total ?? 0,
    items: rows.map(({ sold: soldQty, slow, ...r }) => {
      const p = priced.get(r.id);
      return {
        ...r,
        price: p?.price ?? null,
        cost: owner ? (p?.nextCost ?? null) : null,
        status: itemStatus({ stockQty: r.stockQty, sold: soldQty, slow: Boolean(slow) }),
      };
    }),
  };
}

const PURCHASE_KINDS = sql.raw(`'purchase','purchase_edit','purchase_cancel','purchase_return','purchase_return_cancel'`);
const SALE_KINDS = sql.raw(`'sale','sale_edit','sale_cancel','sale_return','sale_return_cancel'`);

/**
 * A part's totals: pieces bought and sold (returns taken off), and what was spent and
 * earned on it, before GST.
 */
async function totalsOf(id: number) {
  const moved = (kinds: SQL) => sql<number>`coalesce((
    SELECT sum(${col(stockMovements.qty)}) FROM ${stockMovements}
    WHERE ${col(stockMovements.productId)} = ${id} AND ${col(stockMovements.kind)} IN (${kinds})
  ), 0)`;
  return (await getDb())
    .select({
      bought: moved(PURCHASE_KINDS).mapWith(Number),
      sold: sql<number>`-${moved(SALE_KINDS)}`.mapWith(Number),
      spent: sql<number>`coalesce((
        SELECT sum(${col(billLines.taxable)}) FROM ${billLines} JOIN ${bills} ON ${col(bills.id)} = ${col(billLines.billId)}
        WHERE ${col(billLines.productId)} = ${id} AND ${col(bills.status)} = 'final'
      ), 0) - coalesce((
        SELECT sum(${col(purchaseReturnLines.taxable)}) FROM ${purchaseReturnLines}
        JOIN ${purchaseReturns} ON ${col(purchaseReturns.id)} = ${col(purchaseReturnLines.purchaseReturnId)}
        WHERE ${col(purchaseReturnLines.productId)} = ${id} AND ${col(purchaseReturns.status)} = 'final'
      ), 0)`.mapWith(Number),
      earned: sql<number>`coalesce((
        SELECT sum(${col(invoiceLines.taxable)}) FROM ${invoiceLines} JOIN ${invoices} ON ${col(invoices.id)} = ${col(invoiceLines.invoiceId)}
        WHERE ${col(invoiceLines.productId)} = ${id} AND ${col(invoices.status)} = 'final'
      ), 0) - coalesce((
        SELECT sum(${col(creditNoteLines.taxable)}) FROM ${creditNoteLines}
        JOIN ${creditNotes} ON ${col(creditNotes.id)} = ${col(creditNoteLines.creditNoteId)}
        WHERE ${col(creditNoteLines.productId)} = ${id} AND ${col(creditNotes.status)} = 'final'
      ), 0)`.mapWith(Number),
    })
    .from(products)
    .where(eq(products.id, id))
    .then((rows) => rows[0] ?? { bought: 0, sold: 0, spent: 0, earned: 0 });
}

/** How many of a part's latest sales its screen lists. */
const SALES_SHOWN = 20;

export interface SellingPrice extends ComputedPrice {
  id: number;
  name: string;
  folder: string;
}

export async function getProduct(id: number) {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const db = await getDb();

  const owner = isOwner(user);
  const [productRows, history, lists, folders, referenceRows, sales, business, totals] = await Promise.all([
    db
      .select({
        id: products.id,
        partNo: products.partNo,
        description: products.description,
        hsn: products.hsn,
        unit: products.unit,
        gstRate: products.gstRate,
        listPrice: products.listPrice,
        weightGrams: products.weightGrams,
        photo: products.photo,
        stockQty: products.stockQty,
        minStock: products.minStock,
        active: products.active,
        categoryId: products.categoryId,
        brand: brands.name,
        category: categories.name,
        categoryGroup: group.name,
      })
      .from(products)
      .leftJoin(brands, eq(brands.id, products.brandId))
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(group, eq(group.id, categories.parentId))
      .where(eq(products.id, id)),
    db
      .select({
        id: purchasePrices.id,
        price: purchasePrices.price,
        date: purchasePrices.date,
        supplier: purchasePrices.supplier,
        billRef: purchasePrices.billRef,
        source: purchasePrices.source,
      })
      .from(purchasePrices)
      .where(and(eq(purchasePrices.productId, id), realPurchasePrice))
      .orderBy(desc(purchasePrices.date), desc(purchasePrices.id)),
    db
      .select({
        id: priceLists.id,
        name: priceLists.name,
        folderId: priceLists.folderId,
        base: priceLists.base,
        adjustType: priceLists.adjustType,
        adjustPct: priceLists.adjustPct,
        discountPct: priceLists.discountPct,
        roundTo: priceLists.roundTo,
        manualPrice: priceListItems.manualPrice,
      })
      .from(priceLists)
      .leftJoin(
        priceListItems,
        and(eq(priceListItems.priceListId, priceLists.id), eq(priceListItems.productId, id)),
      )
      .where(and(isNull(priceLists.deletedAt), eq(priceLists.enabled, true)))
      .orderBy(asc(priceLists.folderId), asc(priceLists.sort), asc(priceLists.id)),
    db
      .select({ id: priceListFolders.id, name: priceListFolders.name, parentId: priceListFolders.parentId })
      .from(priceListFolders),
    // The supplier's price list (the imported Excel), kept apart from real bill prices.
    db
      .select({ price: purchasePrices.price })
      .from(purchasePrices)
      .where(and(eq(purchasePrices.productId, id), not(realPurchasePrice)))
      .orderBy(desc(purchasePrices.date), desc(purchasePrices.id))
      .limit(1),
    // The latest sales of this part, newest first.
    db
      .select({
        lineId: invoiceLines.id,
        invoiceId: invoices.id,
        number: invoices.number,
        date: invoices.date,
        customer: invoices.customerName,
        qty: invoiceLines.qty,
        rate: invoiceLines.rate,
        discountPct: invoiceLines.discountPct,
      })
      .from(invoiceLines)
      .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
      .where(and(eq(invoiceLines.productId, id), eq(invoices.status, "final")))
      .orderBy(desc(invoices.date), desc(invoices.id), asc(invoiceLines.id))
      .limit(SALES_SHOWN),
    loadBusiness(db),
    totalsOf(id),
  ]);

  const product = productRows[0];
  if (!product) return null;

  // First in, first out: selling prices follow the batch that sells next, not the newest bill.
  const stock = (await loadStockLots(db, [id])).get(id);
  const lots = stock?.lots ?? [];
  const newestPurchasePrice = history[0]?.price ?? null;
  const purchasePrice = lots[0]?.cost ?? stock?.shortCost ?? newestPurchasePrice;
  const previousPurchasePrice = history[1]?.price ?? null;

  const folderPath = folderPathResolver(folders);

  const highestPurchasePrice = highest(...history.map((h) => h.price), purchasePrice);
  const bases = {
    purchase: purchasePrice,
    previous_purchase: previousPurchasePrice,
    highest_purchase: highestPurchasePrice,
    list: product.listPrice,
  };
  const sellingPrices: SellingPrice[] = lists.map((l) => ({
    id: l.id,
    name: l.name,
    folder: folderPath(l.folderId),
    ...computePrice(l, bases, l.manualPrice),
  }));

  const shared = {
    ...product,
    canEdit: owner,
    /** The shop's usual price list, shown first. */
    defaultPriceListId: business.defaultPriceListId,
    /** The latest sales, newest first; `price` is one piece after the row's discount, before GST. */
    sales: sales.map(({ rate, discountPct, ...s }) => ({ ...s, price: Math.round(rate * (1 - discountPct / 100) * 100) / 100 })),
  };
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const stockValue = lots.length ? r2(lots.reduce((sum, l) => sum + l.left * (l.cost ?? 0), 0)) : null;
  /** Pieces bought, sold, added or taken off by hand (opening stock, stock checks), and left. */
  const counts = {
    bought: r3(totals.bought),
    sold: r3(totals.sold),
    byHand: r3(product.stockQty - totals.bought + totals.sold),
    left: product.stockQty,
  };
  // Staff never see what a part cost or the profit on it.
  if (!owner) {
    return {
      ...shared,
      stats: { ...counts, spent: null, earned: null, stockValue: null },
      purchasePrice: null,
      previousPurchasePrice: null,
      newestPurchasePrice: null,
      referencePrice: null,
      sellsNextChange: null,
      lots: [],
      history: [],
      sellingPrices: sellingPrices.map((s) => ({ ...s, base: null })),
    };
  }
  return {
    ...shared,
    /** Owner: what was spent and earned on this part, before GST, and what the stock left cost. */
    stats: { ...counts, spent: r2(totals.spent), earned: r2(totals.earned), stockValue },
    purchasePrice,
    previousPurchasePrice,
    newestPurchasePrice,
    /** The supplier's price-list rate (from the imported Excel). */
    referencePrice: referenceRows[0]?.price ?? null,
    /** How the price that sells next compares with the supplier's price list. */
    sellsNextChange:
      purchasePrice != null && referenceRows[0]?.price != null ? purchasePrice - referenceRows[0].price : null,
    /** Stock on hand by purchase bill, oldest (sells next) first. */
    lots,
    history,
    sellingPrices,
  };
}

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

/** Choices for the add/edit part form: brands, categories under their main group, and units in use. */
export async function getProductFormOptions() {
  await connection();
  const me = await requireUser();
  const db = await getDb();
  const [brandRows, categoryRows, unitRows] = await db.batch([
    db.select({ name: brands.name }).from(brands).orderBy(asc(brands.name)),
    db
      .select({ id: categories.id, name: categories.name, parentId: categories.parentId, sort: categories.sort })
      .from(categories)
      .orderBy(asc(categories.sort), asc(categories.name)),
    db.selectDistinct({ unit: products.unit }).from(products).orderBy(asc(products.unit)),
  ]);
  const groups = categoryRows.filter((c) => c.parentId == null);
  const categoryGroups = groups.map((g) => ({
    id: g.id,
    name: g.name,
    children: categoryRows.filter((c) => c.parentId === g.id).map(({ id, name }) => ({ id, name })),
  }));
  return {
    brands: brandRows.map((b) => b.name),
    categoryGroups,
    units: [...new Set(["Nos", ...unitRows.map((u) => u.unit)])],
    /** Tea business: each packet size has a weight, and one selling price for every shop. */
    tea: me.business.kind === "tea",
  };
}

export type ProductFormOptions = Awaited<ReturnType<typeof getProductFormOptions>>;
