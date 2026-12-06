"use client";

import Link from "next/link";

import { saveWithdrawal } from "@/app/(app)/profit-share/actions";
import { Field, SaveRow, useSaveForm } from "@/components/forms/save-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PARTNER_NAMES, PARTNERS, type Partner } from "@/lib/profit-share/share";
import { MAX_NOTE, PAID_BY, PAID_BY_LABELS, type Withdrawal } from "@/lib/profit-share/withdrawals";

/** Marks money a partner took out as their profit, or changes one. */
export function WithdrawalForm({ withdrawal, partner, today }: { withdrawal?: Withdrawal; partner?: Partner; today: string }) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(saveWithdrawal);
  const who = withdrawal?.partner ?? partner;

  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-5">
      {withdrawal && <input type="hidden" name="id" value={withdrawal.id} />}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Who took it?</legend>
        <div className="grid grid-cols-2 gap-3">
          {PARTNERS.map((p) => (
            <label
              key={p}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-foreground/10 px-4 py-2.5 font-medium has-checked:border-tint has-checked:bg-tint/10"
            >
              <input type="radio" name="partner" value={p} required defaultChecked={who === p} />
              {PARTNER_NAMES[p]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Amount (₹)"
          htmlFor="w-amount"
          hint="It also comes off Cash or Bank (Cash for cash, Bank for the rest). Banking shows it as Owner took money out."
        >
          <Input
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
