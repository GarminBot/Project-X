// Konten, fuer die keine budgetbedingte Einschraenkung gilt.
//
// ── WAS HIER AUF DEM SPIEL STEHT ───────────────────────────────────────────
// Heute ist das Flag wirkungslos, weil `bewerte` alle Stufen fest auf false
// setzt und die Notbremse erst beim Zehnfachen des Budgets greift (50 $ je
// Athlet und Monat; gemessen am 03.09.2026 lag das teuerste Konto bei 0.196 $).
//
// Genau deshalb braucht es diese Tests: eine Zusage, die derzeit nichts tut,
// faellt beim naechsten Umbau als Erstes weg. Wer die Stufen wieder
// einschaltet oder die Notbremse senkt, muss hier scheitern — nicht erst beim
// Athleten, der ploetzlich gedrosselt wird.
//
// Der zweite Grund: die Befreiung gilt auch fuer die INSTALLATIONSWEITE
// Gesamtgrenze. Das ist eine bewusste Betreiber-Entscheidung mit einer
// Konsequenz, die im Test steht statt in einer Absprache.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, apiUsage } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { istOhneLimit, bewerte, ohneEinschraenkung, BUDGET_USD, NOTBREMSE_FAKTOR } = await import("../lib/budget.ts");
// leseKostenlage ist im Test-Loader gestubbt (tests/hook.mjs, feste Nullen).
// Die Kostenlage wird deshalb direkt uebergeben, statt sie ueber die
// Datenbank zu steuern — geprueft wird die Entscheidung, nicht die Zaehlung.
const lageFuer = async (userId, monatUsd) => {
  const roh = bewerte({ monatUsd, tagUsd: 0, chatHeute: 99 });
  return (await istOhneLimit(userId)) ? ohneEinschraenkung(roh) : roh;
};

async function konto(ohneLimit) {
  const [u] = await db
    .insert(users)
    .values({ email: `obl-${randomUUID()}@test.local`, name: "Limit" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id, sport: "laufsport", level: "amateur", ohneBudgetlimit: ohneLimit,
  });
  return u.id;
}


test("VORAUSSETZUNG: die Datenbank ist erreichbar und die Spalte existiert", async (t) => {
  const uid = await konto(true);
  t.after(async () => { await db.delete(users).where(eq(users.id, uid)); });
  assert.equal(await istOhneLimit(uid), true, "das Flag kommt nicht aus der Datenbank zurueck");
});

test("Vorgabe ist FALSE — ein neues Konto ist nicht befreit", async (t) => {
  const uid = await konto(false);
  t.after(async () => { await db.delete(users).where(eq(users.id, uid)); });
  assert.equal(await istOhneLimit(uid), false);
});

test("DIE ZUSAGE: ueber der Notbremse bleibt ein befreites Konto unbeschraenkt", async (t) => {
  const uid = await konto(true);
  t.after(async () => { await db.delete(users).where(eq(users.id, uid)); });
  // Deutlich ueber der Notbremse (Zehnfaches des Budgets).
  const lage = await lageFuer(uid, BUDGET_USD * NOTBREMSE_FAKTOR * 2);
  assert.equal(lage.erschoepft, false, "die Notbremse greift trotz Befreiung");
  assert.equal(lage.tageslimitErreicht, false);
  assert.equal(lage.kurzfassen, false);
  assert.equal(lage.sonnetGesperrt, false);
  // Die MESSUNG bleibt echt — sonst zeigt /admin falsche Kosten.
  assert.ok(lage.monatUsd >= BUDGET_USD * NOTBREMSE_FAKTOR, `monatUsd wurde verfaelscht: ${lage.monatUsd}`);
  assert.ok(lage.anteil >= NOTBREMSE_FAKTOR, `anteil wurde verfaelscht: ${lage.anteil}`);
});

test("GEGENPROBE: dasselbe Konto ohne Befreiung wird gebremst", async (t) => {
  // Ohne diesen Test wuerde der obere auch dann gruen sein, wenn die
  // Notbremse gar nicht mehr existiert.
  const uid = await konto(false);
  t.after(async () => { await db.delete(users).where(eq(users.id, uid)); });
  const lage = await lageFuer(uid, BUDGET_USD * NOTBREMSE_FAKTOR * 2);
  assert.equal(lage.erschoepft, true, "die Notbremse greift bei einem normalen Konto NICHT — dann ist der obere Test wertlos");
});

test("REGRESSION: ein befreites Konto im Normalbereich verhaelt sich wie jedes andere", async (t) => {
  const frei = await konto(true);
  const normal = await konto(false);
  t.after(async () => {
    await db.delete(users).where(eq(users.id, frei));
    await db.delete(users).where(eq(users.id, normal));
  });
  const a = await lageFuer(frei, 0.2);
  const b = await lageFuer(normal, 0.2);
  for (const feld of ["erschoepft", "tageslimitErreicht", "kurzfassen", "sonnetGesperrt"]) {
    assert.equal(a[feld], b[feld], `${feld} unterscheidet sich im Normalbereich`);
  }
});

test("WAECHTER: wer die Stufen wieder einschaltet, muss hier vorbei", () => {
  // bewerte() ist die EINE Stelle, an der eine Einschraenkung entsteht. Setzt
  // jemand dort eine Stufe wieder scharf, faellt dieser Test — und der
  // Kommentar sagt dann, dass die Befreiung mitgezogen werden muss.
  const lage = bewerte({ monatUsd: BUDGET_USD * 0.9, tagUsd: 0.5, chatHeute: 99 });
  assert.equal(lage.kurzfassen, false, "Stufe wieder aktiv — dann muss OHNE_EINSCHRAENKUNG sie auch abdecken");
  assert.equal(lage.sonnetGesperrt, false, "siehe oben");
  assert.equal(lage.tageslimitErreicht, false, "Tageslimit wieder aktiv — Befreiung pruefen");
  assert.equal(lage.erschoepft, false, "Notbremse feuert schon bei 90 % — Faktor pruefen");
});

test("ein unbekannter Athlet gilt als NICHT befreit", async () => {
  // Der sichere Fehler: im Zweifel gelten die normalen Grenzen.
  assert.equal(await istOhneLimit(randomUUID()), false);
});
