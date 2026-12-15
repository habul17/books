import "server-only";

import { randomBytes } from "node:crypto";
import path from "node:path";

import { Pool } from "@neondatabase/serverless";
import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { drizzle as drizzlePool } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

import { BUSINESS_DB_NAME, databaseUrlFor, getDbFor, getMainDb } from "@/db";
import { memberships, organizations, settings, users } from "@/db/schema";
import type { BusinessKind, GstMode } from "@/server/auth";

/** A problem the person can fix; its message is safe to show. */
export class BusinessInputError extends Error {}

export const GST_MODES: readonly GstMode[] = ["gst", "non_gst", "both"];
export const GST_MODE_LABELS: Record<GstMode, string> = {
  gst: "GST bills",
  non_gst: "No GST",
  both: "Both (choose on each bill)",
};

export const BUSINESS_KINDS: readonly BusinessKind[] = ["parts", "tea"];
export const BUSINESS_KIND_LABELS: Record<BusinessKind, string> = {
  parts: "Auto parts",
  tea: "Tea powder",
};

export interface BusinessRow {
  id: number;
  name: string;
  gstMode: GstMode;
  kind: BusinessKind;
  dbName: string | null;
}

/** Every business, main first. No auth check: callers check the person first. */
export async function loadBusinesses(): Promise<BusinessRow[]> {
  return getMainDb()
    .select({
      id: organizations.id,
      name: organizations.name,
      gstMode: organizations.gstMode,
      kind: organizations.kind,
      dbName: organizations.dbName,
    })
    .from(organizations)
    .orderBy(asc(organizations.id));
}

/**
 * Copies the people list into every other business's database, so "made by"
 * names keep working there. The copies hold no password and can never sign
 * in: sign-in always uses the main database. Someone without access to a
 * business is copied as switched off, so their past entries keep their name.
 */
export async function syncPeopleCopies(onlyDbName?: string) {
  const main = getMainDb();
  const [people, access, businesses] = await Promise.all([
    main.select({ id: users.id, username: users.username, name: users.name, active: users.active }).from(users),
    main.select().from(memberships),
    main
      .select({ id: organizations.id, dbName: organizations.dbName })
      .from(organizations)
      .where(isNotNull(organizations.dbName)),
  ]);
  for (const b of businesses) {
    if (!b.dbName || (onlyDbName && b.dbName !== onlyDbName)) continue;
    if (people.length === 0) continue;
    const rows = people.map((p) => {
      const m = access.find((a) => a.userId === p.id && a.orgId === b.id);
      return sql`(${p.id}, ${p.username}, ${p.name}, '!', ${m?.role ?? "staff"}::user_role, ${p.active && !!m})`;
    });
    await getDbFor(b.dbName).execute(sql`
      INSERT INTO users (id, username, name, password_hash, role, active) OVERRIDING SYSTEM VALUE
      VALUES ${sql.join(rows, sql`, `)}
      ON CONFLICT (id) DO UPDATE SET username = excluded.username, name = excluded.name,
        role = excluded.role, active = excluded.active, password_hash = '!'`);
  }
}

function readName(v: unknown): string {
  const name = (typeof v === "string" ? v : "").trim().replace(/\s+/g, " ");
  if (!name) throw new BusinessInputError("Enter the business name.");
  if (name.length > 80) throw new BusinessInputError("Keep the business name under 80 characters.");
  return name;
}

function readKind(v: unknown): BusinessKind {
  if (typeof v === "string" && (BUSINESS_KINDS as readonly string[]).includes(v)) return v as BusinessKind;
  throw new BusinessInputError("Choose what the business sells.");
}

function readGstMode(v: unknown): GstMode {
  if (typeof v === "string" && (GST_MODES as readonly string[]).includes(v)) return v as GstMode;
  throw new BusinessInputError("Choose GST, no GST, or both.");
}

/** org_<name in lowercase letters>_<random>, always matching BUSINESS_DB_NAME. */
function newDbName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "business";
  const dbName = `org_${slug}_${randomBytes(3).toString("hex")}`;
  if (!BUSINESS_DB_NAME.test(dbName)) throw new Error("Could not name the business database.");
  return dbName;
}

/**
 * Creates a business with its own empty database, set up with every table.
 * The person creating it becomes its owner. If any step fails, the new
 * database is removed again and nothing is listed.
 */
export async function createBusiness(
  input: { name: unknown; gstMode: unknown; kind: unknown },
  creatorId: number,
): Promise<number> {
  const name = readName(input.name);
  const gstMode = readGstMode(input.gstMode);
  const kind = readKind(input.kind);
  const dbName = newDbName(name);
  const main = getMainDb();

  // The name is checked against a strict pattern above, so it is safe to place in the statement.
  await main.execute(sql.raw(`CREATE DATABASE "${dbName}"`));
  try {
    const pool = new Pool({ connectionString: databaseUrlFor(dbName) });
    try {
      await migrate(drizzlePool({ client: pool }), {
        migrationsFolder: path.join(process.cwd(), "drizzle"),
        migrationsTable: "__drizzle_migrations",
        migrationsSchema: "public",
      });
    } finally {
      await pool.end();
    }
    const db = getDbFor(dbName);
    // The setup adds a placeholder main-business row; a business database lists no businesses.
    await db.batch([
      db.delete(organizations),
      db.insert(settings).values({ key: "business", value: { name } }),
    ]);
    const [row] = await main.insert(organizations).values({ name, gstMode, kind, dbName }).returning({ id: organizations.id });
    await main.insert(memberships).values({ userId: creatorId, orgId: row.id, role: "owner" });
    await syncPeopleCopies(dbName);
    return row.id;
  } catch (err) {
    await main.delete(organizations).where(eq(organizations.dbName, dbName)).catch(() => {});
    await main.execute(sql.raw(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)).catch(() => {});
    throw err;
  }
}
