// Die Morgennachricht eines Athleten, dessen Uhr seit Wochen keine Nacht mehr
// liefert.
//
// Der Fall (Christof, 0240b3d0): Morgenzeit 07:00, letzte Nacht von Garmin am
// 21.08.2026 — seither traegt er die Uhr nachts nicht. Weil es diese EINE
// Nacht gab, galt er als "Schlaf-Tracker" (hasEverReportedSleep), und die
// Morgennachricht wartete jeden Tag bis zur Notbremse um 11:00. Im Oktober
// kam sie Tag fuer Tag um 11:00 oder 11:10, und der Coach entschuldigte sich
// jedes Mal ("bei mir ist der Vormittag durchgelaufen").
//
// Geprueft wird der echte proaktive Lauf gegen die lokale Datenbank: nur er
// beweist, dass das Zeitfenster bei der Aufwach-Pruefung ankommt.
import { test, after } from "node:test";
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
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { SCHLAF_TRACKING_TAGE: SCHLAF_SIGNAL_TAGE } = await import("../lib/geburtstag.ts");
const { hatKuerzlichSchlafGemeldet } = await import("../lib/repo.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

// Kein Netz — der Lauf darf nichts zustellen und kein Modell rufen.
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`Kein Netz im Test: ${url}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/**
 * Eine Zone, in der es JETZT 07:xx Uhr ist, und eine Morgenzeit hoechstens 15 Minuten davor:
 * die Morgenzeit ist vorbei, die Geduld (eine Stunde, seit dem 17.11.2026) noch lange nicht.
 * Dasselbe Verfahren wie in tests/morgenVonHand.test.mjs. Etc/GMT-N heisst UTC+N.
 */
function morgenZone() {
  let versatz = (((7 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  return versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
}
const morgenZeit = () => `07:${String(Math.max(0, new Date().getUTCMinutes() - 15)).padStart(2, "0")}`;

/** Ein Konto mit EINER Garmin-Nacht, `vorTagen` Tage vor heute — und heute keiner. */
async function konto(vorTagen) {
  const id = randomUUID();
  konten.push(id);
  const zone = morgenZone();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `morgen-ohne-${id}@test.invalid`, name: "Christof Test" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "radsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    morningBriefingTime: morgenZeit(),
    // Aus: der Lauf prueft trotzdem und schreibt den Grund, ruft aber kein
    // Modell fuer den Gruss und stellt nichts zu.
    morningBriefingEnabled: false,
    lastBackgroundCheckAt: new Date(),
  });
  await db.insert(healthMetrics).values({ userId: id, date: shiftIsoDate(heute, -vorTagen), source: "Garmin", sleepHours: 7.2 });
  return { id, zone, heute };
}

test("Morgennachricht ohne Schlaf-Tracking in den letzten Tagen: die Uhrzeit entscheidet", async (t) => {
  await t.test("letzte Nacht vor 70 Tagen (wie Christof): zur Morgenzeit bereit, nicht erst um 11", async () => {
    const { id, zone } = await konto(70);
    const out = await runDueProactiveWork(id);
    assert.match(out.briefingGrund, /Uhrzeit entscheidet/, `Zone ${zone}: ${out.briefingGrund}`);
  });

  await t.test("letzte Nacht vor 3 Tagen: es wird weiter auf die Nacht gewartet", async () => {
    const { id, zone } = await konto(3);
    const out = await runDueProactiveWork(id);
    assert.match(out.briefingGrund, /Noch kein Schlafwert/, `Zone ${zone}: ${out.briefingGrund}`);
  });
});

test("hatKuerzlichSchlafGemeldet: zaehlt nur Naechte ab dem Stichtag", async () => {
  const { id, heute } = await konto(SCHLAF_SIGNAL_TAGE + 1);
  assert.equal(await hatKuerzlichSchlafGemeldet(id, shiftIsoDate(heute, -SCHLAF_SIGNAL_TAGE)), false, "eine Nacht vor dem Fenster zaehlt nicht");
  assert.equal(await hatKuerzlichSchlafGemeldet(id, shiftIsoDate(heute, -(SCHLAF_SIGNAL_TAGE + 1))), true, "am Stichtag selbst zaehlt sie");
  // Eine Zeile ohne Schlafwert (nur Schritte) ist kein Schlaf-Signal.
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Apple Health", steps: 5000 });
  assert.equal(await hatKuerzlichSchlafGemeldet(id, shiftIsoDate(heute, -SCHLAF_SIGNAL_TAGE)), false);
});
