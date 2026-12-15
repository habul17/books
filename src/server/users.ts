import "server-only";

import { asc, desc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";

import { getMainDb } from "@/db";
import { memberships, users } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { loadBusinesses } from "@/server/businesses";

const columns = {
  id: users.id,
  username: users.username,
  name: users.name,
  role: users.role,
  active: users.active,
  lastLoginAt: users.lastLoginAt,
  lockedUntil: users.lockedUntil,
  createdAt: users.createdAt,
};

/** Everyone who can sign in (owner only; null for staff). Password hashes never leave the server. */
export async function listUsers() {
  await connection(); // Always read live data; never prerender at build time.
  const me = await requireUser();
  if (!me.isAdmin) return null;
  const [rows, access, businesses] = await Promise.all([
    getMainDb()
      .select(columns)
      .from(users)
      .orderBy(desc(users.active), sql`${users.role} = 'staff'`, asc(sql`lower(${users.name})`)),
    getMainDb().select().from(memberships),
    loadBusinesses(),
  ]);
  const items = rows.map((u) => ({ ...u, access: access.filter((a) => a.userId === u.id) }));
  return { me, items, businesses };
}

export type UserListItem = NonNullable<Awaited<ReturnType<typeof listUsers>>>["items"][number];

/** One user, for the owner's edit screen. Null when not found; "forbidden" for staff. */
export async function getUser(id: number) {
  await connection(); // Always read live data; never prerender at build time.
  const me = await requireUser();
  if (!me.isAdmin) return "forbidden" as const;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [[row], access, businesses] = await Promise.all([
    getMainDb().select(columns).from(users).where(eq(users.id, id)),
    getMainDb().select({ orgId: memberships.orgId, role: memberships.role }).from(memberships).where(eq(memberships.userId, id)),
    loadBusinesses(),
  ]);
  return row ? { ...row, isMe: row.id === me.id, access, businesses } : null;
}

export type UserDetail = Exclude<NonNullable<Awaited<ReturnType<typeof getUser>>>, "forbidden">;
