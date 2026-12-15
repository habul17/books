import { passwordProblem, PASSWORD_MAX } from "./password";

export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,50}$/;
export const NAME_MAX = 100;
export const ROLES = ["owner", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = { owner: "Owner", staff: "Staff" };

type Result<T> = { value: T; error?: undefined } | { value?: undefined; error: string };

const text = (v: unknown) => (typeof v === "string" ? v : "");

function readName(v: unknown): Result<string> {
  const name = text(v).trim().replace(/\s+/g, " ");
  if (!name) return { error: "Enter the person's name." };
  if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.` };
  return { value: name };
}

/** A person's role in one business. */
export interface Access {
  orgId: number;
  role: Role;
}

/** Form field holding the choice for one business: "none", "staff" or "owner". */
export const accessField = (orgId: number) => `access_${orgId}`;

/** The businesses a person can open, read from one choice per business. At least one is needed. */
export function parseAccess(input: Record<string, unknown>, orgIds: readonly number[]): Result<Access[]> {
  const access: Access[] = [];
  for (const orgId of orgIds) {
    const v = text(input[accessField(orgId)]) || "none";
    if (v === "none") continue;
    if (!(ROLES as readonly string[]).includes(v)) return { error: "Choose no access, staff or owner." };
    access.push({ orgId, role: v as Role });
  }
  if (access.length === 0) return { error: "Give access to at least one business." };
  return { value: access };
}

/** A new password typed twice. */
function readNewPassword(password: unknown, confirm: unknown, username: string): Result<string> {
  const p = text(password);
  const problem = passwordProblem(p, username);
  if (problem) return { error: `Password: ${problem}` };
  if (text(confirm) !== p) return { error: "The two passwords do not match." };
  return { value: p };
}

export interface NewUserInput {
  username: string;
  name: string;
  access: Access[];
  password: string;
}

export function parseNewUser(input: Record<string, unknown>, orgIds: readonly number[]): Result<NewUserInput> {
  const username = text(input.username).trim();
  if (!USERNAME_RE.test(username)) {
    return { error: "Username: 3 to 50 letters, digits, dots, dashes or underscores (no spaces)." };
  }
  const name = readName(input.name);
  if (name.error !== undefined) return name;
  const access = parseAccess(input, orgIds);
  if (access.error !== undefined) return access;
  const password = readNewPassword(input.password, input.confirm, username);
  if (password.error !== undefined) return password;
  return { value: { username, name: name.value, access: access.value, password: password.value } };
}

export interface UserUpdateInput {
  name: string;
  access: Access[];
  active: boolean;
}

export function parseUserUpdate(input: Record<string, unknown>, orgIds: readonly number[]): Result<UserUpdateInput> {
  const name = readName(input.name);
  if (name.error !== undefined) return name;
  const access = parseAccess(input, orgIds);
  if (access.error !== undefined) return access;
  return { value: { name: name.value, access: access.value, active: input.active === "on" || input.active === true } };
}

/** A password set by the owner for someone else. */
export function parsePasswordReset(input: Record<string, unknown>, username: string): Result<string> {
  return readNewPassword(input.password, input.confirm, username);
}

/** A user changing their own password: the current one, then the new one twice. */
export function parsePasswordChange(
  input: Record<string, unknown>,
  username: string,
): Result<{ current: string; password: string }> {
  const current = text(input.current);
  if (!current) return { error: "Enter your current password." };
  if (current.length > PASSWORD_MAX) return { error: "Your current password is wrong." };
  const password = readNewPassword(input.password, input.confirm, username);
  if (password.error !== undefined) return password;
  if (password.value === current) return { error: "The new password must be different from the current one." };
  return { value: { current, password: password.value } };
}
