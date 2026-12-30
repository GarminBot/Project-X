// getActivities laedt die Liste schlank und nur die DETAIL_ZEILEN neuesten voll.
//
// Der Befund (05.09.2026, Produktion): 3.4 von 5 GB Monats-Egress waren diese
// eine Abfrage — 2091x pro Tag, 500 Zeilen zu 936 Byte, davon 832 Byte in
// drei Spalten (garmin_detail, strava_segments, coach_note), die von 500
// Zeilen ein bis drei lesen. Dieser Test haelt fest, dass der Ballast weg ist,
// OHNE dass die Daten weg sind: dieselben Zeilen, dieselbe Reihenfolge, und
// wer ein Detail braucht, findet es dort, wo es gelesen wird.
//
// Was hier NICHT geprueft wird, absichtlich: die Egress-Bytes selbst. Die
// haengen an node-pg und dem Netz; belegt ist der Zuschnitt der Zeilen.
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getActivities, getActivityById, getEinheitFuerKarte, DETAIL_ZEILEN } = await import("../lib/repo.ts");

const schieb = (iso, d) => {
  const x = new Date(iso + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};
const HEUTE = "2026-09-05";

const VOLL_DETAIL = {
  maxHr: 178,
  kalorien: 640,
  hoehenmeter: 120,
  trittfrequenz: 172,
  trainingseffektAerob: 3.2,
  trainingseffektAnaerob: 1.1,
  startZeit: "2026-09-05T07:10:00",
  wetter: { tempC: 21 },
  zonenMinuten: [
    { zone: 2, minuten: 30, einheit: "hf" },
    { zone: 3, minuten: 12, einheit: "hf" },
  ],
  runden: [
    { nr: 1, distanzM: 1000, sekunden: 300, puls: 150, paceMinProKm: 5 },
    { nr: 2, distanzM: 1000, sekunden: 296, puls: 158, paceMinProKm: 4.93 },
  ],
  kraftSaetze: [{ uebung: "Plank", saetze: 3 }],
  leistungsZonenMinuten: [{ zone: 1, minuten: 40, einheit: "watt" }],
  bodenkontaktMs: 241,
  rundenMehr: [{ bodenkontaktMs: 238 }, { bodenkontaktMs: 245 }],
};
const REIHEN = { schrittSek: 1, startAt: "2026-09-05T05:10:00Z", reihen: { heartRate: [140, 141, 142] } };
const SEGMENTE = [{ name: "Kuenten Anstieg", distanzM: 800, sekunden: 210, prRank: 1 }];

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `schlank-${id}@test.invalid`, name: "Schlank-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

/** 25 Einheiten, eine pro Tag rueckwaerts; Index 0 = neueste. */
async function saeeEinheiten(userId, anzahl = 25) {
  const zeilen = [];
  for (let i = 0; i < anzahl; i++) {
    // Index 10 bewusst OHNE Detail: NULL muss NULL bleiben, kein leeres Objekt.
    const ohneDetail = i === 10;
    zeilen.push({
      userId,
      date: schieb(HEUTE, -i),
      title: `Lauf ${i}`,
      type: "Lauf",
      distanceKm: 10,
      durationMin: 55,
      avgHr: 148,
      source: "Garmin",
      externalId: `ext-${i}`,
      garminDetail: ohneDetail ? null : VOLL_DETAIL,
      coachNote: `Einordnung ${i}`,
      stravaSegments: SEGMENTE,
      workoutSeries: REIHEN,
    });
  }
  await db.insert(activities).values(zeilen);
}

test("die neuesten DETAIL_ZEILEN tragen alles, die aelteren nur Skalare und Zonen", async () => {
  const id = await testkonto();
  try {
    await saeeEinheiten(id);
    const rows = await getActivities(id, 500);
    assert.equal(rows.length, 25, "alle Zeilen da");
    assert.equal(DETAIL_ZEILEN, 20);

    // Reihenfolge wie bisher: neueste zuerst.
    assert.equal(rows[0].date, HEUTE);
    assert.equal(rows[24].date, schieb(HEUTE, -24));

    // Die neueste: voll.
    const neu = rows[0];
    assert.equal(neu.coachNote, "Einordnung 0");
    assert.equal(neu.stravaSegments?.length, 1, "Segmente der neuesten Zeile");
    assert.equal(neu.garminDetail?.runden?.length, 2, "Runden der neuesten Zeile");
    assert.equal(neu.garminDetail?.kraftSaetze?.length, 1);
    assert.equal(neu.garminDetail?.trainingseffektAnaerob, 1.1);

    // Die Grenze: Zeile 19 voll, Zeile 20 schlank.
    assert.notEqual(rows[19].coachNote, undefined, "Zeile 19 liegt noch in DETAIL_ZEILEN");
    assert.equal(rows[20].coachNote, undefined, "Zeile 20 ist die erste schlanke");

    // Eine alte Zeile: die Listen fehlen, die Skalare und Zonen nicht.
    const alt = rows[24];
    assert.equal(alt.coachNote, undefined, "coach_note wird nicht mehr fuer alle geladen");
    assert.equal(alt.stravaSegments, undefined, "strava_segments wird nicht mehr fuer alle geladen");
    assert.equal(alt.workoutSeries, undefined);
    assert.ok(alt.garminDetail, "das Detail ist da — reduziert, nicht weg");
    assert.equal(alt.garminDetail.runden, undefined, "Runden sind der Ballast (51 %) und fehlen");
    assert.equal(alt.garminDetail.kraftSaetze, undefined);
    assert.equal(alt.garminDetail.trainingseffektAnaerob, 1.1, "EF-Trend braucht den Trainingseffekt");
    assert.equal(alt.garminDetail.hoehenmeter, 120);
    assert.equal(alt.garminDetail.wetter?.tempC, 21, "letzteHitzeC braucht das Wetter");
    assert.equal(alt.garminDetail.startZeit, "2026-09-05T07:10:00", "Soll-Ist braucht die Startzeit");
    assert.equal(alt.garminDetail.zonenMinuten?.length, 2, "/analytics braucht die Zonen aller Einheiten");

    // NULL bleibt NULL — der Kontext prueft `garminDetail != null`.
    const ohne = rows[10];
    assert.equal(ohne.garminDetail, null, "kein Detail heisst null, nicht ein leeres Objekt");

    // Die Zahlen-Spalten sind ueberall da (Trainingslast, Wochensummen, Tempo).
    for (const r of rows) {
      assert.equal(typeof r.durationMin, "number");
      assert.equal(typeof r.distanceKm, "number");
      assert.equal(r.avgHr, 148);
      assert.equal(r.source, "Garmin");
      assert.equal(r.externalId, `ext-${rows.indexOf(r)}`);
    }
  } finally {
    await weg(id);
  }
});

test("die Messreihen und die weiteren Rundenwerte laedt nur, wer nach dieser Einheit fragt", async () => {
  const id = await testkonto();
  try {
    await saeeEinheiten(id, 2);
    const [neu] = await getActivities(id, 5);
    assert.equal(neu.workoutSeries, undefined, "rund 90 KB je Einheit, die in der Liste niemand liest");
    assert.equal(neu.garminDetail.rundenMehr, undefined);
    assert.equal(neu.garminDetail.bodenkontaktMs, 241, "die Werte der ganzen Einheit bleiben");
    const karte = await getEinheitFuerKarte(id, neu.id);
    assert.equal(karte.workoutSeries, undefined, "auch der Browser bekommt sie nicht");
    assert.equal(karte.garminDetail.runden.length, 2);
    const voll = await getActivityById(id, neu.id);
    assert.deepEqual(voll.workoutSeries.reihen.heartRate, [140, 141, 142]);
    assert.equal(voll.garminDetail.rundenMehr.length, 2);
  } finally {
    await weg(id);
  }
});

test("ein kleines Limit liefert weiterhin volle Zeilen — wie vorher", async () => {
  const id = await testkonto();
  try {
    await saeeEinheiten(id, 6);
    const rows = await getActivities(id, 5);
    assert.equal(rows.length, 5);
    for (const r of rows) {
      assert.notEqual(r.coachNote, undefined);
      assert.ok(r.garminDetail?.runden?.length, "unter DETAIL_ZEILEN ist jede Zeile voll");
    }
  } finally {
    await weg(id);
  }
});

test("der Quellenfilter wirkt unveraendert auf die schlanke Liste", async () => {
  const id = await testkonto();
  try {
    await saeeEinheiten(id, 3);
    await db.insert(activities).values({
      userId: id,
      date: schieb(HEUTE, -1),
      title: "Strava-Kopie",
      type: "Lauf",
      distanceKm: 10,
      durationMin: 55,
      source: "Strava",
      externalId: "strava-1",
    });
    const nurGarmin = await getActivities(id, 500, "Garmin");
    assert.equal(nurGarmin.filter((r) => r.source === "Strava").length, 0, "Strava bleibt gefiltert");
    assert.equal(nurGarmin.length, 3);
    // Auch OHNE Filter nie eine Strava-Zeile: die sieht nur der Athlet (lib/stravaGrenze.ts, 23.12.2026).
    const alle = await getActivities(id, 500);
    assert.equal(alle.length, 3);
  } finally {
    await weg(id);
  }
});

test("ohne Einheiten kommt eine leere Liste, keine zweite Abfrage mit leerem inArray", async () => {
  const id = await testkonto();
  try {
    const rows = await getActivities(id, 500);
    assert.deepEqual(rows, []);
  } finally {
    await weg(id);
  }
});
