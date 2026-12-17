import "server-only";

import { connection } from "next/server";

import { and, asc, count, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { getDb } from "@/db";
import { col } from "@/db/sql";
import { requireUser } from "@/server/auth";
import { creditNotes, customerGroups, customers, customFields, invoices, payments, priceLists } from "@/db/schema";
import type { CustomFieldDef } from "@/lib/custom-fields";
import { matchingAreas } from "@/lib/customers/area-match";
import { GST_STATES } from "@/lib/gst";

export const CUSTOMER_LIMIT = 100;
const MAX_WORDS = 8;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * What the customer owes us right now. Positive: they owe us; negative: they paid in advance.
 * Opening balance, plus credit invoices, minus payments received and returns credited
 * to their account (cancelled ones are ignored).
 */
export const customerBalance = sql<number>`(${col(customers.openingBalance)} + coalesce((
  SELECT sum(${col(invoices.grandTotal)}) FROM ${invoices}
  WHERE ${col(invoices.customerId)} = ${col(customers.id)}
    AND ${col(invoices.status)} = 'final' AND ${col(invoices.paymentType)} = 'credit'
), 0) - coalesce((
  SELECT sum(${col(payments.amount)}) FROM ${payments}
  WHERE ${col(payments.customerId)} = ${col(customers.id)} AND ${col(payments.status)} = 'final'
), 0) - coalesce((
  SELECT sum(${col(creditNotes.grandTotal)}) FROM ${creditNotes}
  WHERE ${col(creditNotes.customerId)} = ${col(customers.id)}
    AND ${col(creditNotes.status)} = 'final' AND ${col(creditNotes.refundType)} = 'credit'
), 0))`.mapWith(Number);
const balance = customerBalance;

/** Days past the next due date while money is still owed; 0 when not late. */
const daysLate = sql<number>`CASE
  WHEN ${customers.nextDueDate} < (now() AT TIME ZONE 'Asia/Kolkata')::date AND ${balance} > 0.005
  THEN (now() AT TIME ZONE 'Asia/Kolkata')::date - ${customers.nextDueDate}
  ELSE 0 END`.mapWith(Number);

/** Customers in any of these areas (compared without case). */
const inAreas = (areas: string[]) =>
  areas.length > 0 ? inArray(sql`lower(${customers.area})`, areas.map((a) => a.toLowerCase())) : undefined;

export interface CustomerFilters {
  query: string;
  showInactive: boolean;
  groupId: number | null;
  /** Only those past their next due date with money owed. */
  lateOnly?: boolean;
}

/**
 * Every word must appear in the name, mobile, GSTIN, city, area or contact person.
 * Area names also match close spellings, so "sundrapuram" lists every shop in Sundarapuram.
 */
export async function searchCustomers(filters: CustomerFilters, limit = CUSTOMER_LIMIT) {
  await connection(); // Always read live data; never prerender at build time.
  await requireUser();
  const query = filters.query.trim().slice(0, 200);
  const words = query.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  const knownAreas = words.length > 0 ? await listAreas() : [];
  // The whole search may name one area, e.g. "rs puram" for "R.S. Puram".
  const areaHits = query ? matchingAreas(query, knownAreas) : [];
  const wordConditions: (SQL | undefined)[] = [];
  const conditions: (SQL | undefined)[] = [
    filters.showInactive ? undefined : eq(customers.active, true),
    filters.groupId ? eq(customers.groupId, filters.groupId) : undefined,
    filters.lateOnly ? sql`${daysLate} > 0` : undefined,
  ];
  for (const word of words) {
    const like = `%${escapeLike(word)}%`;
    wordConditions.push(
      or(
        ilike(customers.name, like),
        ilike(customers.mobile, like),
        ilike(customers.gstin, like),
        ilike(customers.city, like),
        ilike(customers.area, like),
        ilike(customers.contactPerson, like),
        inAreas(matchingAreas(word, knownAreas)),
      ),
    );
  }
  if (wordConditions.length > 0) conditions.push(or(and(...wordConditions), inAreas(areaHits)));
  const where = and(...conditions);
  const db = await getDb();

  const [countRows, items] = await db.batch([
    db
      .select({
        total: count(),
        // Money still to come from everyone matching, not just the rows shown.
        toReceive: sql<number>`coalesce(sum(greatest(${balance}, 0)), 0)`.mapWith(Number),
      })
      .from(customers)
      .where(where),
    db
      .select({
        id: customers.id,
        name: customers.name,
        mobile: customers.mobile,
        city: customers.city,
        area: customers.area,
        gstin: customers.gstin,
        active: customers.active,
        creditLimit: customers.creditLimit,
        groupName: customerGroups.name,
        balance,
        daysLate,
      })
      .from(customers)
      .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
      .where(where)
      // Who owes the most comes first; settled customers next, then those we owe; A–Z within each amount.
      .orderBy(sql`${balance} desc`, sql`lower(${customers.name})`, asc(customers.id))
      .limit(Math.min(Math.max(limit, 1), 500)),
  ]);

  return {
    total: countRows[0]?.total ?? 0,
    toReceive: Math.round((countRows[0]?.toReceive ?? 0) * 100) / 100,
    items,
    /** The area names the search matched, to say "Shops in Sundarapuram". */
    areas: areaHits,
  };
}

export type CustomerListItem = Awaited<ReturnType<typeof searchCustomers>>["items"][number];

export async function getCustomer(id: number) {
  await connection(); // Always read live data; never prerender at build time.
  await requireUser();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const db = await getDb();

  const rows = await db
    .select({
      customer: customers,
      groupName: customerGroups.name,
      groupPriceListId: customerGroups.priceListId,
      balance,
      daysLate,
      lastPaidOn: sql<string | null>`(
        SELECT max(${col(payments.date)})::text FROM ${payments}
        WHERE ${col(payments.customerId)} = ${col(customers.id)} AND ${col(payments.status)} = 'final'
      )`,
    })
    .from(customers)
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(eq(customers.id, id));
  const row = rows[0];
  if (!row) return null;

  const c = row.customer;
  const effectiveListId = c.priceListId ?? row.groupPriceListId;
  const list = effectiveListId
    ? (
        await db
          .select({ id: priceLists.id, name: priceLists.name, enabled: priceLists.enabled })
          .from(priceLists)
          .where(and(eq(priceLists.id, effectiveListId), isNull(priceLists.deletedAt)))
      )[0]
    : undefined;

  return {
    ...c,
    groupName: row.groupName,
    stateName: c.stateCode ? (GST_STATES[c.stateCode] ?? null) : null,
    balance: row.balance,
    daysLate: row.daysLate,
    lastPaidOn: row.lastPaidOn,
    overCreditLimit: c.creditLimit != null && row.balance > c.creditLimit,
    priceList: list ? { ...list, fromGroup: c.priceListId == null } : null,
  };
}

export type CustomerDetail = NonNullable<Awaited<ReturnType<typeof getCustomer>>>;

/** Every area name in use, A–Z, spelt as first typed. */
export async function listAreas(): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .selectDistinctOn([sql`lower(${customers.area})`], { area: customers.area })
    .from(customers)
    .where(sql`${customers.area} IS NOT NULL`)
    .orderBy(sql`lower(${customers.area})`, asc(customers.id));
  return rows.map((r) => r.area ?? "");
}

/** Groups, live price lists, custom fields and areas: everything the customer form needs. */
export async function getCustomerOptions() {
  await connection(); // Always read live data; never prerender at build time.
  const me = await requireUser();
  const db = await getDb();
  const [[groups, lists, fields], areas] = await Promise.all([
    db.batch([
      db
        .select({
          id: customerGroups.id,
          name: customerGroups.name,
          priceListId: customerGroups.priceListId,
          customerCount: sql<number>`(
            SELECT count(*) FROM ${customers} WHERE ${col(customers.groupId)} = ${col(customerGroups.id)}
          )`.mapWith(Number),
        })
        .from(customerGroups)
        .orderBy(sql`lower(${customerGroups.name})`),
      db
        .select({ id: priceLists.id, name: priceLists.name, enabled: priceLists.enabled })
        .from(priceLists)
        .where(isNull(priceLists.deletedAt))
        .orderBy(asc(priceLists.sort), asc(priceLists.id)),
      db
        .select({ id: customFields.id, label: customFields.label, type: customFields.type, active: customFields.active })
        .from(customFields)
        .where(eq(customFields.entity, "customer"))
        .orderBy(asc(customFields.sort), asc(customFields.id)),
    ]),
    listAreas(),
  ]);
  return { groups, priceLists: lists, fields: fields satisfies CustomFieldDef[], areas, kind: me.business.kind, gstMode: me.business.gstMode };
}

export type CustomerOptions = Awaited<ReturnType<typeof getCustomerOptions>>;

/** Customers past their next due date with money owed: how many, and how much they owe. */
export async function lateSummary() {
  await requireUser();
  const db = await getDb();
  const [row] = await db
    .select({
      count: count(),
      amount: sql<number>`coalesce(sum(${balance}), 0)`.mapWith(Number),
    })
    .from(customers)
    .where(and(eq(customers.active, true), sql`${daysLate} > 0`));
  return { count: row?.count ?? 0, amount: Math.round((row?.amount ?? 0) * 100) / 100 };
}

/**
 * Active customers per area: how many, and the money still to come from them.
 * Areas spelt with different capitals count as one; the busiest area comes first.
 */
export async function areaSummary() {
  await requireUser();
  const db = await getDb();
  const rows = await db
    .select({
      area: sql<string | null>`min(${customers.area})`,
      shops: count(),
      due: sql<number>`coalesce(sum(greatest(${balance}, 0)), 0)`.mapWith(Number),
      late: sql<number>`count(*) FILTER (WHERE ${daysLate} > 0)`.mapWith(Number),
    })
    .from(customers)
    .where(eq(customers.active, true))
    .groupBy(sql`lower(${customers.area})`)
    .orderBy(sql`count(*) desc`, sql`lower(min(${customers.area})) nulls last`);
  return rows.map((r) => ({ ...r, due: Math.round(r.due * 100) / 100 }));
}
