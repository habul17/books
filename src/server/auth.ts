import "server-only";

import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { getMainDb } from "@/db";
import { memberships, organizations, sessions, users } from "@/db/schema";
import {
  isSessionToken,
  newSessionToken,
  SESSION_COOKIE,
  SESSION_DAYS,
  sessionIdFromToken,
} from "@/lib/auth/session-token";

/** Cookie holding the id of the business the person has open. */
export const BUSINESS_COOKIE = "asm_business";

export type Role = "owner" | "staff";
export type GstMode = "gst" | "non_gst" | "both";
export type { BusinessKind } from "@/lib/customer-words";
import type { BusinessKind } from "@/lib/customer-words";

/** A business the person can open, with their role in it. */
export interface UserBusiness {
  id: number;
  name: string;
  gstMode: GstMode;
  kind: BusinessKind;
  /** Null for the main business. */
  dbName: string | null;
  role: Role;
}

export interface CurrentUser {
  id: number;
  name: string;
  username: string;
  /** Role in the open business. */
  role: Role;
  /** The business that is open now. */
  business: UserBusiness;
  /** Every business this person can open. */
  businesses: UserBusiness[];
  /** Owner of the main business: manages people and businesses. */
  isAdmin: boolean;
}

/**
 * The signed-in user, or null. Checks the database every request (not just
 * the cookie), so signing out or switching a user off takes effect at once.
 * The open business comes from a cookie but is always checked against the
 * person's access; without access to any business they count as signed out.
 * Wrapped in React `cache` so one request looks it up only once.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!isSessionToken(token)) return null;
  const rows = await getMainDb()
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      orgId: organizations.id,
      orgName: organizations.name,
      gstMode: organizations.gstMode,
      kind: organizations.kind,
      dbName: organizations.dbName,
      role: memberships.role,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
    .where(
      and(eq(sessions.id, sessionIdFromToken(token)), gt(sessions.expiresAt, sql`now()`), eq(users.active, true)),
    )
    .orderBy(asc(organizations.id));
  if (rows.length === 0) return null;
  const businesses: UserBusiness[] = rows.map((r) => ({
    id: r.orgId,
    name: r.orgName,
    gstMode: r.gstMode,
    kind: r.kind,
    dbName: r.dbName,
    role: r.role,
  }));
  const wanted = Number(store.get(BUSINESS_COOKIE)?.value);
  const business = businesses.find((b) => b.id === wanted) ?? businesses[0];
  const { id, name, username } = rows[0];
  return {
    id,
    name,
    username,
    role: business.role,
    business,
    businesses,
    isAdmin: businesses.some((b) => b.dbName === null && b.role === "owner"),
  };
});

/** Database name of the open business; null (the main one) when nobody is signed in. */
export async function activeDbName(): Promise<string | null> {
  return (await getCurrentUser())?.business.dbName ?? null;
}

/**
 * Use at the start of every data read and every Server Action.
 * Sends the visitor to the sign-in page when there is no valid session.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Starts a session for the user and sets the cookie. Call only from a Server Action. */
export async function startSession(userId: number, userAgent: string | null) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const db = getMainDb();
  await db.batch([
    // Tidy up this user's old sessions while we are here.
    db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, sql`now()`))),
    db.insert(sessions).values({
      id: sessionIdFromToken(token),
      userId,
      expiresAt,
      userAgent: userAgent?.slice(0, 300) ?? null,
    }),
  ]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Ends the current session in the database and removes the cookie. */
export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (isSessionToken(token)) {
    await getMainDb().delete(sessions).where(eq(sessions.id, sessionIdFromToken(token)));
  }
  store.delete(SESSION_COOKIE);
}

/** The current session's id (a hash of the cookie), to keep it when signing out other devices. */
export async function currentSessionId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return isSessionToken(token) ? sessionIdFromToken(token) : null;
}

export const isOwner = (user: CurrentUser) => user.role === "owner";

/** Thrown when a staff user asks for owner-only data. */
export class OwnerOnlyError extends Error {
  constructor() {
    super("Only the owner can see this.");
    this.name = "OwnerOnlyError";
  }
}

/** Like `requireUser`, but only lets the owner through. Use for owner-only reads. */
export async function requireOwner(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!isOwner(user)) throw new OwnerOnlyError();
  return user;
}

/** True when the signed-in user is the owner. For showing or hiding owner-only buttons. */
export async function viewerIsOwner(): Promise<boolean> {
  const user = await getCurrentUser();
  return !!user && isOwner(user);
}

/** Only the owner of the main business manages people and businesses. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) throw new OwnerOnlyError();
  return user;
}
