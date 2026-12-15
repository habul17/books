"use client";

import Link from "next/link";

import { addUser, changeMyPassword, saveUser, setUserPassword } from "@/app/(app)/users/actions";
import { Field, SaveRow, useSaveForm } from "@/components/forms/save-form";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/ui/info-tip";
import { PasswordInput } from "@/components/ui/password-input";
import { PASSWORD_MIN } from "@/lib/auth/password";
import { accessField, ROLE_LABELS, ROLES, type Role } from "@/lib/auth/user-validation";

const ROLE_HINTS: Record<Role, string> = {
  owner: "Everything, including users, backups and business settings.",
  staff: "Day-to-day work: invoices, payments, stock, bills and reports.",
};

export interface BusinessOption {
  id: number;
  name: string;
  dbName: string | null;
}

/** One choice per business: no access, staff or owner. */
function AccessChoice({
  businesses,
  access = [],
  lockMain,
}: {
  businesses: BusinessOption[];
  access?: { orgId: number; role: Role }[];
  /** Your own owner role in the main business cannot be changed. */
  lockMain?: boolean;
}) {
  const single = businesses.length === 1;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 flex items-center gap-1 text-sm font-medium">
        {single ? "Role" : "Access to each business"}
        <InfoTip label="About roles">
          {ROLE_LABELS.owner}: {ROLE_HINTS.owner} {ROLE_LABELS.staff}: {ROLE_HINTS.staff}
        </InfoTip>
      </legend>
      {businesses.map((b) => {
        const current = access.find((a) => a.orgId === b.id)?.role ?? (single ? "staff" : "none");
        const locked = lockMain && b.dbName === null;
        return (
          <label key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">{b.name}</span>
            {locked && <input type="hidden" name={accessField(b.id)} value="owner" />}
            <select
              name={locked ? undefined : accessField(b.id)}
              defaultValue={locked ? "owner" : current}
              disabled={locked}
              className="h-9 rounded-xl border border-input bg-background px-3 text-sm"
            >
              {!single && <option value="none">No access</option>}
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </fieldset>
  );
}

function NewPasswordFields({ prefix, label = "Password" }: { prefix: string; label?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={label} htmlFor={`${prefix}-pw`} hint={`At least ${PASSWORD_MIN} characters. A short sentence is easy to remember.`}>
        <PasswordInput id={`${prefix}-pw`} name="password" required minLength={PASSWORD_MIN} maxLength={200} autoComplete="new-password" />
      </Field>
      <Field label={`${label} again`} htmlFor={`${prefix}-pw2`}>
        <PasswordInput id={`${prefix}-pw2`} name="confirm" required minLength={PASSWORD_MIN} maxLength={200} autoComplete="new-password" />
      </Field>
    </div>
  );
}

export function NewUserForm({ businesses }: { businesses: BusinessOption[] }) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(addUser);
  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="u-name">
          <Input id="u-name" name="name" required maxLength={100} autoComplete="off" />
        </Field>
        <Field label="Username" htmlFor="u-username" hint="Used to sign in. Letters, digits, dots or dashes.">
          <Input
            id="u-username"
            name="username"
            required
            minLength={3}
            maxLength={50}
            pattern="[a-zA-Z0-9._\-]{3,50}"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
      </div>
      <AccessChoice businesses={businesses} />
      <NewPasswordFields prefix="u" />
      <p className="text-sm text-muted-foreground">Tell them the password in person. Only the owner can change it later.</p>
      <SaveRow state={state} pending={pending} dirty={dirty} label="Add user">
        <Link href="/users" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </SaveRow>
    </form>
  );
}

export function EditUserForm({
  user,
  businesses,
}: {
  user: { id: number; name: string; active: boolean; isMe: boolean; access: { orgId: number; role: Role }[] };
  businesses: BusinessOption[];
}) {
  const { state, pending, onSubmit, onChange, dirty } = useSaveForm(saveUser.bind(null, user.id));
  return (
    <form onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-5">
      <Field label="Full name" htmlFor="e-name">
        <Input id="e-name" name="name" required maxLength={100} defaultValue={user.name} autoComplete="off" />
      </Field>
      {user.isMe && (
        <>
          {/* Disabled inputs are not sent, so keep your own sign-in as it is. */}
          <input type="hidden" name="active" value="on" />
        </>
      )}
      <AccessChoice businesses={businesses} access={user.access} lockMain={user.isMe} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={user.active} disabled={user.isMe} className="mt-0.5" />
        <span>
          <span className="font-medium">Can sign in</span>{" "}
          {user.isMe ? (
            <span className="block text-muted-foreground">You cannot switch yourself off or remove your own owner role.</span>
          ) : (
            <InfoTip label="About Can sign in">
              Untick to switch this person off. They are signed out at once. Their past work stays.
            </InfoTip>
          )}
        </span>
      </label>
      <SaveRow state={state} pending={pending} dirty={dirty} label="Save changes" />
    </form>
  );
}

export function ResetPasswordForm({ userId }: { userId: number }) {
  const { state, pending, onSubmit, onChange, dirty, formRef } = useSaveForm(setUserPassword.bind(null, userId), {
    resetOnSuccess: true,
  });
  return (
    <form ref={formRef} onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-4">
      <NewPasswordFields prefix="r" label="New password" />
      <SaveRow state={state} pending={pending} dirty={dirty} label="Set new password" />
    </form>
  );
}

export function ChangePasswordForm() {
  const { state, pending, onSubmit, onChange, dirty, formRef } = useSaveForm(changeMyPassword, { resetOnSuccess: true });
  return (
    <form ref={formRef} onSubmit={onSubmit} onChange={onChange} className="flex flex-col gap-4">
      <Field label="Current password" htmlFor="c-current">
        <PasswordInput id="c-current" name="current" required maxLength={200} autoComplete="current-password" />
      </Field>
      <NewPasswordFields prefix="c" label="New password" />
      <p className="text-sm text-muted-foreground">You stay signed in here; other phones and computers are signed out.</p>
      <SaveRow state={state} pending={pending} dirty={dirty} label="Change password" />
    </form>
  );
}
