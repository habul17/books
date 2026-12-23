import "server-only";

import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { connection } from "next/server";

import { getDb } from "@/db";
import {
  bills,
  documentFiles,
  documents,
  expenses,
  invoices,
  payments,
  purchaseOrders,
  purchaseReturns,
  users,
  vendorPayments,
} from "@/db/schema";
import { DOCUMENT_STORAGE_LIMIT, type DocumentFolder } from "@/lib/documents/documents";
import { isOwner, requireUser, type CurrentUser } from "@/server/auth";
import { indiaDate, onDate } from "@/server/search-date";
import { searchWords } from "@/lib/search-date";

export const DOCUMENT_LIMIT = 200;
const replacer = alias(users, "replacer");
const MAX_WORDS = 8;
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface DocumentFilters {
  query: string;
  folder: DocumentFolder | "all";
  billId?: number | null;
  expenseId?: number | null;
  paymentId?: number | null;
  vendorPaymentId?: number | null;
  purchaseReturnId?: number | null;
  invoiceId?: number | null;
  purchaseOrderId?: number | null;
}

/** Staff never see documents marked "owner only". */
export const visibleTo = (user: CurrentUser): SQL | undefined =>
  isOwner(user) ? undefined : eq(documents.ownerOnly, false);

const listColumns = {
  id: documents.id,
  title: documents.title,
  folder: documents.folder,
  mimeType: documents.mimeType,
  size: documents.size,
  docDate: documents.docDate,
  notes: documents.notes,
  ownerOnly: documents.ownerOnly,
  billId: documents.billId,
  billNo: bills.billNo,
  expenseId: documents.expenseId,
  expenseNumber: expenses.number,
  paymentId: documents.paymentId,
  paymentNumber: payments.number,
  vendorPaymentId: documents.vendorPaymentId,
  vendorPaymentNumber: vendorPayments.number,
  purchaseReturnId: documents.purchaseReturnId,
  purchaseReturnNumber: purchaseReturns.number,
  invoiceId: documents.invoiceId,
  invoiceNumber: invoices.number,
  purchaseOrderId: documents.purchaseOrderId,
  purchaseOrderNumber: purchaseOrders.number,
  uploadedByName: users.name,
  createdAt: documents.createdAt,
};

/** Every word must appear in the name or the notes, or be its date. Newest first. */
export async function searchDocuments(filters: DocumentFilters, limit = DOCUMENT_LIMIT) {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  const words = searchWords(filters.query, MAX_WORDS);
  const conditions: (SQL | undefined)[] = [
    visibleTo(user),
    filters.folder === "all" ? undefined : eq(documents.folder, filters.folder),
    filters.billId ? eq(documents.billId, filters.billId) : undefined,
    filters.expenseId ? eq(documents.expenseId, filters.expenseId) : undefined,
    filters.paymentId ? eq(documents.paymentId, filters.paymentId) : undefined,
    filters.vendorPaymentId ? eq(documents.vendorPaymentId, filters.vendorPaymentId) : undefined,
    filters.purchaseReturnId ? eq(documents.purchaseReturnId, filters.purchaseReturnId) : undefined,
    filters.invoiceId ? eq(documents.invoiceId, filters.invoiceId) : undefined,
    filters.purchaseOrderId ? eq(documents.purchaseOrderId, filters.purchaseOrderId) : undefined,
    // A scan whose form was never saved is not a document yet.
    eq(documents.scanPending, false),
  ];
  for (const word of words) {
    const like = `%${escapeLike(word)}%`;
    conditions.push(or(onDate(sql`coalesce(${documents.docDate}, ${indiaDate(documents.createdAt)})`, word), ilike(documents.title, like), ilike(documents.notes, like)));
  }
  const where = and(...conditions);
  const db = await getDb();
  const [summary, items] = await db.batch([
    db.select({ count: sql<number>`count(*)`.mapWith(Number) }).from(documents).where(where),
    db
      .select(listColumns)
      .from(documents)
      .leftJoin(bills, eq(bills.id, documents.billId))
      .leftJoin(expenses, eq(expenses.id, documents.expenseId))
      .leftJoin(payments, eq(payments.id, documents.paymentId))
      .leftJoin(vendorPayments, eq(vendorPayments.id, documents.vendorPaymentId))
      .leftJoin(purchaseReturns, eq(purchaseReturns.id, documents.purchaseReturnId))
      .leftJoin(invoices, eq(invoices.id, documents.invoiceId))
      .leftJoin(purchaseOrders, eq(purchaseOrders.id, documents.purchaseOrderId))
      .leftJoin(users, eq(users.id, documents.uploadedBy))
      .where(where)
      .orderBy(desc(documents.createdAt), desc(documents.id))
      .limit(Math.min(Math.max(limit, 1), 500)),
  ]);
  return { count: summary[0]?.count ?? 0, items };
}

export type DocumentListItem = Awaited<ReturnType<typeof searchDocuments>>["items"][number];

/** One document's details (not its bytes), or null when it is missing or hidden from this user. */
export async function getDocument(id: number) {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [row] = await (await getDb())
    .select({ ...listColumns, replacedAt: documents.replacedAt, replacedByName: replacer.name })
    .from(documents)
    .leftJoin(bills, eq(bills.id, documents.billId))
    .leftJoin(expenses, eq(expenses.id, documents.expenseId))
    .leftJoin(payments, eq(payments.id, documents.paymentId))
    .leftJoin(vendorPayments, eq(vendorPayments.id, documents.vendorPaymentId))
    .leftJoin(purchaseReturns, eq(purchaseReturns.id, documents.purchaseReturnId))
    .leftJoin(invoices, eq(invoices.id, documents.invoiceId))
    .leftJoin(purchaseOrders, eq(purchaseOrders.id, documents.purchaseOrderId))
    .leftJoin(users, eq(users.id, documents.uploadedBy))
    .leftJoin(replacer, eq(replacer.id, documents.replacedBy))
    .where(and(eq(documents.id, id), visibleTo(user)));
  return row ?? null;
}

/** The file itself, for the signed-in `user`. Null when it is missing or hidden from them. */
export async function readDocumentFile(id: number, user: CurrentUser) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [row] = await (await getDb())
    .select({
      title: documents.title,
      mimeType: documents.mimeType,
      base64: sql<string>`encode(${documentFiles.data}, 'base64')`,
    })
    .from(documents)
    .innerJoin(documentFiles, eq(documentFiles.documentId, documents.id))
    .where(and(eq(documents.id, id), visibleTo(user)));
  if (!row) return null;
  return { title: row.title, mimeType: row.mimeType, bytes: Buffer.from(row.base64, "base64") };
}

/** How much room all the files take, counting the ones this user cannot see. */
export async function documentStorage() {
  await connection(); // Always read live data; never prerender at build time.
  await requireUser();
  const [row] = await (await getDb())
    .select({ used: sql<number>`coalesce(sum(${documents.size}), 0)`.mapWith(Number) })
    .from(documents);
  return { used: row?.used ?? 0, limit: DOCUMENT_STORAGE_LIMIT };
}
