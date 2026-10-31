// Ein Morgengruss, der seine Zeit nicht bekommt, faengt nicht an.
//
// Auf Vercels eigenem Takt (activity-check-vercel, alle 30 Minuten) laufen alle
// Athleten nacheinander in EINER Invocation mit 60 s. Nach dem Sync bekam der
// erste Modellaufruf des Grusses 16-20 s (fristMs teilt den Rest), DeepSeek
// V4.1 Flash braucht im Schnitt 17 s — ein Teil brach ab (Vercel-Logs bis
// 31.10.2026: "Morgengruss fuer … fehlgeschlagen: … hat innerhalb der Frist
// nicht geantwortet", auch auf der Route activity-check-vercel). Jetzt heisst
// das "wartet", und der naechste Takt mit 120 s sendet ihn.
//
// Geprueft wird der echte proaktive Lauf gegen die lokale Datenbank, mit
// demselben Konto einmal mit kurzem und einmal mit langem Budget.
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
const { fristVorschau, mitSpur, aktuelleSpur } = await import("../lib/llm/kontext.ts");
const { MORGENGRUSS_FRIST_NOETIG_MS } = await import("../lib/cronBudget.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

// Kein Netz — der Lauf darf nichts zustellen; ein gestarteter Gruss scheitert
// hier am Modellaufruf oder am fehlenden Kanal, aber nie mit "wartet".
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`Kein Netz im Test: ${url}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Eine Zone, in der es JETZT 09:xx Uhr ist (wie tests/morgenOhneSchlafTracking.test.mjs). */
function morgenZone() {
  let versatz = (((9 - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  return versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
}

/**
 * Ein Konto, dessen Morgengruss JETZT faellig ist: Morgenzeit 07:00, eingeschaltet,
 * heute noch nicht gesendet, und ohne Schlaf-Tracking (die letzte Nacht liegt
 * 70 Tage zurueck) — damit entscheidet die Uhrzeit, nicht die Nacht.
 */
async function faelligesKonto() {
  const id = randomUUID();
  konten.push(id);
  const zone = morgenZone();
  const heute = todayIsoIn(zone);
  await db.insert(users).values({ id, email: `zeitsperre-${id}@test.invalid`, name: "Zeitsperre Test" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "radsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    morningBriefingTime: "07:00",
    morningBriefingEnabled: true,
    lastBackgroundCheckAt: new Date(),
  });
  await db.insert(healthMetrics).values({ userId: id, date: shiftIsoDate(heute, -70), source: "Garmin", sleepHours: 7.2 });
  return id;
}

const SPERRGRUND = /Zu wenig Zeit in diesem Lauf/;

test("fristVorschau rechnet wie fristMs, ohne einen Aufruf zu zaehlen", async () => {
  assert.equal(fristVorschau(), Number.POSITIVE_INFINITY, "ohne Spur kein Budget, also unbegrenzt");
  await mitSpur({ quelle: "hintergrund", userId: "vorschau", budgetMs: 40_000 }, async () => {
    const v = fristVorschau();
    // (40 s - 8 s Reserve) / 2 offene Aufrufe = 16 s
    assert.ok(v >= 15_000 && v <= 16_000, `Vorschau ${v} ms`);
    assert.equal(aktuelleSpur().verbraucht, 0, "die Vorschau zaehlt keinen Aufruf");
  });
  await mitSpur({ quelle: "hintergrund", userId: "vorschau", budgetMs: 3_000 }, async () => {
    assert.equal(fristVorschau(), 0, "unter der Mindestzeit faengt kein Aufruf an — die Vorschau wirft nicht");
  });
});

test("Morgengruss mit zu wenig Restzeit (Vercels Takt): wartet, statt abzubrechen", async () => {
  // 40 s Budget wie nach dem Sync auf activity-check-vercel: der erste Aufruf
  // bekaeme rund 16 s, gebraucht werden MORGENGRUSS_FRIST_NOETIG_MS.
  assert.ok(MORGENGRUSS_FRIST_NOETIG_MS > 16_000);
  const id = await faelligesKonto();
  const out = await runDueProactiveWork(id, Date.now() + 40_000);
  assert.equal(out.briefing, "wartet", out.briefingGrund);
  assert.match(out.briefingGrund ?? "", SPERRGRUND);
});

test("Morgengruss mit genug Restzeit (120 s wie athlete-tick): faengt an", async () => {
  const id = await faelligesKonto();
  const out = await runDueProactiveWork(id, Date.now() + 120_000);
  assert.notEqual(out.briefing, "wartet", out.briefingGrund);
  assert.doesNotMatch(out.briefingGrund ?? "", SPERRGRUND);
});

test("Morgengruss ohne Budget (Lauf nach einer Chat-Nachricht): faengt an", async () => {
  const id = await faelligesKonto();
  const out = await runDueProactiveWork(id);
  assert.notEqual(out.briefing, "wartet", out.briefingGrund);
  assert.doesNotMatch(out.briefingGrund ?? "", SPERRGRUND);
});
