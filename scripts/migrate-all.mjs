// Applies pending migrations to the main database and then to every business database.
// Usage: (set -a; . ./.env.practice; set +a; node scripts/migrate-all.mjs)
// Prints database names only, never connection details.
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

const mainUrl = process.env.DATABASE_URL;
if (!mainUrl) throw new Error("DATABASE_URL is not set.");
const NAME = /^org_[a-z0-9_]{1,40}$/;

async function migrateOne(url, label) {
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: "./drizzle",
      migrationsTable: "__drizzle_migrations",
      migrationsSchema: "public",
    });
    console.log(`up to date: ${label}`);
  } finally {
    await pool.end();
  }
}

await migrateOne(mainUrl, "main");
const pool = new Pool({ connectionString: mainUrl });
const { rows } = await pool.query("SELECT db_name FROM organizations WHERE db_name IS NOT NULL ORDER BY id");
await pool.end();
for (const { db_name: name } of rows) {
  if (!NAME.test(name)) throw new Error(`Skipping a business with an unexpected database name: ${name}`);
  const url = new URL(mainUrl);
  url.pathname = `/${name}`;
  await migrateOne(url.toString(), name);
}
