import "server-only";

import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { settings } from "@/db/schema";
import { readShareExpenses, shareProfit, type Partner, type ShareExpense } from "@/lib/profit-share/share";
import { monthDates, readWithdrawals, withdrawnIn, type Withdrawal } from "@/lib/profit-share/withdrawals";
import type { Period } from "@/lib/reports/period";

import { requireOwner } from "./auth";
import { profitReceived } from "./profit-received";

/** Where the partners' expenses are kept, as a list in the settings table. */
export const SHARE_EXPENSES_KEY = "profit_share_expenses";
/** Where the money the partners took out is kept, as a list in the settings table. */
export const WITHDRAWALS_KEY = "profit_share_withdrawals";

/** The expenses set for the partners. No auth check: callers must check for the owner. */
export async function loadShareExpenses(): Promise<ShareExpense[]> {
  const [row] = await getDb()
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, SHARE_EXPENSES_KEY));
  return readShareExpenses(row?.value);
}

/** Every withdrawal marked. No auth check: callers must check for the owner. */
async function loadWithdrawals(): Promise<Withdrawal[]> {
  const [row] = await getDb().select({ value: settings.value }).from(settings).where(eq(settings.key, WITHDRAWALS_KEY));
  return readWithdrawals(row?.value);
}

/**
 * The money received in a period, the profit in it, and each partner's half
 * less their expenses: in total and month by month. Owner only.
 */
export async function getProfitShare(period: Period) {
  await requireOwner();
  const [received, expenses, allWithdrawals] = await Promise.all([profitReceived(period), loadShareExpenses(), loadWithdrawals()]);
  const withdrawn = withdrawnIn(allWithdrawals, period.from, period.to);
  return {
    ...received.total,
    ...shareProfit(received.total.profit, expenses, period.from, period.to),
    months: received.months.map((m) => ({ ...m, ...shareProfit(m.profit, expenses, m.from, m.to) })),
    expenses,
    /** Withdrawals inside the dates on screen, newest first, and each partner's total of them. */
    withdrawals: withdrawn.list,
    withdrawn: withdrawn.taken,
    /** What each partner took for each expense in these dates, by expense id. */
    expenseTaken: withdrawn.forExpense,
  };
}

export type ProfitShareData = Awaited<ReturnType<typeof getProfitShare>>;

/** One expense, for its edit screen; null when there is none with this id. Owner only. */
export async function getShareExpense(id: string): Promise<ShareExpense | null> {
  await requireOwner();
  return (await loadShareExpenses()).find((e) => e.id === id) ?? null;
}

/** One withdrawal, for its edit screen; null when there is none with this id. Owner only. */
export async function getWithdrawal(id: string): Promise<Withdrawal | null> {
  await requireOwner();
  return (await loadWithdrawals()).find((w) => w.id === id) ?? null;
}

/** A partner's share of one month's profit less their expenses. No auth check: callers must check for the owner. */
export async function partnerFinal(partner: Partner, month: string): Promise<number> {
  const period = monthDates(month);
  const [received, expenses] = await Promise.all([profitReceived({ ...period, preset: "custom", label: month }), loadShareExpenses()]);
  return shareProfit(received.total.profit, expenses, period.from, period.to)[partner].final;
}
