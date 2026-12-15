import "server-only";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { invoiceLines, invoices, products } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { todayInIndia } from "@/server/invoice-writes";

/**
 * Tea a shop has taken, in kg: packets on its bills times each packet's weight.
 * Only final bills count; items without a weight are left out.
 * Months are newest first, "YYYY-MM".
 */
export async function getShopKg(customerId: number) {
  await requireUser();
  const db = await getDb();
  const rows = await db
    .select({
      month: sql<string>`to_char(${invoices.date}, 'YYYY-MM')`,
      kg: sql<number>`sum(${invoiceLines.qty} * ${products.weightGrams}) / 1000.0`.mapWith(Number),
    })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    .innerJoin(products, eq(products.id, invoiceLines.productId))
    .where(
      and(
        eq(invoices.customerId, customerId),
        eq(invoices.status, "final"),
        isNull(invoices.deletedAt),
        isNotNull(products.weightGrams),
      ),
    )
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const current = todayInIndia().slice(0, 7);
  return {
    thisMonth: round(rows.find((r) => r.month === current)?.kg ?? 0),
    total: round(rows.reduce((sum, r) => sum + r.kg, 0)),
    months: rows.map((r) => ({ month: r.month, kg: round(r.kg) })),
  };
}
