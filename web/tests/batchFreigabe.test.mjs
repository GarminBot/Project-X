// Zwei gleichzeitige Laeufe bezahlten denselben Plan zweimal.
//
// holePlanBatch wird aus JEDEM proaktiven Lauf aufgerufen, und die laufen alle
// paar Minuten aus mehreren Quellen (Cron, App-Beruehrung, Webhook). Die
// Freigabe war ein unbedingtes `merkeZustand(userId, null)` — beide Laeufe
// lasen denselben Zustand, gaben ihn beide frei und liefen beide weiter:
//
//   - Erfolgspfad: BEIDE rechneten ab (protokolliereNutzung) und wendeten den
//     Plan an. Der Plan ist der teuerste Einzelposten der Rechnung.
//   - "zu-langsam"-Pfade (zwei davon): BEIDE loesten einen vollstaendigen,
//     bezahlten Direktaufruf aus (lib/plan.ts holePlanBatchErgebnis).
//
// Geprueft wird gegen die ECHTE lokale Datenbank — ein Wettrennen laesst sich
// nicht sinnvoll nachbilden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { and, eq, sql } from "drizzle-orm";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
//
// Der Test-Loader laedt keine .env-Datei, also muss der Verbindungsstring hier
// her. Die Pruefung darauf ist keine Formalitaet: in diesem Projekt hat ein
// Test schon einmal in die PRODUKTIONS-Datenbank geschrieben, weil ein
// Werkzeug im Hintergrund .env.production.local gelesen hat. Ein Test, der
// Zeilen anlegt und loescht, prueft vorher, wo er das tut.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { athleteProfiles, users } = await import("../db/schema.ts");

/** Dieselbe Bedingung wie gibBatchFrei in lib/planBatch.ts. */
async function freigeben(userId, batchId) {
  const rows = await db
    .update(athleteProfiles)
    .set({ planBatch: null })
    .where(and(eq(athleteProfiles.userId, userId), sql`${athleteProfiles.planBatch}->>'batchId' = ${batchId}`))
    .returning({ id: athleteProfiles.userId });
  return rows.length > 0;
}

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `batchtest-${Date.now()}@example.invalid`, passwordHash: "x", name: "Batchtest" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}

test("Batch-Freigabe", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  const setze = (batchId) =>
    db
      .update(athleteProfiles)
      .set({ planBatch: { batchId, gestartetUm: Date.now(), todayIso: "2026-08-19" } })
      .where(eq(athleteProfiles.userId, userId));

  await t.test("von fuenf gleichzeitigen Freigaben gewinnt genau eine", async () => {
    await setze("msgbatch_A");
    const ergebnisse = await Promise.all([
      freigeben(userId, "msgbatch_A"),
      freigeben(userId, "msgbatch_A"),
      freigeben(userId, "msgbatch_A"),
      freigeben(userId, "msgbatch_A"),
      freigeben(userId, "msgbatch_A"),
    ]);
    assert.equal(
      ergebnisse.filter(Boolean).length,
      1,
      `${ergebnisse.filter(Boolean).length} Laeufe haetten abgerechnet und angewendet`,
    );
  });

  await t.test("danach ist der Zustand leer", async () => {
    const [row] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.equal(row.planBatch, null);
  });

  await t.test("eine Freigabe ohne laufenden Batch gewinnt nicht", async () => {
    assert.equal(await freigeben(userId, "msgbatch_A"), false);
  });

  await t.test("ein FREMDER Batch wird nicht freigegeben", async () => {
    // Sonst raeumte ein verspaeteter Lauf den Batch weg, den ein neuerer Lauf
    // gerade erst angelegt hat — und der liefe dann ins Leere.
    await setze("msgbatch_NEU");
    assert.equal(await freigeben(userId, "msgbatch_ALT"), false, "ein fremder Batch wurde freigegeben");
    const [row] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.equal(row.planBatch?.batchId, "msgbatch_NEU", "der neue Batch wurde weggeraeumt");
  });

  await t.test("der eigene wird danach normal freigegeben (Regression)", async () => {
    assert.equal(await freigeben(userId, "msgbatch_NEU"), true);
  });
});

test("die Freigabe ist an allen drei Stellen bedingt", async (t) => {
  const code = readFileSync(new URL("../lib/planBatch.ts", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

  await t.test("kein unbedingtes Freigeben mehr in holePlanBatch", () => {
    const ab = code.indexOf("export async function holePlanBatch");
    const bis = code.indexOf("function werteAus");
    const abschnitt = code.slice(ab, bis);
    assert.ok(ab >= 0 && bis > ab, "holePlanBatch nicht gefunden");
    assert.ok(
      !/merkeZustand\(userId, null\)/.test(abschnitt),
      "eine unbedingte Freigabe ist zurueck — dann zahlen zwei Laeufe erneut doppelt",
    );
  });

  await t.test("alle drei Ausstiege gehen ueber gibBatchFrei", () => {
    const treffer = code.match(/gibBatchFrei\(userId, z\.batchId\)/g) ?? [];
    assert.equal(treffer.length, 3, `nur ${treffer.length} von 3 Freigaben sind bedingt`);
  });

  await t.test("der Verlierer loest keinen bezahlten Direktaufruf aus", () => {
    const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
    const i = plan.indexOf('abholung.status === "anderer-lauf"');
    const j = plan.indexOf('abholung.status === "zu-langsam"');
    assert.ok(i >= 0, "holePlanBatchErgebnis behandelt 'anderer-lauf' nicht");
    assert.ok(i < j, "'anderer-lauf' wird erst nach dem Direktaufruf-Zweig geprueft");
  });
});
