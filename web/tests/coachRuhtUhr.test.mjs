// Ruht der Coach, legt Sniixx nichts von selbst auf die Uhr (16.11.2026).
//
// Fynn: „mit dem mcp soll lediglich die verbindung gehen, sonst nichts“. Mit
// einem Abo fuer KI-Apps aendert Claude den Plan (edit_planned_workouts), und
// mit Auto-Push stiess das Werkzeug danach den Abgleich mit der Uhr an — der
// proaktive Lauf ebenso. Das ist Arbeit des Coachs, und der Weg auf die Uhr
// ruft fuer die Schritte ein Modell auf unsere Kosten. Ruht der Coach
// (Probezeit vorbei, Abo pausiert), kommt eine Einheit nur noch ausdruecklich
// auf die Uhr: der Knopf auf /plan, push_workout_to_watch der KI-App.
//
// Gegen die echte Datenbank, mit einem abgefangenen fetch: dispatchWatchSync
// stoesst die interne Route per HTTP an, genau das wird gezaehlt.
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
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.APP_URL = "http://uhr-test.invalid";
delete process.env.COACH_PROBEZEIT_AKTIV;

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { coachRuhtFuer, probezeitCacheLeeren } = await import("../lib/probezeit.ts");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");

const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);
const BESTAND_REGISTRIERT = new Date("2026-10-01T08:00:00Z");

async function konto(setupVorTagen, extra = {}, garmin = { weg: "offiziell" }) {
  const [u] = await db
    .insert(users)
    .values({ email: `uhrruht-${randomUUID()}@test.local`, name: "Uhr", createdAt: BESTAND_REGISTRIERT })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: vorTagen(setupVorTagen),
    ...extra,
  });
  // Garmin mit Auto-Push: ohne die Sperre ginge jede Aenderung von selbst auf die Uhr.
  await db.insert(connections).values({ userId: u.id, provider: "garmin", meta: { ...garmin, autoPushWorkouts: true } });
  return u.id;
}

test("coachRuhtFuer: nur mit Schalter, und nur, solange der Coach pausiert", async (t) => {
  const vorbei = await konto(60);
  const imNachlauf = await konto(35);
  const laeuft = await konto(5);
  const mitAbo = await konto(60, { aboStatus: "active", aboBis: vorTagen(-20), aboPlan: "monat" });
  const frei = await konto(60, { probezeitFreiDauerhaft: true });
  t.after(async () => {
    for (const uid of [vorbei, imNachlauf, laeuft, mitAbo, frei]) await db.delete(users).where(eq(users.id, uid));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });
  delete process.env.COACH_PROBEZEIT_AKTIV;
  probezeitCacheLeeren();
  assert.equal(await coachRuhtFuer(vorbei), false, "ohne Schalter ruht nichts");
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  assert.equal(await coachRuhtFuer(vorbei), true);
  assert.equal(await coachRuhtFuer(imNachlauf), true, "der Coach ruht ab dem ersten Tag nach der Probezeit, nicht erst nach dem Sync-Nachlauf");
  assert.equal(await coachRuhtFuer(laeuft), false);
  assert.equal(await coachRuhtFuer(mitAbo), false);
  assert.equal(await coachRuhtFuer(frei), false);
});

test("edit_planned_workouts: ruht der Coach, geht die Einheit nicht von selbst auf die Uhr", async (t) => {
  const vorbei = await konto(60);
  const abo = { aboStatus: "active", aboBis: vorTagen(-20), aboPlan: "monat" };
  const mitAbo = await konto(60, abo);
  const alterZugang = await konto(60, abo, {});
  const echtesFetch = globalThis.fetch;
  const anstoesse = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("/api/internal/plan-regenerate")) {
      anstoesse.push(JSON.parse(init.body));
      return new Response("{}", { status: 200 });
    }
    return echtesFetch(url, init);
  };
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    for (const uid of [vorbei, mitAbo, alterZugang]) await db.delete(users).where(eq(users.id, uid));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  const morgen = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const setze = (userId) =>
    dispatchCoachTool(userId, {
      type: "tool_use",
      id: "t1",
      name: "edit_planned_workouts",
      input: {
        operations: [
          { action: "set", date: morgen, title: "Lockerer Dauerlauf", detail: "45 Min locker im Grundlagenbereich.", durationMin: 45, sessionTyp: "z1z2", watchEligible: true, watchSport: "running" },
        ],
      },
    });

  const ruht = await setze(vorbei);
  assert.match(ruht, /bereit für die Uhr/, "die Einheit steht im Plan");
  assert.match(ruht, /Der Sniixx-Coach pausiert: auf die Uhr kommt die Einheit nur auf ausdrücklichen Wunsch \(push_workout_to_watch\)\./);
  assert.doesNotMatch(ruht, /Auto-Push aktiv/);
  assert.equal(anstoesse.filter((a) => a.userId === vorbei).length, 0, "kein Abgleich mit der Uhr");

  const arbeitet = await setze(mitAbo);
  assert.match(arbeitet, /Auto-Push aktiv: die Einheiten gehen jetzt im Hintergrund auf die Uhr\./);
  assert.deepEqual(
    anstoesse.filter((a) => a.userId === mitAbo).map((a) => a.mode),
    ["watch"],
    "mit Coach-Abo stoesst die Aenderung den Abgleich an — wie bisher",
  );

  // Garmin noch mit dem Passwort von frueher (lib/garminWeg.ts): darueber geht nichts mehr auf die Uhr.
  const ohneZugang = await setze(alterZugang);
  assert.match(ohneZugang, /"Lockerer Dauerlauf" gesetzt/);
  assert.doesNotMatch(ohneZugang, /Auto-Push aktiv|im Hintergrund auf die Uhr/);
  assert.equal(anstoesse.filter((a) => a.userId === alterZugang).length, 0, "ohne geltenden Zugang kein Anstoss");
});

test("der proaktive Lauf fragt dieselbe Regel, bevor er auf Uhr und Fern-Ziele schiebt; das Werkzeug auch fuer Kalender und Fern-Ziele", () => {
  const ohne = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const quelle = ohne(readFileSync(new URL("../lib/proactive.ts", import.meta.url), "utf8"));
  assert.match(quelle, /const coachRuht = lage != null && modellRuht\(lage\);/);
  const garmin = quelle.slice(quelle.indexOf("const garminFaellig ="), quelle.indexOf(";", quelle.indexOf("const garminFaellig =")));
  assert.match(garmin, /!coachRuht &&/);
  assert.match(quelle, /const zieleFaellig = !coachRuht && /);
  // Kalender und Fern-Ziele haben im Test oben keine Verbindung — hier am Code.
  const werkzeug = ohne(readFileSync(new URL("../lib/planEditTool.ts", import.meta.url), "utf8"));
  assert.match(werkzeug, /const coachRuht = await coachRuhtFuer\(userId\);/);
  assert.match(werkzeug, /const kalender = !coachRuht && planGeaendert && /);
  assert.match(werkzeug, /const fern =\s*!coachRuht &&\s*planGeaendert &&/);
});
