import "server-only";

import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { connection } from "next/server";

import { getDb } from "@/db";
import { bills, documents, invoices, vendors } from "@/db/schema";
import type { Period } from "@/lib/reports/period";

import { requireUser } from "./auth";
import { visibleTo } from "./documents";

/** More than a month of a busy shop; keeps one share to a size a phone can send. */
export const SHARE_MANY_LIMIT = 500;

/** The invoices in a period, oldest first (the order a GST filing reads them), to pick several and share them. */
export async function invoicesToShare(period: Period) {
  await connection();
  await requireUser();
  return (await getDb())
    .select({
      id: invoices.id,
      number: invoices.number,
      date: invoices.date,
      name: invoices.customerName,
      amount: invoices.grandTotal,
      status: invoices.status,
    })
    .from(invoices)
    .where(and(isNull(invoices.deletedAt), gte(invoices.date, period.from), lte(invoices.date, period.to)))
    .orderBy(asc(invoices.date), asc(invoices.number))
    .limit(SHARE_MANY_LIMIT);
}

/** The bills in a period, oldest first, with how many attached files this user may see (only those can be shared). */
export async function billsToShare(period: Period) {
  await connection();
  const user = await requireUser();
  const files = (await getDb())
    .select({ billId: documents.billId, count: sql<number>`count(*)`.mapWith(Number).as("count") })
    .from(documents)
    .where(and(eq(documents.scanPending, false), visibleTo(user)))
    .groupBy(documents.billId)
    .as("files");
  return (await getDb())
    .select({
      id: bills.id,
      number: bills.billNo,
      date: bills.date,
      name: vendors.name,
      amount: sql<number>`${bills.grandTotal} - ${bills.discount}`.mapWith(Number),
      status: bills.status,
      files: sql<number>`coalesce(${files.count}, 0)`.mapWith(Number),
    })
    .from(bills)
    .innerJoin(vendors, eq(vendors.id, bills.vendorId))
    .leftJoin(files, eq(files.billId, bills.id))
    .where(and(gte(bills.date, period.from), lte(bills.date, period.to)))
    .orderBy(asc(bills.date), asc(bills.id))
    .limit(SHARE_MANY_LIMIT);
}
