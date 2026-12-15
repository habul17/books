// Profit from money received is shared between the partners, each by their %.
// The owner sets who the partners are and their %, and can set expenses that come
// off a partner's share: every month (from a start date, until an end date or for
// good) or once (on one date).

import { z } from "zod";

import { formatDate } from "@/lib/format";
import { PAYMENT_MAX } from "@/lib/payments/validation";

/** A partner's id: kept when the name changes, so their history stays theirs. */
export type Partner = string;

export interface PartnerDef {
  id: Partner;
  name: string;
  /** Their part of the profit, in %. All partners add up to 100. */
  pct: number;
}

/** The partners until the owner sets them: the main business's two, half each. */
export const DEFAULT_PARTNERS: PartnerDef[] = [
  { id: "ashi", name: "Ashi", pct: 50 },
  { id: "dad", name: "Dad", pct: 50 },
];
/** Any other business (like tea) starts with Dad alone. */
export const OTHER_BUSINESS_PARTNERS: PartnerDef[] = [{ id: "dad", name: "Dad", pct: 100 }];
export const MAX_PARTNERS = 6;
export const PARTNER_ID = /^[a-z0-9-]{1,40}$/;

/** A partner's name; someone removed from the list keeps a plain label. */
export const partnerName = (partners: PartnerDef[], id: Partner) =>
  partners.find((p) => p.id === id)?.name ?? "Removed partner";

/** "Ashi and Dad", "A, B and C". */
export const partnerList = (partners: PartnerDef[], joiner = "and") => {
  const names = partners.map((p) => p.name);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${joiner} ${names.at(-1)}`;
};

export const REPEATS = ["monthly", "once"] as const;
export type Repeat = (typeof REPEATS)[number];
export const REPEAT_LABELS: Record<Repeat, string> = { monthly: "Every month", once: "Once" };

/** More than any shop needs; it only keeps the saved list small. */
export const MAX_SHARE_EXPENSES = 50;
export const MAX_NAME = 60;

export interface ShareExpenseInput {
  /** What it is for, e.g. "Shop rent". */
  name: string;
  /** Taken from each partner's share every time the expense comes off, by partner id. */
  amounts: Record<Partner, number>;
  repeat: Repeat;
  /** The first (or only) day it comes off. */
  start: string;
  /** Every month only: the last day it can come off. Null keeps it going. */
  end: string | null;
}

export interface ShareExpense extends ShareExpenseInput {
  id: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const monthIndex = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return y * 12 + (m - 1);
};
const firstOfMonth = (i: number) => `${Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`;

/**
 * The days an expense comes off between `from` and `to` (inclusive ISO dates).
 * Once: on its date. Every month: on the start date, then on the 1st of each
 * later month, up to the end date.
 */
export function expenseDates(e: Pick<ShareExpense, "repeat" | "start" | "end">, from: string, to: string): string[] {
  if (e.repeat === "monthly" && e.end != null && e.end < e.start) return [];
  const out: string[] = [];
  if (e.start >= from && e.start <= to) out.push(e.start);
  if (e.repeat === "once") return out;
  const last = Math.min(monthIndex(to), e.end == null ? Infinity : monthIndex(e.end));
  for (let i = Math.max(monthIndex(e.start) + 1, monthIndex(from)); i <= last; i++) {
    const day = firstOfMonth(i);
    if (day >= from && day <= to && (e.end == null || day <= e.end)) out.push(day);
  }
  return out;
}

/** What an expense takes from one partner (0 when none). */
export const amountFor = (e: Pick<ShareExpense, "amounts">, id: Partner) => e.amounts[id] ?? 0;

export interface PartnerShare {
  /** Their % of the profit. */
  pct: number;
  /** Their part of the profit. */
  share: number;
  /** The partner's expenses that came off in the period. */
  expenses: number;
  /** What is left for the partner: the half less the expenses. */
  final: number;
}

export interface ProfitShare {
  /** Each partner's part, by partner id. */
  shares: Record<Partner, PartnerShare>;
  /** How many times each expense came off in the period, by expense id. Expenses that did not are left out. */
  counted: Record<string, number>;
}

/**
 * Splits the profit by each partner's %, then takes off their expenses that fall in the period.
 * The last partner gets what rounding leaves, so the parts always add up to the profit.
 */
export function shareProfit(
  profit: number,
  expenses: ShareExpense[],
  from: string,
  to: string,
  partners: PartnerDef[],
): ProfitShare {
  const counted: Record<string, number> = {};
  const spent: Record<Partner, number> = {};
  for (const e of expenses) {
    const times = expenseDates(e, from, to).length;
    if (times === 0) continue;
    counted[e.id] = times;
    for (const p of partners) spent[p.id] = (spent[p.id] ?? 0) + amountFor(e, p.id) * times;
  }
  const shares: Record<Partner, PartnerShare> = {};
  let given = 0;
  partners.forEach((p, i) => {
    const share = i === partners.length - 1 ? round2(profit - given) : round2((profit * p.pct) / 100);
    given = round2(given + share);
    const expenses = round2(spent[p.id] ?? 0);
    shares[p.id] = { pct: p.pct, share, expenses, final: round2(share - expenses) };
  });
  return { shares, counted };
}

/** "Every month from 01-11-2026 to 31-01-2027", "Once, on 05-11-2026": for lists. */
export function scheduleLabel(e: Pick<ShareExpense, "repeat" | "start" | "end">): string {
  if (e.repeat === "once") return `Once, on ${formatDate(e.start)}`;
  return `Every month from ${formatDate(e.start)}${e.end ? ` to ${formatDate(e.end)}` : ""}`;
}

/** Exactly which days the expense comes off, in a sentence: for the form. */
export function scheduleSentence(e: Pick<ShareExpense, "repeat" | "start" | "end">): string {
  if (e.repeat === "once") return `Comes off once, on ${formatDate(e.start)}.`;
  const until = e.end ? ` until ${formatDate(e.end)}` : "";
  if (e.start.endsWith("-01")) return `Comes off on the 1st of every month, from ${formatDate(e.start)}${until}.`;
  return `Comes off on ${formatDate(e.start)}, then on the 1st of every month${until}.`;
}

/** True when a monthly expense has passed its end date, or a one-time one its date. */
export function hasEnded(e: Pick<ShareExpense, "repeat" | "start" | "end">, today: string): boolean {
  return e.repeat === "once" ? e.start < today : e.end != null && e.end < today;
}

const amount = (who: string) =>
  z.preprocess(
    (v) => {
      if (v == null) return 0;
      if (typeof v !== "string") return v;
      const clean = v.replace(/[,\s₹]/g, "");
      return clean === "" ? 0 : Number(clean);
    },
    z
      .number({ error: `Enter the amount for ${who}` })
      .min(0, `The amount for ${who} cannot be less than 0`)
      .max(PAYMENT_MAX, `The amount for ${who} is too large; please check it`)
      .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, `The amount for ${who} can have at most 2 decimals`),
  );

const isoDate = (error: string) => z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.iso.date(error));

const inputSchema = z
  .object({
    name: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : ""),
      z
        .string()
        .min(1, "Write what the expense is for")
        .max(MAX_NAME, `What it is for can be at most ${MAX_NAME} characters`),
    ),
    repeat: z.enum(REPEATS, { error: "Choose how often it comes off" }),
    start: isoDate("Enter a valid start date"),
    end: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null),
      z.iso.date("Enter a valid end date").nullable(),
    ),
  })
  // A one-time expense has a single date.
  .transform((v) => (v.repeat === "once" ? { ...v, end: null } : v))
  .refine((v) => v.end == null || v.end >= v.start, "The end date must be on or after the start date");

export type Parsed<T> = { value: T; error?: never } | { error: string; value?: never };

/** The form field holding the amount taken from one partner. */
export const amountField = (id: Partner) => `amount_${id}`;

/** Reads the expense form: one amount box per partner. */
export function parseShareExpense(
  form: FormData | Record<string, unknown>,
  partners: PartnerDef[],
): Parsed<ShareExpenseInput> {
  const raw = form instanceof FormData ? Object.fromEntries(form) : form;
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the details." };
  const amounts: Record<Partner, number> = {};
  for (const p of partners) {
    const a = amount(p.name).safeParse(raw[amountField(p.id)]);
    if (!a.success) return { error: a.error.issues[0]?.message ?? "Please check the amounts." };
    if (a.data > 0) amounts[p.id] = round2(a.data);
  }
  if (Object.keys(amounts).length === 0) return { error: `Enter an amount for ${partnerList(partners, "or")}` };
  const v = parsed.data;
  return { value: { name: v.name, amounts, repeat: v.repeat, start: v.start, end: v.end } };
}

const storedAmount = z.number().min(0).max(PAYMENT_MAX);
const storedSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(MAX_NAME),
  amounts: z.record(z.string().regex(PARTNER_ID), storedAmount).optional(),
  // Expenses saved before partners could be set kept one amount each for Ashi and Dad.
  ashi: storedAmount.optional(),
  dad: storedAmount.optional(),
  repeat: z.enum(REPEATS),
  start: z.iso.date(),
  end: z.iso.date().nullable(),
});

/** The saved expenses, newest start date first. Anything malformed is skipped. */
export function readShareExpenses(value: unknown): ShareExpense[] {
  if (!Array.isArray(value)) return [];
  const out: ShareExpense[] = [];
  for (const item of value) {
    const parsed = storedSchema.safeParse(item);
    if (!parsed.success) continue;
    const { ashi, dad, amounts, ...rest } = parsed.data;
    const legacy: Record<Partner, number> = {};
    if (ashi) legacy.ashi = ashi;
    if (dad) legacy.dad = dad;
    out.push({ ...rest, amounts: amounts ?? legacy });
  }
  return out.sort((a, b) => b.start.localeCompare(a.start) || a.name.localeCompare(b.name));
}

const storedPartners = z
  .array(
    z.object({
      id: z.string().regex(PARTNER_ID),
      name: z.string().min(1).max(MAX_NAME),
      pct: z.number().positive().max(100),
    }),
  )
  .min(1)
  .max(MAX_PARTNERS);

/** The saved partners; `fallback` when none are saved or the list is broken. */
export function readPartners(value: unknown, fallback: PartnerDef[] = DEFAULT_PARTNERS): PartnerDef[] {
  const parsed = storedPartners.safeParse(value);
  if (!parsed.success) return fallback;
  const total = parsed.data.reduce((sum, p) => sum + p.pct, 0);
  return Math.abs(total - 100) < 0.005 ? parsed.data : fallback;
}

/** One row of the partners form: `id` is empty for someone new. */
export interface PartnerRowInput {
  id: string;
  name: string;
  pct: string;
}

/**
 * Checks the partners form. New partners get `newId()`. Names must differ,
 * every % must be more than 0 with at most 2 decimals, and together they make 100.
 */
export function parsePartners(rows: PartnerRowInput[], newId: () => string): Parsed<PartnerDef[]> {
  const filled = rows.filter((r) => r.name.trim() !== "" || r.pct.trim() !== "");
  if (filled.length === 0) return { error: "Add at least one partner." };
  if (filled.length > MAX_PARTNERS) return { error: `You can have up to ${MAX_PARTNERS} partners.` };
  const out: PartnerDef[] = [];
  for (const r of filled) {
    const name = r.name.trim().replace(/\s+/g, " ");
    if (!name) return { error: "Write a name for every partner." };
    if (name.length > MAX_NAME) return { error: `A name can be at most ${MAX_NAME} characters.` };
    if (out.some((p) => p.name.toLowerCase() === name.toLowerCase())) return { error: `${name} is written twice.` };
    const pct = Number(r.pct.replace(/[%\s]/g, ""));
    if (!Number.isFinite(pct) || pct <= 0) return { error: `Enter ${name}'s % (more than 0).` };
    if (Math.abs(Math.round(pct * 100) - pct * 100) > 1e-6) return { error: `${name}'s % can have at most 2 decimals.` };
    const id = r.id && PARTNER_ID.test(r.id) && !out.some((p) => p.id === r.id) ? r.id : newId();
    out.push({ id, name, pct: round2(pct) });
  }
  const total = round2(out.reduce((sum, p) => sum + p.pct, 0));
  if (total !== 100) return { error: `The % must add up to 100. Now they add up to ${total}.` };
  return { value: out };
}
