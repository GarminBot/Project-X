// Einwilligung und Kassen-Nachweis gegen die lokale Datenbank: Migration 0110,
// Schema und getAthleteProfile passen zusammen, und der Nachweis traegt die
// Fassung der Texte.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { einwilligungsAdresse } = await import("../lib/einwilligung.ts");

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

test("ein neues Konto hat keine Einwilligung — nach dem Schritt steht sie mit Fassung da", async () => {
  const [u] = await db.insert(users).values({ email: `einwilligung-${randomUUID()}@example.invalid`, name: "Einwilligung" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id });

  const vorher = await repo.getAthleteProfile(u.id);
  assert.equal(vorher.einwilligungAm, null);
  assert.equal(einwilligungsAdresse(vorher, "/plan"), "/einwilligung?weiter=%2Fplan");

  await repo.setzeEinwilligung(u.id, "agb 2026-09-24 · datenschutz 2026-09-24");
  const nachher = await repo.getAthleteProfile(u.id);
  assert.ok(nachher.einwilligungAm instanceof Date, "einwilligungAm fehlt im Profil");
  assert.equal(einwilligungsAdresse(nachher, "/plan"), null);

  await repo.setzeKassenBestaetigung(u.id, "agb 2026-09-24");
  const [roh] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, u.id));
  assert.equal(roh.einwilligungFassung, "agb 2026-09-24 · datenschutz 2026-09-24");
  assert.ok(roh.kasseBestaetigtAm instanceof Date);
  assert.equal(roh.kasseFassung, "agb 2026-09-24");
});

test("die Migration 0110 ist additiv und steht im Journal nach 0109", () => {
  const sql = readFileSync(new URL("../db/migrations/0110_einwilligung.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /DROP|NOT NULL|DEFAULT/i, "0110 muss rein additiv sein: nullable, ohne Vorgabe");
  const journal = JSON.parse(readFileSync(new URL("../db/migrations/meta/_journal.json", import.meta.url), "utf8"));
  const e = journal.entries.find((x) => x.tag === "0110_einwilligung");
  const v = journal.entries.find((x) => x.tag === "0109_uebung_videos");
  assert.ok(e && v, "Journal-Eintrag fehlt");
  // Nach allen, die VOR ihr angewendet wurden — nicht nach allen im Journal:
  // bis zum 28.09.2026 stand hier "nach allen anderen", und das galt nur,
  // solange 0110 die letzte war (0111 hat es gekippt, ohne dass sich an 0110
  // etwas geaendert haette).
  assert.ok(e.when > Math.max(...journal.entries.filter((x) => x.idx < e.idx).map((x) => x.when)), "`when` muss nach ALLEN vorher angewendeten liegen, sonst ueberspringt der Migrator sie");
});
