// Wendet die generierten Migrationen (db/migrations/) auf die DB in
// DATABASE_URL an. Standardmässig aus .env.local, optional aus einer anderen
// Datei (z.B. für die Produktions-DB, ohne den Connection-String im Chat
// oder Terminal-Verlauf preiszugeben):
//   npm run db:migrate -- .env.production.local

import { existsSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const envFile = process.argv[2] ?? ".env.local";
const envPath = new URL(`../${envFile}`, import.meta.url);
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} else {
  console.error(`Datei nicht gefunden: ${envFile}`);
  process.exit(1);
}

// Nie die volle Connection-URL loggen (enthält das Passwort) — nur Host+DB.
function redactedTarget(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return "(ungültige URL)";
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error(`DATABASE_URL ist in ${envFile} nicht gesetzt.`);
    process.exit(1);
  }
  console.log(`Verbinde zu ${redactedTarget(process.env.DATABASE_URL)} (aus ${envFile})…`);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  console.log("Wende Migrationen an…");
  await migrate(db, { migrationsFolder: "./db/migrations" });
  console.log("Fertig.");
  await pool.end();
}

main().catch((err) => {
  // Fehler von pg/node können die Connection-URL im Klartext enthalten —
  // nur die Fehlermeldung ausgeben, nicht das ganze Error-Objekt/config.
  const message = err instanceof Error ? err.message : String(err);
  console.error("Migration fehlgeschlagen:", message);
  process.exit(1);
});
