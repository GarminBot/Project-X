// Der Widerruf loescht JEDES Art.-9-Feld, nicht nur das erste.
//
// ── WOGEGEN DIESER TEST SCHUETZT ───────────────────────────────────────────
//
// setzeZyklusEinwilligung setzte bis hierher genau ein Feld auf null:
// menstrual_flow. Das war richtig, solange es genau ein Feld gab — und genau
// so entsteht die Luecke. Kommen Symptom-Score, Zyklusereignis oder
// Basaltemperatur dazu, ist der Widerruf eine vergessene Zeile davon entfernt,
// besondere Kategorien nach dem Zurueckziehen der Einwilligung stehen zu
// lassen. Ohne Fehler, ohne Meldung.
//
// Der Test liest die Feldliste AUS DEM SCHEMA (ART9_HEALTH_FELDER) und prueft
// danach jedes Feld einzeln. Wer eine Spalte ergaenzt und in die Liste
// eintraegt, aber den Loeschpfad vergisst, faellt hier auf. Wer sie NICHT in
// die Liste eintraegt, faellt im Vollstaendigkeits-Test unten auf.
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
const { users, athleteProfiles, healthMetrics, ART9_HEALTH_FELDER } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { setzeZyklusEinwilligung, upsertHealthMetrics } = await import("../lib/repo.ts");

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `art9-${randomUUID()}@example.invalid`, passwordHash: "x", name: "Art9" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

test("nach dem Widerruf ist JEDES Feld der Liste null", async () => {
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    // Jedes Feld der Liste mit einem Wert belegen — die Werte sind bewusst
    // ueber die Liste erzeugt, nicht von Hand aufgezaehlt.
    const werte = Object.fromEntries(ART9_HEALTH_FELDER.map((f) => [f, "stark"]));
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-20", ...werte, sleepHours: 7.5 }]);

    const vorher = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    for (const f of ART9_HEALTH_FELDER) {
      assert.notEqual(vorher[0][f], null, `${f} war schon vor dem Widerruf leer — der Test misst nichts`);
    }

    await setzeZyklusEinwilligung(userId, false);

    const nachher = await db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));
    for (const f of ART9_HEALTH_FELDER) {
      assert.equal(nachher[0][f], null, `${f} hat den Widerruf ueberlebt`);
    }
    // Ein gewoehnlicher Messwert derselben Zeile bleibt — der Widerruf gilt
    // den besonderen Kategorien, nicht den Gesundheitsdaten insgesamt.
    assert.equal(Number(nachher[0].sleepHours), 7.5);
  } finally {
    await weg(userId);
  }
});

test("die Liste ist vollstaendig — jede Art.-9-Spalte im Schema steht drin", () => {
  // Gegenprobe zur Liste selbst: waechst das Schema um eine Spalte, die
  // erkennbar zu den besonderen Kategorien gehoert, muss sie eingetragen sein.
  // Erkannt an der Benennung, damit dieser Test keine zweite Liste wird, die
  // jemand nachfuehren muesste.
  const schema = readFileSync(new URL("../db/schema.ts", import.meta.url), "utf8");
  const block = schema.slice(schema.indexOf("export const healthMetrics"), schema.indexOf("ART9_HEALTH_FELDER"));
  const verdaechtig = [...block.matchAll(/^\s{4}(\w*(?:menstrual|cycle|Menstrual|Cycle)\w*):/gm)].map((m) => m[1]);
  for (const feld of verdaechtig) {
    assert.ok(
      ART9_HEALTH_FELDER.includes(feld),
      `health_metrics.${feld} sieht nach einer besonderen Kategorie aus, steht aber nicht in ART9_HEALTH_FELDER — der Widerruf wuerde es stehen lassen`,
    );
  }
  assert.ok(verdaechtig.length > 0, "kein einziges Feld erkannt — das Muster passt nicht mehr");
});

test("der Loeschpfad zaehlt keine Felder von Hand auf", () => {
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const fn = repo.slice(repo.indexOf("export async function setzeZyklusEinwilligung"));
  const koerper = fn.slice(0, fn.indexOf("\n}\n"));
  assert.ok(koerper.includes("ART9_HEALTH_FELDER"), "der Loeschpfad liest die Liste nicht");
  assert.ok(
    !/menstrualFlow:\s*null/.test(koerper),
    "der Loeschpfad nennt ein Feld namentlich — genau die Zeile, die beim naechsten Feld vergessen wird",
  );
});
