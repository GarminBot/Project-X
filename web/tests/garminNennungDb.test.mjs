// Garmin als Quelle, von der gespeicherten Zeile bis nach draussen — ueber die
// lokale Datenbank.
//
// Der Wortlaut ist rein geprueft (tests/garminNennung.test.mjs), die Ansichten
// auch (tests/garminNennungAnsichten.test.mjs). Offen bleibt dazwischen, ob das
// Geraet ueberhaupt ankommt: getActivities liest alte Zeilen nur als Auszug, und
// was der Auszug nicht nennt, zeigt keine Seite. Dazu die Wege, die niemand auf
// einer Seite sieht: Kontoexport, KI-Anbindung und das Bild.
//
// Alle Daten sind erfunden, kein Netz.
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

// Alles Schwere vor dem ersten Datenbank-Zugriff laden (tests/stripeWebhook.test.mjs).
const { default: sharp } = await import("sharp");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, healthMetrics, garminMetrics } = await import("../db/schema.ts");
const { inArray } = await import("drizzle-orm");
const { DETAIL_ZEILEN, getActivities, getAthleteProfile, getLatestWeight } = await import("../lib/repo.ts");
const { quelleDerEinheit, ausGarminDaten } = await import("../lib/garminNennung.ts");
const { baueKontoExport } = await import("../lib/kontoExport.ts");
const M = await import("../lib/mcp/lesen.ts");
const { mcpWerkzeuge } = await import("../lib/mcp/werkzeuge.ts");
const { bedarfKoerperQuellen, getNutritionSummary } = await import("../lib/nutritionStore.ts");
const { ladeEssplanGrundlage } = await import("../lib/essplanGrundlage.ts");
const { bildNachEinheit } = await import("../lib/einheitBildAblauf.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const UHR = "Garmin Forerunner 965";
const konten = [];
after(async () => {
  if (konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

async function konto(performanceSettings = null) {
  const [u] = await db.insert(users).values({ email: `nennung-${randomUUID()}@example.invalid`, name: "Nennung" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", goal: "Halbmarathon", sex: "m", birthYear: 1990, heightCm: 178, performanceSettings });
  return u.id;
}

const RUNDEN = [1, 2, 3].map((i) => ({ distanzM: 1000, sekunden: 320 + i, puls: 140 + i, paceMinProKm: 5.4 }));
const einheit = (userId, vorTagen, source, garminDetail, mehr = {}) => ({
  userId,
  date: shiftIsoDate(HEUTE, -vorTagen),
  title: `Lauf vor ${vorTagen} Tagen`,
  type: "running",
  source,
  distanceKm: 8,
  durationMin: 44,
  avgHr: 146,
  garminDetail,
  ...mehr,
});

/** Ein Konto mit Garmin-Uhr und Garmin-Waage. */
async function mitGarmin() {
  const id = await konto({ ftpWatts: 251, lthrRun: 171, __garmin: { ftpWatts: 251 } });
  await db.insert(activities).values(Array.from({ length: DETAIL_ZEILEN + 5 }, (_, i) => einheit(id, i, "Garmin", { geraet: "Forerunner 965", runden: RUNDEN })));
  await db.insert(healthMetrics).values([0, 1, 2].map((i) => ({ userId: id, date: shiftIsoDate(HEUTE, -i), source: "Garmin", sleepHours: 7.4, restingHr: 47, hrv: 62, weightKg: 71.4 })));
  await db.insert(garminMetrics).values({ userId: id, date: HEUTE, payload: { steps: 8200 } });
  return id;
}

/** Dasselbe Konto mit einer Polar-Uhr: gleiche Werte, nirgends Garmin. */
async function mitPolar() {
  const id = await konto({ ftpWatts: 251, lthrRun: 171 });
  await db.insert(activities).values([0, 1, 2].map((i) => einheit(id, i, "Polar", { quelle: "Polar", geraet: "Vantage V3", runden: RUNDEN })));
  await db.insert(healthMetrics).values([0, 1, 2].map((i) => ({ userId: id, date: shiftIsoDate(HEUTE, -i), source: "Polar", sleepHours: 7.4, restingHr: 47, hrv: 62, weightKg: 71.4 })));
  return id;
}

const garmin = await mitGarmin();
const polar = await mitPolar();

test("auch die alten, nur auszugsweise gelesenen Zeilen tragen ihr Geraet", async () => {
  const zeilen = await getActivities(garmin, 200);
  assert.equal(zeilen.length, DETAIL_ZEILEN + 5);
  assert.equal(zeilen.at(-1).garminDetail.runden, undefined, "die letzte Zeile ist kein Auszug mehr — der Test prueft nichts");
  assert.deepEqual([...new Set(zeilen.map(quelleDerEinheit))], [UHR]);
  assert.deepEqual([...new Set((await getActivities(polar, 200)).map(quelleDerEinheit))], ["Polar"]);
});

test("der Kontoexport nennt die Quelle in jeder Zeile mit Messwerten", async () => {
  const { tabellen, hinweis } = await baueKontoExport(garmin);
  assert.deepEqual([...new Set(tabellen.activities.map((z) => z.quelle))], [UHR]);
  assert.deepEqual([...new Set(tabellen.health_metrics.map((z) => z.quelle))], ["Garmin"]);
  assert.deepEqual(tabellen.garmin_metrics.map((z) => z.quelle), ["Garmin"]);
  assert.match(hinweis, /«quelle»/);
  // Die Zeile selbst bleibt, wie sie war.
  assert.equal(tabellen.activities[0].source, "Garmin");
  assert.equal(tabellen.activities[0].garmin_detail.geraet, "Forerunner 965");

  const ohne = (await baueKontoExport(polar)).tabellen;
  assert.deepEqual([...new Set([...ohne.activities, ...ohne.health_metrics].map((z) => z.quelle))], ["Polar"]);
});

test("die KI-Anbindung bekommt die Quelle bei den Werten", async () => {
  const [einheiten, gesundheit, belastung, profil] = await Promise.all([M.einheitenText(garmin, {}), M.gesundheitText(garmin, {}), M.belastungText(garmin, {}), M.profilText(garmin)]);
  const zeilen = einheiten.split("\n").filter((z) => z.startsWith("- 2"));
  assert.ok(zeilen.length > 0);
  for (const z of zeilen) assert.match(z, /· Quelle Garmin Forerunner 965 \[id /);
  assert.match(gesundheit.split("\n")[0], /\(Garmin\):$/);
  assert.match(belastung.split("\n")[0], /^Trainingsbelastung aus Daten von Garmin Forerunner 965 \(/);
  assert.match(profil, /71\.4 kg \(gemessen \d{4}-\d{2}-\d{2}, Garmin\)/);
  assert.match(profil, /FTP 251 W \(Garmin\)/);
  assert.doesNotMatch(profil, /Schwellenpuls Laufen 171 bpm \(Garmin\)/, "den hat er selbst eingetragen");

  for (const text of await Promise.all([M.einheitenText(polar, {}), M.gesundheitText(polar, {}), M.belastungText(polar, {}), M.profilText(polar)])) assert.doesNotMatch(text, /Garmin/);

  // Live antwortet das Werkzeug des Coachs, und der sagt "deine Uhr". Ohne
  // Verbindung kommt die Antwort ohne Netz — die Quelle steht auch dann darueber.
  const live = mcpWerkzeuge().find((w) => w.name === "get_live_garmin_data");
  assert.match(await live.ausfuehren(garmin, { category: "hrv" }), /^Quelle: Garmin\n\S/);
});

test("Bedarf und Essensplan wissen, aus wessen Messwerten sie gerechnet sind", async () => {
  assert.equal((await getLatestWeight(garmin)).quelle, "Garmin");
  assert.equal(ausGarminDaten((await getNutritionSummary(garmin)).quellenHeute), `aus Daten von ${UHR}`);
  assert.deepEqual(await bedarfKoerperQuellen(garmin), { garmin: ["Garmin"], andere: false });
  const plan = await ladeEssplanGrundlage(garmin, await getAthleteProfile(garmin), HEUTE);
  assert.deepEqual([...plan.quellen.garmin].sort(), ["Garmin", UHR]);

  assert.equal(ausGarminDaten((await getNutritionSummary(polar)).quellenHeute), null);
  assert.deepEqual((await bedarfKoerperQuellen(polar)).garmin, []);
  assert.equal((await ladeEssplanGrundlage(polar, await getAthleteProfile(polar), HEUTE)).quellen, undefined);
});

test("das Bild nach der Einheit liest das Geraet aus der Zeile", async () => {
  /** Punkte in vollem Weiss in der Zeile unter dem Titel — dort steht nur die Quelle so (tests/garminNennung.test.mjs). */
  const weiss = async (userId) => {
    const [zeile] = await getActivities(userId, 1);
    const bild = await bildNachEinheit({ userId, einheit: zeile, gruppe: [zeile], route: null, einstellungen: null });
    assert.equal(bild?.art, "einheit");
    const { data, info } = await sharp(bild.bild).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let n = 0;
    for (let y = 128; y < 170; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 3 + 1] >= 240) n++;
    return n;
  };
  const ohneModell = await konto();
  await db.insert(activities).values(einheit(ohneModell, 0, "Garmin", { runden: RUNDEN }));

  const [mit, marke, ohne] = [await weiss(garmin), await weiss(ohneModell), await weiss(polar)];
  assert.ok(ohne < 60, `bei Polar steht eine Quelle im Kopf (${ohne} Punkte)`);
  assert.ok(marke > ohne + 150, `ohne Modell steht nicht einmal Garmin da (${marke})`);
  assert.ok(mit > marke * 2, `das Geraet fehlt: ${mit} Punkte gegen ${marke} fuer Garmin allein`);
});
