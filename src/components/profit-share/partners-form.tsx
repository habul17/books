"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { savePartners } from "@/app/(app)/profit-share/actions";
import { SaveRow, useSaveForm } from "@/components/forms/save-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_NAME, MAX_PARTNERS, type PartnerDef } from "@/lib/profit-share/share";

interface Row {
  key: number;
  id: string;
  name: string;
  pct: string;
}

/** Who shares the profit and each one's %. The % must add up to 100. */
export function PartnersForm({ partners }: { partners: PartnerDef[] }) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(savePartners);
  const [rows, setRows] = useState<Row[]>(() =>
    partners.map((p, i) => ({ key: i, id: p.id, name: p.name, pct: String(p.pct) })),
  );
  const total = Math.round(rows.reduce((sum, r) => sum + (Number(r.pct) || 0), 0) * 100) / 100;
  const set = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));

  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-5">
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_6.5rem_auto] items-end gap-2">
            <input type="hidden" name="partner_id" value={r.id} />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {i === 0 && "Name"}
              <Input
                name="partner_name"
                value={r.name}
                maxLength={MAX_NAME}
                autoComplete="off"
                aria-label={`Partner ${i + 1} name`}
                onChange={(e) => set(r.key, { name: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {i === 0 && "% of profit"}
              <Input
                name="partner_pct"
                value={r.pct}
                inputMode="decimal"
                autoComplete="off"
                aria-label={`Partner ${i + 1} %`}
                className="text-right tabular-nums"
                onChange={(e) => set(r.key, { pct: e.target.value })}
              />
            </label>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove partner ${i + 1}`}
              disabled={rows.length === 1}
              onClick={() => {
                setRows((rs) => rs.filter((x) => x.key !== r.key));
                onChange();
              }}
            >
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full"
          disabled={rows.length >= MAX_PARTNERS}
          onClick={() => {
            setRows((rs) => [...rs, { key: Math.max(...rs.map((x) => x.key)) + 1, id: "", name: "", pct: "" }]);
            onChange();
          }}
        >
          <PlusIcon /> Add partner
        </Button>
        <p className={total === 100 ? "text-sm text-muted-foreground" : "text-sm font-medium text-destructive"} aria-live="polite">
          Total {total}%{total === 100 ? "" : " — must be 100%"}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        Changing a % changes the split for past months too. Someone with withdrawals or expenses cannot be removed, but you
        can change their name.
      </p>
      <SaveRow state={state} pending={pending} dirty={dirty} label="Save partners">
        <Link href="/profit-share" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </SaveRow>
    </form>
  );
}
