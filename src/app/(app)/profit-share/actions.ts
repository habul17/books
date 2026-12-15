"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";

import { getDb, withTransaction, type Tx } from "@/db";
import { moneyEntries, settings } from "@/db/schema";
import {
  amountFor,
  MAX_SHARE_EXPENSES,
  parsePartners,
  partnerName,
  parseShareExpense,
  readShareExpenses,
  type PartnerDef,
} from "@/lib/profit-share/share";
import { MAX_WITHDRAWALS, monthName, overdrawn, parseWithdrawal, profitMonth, readWithdrawals, type Withdrawal, type WithdrawalInput } from "@/lib/profit-share/withdrawals";
import { isOwner, requireUser } from "@/server/auth";
import { todayInIndia } from "@/server/invoice-writes";
import {
  loadPartners,
  loadShareExpenses,
  loadWithdrawals,
  PARTNERS_KEY,
  partnerFinal,
  SHARE_EXPENSES_KEY,
  WITHDRAWALS_KEY,
} from "@/server/profit-share";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

const OWNER_ONLY = "Only the owner can set these expenses.";
const ID = /^[0-9a-f-]{36}$/i;

/** The saved list, or an empty one if the setting holds anything else. */
const savedList = sql`case when jsonb_typeof(${settings.value}) = 'array' then ${settings.value} else '[]'::jsonb end`;

/** Adds an expense, or changes one when the form carries its id; then shows the Profit Share screen. */
export async function saveShareExpense(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: OWNER_ONLY };
  const parsed = parseShareExpense(formData, await loadPartners());
  if (parsed.error !== undefined) return { error: parsed.error };
  const rawId = formData.get("id");
  const id = typeof rawId === "string" && rawId !== "" ? rawId : null;
  if (id != null && !ID.test(id)) return { error: "Expense not found. Please go back and try again." };

  try {
    if (id != null) {
      const item = JSON.stringify({ id, ...parsed.value });
      // One statement that swaps only this expense, so a change made at the same time elsewhere is kept.
      const changed = await (await getDb())
        .update(settings)
        .set({
          value: sql`(select coalesce(jsonb_agg(case when e->>'id' = ${id} then ${item}::jsonb else e end order by i), '[]'::jsonb)
            from jsonb_array_elements(${savedList}) with ordinality as t(e, i))`,
          updatedAt: new Date(),
        })
        .where(and(eq(settings.key, SHARE_EXPENSES_KEY), sql`${savedList} @> ${JSON.stringify([{ id }])}::jsonb`))
        .returning({ key: settings.key });
      if (changed.length === 0) return { error: "This expense was deleted. Go back and add it again." };
    } else {
      const newId = randomUUID();
      const item = JSON.stringify([{ id: newId, ...parsed.value }]);
      const [row] = await (await getDb())
        .insert(settings)
        .values({ key: SHARE_EXPENSES_KEY, value: sql`${item}::jsonb` })
        .onConflictDoUpdate({
          target: settings.key,
          set: {
            value: sql`case when jsonb_typeof(${settings.value}) <> 'array' then ${item}::jsonb
              when jsonb_array_length(${settings.value}) < ${MAX_SHARE_EXPENSES} then ${settings.value} || ${item}::jsonb
              else ${settings.value} end`,
            updatedAt: new Date(),
          },
        })
        .returning({ value: settings.value });
      if (!readShareExpenses(row?.value).some((e) => e.id === newId)) {
        return { error: `You can keep up to ${MAX_SHARE_EXPENSES} expenses. Delete an old one first.` };
      }
    }
  } catch (err) {
    console.error("[profit-share] save failed:", err instanceof Error ? err.message : err);
    return { error: "Could not save. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/profit-share");
}

/** Deletes an expense: it stops coming off the profit, for past months too. Then shows the Profit Share screen. */
export async function deleteShareExpense(id: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: OWNER_ONLY };
  if (typeof id !== "string" || !ID.test(id)) return { error: "Expense not found." };
  try {
    await (await getDb())
      .update(settings)
      .set({
        value: sql`(select coalesce(jsonb_agg(e order by i), '[]'::jsonb)
          from jsonb_array_elements(${savedList}) with ordinality as t(e, i) where e->>'id' is distinct from ${id})`,
        updatedAt: new Date(),
      })
      .where(eq(settings.key, SHARE_EXPENSES_KEY));
  } catch (err) {
    console.error("[profit-share] delete failed:", err instanceof Error ? err.message : err);
    return { error: "Could not delete. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/profit-share");
}

const WITHDRAWALS_HREF = "/profit-share#withdrawals";

/** The Profit Share screen opened on the month of `date`, so a withdrawal marked for an earlier month shows where it belongs. */
function withdrawalsHref(date: string): string {
  if (date.slice(0, 7) === todayInIndia().slice(0, 7)) return WITHDRAWALS_HREF;
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return `/profit-share?from=${date.slice(0, 7)}-01&to=${last}#withdrawals`;
}

/** The Banking entry that takes a withdrawal off Cash or Bank. `expense`: the expense it was for, if any. */
const bankingEntry = (w: WithdrawalInput, partners: PartnerDef[], expense?: string) => {
  const of = w.forMonth ? ` (${monthName(w.forMonth)} profit)` : "";
  const what = (expense ? `Profit share withdrawal for ${expense}` : "Profit share withdrawal") + of;
  return {
    date: w.date,
    kind: "owner_out" as const,
    amount: w.amount,
    mode: w.paidBy,
    party: partnerName(partners, w.partner),
    notes: w.note ? `${what}: ${w.note}` : what,
  };
};

/** The saved withdrawals, with the settings row held until the transaction ends. */
async function lockedWithdrawals(tx: Tx): Promise<Withdrawal[]> {
  const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, WITHDRAWALS_KEY)).for("update");
  return readWithdrawals(row?.value);
}

async function writeWithdrawals(tx: Tx, list: Withdrawal[]) {
  const value = sql`${JSON.stringify(list)}::jsonb`;
  await tx.insert(settings).values({ key: WITHDRAWALS_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

async function insertEntry(tx: Tx, entry: ReturnType<typeof bankingEntry>, userId: number): Promise<number> {
  const [row] = await tx.insert(moneyEntries).values({ ...entry, createdBy: userId }).returning({ id: moneyEntries.id });
  return row.id;
}

/**
 * Marks money a partner took out, or changes one when the form carries its id; then shows the Profit Share screen.
 * Each withdrawal also has an "Owner took money out" entry in Banking, so it comes off Cash or Bank.
 */
export async function saveWithdrawal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can mark withdrawals." };
  const partners = await loadPartners();
  const parsed = parseWithdrawal(formData, partners);
  if (parsed.error !== undefined) return { error: parsed.error };
  const rawId = formData.get("id");
  const id = typeof rawId === "string" && rawId !== "" ? rawId : null;
  if (id != null && !ID.test(id)) return { error: "Withdrawal not found. Please go back and try again." };

  const expense =
    parsed.value.expenseId == null ? undefined : (await loadShareExpenses()).find((e) => e.id === parsed.value.expenseId);
  if (parsed.value.expenseId != null && !expense) return { error: "That expense was deleted. Choose another one." };

  const final = await partnerFinal(parsed.value.partner, profitMonth(parsed.value));
  try {
    const error = await withTransaction(async (tx) => {
      const list = await lockedWithdrawals(tx);
      const tooMuch = overdrawn(parsed.value, final, list.filter((w) => w.id !== id), partners);
      if (tooMuch) return tooMuch;
      const entry = bankingEntry(parsed.value, partners, expense?.name);
      if (id != null) {
        const old = list.find((w) => w.id === id);
        if (!old) return "This withdrawal was deleted. Go back and mark it again.";
        // Changes its Banking entry; one that is missing or was cancelled in Banking is made again.
        const updated =
          old.entryId == null
            ? []
            : await tx
                .update(moneyEntries)
                .set({ ...entry, updatedAt: new Date() })
                .where(and(eq(moneyEntries.id, old.entryId), eq(moneyEntries.status, "final")))
                .returning({ id: moneyEntries.id });
        const entryId = updated[0]?.id ?? (await insertEntry(tx, entry, user.id));
        await writeWithdrawals(tx, list.map((w) => (w.id === id ? { ...w, ...parsed.value, entryId } : w)));
      } else {
        if (list.length >= MAX_WITHDRAWALS) return `You can keep up to ${MAX_WITHDRAWALS} withdrawals. Delete an old one first.`;
        const entryId = await insertEntry(tx, entry, user.id);
        await writeWithdrawals(tx, [...list, { id: randomUUID(), ...parsed.value, entryId, createdAt: new Date().toISOString() }]);
      }
      return null;
    });
    if (error) return { error };
  } catch (err) {
    console.error("[profit-share] withdrawal save failed:", err instanceof Error ? err.message : err);
    return { error: "Could not save. Please try again." };
  }
  revalidatePath("/", "layout");
  // Back to the month the profit counts in, where the withdrawal is listed.
  redirect(withdrawalsHref(`${profitMonth(parsed.value)}-01`));
}

/** Deletes a withdrawal marked by mistake, and its Banking entry. Then shows the Profit Share screen. */
export async function deleteWithdrawal(id: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can delete withdrawals." };
  if (typeof id !== "string" || !ID.test(id)) return { error: "Withdrawal not found." };
  try {
    await withTransaction(async (tx) => {
      const list = await lockedWithdrawals(tx);
      const gone = list.find((w) => w.id === id);
      if (!gone) return;
      if (gone.entryId != null) await tx.delete(moneyEntries).where(eq(moneyEntries.id, gone.entryId));
      await writeWithdrawals(tx, list.filter((w) => w.id !== id));
    });
  } catch (err) {
    console.error("[profit-share] withdrawal delete failed:", err instanceof Error ? err.message : err);
    return { error: "Could not delete. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect(WITHDRAWALS_HREF);
}

/**
 * Saves who the partners are and their %. Then shows the Profit Share screen.
 * A partner with withdrawals or expenses stays, so their history keeps its name.
 */
export async function savePartners(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!isOwner(user)) return { error: "Only the owner can set the partners." };
  const text = (key: string) => formData.getAll(key).map((v) => (typeof v === "string" ? v : ""));
  const ids = text("partner_id");
  const names = text("partner_name");
  const pcts = text("partner_pct");
  if (names.length > 20) return { error: "Too many rows. Please reload the page." };
  const parsed = parsePartners(
    names.map((name, i) => ({ id: ids[i] ?? "", name, pct: pcts[i] ?? "" })),
    () => `p-${randomUUID().slice(0, 8)}`,
  );
  if (parsed.error !== undefined) return { error: parsed.error };

  const [current, expenses, withdrawals] = await Promise.all([loadPartners(), loadShareExpenses(), loadWithdrawals()]);
  const kept = new Set(parsed.value.map((p) => p.id));
  for (const p of current) {
    if (kept.has(p.id)) continue;
    const used = withdrawals.some((w) => w.partner === p.id) || expenses.some((e) => amountFor(e, p.id) > 0);
    if (used) return { error: `${p.name} has withdrawals or expenses, so they stay. Change their name or % instead.` };
  }

  try {
    const value = sql`${JSON.stringify(parsed.value)}::jsonb`;
    await (await getDb())
      .insert(settings)
      .values({ key: PARTNERS_KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  } catch (err) {
    console.error("[profit-share] partners save failed:", err instanceof Error ? err.message : err);
    return { error: "Could not save. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/profit-share");
}
