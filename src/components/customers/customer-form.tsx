"use client";

import Link from "next/link";
import { useState } from "react";

import { saveCustomer, scanContactAction } from "@/app/(app)/customers/actions";
import { GstinHint } from "@/components/forms/gstin-hint";
import { Field, SaveRow, useSaveForm } from "@/components/forms/save-form";
import { ScanBox, ScanWarnings } from "@/components/forms/scan-box";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { CUSTOMER_NAME_MAX } from "@/lib/customers/validation";
import { customerWords } from "@/lib/customer-words";
import type { ContactDraft } from "@/lib/contacts/scan";
import { checkGstin, GST_STATE_OPTIONS } from "@/lib/gst";
import type { CustomerDetail, CustomerOptions } from "@/server/customers";
import { InfoTip } from "@/components/ui/info-tip";

type CustomerFormProps = { customer: CustomerDetail | null; options: CustomerOptions; cancelHref: string };

/** A new customer can be filled from a photo; an existing one is edited as it is. */
export function CustomerForm({ scanReady = false, ...props }: CustomerFormProps & { scanReady?: boolean }) {
  const [scanned, setScanned] = useState<{ n: number; draft: ContactDraft } | null>(null);
  if (props.customer != null) return <CustomerFields {...props} />;
  return (
    <div className="flex flex-col gap-6">
      <ScanBox
        ready={scanReady}
        noun="card"
        say="the customer's name, mobile number and town"
        help="Take a photo of their visiting card, GST certificate or letterhead. The form below is filled in for you to check."
        action={scanContactAction}
        onScan={(draft: ContactDraft) => setScanned((prev) => ({ n: (prev?.n ?? 0) + 1, draft }))}
      />
      {scanned && <ScanWarnings warnings={scanned.draft.warnings} />}
      {/* A new key starts the form again with the scanned values. */}
      <CustomerFields key={scanned?.n ?? 0} {...props} prefill={scanned?.draft ?? null} />
    </div>
  );
}

function CustomerFields({ customer, options, cancelHref, prefill = null }: CustomerFormProps & { prefill?: ContactDraft | null }) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(saveCustomer.bind(null, customer?.id ?? null));
  const seed = customer ?? prefill;
  const [gstin, setGstin] = useState(seed?.gstin ?? "");
  const gstinState = gstin.trim() ? checkGstin(gstin) : null;
  const activeFields = options.fields.filter((f) => f.active);
  const c = customer;
  const tea = options.kind === "tea";
  const words = customerWords(options.kind);

  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-6" noValidate>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-medium text-muted-foreground">Contact</legend>
        <Field label={tea ? "Shop name *" : "Customer / shop name *"} htmlFor="c-name" className="sm:col-span-2">
          <Input id="c-name" name="name" defaultValue={seed?.name ?? ""} required maxLength={CUSTOMER_NAME_MAX} autoFocus={!c} />
        </Field>
        <Field label={tea ? "Owner name" : "Contact person"} htmlFor="c-contact">
          <Input id="c-contact" name="contactPerson" defaultValue={seed?.contactPerson ?? ""} maxLength={200} />
        </Field>
        <Field label={tea ? "Phone" : "Mobile"} htmlFor="c-mobile">
          <Input id="c-mobile" name="mobile" type="tel" inputMode="tel" defaultValue={seed?.mobile ?? ""} maxLength={40} />
        </Field>
        <Field label="Email" htmlFor="c-email" className="sm:col-span-2">
          <Input id="c-email" name="email" type="email" defaultValue={seed?.email ?? ""} maxLength={200} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-medium text-muted-foreground">Address and GST</legend>
        <Field label="Address" htmlFor="c-address" className="sm:col-span-2">
          <Textarea id="c-address" name="address" rows={2} defaultValue={seed?.address ?? ""} maxLength={1000} />
        </Field>
        <Field label="Area" htmlFor="c-area" hint={`The locality, e.g. Sundarapuram. Search by area to list every ${words.lower} there.`}>
          <Input id="c-area" name="area" list="c-area-list" defaultValue={c?.area ?? ""} maxLength={80} autoComplete="off" />
          {/* Names already used, so the same area is spelt the same way each time. */}
          <datalist id="c-area-list">
            {options.areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <Field label="City" htmlFor="c-city">
          <Input id="c-city" name="city" defaultValue={seed?.city ?? ""} maxLength={100} />
        </Field>
        <Field label="PIN code" htmlFor="c-pin">
          <Input id="c-pin" name="pincode" inputMode="numeric" defaultValue={seed?.pincode ?? ""} maxLength={7} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Field label="GSTIN" htmlFor="c-gstin" hint="The 15-letter tax number of the customer. Leave it empty if they have none.">
            <Input
              id="c-gstin"
              name="gstin"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              className="font-mono uppercase"
            />
          </Field>
          <GstinHint value={gstin} />
        </div>
        <Field label="State" htmlFor="c-state" hint="Their state decides the tax on a bill: same state = CGST + SGST, other state = IGST."
          note={gstinState?.ok ? "Taken from the GSTIN" : undefined}>
          <NativeSelect
            id="c-state"
            name="stateCode"
            className="w-full"
            {...(gstinState?.ok
              ? { value: gstinState.stateCode, disabled: true }
              : { defaultValue: seed?.stateCode ?? "" })}
          >
            <NativeSelectOption value="">—</NativeSelectOption>
            {GST_STATE_OPTIONS.map((s) => (
              <NativeSelectOption key={s.code} value={s.code}>
                {s.name} ({s.code})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {options.gstMode !== "non_gst" && (
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="nonGst" defaultChecked={c?.nonGst ?? false} className="mt-0.5 size-5 accent-primary md:size-4" />
            <span>
              Non-GST supply by default
              <span className="block text-xs text-muted-foreground">New bills start without GST. You can still change it on each bill.</span>
            </span>
          </label>
        )}
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-medium text-muted-foreground">Pricing and credit</legend>
        <Field label="Group" htmlFor="c-group">
          <NativeSelect id="c-group" name="groupId" defaultValue={c?.groupId ?? ""} className="w-full">
            <NativeSelectOption value="">— No group —</NativeSelectOption>
            {options.groups.map((g) => (
              <NativeSelectOption key={g.id} value={g.id}>
                {g.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Price list" htmlFor="c-list" hint="Leave it on the group's list, unless this customer gets special prices.">
          <NativeSelect id="c-list" name="priceListId" defaultValue={c?.priceListId ?? ""} className="w-full">
            <NativeSelectOption value="">Use the group&apos;s price list</NativeSelectOption>
            {options.priceLists.map((l) => (
              <NativeSelectOption key={l.id} value={l.id}>
                {l.name}
                {l.enabled ? "" : " (off)"}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Opening balance (₹)" htmlFor="c-opening">
          <div className="flex gap-2">
            <Input
              id="c-opening"
              name="openingBalance"
              inputMode="decimal"
              defaultValue={c && c.openingBalance !== 0 ? Math.abs(c.openingBalance) : ""}
              placeholder="0"
              className="w-32"
            />
            <NativeSelect
              name="balanceSide"
              aria-label="Who owes whom"
              defaultValue={c && c.openingBalance < 0 ? "we-owe" : "owes-us"}
              className="flex-1"
            >
              <NativeSelectOption value="owes-us">{words.one} owes us</NativeSelectOption>
              <NativeSelectOption value="we-owe">We owe {words.lower}</NativeSelectOption>
            </NativeSelect>
          </div>
        </Field>
        <Field label="Credit limit (₹)" htmlFor="c-limit">
          <Input
            id="c-limit"
            name="creditLimit"
            inputMode="decimal"
            defaultValue={c?.creditLimit ?? ""}
            placeholder="No limit"
          />
        </Field>
        <Field label="Payment terms (days)" htmlFor="c-terms" hint="How many days they get to pay. 0 means they pay on the spot.">
          <Input
            id="c-terms"
            name="paymentTermsDays"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            defaultValue={c?.paymentTermsDays ?? ""}
            placeholder="e.g. 30"
          />
        </Field>
        <Field label="Next due date" htmlFor="c-due" hint={`When the ${words.lower} should pay next. After this date, with money still owed, they show as late.`}>
          <Input id="c-due" name="nextDueDate" type="date" defaultValue={c?.nextDueDate ?? ""} />
        </Field>
      </fieldset>

      {activeFields.length > 0 && (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-medium text-muted-foreground">More details</legend>
          {activeFields.map((f) => (
            <Field key={f.id} label={f.label} htmlFor={`c-extra-${f.id}`}>
              <Input
                id={`c-extra-${f.id}`}
                name={`extra.${f.id}`}
                type={f.type === "date" ? "date" : "text"}
                inputMode={f.type === "number" ? "decimal" : undefined}
                defaultValue={c?.extra[String(f.id)] ?? ""}
                maxLength={1000}
              />
            </Field>
          ))}
        </fieldset>
      )}

      <Field label="Notes" htmlFor="c-notes">
        <Textarea id="c-notes" name="notes" rows={3} defaultValue={seed?.notes ?? ""} maxLength={5000} />
      </Field>

      {c && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={c.active} className="mt-0.5 size-5 accent-primary md:size-4" />
          <span>
            Active {words.lower}{" "}
            <InfoTip label={`About active ${words.lower}s`}>
              Inactive {words.lower}s are hidden from search but their history is kept.
            </InfoTip>
          </span>
        </label>
      )}

      <SaveRow state={state} pending={pending} dirty={dirty} label={c ? "Save changes" : `Add ${words.lower}`}>
        <Link href={cancelHref} scroll={false} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </SaveRow>
    </form>
  );
}
