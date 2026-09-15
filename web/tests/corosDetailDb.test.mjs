// Der FIT-Detailpfad des COROS-Syncs gegen die echte lokale Datenbank
// (lib/corosFit.ts verarbeiteCorosDetails + lib/repo.ts).
//
// Was hier haengt: die Regel "ein Fehlschlag markiert die Einheit als
// erledigt, ein 429 nicht" — ohne sie kaeme eine kaputte Datei in jeden
// folgenden Durchlauf zurueck und verbrauchte das kleine Kontingent; MIT einer
// falschen 429-Behandlung waere eine Drosselung eine dauerhafte Luecke. Und
// dass `setActivityGarminDetail` mit der Quelle "Coros" die richtige Zeile
// trifft (ohne den Parameter traf das UPDATE fuer Apple-Einheiten NULL Zeilen —
// lautlos).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Encoder, Profile } from "@garmin/fitsdk";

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
const { eq, and } = await import("drizzle-orm");
const { getActivitiesOhneDetail } = await import("../lib/repo.ts");
const { verarbeiteCorosDetails } = await import("../lib/corosFit.ts");

const HEUTE = new Date().toISOString().slice(0, 10);
const schieb = (iso, d) => {
  const x = new Date(iso + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};

function fitBytes() {
  const t0 = new Date("2026-09-14T06:00:00Z");
  const s = (i) => new Date(t0.getTime() + i * 1000);
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "coros", product: 1, timeCreated: t0, serialNumber: 1 });
  for (let i = 0; i < 300; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: s(i), heartRate: 140, cadence: 85, distance: i * 3, power: 200 });
  enc.onMesg(Profile.MesgNum.SESSION, {
    timestamp: s(300), startTime: t0, sport: "running", subSport: "generic",
    totalElapsedTime: 300, totalTimerTime: 300, totalDistance: 900, totalCalories: 145,
    avgHeartRate: 140, maxHeartRate: 161, avgCadence: 85, avgPower: 200, maxPower: 240, normalizedPower: 205, totalAscent: 37,
  });
  return enc.close();
}

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `coros-${id}@test.invalid`, name: "COROS-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const zeile = (userId, externalId) =>
  db.select().from(activities).where(and(eq(activities.userId, userId), eq(activities.externalId, externalId))).then((r) => r[0]);

/** fetch-Attrappe: zeichnet Aufrufe auf, antwortet je nach Adresse. */
function fetchAttrappe(antwort) {
  const aufrufe = [];
  const alt = globalThis.fetch;
  globalThis.fetch = async (url) => {
    aufrufe.push(String(url));
    return antwort(String(url));
  };
  return { aufrufe, zurueck: () => (globalThis.fetch = alt) };
}

test("eine Datei wird gelesen, zwei Einheiten ohne Datei erledigt, die Garmin-Zeile bleibt unberuehrt", async () => {
  const id = await testkonto();
  const bytes = fitBytes();
  const f = fetchAttrappe((url) =>
    url.endsWith("/c-1.fit")
      ? new Response(bytes, { status: 200, headers: { "content-length": String(bytes.length) } })
      : new Response("nein", { status: 404 }),
  );
  try {
    await db.insert(activities).values([
      { userId: id, date: schieb(HEUTE, -1), title: "Lauf", type: "Lauf", distanceKm: 0.9, durationMin: 5, avgHr: null, source: "Coros", externalId: "c-1" },
      { userId: id, date: schieb(HEUTE, -2), title: "Triathlon", type: "Triathlon", distanceKm: 30, durationMin: 90, avgHr: null, source: "Coros", externalId: "c-2" },
      { userId: id, date: schieb(HEUTE, -3), title: "Rad", type: "Rad", distanceKm: 20, durationMin: 50, avgHr: null, source: "Coros", externalId: "c-3" },
      // Aelter als 90 Tage: nicht mehr im Kontingent.
      { userId: id, date: schieb(HEUTE, -120), title: "Alt", type: "Lauf", distanceKm: 5, durationMin: 30, avgHr: null, source: "Coros", externalId: "c-alt" },
      // Fremde Quelle ohne Detail: gehoert nicht ins COROS-Kontingent und darf
      // vom COROS-Lauf nie angefasst werden. (Dieselbe externalId wie c-1 geht
      // nicht — activities hat einen Unique-Schluessel ueber user_id+external_id,
      // quellenunabhaengig.)
      { userId: id, date: schieb(HEUTE, -1), title: "Garmin-Lauf", type: "Lauf", distanceKm: 0.9, durationMin: 5, avgHr: null, source: "Garmin", externalId: "g-1" },
    ]);

    const offen = await getActivitiesOhneDetail(id, 5, "Coros");
    assert.deepEqual(offen.map((z) => z.externalId), ["c-1", "c-2", "c-3"], "neueste zuerst, ohne die alte und ohne Garmin");

    const ausListe = [
      { externalId: "c-1", type: "Lauf", fitUrl: "https://ossmedia.coros.com/fit/c-1.fit", mode: 8, subMode: 1, cadence: 172 },
      { externalId: "c-2", type: "Triathlon", fitUrl: null, mode: 13, subMode: 1, cadence: null },
      { externalId: "c-3", type: "Rad", fitUrl: null, mode: null, subMode: null, cadence: null },
    ];
    const r = await verarbeiteCorosDetails(id, { token: "t", openId: "o" }, offen, ausListe, { lthrRun: 170 });
    assert.deepEqual(r, { angesehen: 3, gelesen: 1, gedrosselt: false });
    assert.deepEqual(f.aufrufe, ["https://ossmedia.coros.com/fit/c-1.fit"], "genau ein Download, nur fuer die Einheit mit Datei");

    const c1 = await zeile(id, "c-1");
    assert.ok(c1.garminDetailAt, "c-1 ist erledigt");
    assert.equal(c1.garminDetail.quelle, "Coros");
    assert.equal(c1.garminDetail.maxHr, 161);
    assert.equal(c1.garminDetail.trittfrequenz, 170);
    assert.equal(c1.garminDetail.hoehenmeter, 37);
    assert.equal(c1.avgHr, 140, "der Puls kommt aus der Datei in die Spalte");
    assert.equal(c1.avgWatts, 200);
    assert.equal(c1.normalizedWatts, 205);
    assert.equal(c1.maxWatts, 240);
    assert.equal(c1.deviceWatts, true);
    assert.equal(c1.calories, 145, "Kalorien aus der Datei in die Spalte gespiegelt");

    // Triathlon: kein Download, aber erledigt — sonst kaeme sie jeden Lauf zurueck.
    const c2 = await zeile(id, "c-2");
    assert.ok(c2.garminDetailAt);
    assert.equal(c2.garminDetail, null);
    // Ohne Adresse und ohne mode: erledigt ohne Detail.
    const c3 = await zeile(id, "c-3");
    assert.ok(c3.garminDetailAt);
    assert.equal(c3.garminDetail, null);

    // Die Garmin-Zeile ist unangetastet.
    const [g] = await db
      .select()
      .from(activities)
      .where(and(eq(activities.userId, id), eq(activities.source, "Garmin"), eq(activities.externalId, "g-1")));
    assert.equal(g.garminDetailAt, null);
    assert.equal(g.avgHr, null);

    // Zweiter Lauf: nichts mehr offen.
    assert.deepEqual(await getActivitiesOhneDetail(id, 5, "Coros"), []);
  } finally {
    f.zurueck();
    await weg(id);
  }
});

test("ein 429 bricht ab und markiert NICHT; ein fremder Host wird nicht geladen, aber erledigt", async () => {
  const id = await testkonto();
  const f = fetchAttrappe(() => new Response("bremse", { status: 429 }));
  try {
    await db.insert(activities).values([
      { userId: id, date: schieb(HEUTE, -1), title: "Lauf", type: "Lauf", distanceKm: 5, durationMin: 30, avgHr: null, source: "Coros", externalId: "c-4" },
      { userId: id, date: schieb(HEUTE, -2), title: "Lauf", type: "Lauf", distanceKm: 5, durationMin: 30, avgHr: null, source: "Coros", externalId: "c-5" },
      { userId: id, date: schieb(HEUTE, -3), title: "Lauf", type: "Lauf", distanceKm: 5, durationMin: 30, avgHr: null, source: "Coros", externalId: "c-6" },
    ]);
    const offen = await getActivitiesOhneDetail(id, 5, "Coros");
    const ausListe = [
      // Fremder Host: kein Netzaufruf, aber erledigt (die Adresse aendert sich nicht mehr).
      { externalId: "c-4", type: "Lauf", fitUrl: "https://evil.example/ossmedia.coros.com/c-4.fit", mode: 8, subMode: 1, cadence: null },
      { externalId: "c-5", type: "Lauf", fitUrl: "https://ossmedia.coros.com/fit/c-5.fit", mode: 8, subMode: 1, cadence: null },
      { externalId: "c-6", type: "Lauf", fitUrl: "https://ossmedia.coros.com/fit/c-6.fit", mode: 8, subMode: 1, cadence: null },
    ];
    const r = await verarbeiteCorosDetails(id, { token: "t", openId: "o" }, offen, ausListe, null);
    assert.deepEqual(r, { angesehen: 2, gelesen: 0, gedrosselt: true }, "nach dem 429 wird abgebrochen, c-6 gar nicht mehr angesehen");
    assert.deepEqual(f.aufrufe, ["https://ossmedia.coros.com/fit/c-5.fit"], "der fremde Host wurde nie angefragt");

    assert.ok((await zeile(id, "c-4")).garminDetailAt, "fremder Host: erledigt ohne Detail");
    assert.equal((await zeile(id, "c-5")).garminDetailAt, null, "429: NICHT markiert, kommt beim naechsten Lauf wieder");
    assert.equal((await zeile(id, "c-6")).garminDetailAt, null);
    assert.deepEqual((await getActivitiesOhneDetail(id, 5, "Coros")).map((z) => z.externalId), ["c-5", "c-6"]);
  } finally {
    f.zurueck();
    await weg(id);
  }
});
