import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";
import { connection } from "next/server";
import { cache } from "react";

import { getDb } from "@/db";
import { payments, products } from "@/db/schema";
import { collectionDay, weeklyCollection } from "@/lib/reminders/collection";
import { findLatePayers } from "@/lib/reminders/late-payments";
import { isOwner, requireUser } from "@/server/auth";

import { todayInIndia } from "./invoice-writes";
import { loadUnpaid } from "./receivables";
import { loadDueRecurring } from "./recurring";
import { lowStockWhere } from "./reports";
import { loadBusiness } from "./settings";

/** Customers with a payment dated `day` or later. No auth check: only for code that has already checked the user. */
async function paidSince(day: string): Promise<number[]> {
  const rows = await (await getDb())
    .selectDistinct({ id: payments.customerId })
    .from(payments)
    .where(and(eq(payments.status, "final"), gte(payments.date, day)));
  return rows.map((r) => r.id);
}

/**
 * What needs attention today. Late payers are for the owner only (`late` is null
 * for staff); low stock and recurring invoices that are due are for everyone.
 * Shared by the bell, Home and the
 * Reminders screen, so one page load reads it once.
 */
export const getReminders = cache(async () => {
  await connection(); // Always read live data; never prerender at build time.
  const user = await requireUser();
  const business = await loadBusiness();
  const days = business.paymentReminderDays;
  const today = todayInIndia();
  const owner = isOwner(user);
  // The auto parts shop collects every Saturday; tea shops are asked by their own due dates.
  const collects = owner && user.business.kind !== "tea";
  const [unpaid, paidIds, recurring, stockRows] = await Promise.all([
    owner ? loadUnpaid() : null,
    collects ? paidSince(collectionDay(today)) : null,
    loadDueRecurring(today),
    (await getDb())
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(products)
      .where(lowStockWhere(business.defaultMinStock)),
  ]);
  const late = unpaid && findLatePayers(unpaid.owing, unpaid.open, today, days);
  const lowStock = stockRows[0]?.count ?? 0;
  return {
    days,
    businessName: business.name,
    late,
    lateAmount: late ? Math.round(late.reduce((sum, p) => sum + p.lateAmount, 0) * 100) / 100 : 0,
    /** Who has not paid since the last Saturday; null for staff and for the tea business. */
    collection: unpaid && paidIds ? weeklyCollection(unpaid.owing, unpaid.open, paidIds, today) : null,
    lowStock,
    /** Recurring invoices whose next date has come. */
    recurring,
    /** The number shown on the bell. */
    count: (late?.length ?? 0) + lowStock + recurring.length,
  };
});
