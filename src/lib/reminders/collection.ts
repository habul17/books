// The weekly collection: customers are asked for money every Saturday, so each
// week starts on a Saturday and stays open until the next one.

import { daysBetween, findLatePayers, type LatePayer, type OpenInvoice, type OwingCustomer } from "./late-payments";

const SATURDAY = 6;

/** The latest Saturday on or before a day, as YYYY-MM-DD. */
export function collectionDay(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - SATURDAY + 7) % 7));
  return d.toISOString().slice(0, 10);
}

export interface Collection {
  /** The Saturday this collection started. */
  day: string;
  /** How many customers were to pay: those who have paid since, and those who have not. */
  total: number;
  /** Customers who have paid nothing since that Saturday, the longest wait first. */
  unpaid: LatePayer[];
}

/**
 * Who has not paid in this week's collection: everyone who owed money before the Saturday,
 * whatever due date their bills have. A part payment counts as paid.
 * `paidIds` are the customers with a payment dated that Saturday or later.
 */
export function weeklyCollection(
  customers: OwingCustomer[],
  invoices: OpenInvoice[],
  paidIds: number[],
  today: string,
): Collection {
  const day = collectionDay(today);
  const paid = new Set(paidIds);
  const anyDue = invoices.map((inv) => ({ ...inv, dueDate: null }));
  const unpaid = findLatePayers(customers, anyDue, today, daysBetween(day, today) + 1).filter((p) => !paid.has(p.id));
  return { day, total: paid.size + unpaid.length, unpaid };
}
