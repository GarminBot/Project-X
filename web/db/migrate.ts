// Wendet die generierten Migrationen (db/migrations/) auf die DB in
// DATABASE_URL an. Läuft lokal (Entwicklung) und nach dem Hosten identisch —
// einfach `npm run db:migrate` mit der jeweils aktuellen DATABASE_URL.

import { existsSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const envPath = new URL("../.env.local", import.meta.url);
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL ist nicht gesetzt (siehe .env.local).");
    process.exit(1);
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  console.log("Wende Migrationen an…");
  await migrate(db, { migrationsFolder: "./db/migrations" });
  console.log("Fertig.");
  await pool.end();
}

main().catch((err) => {
  console.error("Migration fehlgeschlagen:", err);
  process.exit(1);
});
