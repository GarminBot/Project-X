// Strava-Kalorien: lagen in derselben Antwort wie die Segmente und wurden
// weggeworfen.
//
// ── WAS AUF DEM SPIEL STEHT ────────────────────────────────────────────────
// berechneTdee (lib/tdee.ts) rechnet "gemessen schlaegt geschaetzt" — an 25
// echten Einheiten lag die MET-Schaetzung im Mittel 34 % daneben. Gemessen kam
// bis zum 07.09.2026 aber nur, was Garmin im jsonb ablegte. Jeder Athlet ohne
// Garmin rechnete seinen Tagesbedarf (und damit das RED-S-Zufuhr-Signal) mit
// der Schaetzung, obwohl Strava den Wert bei jedem Segment-Abruf mitlieferte.
//
// Seit Migration 0091 gibt es activities.calories als EINE Spalte fuer alle
// Quellen. Diese Tests halten fest:
//   1. fetchStravaDetail liest die Kalorien aus derselben Antwort und verwirft
//      Unsinn (0, fehlend, Text) statt ihn als Messwert durchzureichen.
//   2. Die Setter schreiben die Spalte — und ein bestehender Wert wird nie
//      ueberschrieben (COALESCE-Regel wie bei avgHr).
//   3. Der Sync laesst die Spalte in Ruhe, wenn der Anbieter keinen Wert
//      liefert (setWhere: kein Schreiben, kein Loeschen).
//   4. Die Zufuhr-Reihe nimmt die Spalte VOR dem jsonb.
//   5. Die Post-Workout-Basis ergaenzt Kalorien aus der Zweitquelle.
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { setActivityStravaSegments, setActivityGarminDetail, getActivities, upsertActivities } = await import("../lib/repo.ts");
const { fetchStravaDetail } = await import("../lib/stravaSegments.ts");
const { baueZufuhrTage } = await import("../lib/redsZufuhr.ts");
const { mergeGroupForCoaching } = await import("../lib/sync.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1. Der Abruf ───────────────────────────────────────────────────────────

/** Ein Strava-Detail-Payload, so wie die API ihn liefert (Auszug). */
function stravaAntwort(zusatz = {}) {
  return {
    id: 123,
    name: "Morgenlauf",
    calories: 612.4,
    kilojoules: 480.2,
    segment_efforts: [
      {
        name: "Kuenten Anstieg",
        elapsed_time: 210,
        distance: 800,
        average_heartrate: 168.3,
        pr_rank: 1,
        segment: { name: "Kuenten Anstieg", distance: 800, average_grade: 5.2, total_elevation_gain: 42 },
      },
    ],
    ...zusatz,
  };
}

async function mitFetch(body, status, fn) {
  const echt = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(status === 404 ? "" : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  try {
    return await fn();
  } finally {
    globalThis.fetch = echt;
  }
}

test("fetchStravaDetail liest Segmente UND Kalorien aus derselben Antwort", async (t) => {
  await t.test("Kalorien kommen gerundet an, die Segmente wie bisher", async () => {
    const r = await mitFetch(stravaAntwort(), 200, () => fetchStravaDetail("tok", "123"));
    assert.equal(r.kalorien, 612);
    assert.equal(r.segmente.length, 1);
    assert.equal(r.segmente[0].name, "Kuenten Anstieg");
    assert.equal(r.segmente[0].prRang, 1);
  });

  await t.test("0 heisst 'nicht berechnet', nicht 'keine Energie'", async () => {
    const r = await mitFetch(stravaAntwort({ calories: 0 }), 200, () => fetchStravaDetail("tok", "123"));
    assert.equal(r.kalorien, null);
  });

  await t.test("fehlend, Text oder Unsinn ergibt null statt eines Messwerts", async () => {
    const ohne = stravaAntwort();
    delete ohne.calories;
    assert.equal((await mitFetch(ohne, 200, () => fetchStravaDetail("tok", "1"))).kalorien, null);
    assert.equal((await mitFetch(stravaAntwort({ calories: "612" }), 200, () => fetchStravaDetail("tok", "1"))).kalorien, null);
    assert.equal((await mitFetch(stravaAntwort({ calories: 99_999 }), 200, () => fetchStravaDetail("tok", "1"))).kalorien, null);
    assert.equal((await mitFetch(stravaAntwort({ calories: -5 }), 200, () => fetchStravaDetail("tok", "1"))).kalorien, null);
  });

  await t.test("404 ist kein Fehler: leere Segmente, keine Kalorien", async () => {
    const r = await mitFetch(null, 404, () => fetchStravaDetail("tok", "999"));
    // Die Zusage ist "kein Fehler, nichts gelesen" — nicht "genau zwei Felder".
    // Seit dem 17.09.2026 traegt dieselbe Antwort auch die Strecke; ein
    // deepEqual auf die ganze Form haette hier nur die Feldzahl festgehalten.
    assert.deepEqual(r.segmente, []);
    assert.equal(r.kalorien, null);
    assert.equal(r.route, null);
  });

  // Die Kontingent-Pruefung haelt an derselben Zeile fest — sie muss bleiben.
  await t.test("das Rate-Limit wird weiterhin aus jeder Antwort gelesen", () => {
    assert.match(lies("../lib/stravaSegments.ts"), /await protokolliereLimit\(res, "Segmente"\)/);
  });
});

// ── 2./3. Die Spalte in der Datenbank ──────────────────────────────────────

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `kcal-${randomUUID()}@test.local`, name: "Kcal" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

const zeile = async (uid, externalId) =>
  (await db.select().from(activities).where(and(eq(activities.userId, uid), eq(activities.externalId, externalId))))[0];

test("activities.calories — eine Spalte fuer alle Quellen", async (t) => {
  const uid = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, uid));
  });

  const basis = { date: "2026-09-06", title: "Lauf", type: "Lauf", distanceKm: 10, durationMin: 50, avgHr: 150, avgPaceMinPerKm: 5, startedAt: null };
  await upsertActivities(uid, [
    { ...basis, externalId: "s-1", source: "Strava" },
    { ...basis, externalId: "g-1", source: "Garmin" },
  ]);
  const strava = await zeile(uid, "s-1");

  await t.test("der Strava-Detailabruf schreibt Segmente und Kalorien in EINEM Update", async () => {
    await setActivityStravaSegments(strava.id, null, 612);
    const z = await zeile(uid, "s-1");
    assert.equal(z.calories, 612);
    assert.ok(z.stravaSegmentsAt instanceof Date, "der Abruf gilt als erledigt");
  });

  await t.test("ein bestehender Wert wird nicht ueberschrieben (COALESCE wie bei avgHr)", async () => {
    await setActivityStravaSegments(strava.id, null, 700);
    assert.equal((await zeile(uid, "s-1")).calories, 612);
    await setActivityStravaSegments(strava.id, null, null);
    assert.equal((await zeile(uid, "s-1")).calories, 612, "null darf nichts loeschen");
  });

  await t.test("Garmins Detailabruf spiegelt die Kalorien aus dem jsonb in die Spalte", async () => {
    const ok = await setActivityGarminDetail(uid, "g-1", { maxHr: 172, kalorien: 540 }, { avgHr: 148 });
    assert.equal(ok, true);
    const z = await zeile(uid, "g-1");
    assert.equal(z.calories, 540);
    assert.equal(z.garminDetail?.kalorien, 540, "das jsonb bleibt, die Spalte kommt dazu");
  });

  await t.test("ein Versuchszaehler ohne Kalorien ruehrt die Spalte nicht an", async () => {
    await setActivityGarminDetail(uid, "g-1", { versuche: 2 }, { erledigt: false });
    assert.equal((await zeile(uid, "g-1")).calories, 540);
  });

  await t.test("der naechste Sync ohne Kalorien laesst den Wert stehen und schreibt nichts", async () => {
    const geschrieben = await upsertActivities(uid, [{ ...basis, externalId: "s-1", source: "Strava" }]);
    assert.equal(geschrieben, 0, "identische Zeile ohne Kalorien darf nicht als Aenderung zaehlen");
    assert.equal((await zeile(uid, "s-1")).calories, 612);
  });

  await t.test("ein Anbieter, der Kalorien im Listen-Sync liefert, kann sie direkt mitgeben", async () => {
    const neu = await upsertActivities(uid, [{ ...basis, externalId: "p-1", source: "Polar", calories: 650 }]);
    assert.equal(neu, 1);
    assert.equal((await zeile(uid, "p-1")).calories, 650);
    const nochmal = await upsertActivities(uid, [{ ...basis, externalId: "p-1", source: "Polar", calories: null }]);
    assert.equal(nochmal, 0, "null vom Anbieter ist keine Aenderung");
    assert.equal((await zeile(uid, "p-1")).calories, 650, "und loescht nichts");
  });

  await t.test("die schlanke Liste traegt die Spalte — dort lesen TDEE und Screening", async () => {
    const liste = await getActivities(uid, 10);
    const s = liste.find((a) => a.externalId === "s-1");
    const g = liste.find((a) => a.externalId === "g-1");
    assert.equal(s?.calories, 612);
    assert.equal(g?.calories, 540);
  });
});

// ── 4. Die Zufuhr-Reihe nimmt die Spalte vor dem jsonb ─────────────────────

test("berechneTdee bekommt die Spalte zuerst, das jsonb nur als Rueckfall", () => {
  const koerper = { gewichtKg: 70, groesseCm: 178, geburtsjahr: 1996, geschlecht: "m" };
  const tage = ["2026-09-06"];
  const bedarf = (einheit) => baueZufuhrTage({ tage, mahlzeiten: [], einheiten: [einheit], koerper })[0].bedarfUntergrenzeKcal;
  const grund = { date: "2026-09-06", title: "Lauf", type: "Lauf", durationMin: 60, distanceKm: 12, avgPaceMinPerKm: 5 };

  const nurSpalte = bedarf({ ...grund, kalorien: 500 });
  const nurJsonb = bedarf({ ...grund, garminDetail: { kalorien: 900 } });
  const beides = bedarf({ ...grund, kalorien: 500, garminDetail: { kalorien: 900 } });
  const keins = bedarf({ ...grund });

  assert.ok(nurSpalte > 0 && nurJsonb > 0 && keins > 0, "der Bedarf muss rechenbar sein");
  assert.notEqual(nurSpalte, nurJsonb, "500 und 900 kcal duerfen nicht denselben Bedarf ergeben");
  assert.equal(beides, nurSpalte, "liegen beide vor, gilt die Spalte");
  assert.notEqual(keins, nurSpalte, "ohne Messwert rechnet die Schaetzung, nicht die Spalte");
});

// ── 5. Post-Workout: die Basis ergaenzt Kalorien aus der Zweitquelle ───────

test("mergeGroupForCoaching ergaenzt Kalorien wie den Puls", () => {
  const garmin = { id: "g", title: "Lauf", date: "2026-09-06", type: "Lauf", distanceKm: 10, durationMin: 50, avgHr: null, avgPaceMinPerKm: 5, source: "Garmin", calories: null };
  const strava = { id: "s", title: "Lauf am Morgen", date: "2026-09-06", type: "Lauf", distanceKm: 10, durationMin: 50, avgHr: 150, avgPaceMinPerKm: 5, source: "Strava", calories: 612 };
  const basis = mergeGroupForCoaching([strava, garmin], ["Garmin", "Strava"]);
  assert.equal(basis.source, "Garmin", "die Geraetezeile bleibt die Basis");
  assert.equal(basis.calories, 612, "die Kalorien kommen von der Zweitquelle dazu");
  const eigene = mergeGroupForCoaching([strava, { ...garmin, calories: 540 }], ["Garmin", "Strava"]);
  assert.equal(eigene.calories, 540, "ein eigener Wert der Basis bleibt");
});

test("die Verbraucher lesen die Spalte (Waechter)", () => {
  assert.match(lies("../lib/sync.ts"), /Energieumsatz laut Aufzeichnung/, "die Post-Workout-Fakten nennen die Kalorien nicht");
  // Der Tagesbedarf loest das Training seit dem 29.09.2026 in
  // lib/bedarfTraining.ts auf (eine Einheit je Training statt je Quelle) —
  // dort muss die Spalte zuerst stehen. Das Verhalten selbst pruefen
  // tests/kalorienbedarf.test.mjs.
  assert.match(lies("../lib/bedarfTraining.ts"), /a\.calories \?\? zahlAusDetail\(a\.garminDetail, "kalorien"\)/, "der Tagesbedarf liest die Spalte nicht zuerst");
  assert.match(lies("../components/ActivitiesPanel.tsx"), /activity\.calories \?\? d\?\.kalorien/, "die Detailkarte liest die Spalte nicht zuerst");
  // Die Zufuhr-Reihe des Screenings entsteht seit RF-12 in lib/redsLage.ts
  // (Kontext UND Zustand rufen dieselbe Funktion) — dort muss die Spalte hin.
  assert.match(lies("../lib/redsLage.ts"), /kalorien: a\.calories \?\? null/, "das Screening gibt die Spalte nicht an die Zufuhr-Reihe");
});
