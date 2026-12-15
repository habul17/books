"use client";

import { addBusiness, switchBusiness } from "@/app/(app)/businesses/actions";
import { Field, SaveRow, useSaveForm } from "@/components/forms/save-form";
import { Input } from "@/components/ui/input";

const GST_CHOICES = [
  { value: "gst", label: "GST bills", hint: "Every bill has GST, like ASM." },
  { value: "non_gst", label: "No GST", hint: "Bills never show GST. For a business without a GST number." },
  { value: "both", label: "Both", hint: "Choose GST on or off on each bill." },
] as const;

const KIND_CHOICES = [
  { value: "tea", label: "Tea powder", hint: "Customers are called shops, with an area for each." },
  { value: "parts", label: "Auto parts or other", hint: "Works like ASM." },
] as const;

/** The admin's form for a new business. It gets its own empty set of data. */
export function NewBusinessForm() {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(addBusiness);
  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-5">
      <Field label="Business name" htmlFor="b-name">
        <Input id="b-name" name="name" required maxLength={80} autoComplete="off" />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">What does it sell?</legend>
        {KIND_CHOICES.map((c) => (
          <label key={c.value} className="flex items-start gap-2 text-sm">
            <input type="radio" name="kind" value={c.value} defaultChecked={c.value === "tea"} className="mt-0.5" />
            <span>
              <span className="font-medium">{c.label}</span>
              <span className="block text-muted-foreground">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">GST</legend>
        {GST_CHOICES.map((c) => (
          <label key={c.value} className="flex items-start gap-2 text-sm">
            <input type="radio" name="gstMode" value={c.value} defaultChecked={c.value === "non_gst"} className="mt-0.5" />
            <span>
              <span className="font-medium">{c.label}</span>
              <span className="block text-muted-foreground">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-muted-foreground">
        The new business starts empty, with its own items, customers, bills and reports. You become its owner. Give other
        people access from Users.
      </p>
      <SaveRow state={state} pending={pending} dirty={dirty} label="Create business" />
    </form>
  );
}

/** Picks which business is open. Shown only to people with more than one. */
export function BusinessSwitcher({
  current,
  businesses,
  className,
}: {
  current: number;
  businesses: { id: number; name: string }[];
  className?: string;
}) {
  return (
    <form action={switchBusiness} className={className}>
      <label className="sr-only" htmlFor="business-switch">
        Open business
      </label>
      <select
        id="business-switch"
        name="business"
        defaultValue={current}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-9 w-full max-w-48 truncate rounded-full border border-input bg-background/60 px-3 text-sm font-medium"
      >
        {businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </form>
  );
}
