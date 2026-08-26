// Welcher Commit bedient gerade — und warum das eine Datenbank-Frage ist.
//
// ── DER VORFALL, DER DAS AUSGELOEST HAT ────────────────────────────────────
//
// Beim ENTFERNEN einer Spalte ist die Reihenfolge zwingend: erst den Code
// deployen, der sie nicht mehr kennt, DANN droppen. Laeuft beim Drop noch der
// alte Code, faellt jede Seite mit 42703 aus — er selektiert eine Spalte, die
// es nicht mehr gibt.
//
// Am 26.08. wurden die drei chat_summary-Spalten rund 15 Minuten nach dem
// Push gedroppt. Fuenf Minuten spaeter scheiterte der plan-review-Lauf fuer
// ALLE vier Athleten und loeste einen Ops-Alarm aus; der Drop musste
// zurueckgerollt werden. Ob der alte Code die Ursache war, liess sich
// hinterher nicht mehr feststellen — es gab schlicht keine Angabe darueber,
// welche Version live ist. Genau diese Luecke schliesst merkeVersion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test schreibt Zeilen — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { systemPulse } = await import("../db/schema.ts");
const { merkeVersion, lesePuls, merkeLauf } = await import("../lib/heartbeat.ts");

const vorherSha = process.env.VERCEL_GIT_COMMIT_SHA;
const vorherRef = process.env.VERCEL_GIT_COMMIT_REF;

async function aufraeumen() {
  if (vorherSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
  else process.env.VERCEL_GIT_COMMIT_SHA = vorherSha;
  if (vorherRef === undefined) delete process.env.VERCEL_GIT_COMMIT_REF;
  else process.env.VERCEL_GIT_COMMIT_REF = vorherRef;
  await db.delete(systemPulse).where(eq(systemPulse.id, "version"));
}

test("Der Commit landet als Puls-Zeile", async (t) => {
  t.after(aufraeumen);
  await db.delete(systemPulse).where(eq(systemPulse.id, "version"));

  process.env.VERCEL_GIT_COMMIT_SHA = "3a98b3cabcdef0123456789";
  process.env.VERCEL_GIT_COMMIT_REF = "main";
  await merkeVersion();

  const p = await lesePuls("version");
  assert.ok(p, "es wurde nichts geschrieben");
  // Kurzform statt der vollen SHA: sie wird auf /admin gelesen und mit dem
  // verglichen, was `git log --oneline` zeigt.
  assert.equal(p.note, "3a98b3c (main)");
  assert.ok(Date.now() - new Date(p.at).getTime() < 10_000);
});

test("Lokal wird NICHTS geschrieben", async (t) => {
  t.after(aufraeumen);
  await db.delete(systemPulse).where(eq(systemPulse.id, "version"));

  delete process.env.VERCEL_GIT_COMMIT_SHA;
  await merkeVersion();

  // Waere hier "unknown" oder ein Zeitstempel gelandet, saehe die Zeile auf
  // /admin nach einer Auskunft aus und waere doch keine — und genau darauf
  // soll sich der naechste Spalten-Drop stuetzen.
  assert.equal(await lesePuls("version"), null, "es wurde ein Platzhalter geschrieben");
});

test("Ein neuer Deploy ueberschreibt die Zeile", async (t) => {
  t.after(aufraeumen);
  process.env.VERCEL_GIT_COMMIT_SHA = "1111111aaaa";
  process.env.VERCEL_GIT_COMMIT_REF = "main";
  await merkeVersion();
  process.env.VERCEL_GIT_COMMIT_SHA = "2222222bbbb";
  await merkeVersion();

  const p = await lesePuls("version");
  assert.equal(p.note, "2222222 (main)", "die Zeile zeigt einen alten Stand");
  const alle = await db.select().from(systemPulse).where(eq(systemPulse.id, "version"));
  assert.equal(alle.length, 1, "es sammeln sich Zeilen an");
});

test("Der Lauf-START meldet die Version, nicht erst das Ende", async (t) => {
  t.after(aufraeumen);
  await db.delete(systemPulse).where(eq(systemPulse.id, "version"));
  process.env.VERCEL_GIT_COMMIT_SHA = "abcdef1234567";
  process.env.VERCEL_GIT_COMMIT_REF = "main";

  // Bricht ein Lauf ab, wird sein Ende nie erreicht — dann waere die Version
  // ausgerechnet in dem Fall unbekannt, in dem man sie braucht.
  await merkeLauf("activity-check", { laeuft: true });

  const p = await lesePuls("version");
  assert.ok(p, "der Lauf-Start meldet die Version nicht");
  assert.equal(p.note, "abcdef1 (main)");
});
