import "server-only";

import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { settings } from "@/db/schema";
import {
  DEFAULT_PARTNERS,
  OTHER_BUSINESS_PARTNERS,
  readPartners,
  readShareExpenses,
  shareProfit,
  type Partner,
  type PartnerDef,
  type ShareExpense,
} from "@/lib/profit-share/share";
import { monthDates, readWithdrawals, withdrawnIn, type Withdrawal } from "@/lib/profit-share/withdrawals";
import type { Period } from "@/lib/reports/period";

import { getCurrentUser, requireOwner } from "./auth";
import { profitReceived } from "./profit-received";

/** Where the partners' expenses are kept, as a list in the settings table. */
export const SHARE_EXPENSES_KEY = "profit_share_expenses";
/** Where the money the partners took out is kept, as a list in the settings table. */
export const WITHDRAWALS_KEY = "profit_share_withdrawals";
/** Where the partners and their % are kept. */
export const PARTNERS_KEY = "profit_share_partners";

async function readSetting(key: string): Promise<unknown> {
  const [row] = await (await getDb()).select({ value: settings.value }).from(settings).where(eq(settings.key, key));
  return row?.value;
}

/** The partners of the open business. No auth check: callers must check for the owner. */
export async function loadPartners(): Promise<PartnerDef[]> {
  const [value, me] = await Promise.all([readSetting(PARTNERS_KEY), getCurrentUser()]);
  const main = (me?.business.dbName ?? null) === null;
  return readPartners(value, main ? DEFAULT_PARTNERS : OTHER_BUSINESS_PARTNERS);
}

/** The expenses set for the partners. No auth check: callers must check for the owner. */
export async function loadShareExpenses(): Promise<ShareExpense[]> {
  return readShareExpenses(await readSetting(SHARE_EXPENSES_KEY));
}

/** Every withdrawal marked. No auth check: callers must check for the owner. */
export async function loadWithdrawals(): Promise<Withdrawal[]> {
  return readWithdrawals(await readSetting(WITHDRAWALS_KEY));
}

/**
 * The money received in a period, the profit in it, and each partner's part
 * less their expenses: in total and month by month. Owner only.
 */
export async function getProfitShare(period: Period) {
  await requireOwner();
  const [received, expenses, allWithdrawals, partners] = await Promise.all([
    profitReceived(period),
    loadShareExpenses(),
    loadWithdrawals(),
    loadPartners(),
  ]);
  const withdrawn = withdrawnIn(allWithdrawals, period.from, period.to);
  return {
    ...received.total,
    ...shareProfit(received.total.profit, expenses, period.from, period.to, partners),
    months: received.months.map((m) => ({ ...m, ...shareProfit(m.profit, expenses, m.from, m.to, partners) })),
    partners,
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
  const [received, expenses, partners] = await Promise.all([
    profitReceived({ ...period, preset: "custom", label: month }),
    loadShareExpenses(),
    loadPartners(),
  ]);
  return shareProfit(received.total.profit, expenses, period.from, period.to, partners).shares[partner]?.final ?? 0;
}

/**
 * What each partner has left to take of each month's profit, this month and the 11 before it,
 * by YYYY-MM. `exceptId`: the withdrawal being changed, left out so its own amount counts as left. Owner only.
 */
export async function leftToTake(today: string, exceptId?: string): Promise<Record<string, Record<Partner, number>>> {
  await requireOwner();
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - 11);
  const from = start.toISOString().slice(0, 10);
  const [received, expenses, all, partners] = await Promise.all([
    profitReceived({ from, to: today, preset: "custom", label: "" }),
    loadShareExpenses(),
    loadWithdrawals(),
    loadPartners(),
  ]);
  const others = all.filter((w) => w.id !== exceptId);
  const out: Record<string, Record<Partner, number>> = {};
  for (const m of received.months) {
    const { shares } = shareProfit(m.profit, expenses, m.from, m.to, partners);
    const { from: mFrom, to: mTo } = monthDates(m.month);
    const taken = withdrawnIn(others, mFrom, mTo).taken;
    out[m.month] = Object.fromEntries(
      partners.map((p) => [p.id, Math.round(((shares[p.id]?.final ?? 0) - (taken[p.id] ?? 0)) * 100) / 100]),
    );
  }
  return out;
}
