import "server-only";

import { neon, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { drizzle as drizzlePool } from "drizzle-orm/neon-serverless";

import { activeDbName } from "@/server/auth";

import * as schema from "./schema";

function mainDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  return url;
}

/** Business databases are named org_<letters, digits, underscores>. */
export const BUSINESS_DB_NAME = /^org_[a-z0-9_]{1,40}$/;

/**
 * Connection string for a business database: the main one when `dbName` is
 * null, otherwise the same server with the business's own database.
 */
export function databaseUrlFor(dbName: string | null): string {
  const url = mainDatabaseUrl();
  if (dbName === null) return url;
  if (!BUSINESS_DB_NAME.test(dbName)) throw new Error("Invalid business database name.");
  const parsed = new URL(url);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

const connect = (url: string) => drizzle({ client: neon(url), schema });
export type Database = ReturnType<typeof connect>;

const clients = new Map<string, Database>();

/** One client per database, made on first use so that builds need no credentials. */
export function getDbFor(dbName: string | null): Database {
  const key = dbName ?? "";
  let client = clients.get(key);
  if (!client) {
    client = connect(databaseUrlFor(dbName));
    clients.set(key, client);
  }
  return client;
}

/** The main database: people, sign-in, and the list of businesses. */
export const getMainDb = () => getDbFor(null);

/**
 * The database of the business the signed-in person has open (the main one
 * when nobody is signed in). Each query is one HTTP request; use `db.batch`
 * for several writes, or `withTransaction` when later steps depend on earlier results.
 */
export async function getDb(): Promise<Database> {
  return getDbFor(await activeDbName());
}

const connectPool = (pool: Pool) => drizzlePool({ client: pool, schema });
export type Tx = Parameters<Parameters<ReturnType<typeof connectPool>["transaction"]>[0]>[0];

/**
 * Runs `fn` in one transaction on the given database: everything is saved, or nothing.
 * Opens a short-lived WebSocket connection, as recommended for serverless.
 */
export async function withTransactionOn<T>(dbName: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrlFor(dbName) });
  try {
    return await connectPool(pool).transaction(fn);
  } finally {
    await pool.end();
  }
}

/** Runs `fn` in one transaction on the open business's database. */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withTransactionOn(await activeDbName(), fn);
}

export { schema };
