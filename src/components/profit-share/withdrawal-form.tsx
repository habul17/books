"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { saveWithdrawal } from "@/app/(app)/profit-share/actions";
import { Field, SaveRow, useSaveForm } from "@/components/forms/save-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatMoney } from "@/lib/format";
import { amountFor, partnerName, type Partner, type PartnerDef, type ShareExpense } from "@/lib/profit-share/share";
import { MAX_NOTE, monthName, PAID_BY, PAID_BY_LABELS, type Withdrawal } from "@/lib/profit-share/withdrawals";

/** Marks money a partner took out, as their profit or for an expense set from profit, or changes one. */
export function WithdrawalForm({
  withdrawal,
  partner,
  expenses,
  today,
  left,
  partners,
}: {
  partners: PartnerDef[];
  /** What each partner has left of each recent month's profit, by YYYY-MM. */
  left: Record<string, Record<Partner, number>>;
  withdrawal?: Withdrawal;
  partner?: Partner;
  expenses: ShareExpense[];
  today: string;
}) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(saveWithdrawal);
  const who = withdrawal?.partner ?? partner;
  const amountRef = useRef<HTMLInputElement>(null);
  // What the "left to take" line is about: who, which month's profit, and whether it is for an expense.
  const [pick, setPick] = useState({
    partner: who,
    month: withdrawal ? (withdrawal.forMonth ?? withdrawal.date.slice(0, 7)) : today.slice(0, 7),
    forExpense: withdrawal?.expenseId != null,
  });
  const leftNow = pick.partner && !pick.forExpense ? left[pick.month]?.[pick.partner] : undefined;
  // This month and the 11 before it, newest first, plus a saved month older than that.
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  if (withdrawal?.forMonth && !months.includes(withdrawal.forMonth)) months.push(withdrawal.forMonth);

  // Picking an expense (or the partner, with an expense picked) fills in that partner's part of it.
  const fillAmount = (e: React.FormEvent<HTMLFormElement>) => {
    onChange();
    const field = (e.target as HTMLInputElement).name;
    const form = new FormData(e.currentTarget);
    const forMonth = String(form.get("forMonth") ?? "");
    setPick({
      partner: partners.find((x) => x.id === form.get("partner"))?.id,
      month: forMonth || String(form.get("date") ?? today).slice(0, 7),
      forExpense: Boolean(form.get("expenseId")),
    });
    if (field !== "expenseId" && field !== "partner") return;
    const expense = expenses.find((x) => x.id === form.get("expenseId"));
    const p = partners.find((x) => x.id === form.get("partner"))?.id;
    if (expense && p && amountFor(expense, p) > 0 && amountRef.current) amountRef.current.value = String(amountFor(expense, p));
  };

  return (
    <form onSubmit={onSubmit} onChange={fillAmount} className="flex flex-col gap-5">
      {withdrawal && <input type="hidden" name="id" value={withdrawal.id} />}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Who took it?</legend>
        <div className="grid grid-cols-2 gap-3">
          {partners.map(({ id: p, name }) => (
            <label
              key={p}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-foreground/10 px-4 py-2.5 font-medium has-checked:border-tint has-checked:bg-tint/10"
            >
              <input type="radio" name="partner" value={p} required defaultChecked={who === p || partners.length === 1} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>

      {expenses.length > 0 && (
        <Field
          label="What for?"
          htmlFor="w-for"
          hint="Pick an expense when the money was for it, like the rent. It is already taken off their half, so it does not count again as profit taken."
        >
          <NativeSelect id="w-for" name="expenseId" defaultValue={withdrawal?.expenseId ?? ""} className="w-full">
            <NativeSelectOption value="">Their profit</NativeSelectOption>
            {expenses.map((x) => (
              <NativeSelectOption key={x.id} value={x.id}>
                {`${x.name} (${partners
                  .filter((p) => amountFor(x, p.id) > 0)
                  .map((p) => `${p.name} ${formatMoney(amountFor(x, p.id))}`)
                  .join(", ")})`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Amount (₹)"
          htmlFor="w-amount"
          hint="It also comes off Cash or Bank (Cash for cash, Bank for the rest). Banking shows it as Owner took money out."
        >
          <Input
            ref={amountRef}
            id="w-amount"
            name="amount"
            inputMode="decimal"
            required
            autoComplete="off"
            placeholder="0.00"
            defaultValue={withdrawal ? String(withdrawal.amount) : ""}
            className="text-lg font-medium tabular-nums"
          />
        </Field>
        <Field label="Date taken" htmlFor="w-date">
          <Input id="w-date" name="date" type="date" required max={today} defaultValue={withdrawal?.date ?? today} />
        </Field>
      </div>

      <Field
        label="Profit of"
        htmlFor="w-month"
        hint="Taking last month's profit early this month? Pick last month. It counts there, and Banking still shows the date taken."
      >
        <NativeSelect id="w-month" name="forMonth" defaultValue={withdrawal?.forMonth ?? ""} className="w-full">
          <NativeSelectOption value="">The month it was taken</NativeSelectOption>
          {months.map((m) => (
            <NativeSelectOption key={m} value={m}>
              {monthName(m)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      {leftNow != null && (
        <p className={leftNow > 0 ? "-mt-2 text-sm text-muted-foreground" : "-mt-2 text-sm text-destructive"} aria-live="polite">
          {leftNow > 0
            ? `${formatMoney(leftNow)} of ${partnerName(partners, pick.partner!)}'s ${monthName(pick.month)} profit is left to take.`
            : `Nothing is left of ${partnerName(partners, pick.partner!)}'s ${monthName(pick.month)} profit to take.`}
        </p>
      )}

      <Field label="How it was taken" htmlFor="w-paid">
        <NativeSelect id="w-paid" name="paidBy" defaultValue={withdrawal?.paidBy ?? "cash"} className="w-full">
          {PAID_BY.map((m) => (
            <NativeSelectOption key={m} value={m}>
              {PAID_BY_LABELS[m]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <Field label="Note (optional)" htmlFor="w-note">
        <Input
          id="w-note"
          name="note"
          maxLength={MAX_NOTE}
          autoComplete="off"
          defaultValue={withdrawal?.note}
          placeholder="e.g. For house rent, cheque no. 123456"
        />
      </Field>

      <SaveRow state={state} pending={pending} dirty={dirty} label="Save withdrawal">
        <Link href="/profit-share#withdrawals" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </SaveRow>
    </form>
  );
}
