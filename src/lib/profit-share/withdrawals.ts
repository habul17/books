// Money a partner took out of the business as their profit. Marked by hand by the owner;
// each one also has an "Owner took money out" entry in Banking, so it comes off Cash or Bank.

import { z } from "zod";

import { formatMoney } from "@/lib/format";
import { PAYMENT_MAX } from "@/lib/payments/validation";

import { PARTNER_ID, partnerName, type Parsed, type Partner, type PartnerDef } from "./share";

export const PAID_BY = ["cash", "bank", "upi", "cheque"] as const;
export type PaidBy = (typeof PAID_BY)[number];
export const PAID_BY_LABELS: Record<PaidBy, string> = { cash: "Cash", bank: "Bank transfer", upi: "UPI", cheque: "Cheque" };

/** Years of monthly withdrawals by both partners; it only keeps the saved list bounded. */
export const MAX_WITHDRAWALS = 2000;
export const MAX_NOTE = 200;

export interface WithdrawalInput {
  partner: Partner;
  /** The day the money was taken. */
  date: string;
  amount: number;
  paidBy: PaidBy;
  /** What it was for, a cheque number, anything worth keeping. */
  note: string;
  /** Set when the money was the partner's part of an expense from profit (already off their half), not their profit. */
  expenseId?: string;
  /** YYYY-MM whose profit this was, when taken in a later month (November's profit taken on 2 December). */
  forMonth?: string;
}

/** The month whose profit a withdrawal counts against: the one chosen, else the month it was taken. */
export const profitMonth = (w: Pick<WithdrawalInput, "date" | "forMonth">) => w.forMonth ?? w.date.slice(0, 7);

/** "November 2026" for "2026-11". */
export const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface Withdrawal extends WithdrawalInput {
  id: string;
  /** When it was first marked, so the list shows the order it was entered in on the same day. */
  createdAt: string;
  /** Its Banking entry; missing on withdrawals marked before they moved Cash or Bank. */
  entryId?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const inputSchema = z.object({
  partner: z.string({ error: "Choose who took it" }).regex(PARTNER_ID, "Choose who took it"),
  date: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.iso.date("Enter a valid date")),
  amount: z.preprocess(
    (v) => (typeof v === "string" ? (v.replace(/[,\s₹]/g, "") === "" ? undefined : Number(v.replace(/[,\s₹]/g, ""))) : v),
    z
      .number({ error: "Enter the amount taken" })
      .positive("The amount must be more than 0")
      .max(PAYMENT_MAX, "The amount is too large; please check it")
      .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, "The amount can have at most 2 decimals"),
  ),
  paidBy: z.enum(PAID_BY, { error: "Choose how it was taken" }),
  note: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : ""),
    z.string().max(MAX_NOTE, `The note can be at most ${MAX_NOTE} characters`),
  ),
  expenseId: z.preprocess((v) => (typeof v === "string" && v !== "" ? v : undefined), z.string().max(64).optional()),
  forMonth: z.preprocess((v) => (typeof v === "string" && v !== "" ? v : undefined), z.string().regex(MONTH, "Choose a month").optional()),
});

/** Reads the withdrawal form; the partner must be one of `partners`. */
export function parseWithdrawal(form: FormData | Record<string, unknown>, partners: PartnerDef[]): Parsed<WithdrawalInput> {
  const raw = form instanceof FormData ? Object.fromEntries(form) : form;
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the details." };
  const v = parsed.data;
  if (!partners.some((p) => p.id === v.partner)) return { error: "Choose who took it" };
  if (v.forMonth != null && v.forMonth > v.date.slice(0, 7)) return { error: "The profit month cannot be after the date taken" };
  // The month it was taken needs no mark.
  const forMonth = v.forMonth === v.date.slice(0, 7) ? undefined : v.forMonth;
  return {
    value: { partner: v.partner, date: v.date, amount: round2(v.amount), paidBy: v.paidBy, note: v.note, expenseId: v.expenseId, forMonth },
  };
}

const storedSchema = z.object({
  id: z.string().min(1).max(64),
  partner: z.string().regex(PARTNER_ID),
  date: z.iso.date(),
  amount: z.number().positive().max(PAYMENT_MAX),
  paidBy: z.enum(PAID_BY),
  note: z.string().max(MAX_NOTE),
  createdAt: z.string().max(40),
  entryId: z.number().int().positive().optional(),
  expenseId: z.string().max(64).optional(),
  forMonth: z.string().regex(MONTH).optional(),
});

/** The saved withdrawals, newest first. Anything malformed is skipped. */
export function readWithdrawals(value: unknown): Withdrawal[] {
  if (!Array.isArray(value)) return [];
  const out: Withdrawal[] = [];
  for (const item of value) {
    const parsed = storedSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * The withdrawals whose profit month falls between two dates (inclusive), and how much each partner took in them as profit.
 * Money taken for an expense is counted per expense instead (`forExpense`), because the expense
 * already came off the partner's half.
 */
export function withdrawnIn(all: Withdrawal[], from: string, to: string) {
  const list = all.filter((w) => w.forMonth == null ? w.date >= from && w.date <= to : w.forMonth >= from.slice(0, 7) && w.forMonth <= to.slice(0, 7));
  const taken: Record<Partner, number> = {};
  const forExpense: Record<string, Record<Partner, number>> = {};
  for (const w of list) {
    if (w.expenseId == null) taken[w.partner] = round2((taken[w.partner] ?? 0) + w.amount);
    else {
      const e = (forExpense[w.expenseId] ??= {});
      e[w.partner] = round2((e[w.partner] ?? 0) + w.amount);
    }
  }
  return { list, taken, forExpense };
}

/** First and last day of a YYYY-MM month. */
export function monthDates(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

/**
 * Stops a partner taking more of a month's profit than is left of it. `final` is their share of that
 * month less their expenses; `others` are the saved withdrawals other than the one being saved.
 * Money taken for an expense is not limited here: the expense already came off their share.
 */
export function overdrawn(w: WithdrawalInput, final: number, others: Withdrawal[], partners: PartnerDef[]): string | null {
  if (w.expenseId != null) return null;
  const month = profitMonth(w);
  const { from, to } = monthDates(month);
  const left = round2(final - (withdrawnIn(others, from, to).taken[w.partner] ?? 0));
  if (w.amount <= left + 0.005) return null;
  const whose = `${partnerName(partners, w.partner)}'s ${monthName(month)} profit`;
  return left > 0 ? `Only ${formatMoney(left)} of ${whose} is left to take.` : `Nothing is left of ${whose} to take.`;
}
