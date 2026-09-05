// Die alten Auth-Spalten (users.password_hash, users.token_version) sind weg —
// Migration 0089 — und kommen nicht zurueck.
//
// Zwei Pruefungen, weil sie zwei verschiedene Dinge beweisen:
//   1. Kein Code haengt an der Spalte. Das ist die Bedingung, unter der ein
//      Drop ueberhaupt sicher ist (CLAUDE.md, Migrationen: erst der Code, der
//      sie nicht kennt, dann der Drop). Kommentare zaehlen nicht — dort darf
//      die Geschichte stehen.
//   2. Die Datenbank hat sie tatsaechlich nicht mehr. Das ist die Bedingung,
//      unter der die vier bcrypt-Hashes wirklich weg sind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const WURZEL = fileURLToPath(new URL("..", import.meta.url));

function quelldateien(dir, out = []) {
  for (const n of readdirSync(dir)) {
    // migrations: die alten SQL-Dateien nennen die Spalten zu Recht.
    if (n === "node_modules" || n === ".next" || n === "migrations") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) quelldateien(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}

test("kein Code in lib/, app/ oder db/ liest oder schreibt die Spalten", () => {
  const treffer = [];
  for (const d of ["lib", "app", "db"]) {
    for (const f of quelldateien(join(WURZEL, d))) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((zeile, i) => {
          // Zeilenkommentar weg, Blockkommentar-Zeilen (" * ...") ganz weg.
          // Nur ein "//", das nicht auf ":" folgt — sonst schnitte "https://…"
          // den Rest der Zeile ab, und ein Zugriff dahinter bliebe unsichtbar.
          const code = zeile.replace(/(^|[^:])\/\/.*$/, "$1").replace(/^\s*\*.*$/, "");
          if (/password_hash|passwordHash|token_version|tokenVersion/.test(code)) {
            treffer.push(`${f.slice(WURZEL.length)}:${i + 1}`);
          }
        });
    }
  }
  assert.deepEqual(treffer, [], "diese Stellen greifen auf eine gedroppte Spalte zu");
});

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test liest das Schema — nur gegen eine lokale Datenbank.");
}

test("in der Datenbank existieren die Spalten nicht mehr", async () => {
  const { db } = await import("../db/index.ts");
  const { sql } = await import("drizzle-orm");
  const r = await db.execute(sql`
    select column_name from information_schema.columns
    where table_name = 'users' and column_name in ('password_hash', 'token_version')
  `);
  assert.deepEqual(
    r.rows.map((x) => x.column_name),
    [],
    "Migration 0089 ist lokal nicht angewendet — npm run db:migrate. Aendert das nichts, wurde eine JUENGERE Migration vor 0089 angewendet (Drizzle prueft nur gegen die letzte Zeile): dann die zwei ALTERs von Hand ausfuehren und die Journal-Zeile einfuegen — npm run db:check zeigt es.",
  );
});
