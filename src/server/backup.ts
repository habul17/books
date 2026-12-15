import "server-only";

import { getTableColumns, getTableName, inArray, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { settings } from "@/db/schema";

import type { CurrentUser } from "./auth";

const BACKUP_KEY = "backup";

/**
 * Sign-in secrets are never put in a downloaded file. Sessions are left out
 * completely, and so are the bytes of uploaded documents: they are too big for
 * this file (their names and details in `documents` are kept).
 */
const SKIP_TABLES = new Set(["sessions", "document_files", "note_files"]);
const SKIP_COLUMNS: Record<string, string[]> = { users: ["passwordHash", "failedLogins", "lockedUntil"] };

/** Every table of the app, in schema order. */
function backupTables() {
  return (Object.values(schema) as unknown[])
    .filter((t): t is PgTable => is(t, PgTable))
    .filter((t) => !SKIP_TABLES.has(getTableName(t)));
}

/**
 * A readable copy of all business data as JSON, streamed table by table so
 * it never has to fit in memory at once.
 */
export function backupStream(user: CurrentUser): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const tables = backupTables();
  return new ReadableStream({
    async start(controller) {
      const write = (s: string) => controller.enqueue(encoder.encode(s));
      try {
        const db = await getDb();
        write(
          `{"app":"ASM Books","format":1,"createdAt":${JSON.stringify(new Date().toISOString())},` +
            `"business":${JSON.stringify(user.business.name)},"createdBy":${JSON.stringify(user.username)},"note":"Passwords and uploaded document files are not included.","tables":{`,
        );
        for (const [i, table] of tables.entries()) {
          const name = getTableName(table);
          const skip = SKIP_COLUMNS[name] ?? [];
          const columns = Object.fromEntries(Object.entries(getTableColumns(table)).filter(([key]) => !skip.includes(key)));
          const rows = await db.select(columns).from(table);
          write(`${i ? "," : ""}${JSON.stringify(name)}:[`);
          rows.forEach((row, j) => write(`${j ? "," : ""}\n${JSON.stringify(row)}`));
          write("]");
        }
        write("}}\n");
        controller.close();
      } catch (err) {
        console.error("[backup] download failed:", err instanceof Error ? err.message : err);
        controller.error(new Error("Backup failed"));
      }
    },
  });
}

export interface BackupInfo {
  lastDownloadAt: string | null;
  lastDownloadBy: string | null;
  /** When the nightly backup last finished (written by the GitHub workflow), if it is set up. */
  lastAutoAt?: string | null;
  /** True when the nightly backup has missed a night or more. */
  autoLate?: boolean;
  /** True when there is no download from the last 7 days and no recent nightly backup. */
  stale?: boolean;
}

const STALE_MS = 7 * 24 * 60 * 60 * 1000;
/** A nightly backup older than this means it has stopped running. */
const AUTO_LATE_MS = 2 * 24 * 60 * 60 * 1000;
const AUTO_BACKUP_KEY = "auto_backup";

export async function recordBackupDownload(user: CurrentUser) {
  const value: BackupInfo = { lastDownloadAt: new Date().toISOString(), lastDownloadBy: user.name };
  await (await getDb())
    .insert(settings)
    .values({ key: BACKUP_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

export async function loadBackupInfo(): Promise<BackupInfo> {
  const rows = await (await getDb())
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, [BACKUP_KEY, AUTO_BACKUP_KEY]));
  const v = (rows.find((r) => r.key === BACKUP_KEY)?.value ?? {}) as Partial<BackupInfo>;
  const auto = (rows.find((r) => r.key === AUTO_BACKUP_KEY)?.value ?? {}) as { at?: unknown };
  const lastDownloadAt = typeof v.lastDownloadAt === "string" ? v.lastDownloadAt : null;
  const lastAutoAt = typeof auto.at === "string" ? auto.at : null;
  const age = (iso: string | null) => (iso ? Date.now() - new Date(iso).getTime() : Infinity);
  const autoLate = lastAutoAt != null && age(lastAutoAt) > AUTO_LATE_MS;
  return {
    lastDownloadAt,
    lastDownloadBy: typeof v.lastDownloadBy === "string" ? v.lastDownloadBy : null,
    lastAutoAt,
    autoLate,
    stale: age(lastDownloadAt) > STALE_MS && age(lastAutoAt) > AUTO_LATE_MS,
  };
}
