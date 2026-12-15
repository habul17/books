import "server-only";

import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { getMainDb, withTransactionOn } from "@/db";
import { memberships, organizations, sessions, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import type { Access, NewUserInput, Role, UserUpdateInput } from "@/lib/auth/user-validation";
import { syncPeopleCopies } from "@/server/businesses";

/** A problem the person can fix; its message is safe to show. */
export class UserInputError extends Error {}

const USERNAME_TAKEN = "That username is already used. Pick another one.";

const isUniqueViolation = (err: unknown) =>
  typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "23505";

/** The main business's id: the one whose data lives in the main database. */
async function mainOrgId(db: Pick<ReturnType<typeof getMainDb>, "select"> = getMainDb()): Promise<number> {
  const [row] = await db.select({ id: organizations.id }).from(organizations).where(isNull(organizations.dbName)).limit(1);
  if (!row) throw new Error("The main business is missing.");
  return row.id;
}

/** Role in the main business, kept on the user row for older screens; staff when they have no access there. */
const mainRole = (access: Access[], mainId: number): Role => access.find((a) => a.orgId === mainId)?.role ?? "staff";

export async function createUser(input: NewUserInput): Promise<number> {
  const passwordHash = await hashPassword(input.password);
  try {
    const mainId = await mainOrgId();
    const id = await withTransactionOn(null, async (tx) => {
      const [row] = await tx
        .insert(users)
        .values({ username: input.username, name: input.name, role: mainRole(input.access, mainId), passwordHash })
        .returning({ id: users.id });
      await tx.insert(memberships).values(input.access.map((a) => ({ userId: row.id, orgId: a.orgId, role: a.role })));
      return row.id;
    });
    await syncPeopleCopies();
    return id;
  } catch (err) {
    if (isUniqueViolation(err) || isUniqueViolation((err as { cause?: unknown })?.cause)) {
      throw new UserInputError(USERNAME_TAKEN);
    }
    throw err;
  }
}

/**
 * Change someone's name, which businesses they can open, or whether they can sign in.
 * The main business always keeps at least one active owner, and its owners cannot lock themselves out.
 */
export async function updateUser(id: number, input: UserUpdateInput, actingUserId: number) {
  const mainId = await mainOrgId();
  const ownsMain = input.access.some((a) => a.orgId === mainId && a.role === "owner");
  if (id === actingUserId && (!input.active || !ownsMain)) {
    throw new UserInputError("You cannot switch yourself off or remove your own owner role. Ask another owner.");
  }
  await withTransactionOn(null, async (tx) => {
    // Lock the main business's owners so two changes at once cannot remove the last one.
    const owners = await tx
      .select({ id: users.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, mainId), eq(memberships.role, "owner"), eq(users.active, true)))
      .for("update");
    const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for("update");
    if (!target) throw new UserInputError("This user no longer exists.");
    const losesOwner = owners.some((o) => o.id === id) && (!input.active || !ownsMain);
    if (losesOwner && owners.length <= 1) throw new UserInputError("There must always be at least one active owner.");

    await tx
      .update(users)
      .set({ name: input.name, role: mainRole(input.access, mainId), active: input.active })
      .where(eq(users.id, id));
    await tx.delete(memberships).where(eq(memberships.userId, id));
    await tx.insert(memberships).values(input.access.map((a) => ({ userId: id, orgId: a.orgId, role: a.role })));
    // Switched off: sign them out everywhere at once.
    if (!input.active) await tx.delete(sessions).where(eq(sessions.userId, id));
  });
  await syncPeopleCopies();
}

/** The owner sets a new password for someone; they are signed out on every device and unlocked. */
export async function resetPassword(id: number, password: string) {
  const passwordHash = await hashPassword(password);
  const db = getMainDb();
  const [updated] = await db.batch([
    db
      .update(users)
      .set({ passwordHash, failedLogins: 0, lockedUntil: null })
      .where(eq(users.id, id))
      .returning({ id: users.id }),
    db.delete(sessions).where(eq(sessions.userId, id)),
  ]);
  if (updated.length === 0) throw new UserInputError("This user no longer exists.");
}

/** A user changes their own password. Other devices are signed out; this one stays signed in. */
export async function changeOwnPassword(userId: number, current: string, password: string, keepSessionId: string | null) {
  const db = getMainDb();
  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId));
  if (!row || !(await verifyPassword(current, row.hash))) throw new UserInputError("Your current password is wrong.");
  const passwordHash = await hashPassword(password);
  await db.batch([
    db.update(users).set({ passwordHash, failedLogins: 0, lockedUntil: null }).where(eq(users.id, userId)),
    db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), keepSessionId ? ne(sessions.id, keepSessionId) : sql`true`)),
  ]);
}
