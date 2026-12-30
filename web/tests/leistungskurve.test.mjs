// Die Rad-Bestwerte ueber feste Dauern (lib/leistungskurve.ts, Fynns Delta vom 14.11.2026,
// Limiter-Profil): die beste Durchschnittsleistung ueber 5, 20 und 60 Minuten je Fahrt, nachgefuellt
// von der Planpflege, gelesen vom Limiter-Gespraech (FTP gegen die besten 5 Minuten). Die Zahlen
// hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { besteLeistung, leistungskurveAus, radBestwerte, radBestwerteZeile, BESTWERTE_TAGE } = await import("../lib/leistungskurve.ts");
const { limiterHypothese, RAD_DECKE_AB, RAD_SCHWELLE_UNTER, RAD_KEIN_MAXIMUM_AB } = await import("../lib/limiter.ts");
const { kandidatenFuerKurve, quelleDerKurve } = await import("../lib/leistungskurvePflege.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

/** Ein Verlauf im Sekundentakt aus Abschnitten [Minuten, Watt]. */
function fahrt(abschnitte, schritt = 1) {
  const sek = [];
  const watt = [];
  let t = 0;
  for (const [min, w] of abschnitte) {
    for (let i = 0; i < (min * 60) / schritt; i++) {
      sek.push(t);
      watt.push(w);
      t += schritt;
    }
  }
  sek.push(t);
  watt.push(0);
  return { sek, watt };
}

test("Die beste Durchschnittsleistung: ein Block im Verlauf, auch ueber seine Raender", () => {
  const f = fahrt([[20, 200], [5, 300], [35, 200]]);
  assert.equal(besteLeistung(f.sek, f.watt, 300), 300);
  assert.equal(besteLeistung(f.sek, f.watt, 1200), 225, "der Block und 15 Minuten daneben");
  assert.equal(besteLeistung(f.sek, f.watt, 3600), Math.round((55 * 200 + 5 * 300) / 60));
  assert.equal(besteLeistung(f.sek, f.watt, 4000), null, "die Fahrt ist kuerzer");
  // Ein Messwert ohne Wert zaehlt als 0 Watt.
  const mitLoch = { sek: f.sek, watt: f.watt.map((w, i) => (i >= 1200 && i < 1350 ? null : w)) };
  assert.equal(besteLeistung(mitLoch.sek, mitLoch.watt, 300), (150 * 300 + 150 * 200) / 300, "2.5 Minuten im Block ohne Wert: der Rest des Blocks und die 200 W danach");
});

test("Garmins verdichteter Verlauf: ein Fenster braucht fuenf Punkte, eine Pause zaehlt mit 0 Watt", () => {
  const grob = fahrt([[30, 200], [10, 320], [30, 200]], 6);
  assert.equal(besteLeistung(grob.sek, grob.watt, 300), 320, "alle 6 Sekunden ein Punkt reicht");
  const zuGrob = fahrt([[30, 200], [10, 320], [30, 200]], 90);
  assert.equal(besteLeistung(zuGrob.sek, zuGrob.watt, 300), null, "alle 90 Sekunden: zu grob fuer 5 Minuten");
  assert.ok(besteLeistung(zuGrob.sek, zuGrob.watt, 1200) > 0, "fuer 20 Minuten reicht es");
  // Eine Pause von zehn Minuten nach einem 400-W-Punkt: der Wert gilt nicht ueber die Pause.
  const sek = [];
  const watt = [];
  for (let t = 0; t < 600; t++) {
    sek.push(t);
    watt.push(150);
  }
  sek.push(600);
  watt.push(400);
  for (let t = 1200; t <= 2400; t++) {
    sek.push(t);
    watt.push(150);
  }
  assert.equal(besteLeistung(sek, watt, 300), 150);
});

test("Die Kurve einer Fahrt und die Bestwerte der letzten 90 Tage", () => {
  const f = fahrt([[20, 200], [5, 300], [35, 200]]);
  assert.deepEqual(leistungskurveAus(f, "garmin"), { bestwerte: { 300: 300, 1200: 225, 3600: 208 }, quelle: "garmin" });
  assert.deepEqual(leistungskurveAus({ sek: f.sek, watt: null }, "strava"), { bestwerte: {}, quelle: "strava" }, "ohne Watt: geholt, leer");
  assert.deepEqual(leistungskurveAus(null, "apple"), { bestwerte: {}, quelle: "apple" });

  const heute = "2026-11-17";
  const z = (date, bestwerte) => ({ date, leistungskurve: { bestwerte, quelle: "garmin" } });
  const b = radBestwerte(
    [z("2026-11-10", { 300: 310, 1200: 270 }), z("2026-10-01", { 300: 330, 1200: 260, 3600: 240 }), z("2026-08-01", { 300: 400 }), z("2026-11-12", {}), { date: "2026-11-13", leistungskurve: null }],
    heute,
  );
  assert.deepEqual(b, { p5: { watt: 330, datum: "2026-10-01" }, p20: { watt: 270, datum: "2026-11-10" }, p60: { watt: 240, datum: "2026-10-01" }, fahrten: 2 });
  assert.equal(
    radBestwerteZeile(b),
    `Rad-Bestwerte der letzten ${BESTWERTE_TAGE} Tage (beste Durchschnittsleistung aus 2 Fahrten mit Leistungsmesser, kein Test): 5 Min 330 W (01.10.), 20 Min 270 W (10.11.), 60 Min 240 W (01.10.).`,
  );
  assert.equal(radBestwerteZeile(radBestwerte([], heute)), null);
  assert.equal(radBestwerteZeile(null), null);
});

test("Die Limiter-Hypothese beim Rad: FTP gegen die besten 5 Minuten", () => {
  const rad = (ftpWatts, p5Watts) => limiterHypothese({ disziplin: "rad", ftpWatts, p5Watts });
  assert.equal(rad(270, 300).art, "decke", `${270 / 300} >= ${RAD_DECKE_AB}`);
  assert.match(rad(270, 300).text, /^Die FTP liegt bei 90 % der besten 5 Minuten der letzten 90 Tage \(300 W, aus Trainingsfahrten/);
  assert.equal(rad(220, 310).art, "schwelle", `${220 / 310} < ${RAD_SCHWELLE_UNTER}`);
  assert.equal(rad(250, 305).art, "ausgeglichen");
  const keinMax = rad(290, 300);
  assert.equal(keinMax.art, "fehlt", `${290 / 300} >= ${RAD_KEIN_MAXIMUM_AB}: kein maximaler Einsatz`);
  assert.match(keinMax.text, /kein maximaler 5-Min-Einsatz/);
  assert.match(keinMax.text, /Zusatztest/);
  assert.equal(rad(270, null).art, "fehlt");
  assert.match(rad(270, null).text, /^Für das Rad fehlt ein Bestwert über 5 Minuten aus den letzten 90 Tagen/);
  assert.equal(rad(null, 300).art, "fehlt");
});

test("Welche Einheiten die Pflege holt: Fahrten ohne Kurve von Garmin und Apple, nie von Strava", () => {
  const e = (id, type, source, deviceWatts = null, date = "2026-11-10", o = {}) => ({ id, date, type, title: "", source, externalId: "1", durationMin: 60, deviceWatts, hatKurve: false, ...o });
  const k = kandidatenFuerKurve([
    e("s1", "Ride", "Strava", true, "2026-11-12"),
    e("g1", "cycling", "Garmin", null, "2026-11-11"),
    e("l1", "running", "Garmin"),
    e("a1", "Radfahren", "Apple Health", null, "2026-11-09"),
    e("w1", "Ride", "Wahoo"),
    e("g2", "cycling", "Garmin", null, "2026-11-08", { hatKurve: true }),
  ]);
  // Bis zum 23.12.2026 kam auch s1 mit: aus Strava-Daten wird nichts mehr gerechnet (lib/stravaGrenze.ts).
  assert.deepEqual(k.map((x) => x.id), ["g1", "a1"]);
  assert.equal(quelleDerKurve("Health Connect"), "apple");
  assert.equal(quelleDerKurve("Strava"), null);
  assert.equal(quelleDerKurve("Wahoo"), null);
});

test("Verdrahtung: Planlauf, beide Chat-Wege, Kontext", () => {
  const route = lies("../app/api/cron/plan-review/route.ts");
  assert.match(route, /pflegeErholung\(userId, planProfil\)[\s\S]{0,600}pflegeLeistungskurven\(userId, \{ bisMs: startedAt \+ LAUF_BUDGET_MS - 120_000 \}\)/);
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const s = lies(datei);
    assert.match(s, /const radBestwerteStand = await getLeistungskurven\([^)]+, shiftIsoDate\(todayIsoZurich\(\), -BESTWERTE_TAGE\)\)/, datei);
    assert.match(s, /vo2maxVerlauf, radBestwerte: radBestwerteStand,/, datei);
  }
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /p5Watts: params\.radBestwerte\?\.p5\?\.watt \?\? null/);
  assert.match(coach, /ftpWatts: schwellen\?\.ftpWatts \?\? null/, "nur eine sichtbare FTP");
  assert.match(coach, /radBestwerteZeile\(params\.radBestwerte\)/);
});

test("Gegen die Datenbank: die Pflege rechnet die Kurven von Garmin und Apple, Laeufe und Strava bleiben", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, activities } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, getLeistungskurven } = await import("../lib/repo.ts");
  const { pflegeLeistungskurven } = await import("../lib/leistungskurvePflege.ts");
  const [u] = await db.insert(users).values({ email: `kurve-${randomUUID()}@test.local`, name: "Rad Test" }).returning();
  try {
    await getAthleteProfile(u.id);
    const heute = "2026-11-17";
    // 60 Minuten im 5-Sekunden-Takt: 20 Min 200 W, 5 Min 320 W, 35 Min 200 W.
    const power = [...Array(240).fill(200), ...Array(60).fill(320), ...Array(420).fill(200)];
    const [fahrtA] = await db
      .insert(activities)
      .values({ userId: u.id, date: "2026-11-15", title: "Ausfahrt", type: "Radfahren", durationMin: 60, source: "Apple Health", avgWatts: 210, workoutSeries: { schrittSek: 5, startAt: "2026-11-15T08:00:00Z", reihen: { power } } })
      .returning();
    // Garmin, aus der Aufzeichnung im Sekundentakt: 40 Min 180 W, 20 Min 240 W.
    const [garmin] = await db
      .insert(activities)
      .values({ userId: u.id, date: "2026-11-16", title: "Rolle", type: "cycling", durationMin: 60, source: "Garmin", externalId: `garmin-${u.id}`, avgWatts: 200, workoutSeries: { schrittSek: 1, startAt: "2026-11-16T08:00:00Z", reihen: { power: [...Array(2400).fill(180), ...Array(1200).fill(240)] } } })
      .returning();
    const [ohneVerlauf] = await db.insert(activities).values({ userId: u.id, date: "2026-11-14", title: "Rolle", type: "Radfahren", durationMin: 45, source: "Apple Health", avgWatts: 180 }).returning();
    const [lauf] = await db.insert(activities).values({ userId: u.id, date: "2026-11-13", title: "Lauf", type: "running", durationMin: 50, source: "Apple Health", avgWatts: 260 }).returning();
    const [strava] = await db.insert(activities).values({ userId: u.id, date: new Date().toISOString().slice(0, 10), title: "Ride", type: "Ride", durationMin: 60, source: "Strava", externalId: "123", avgWatts: 190, deviceWatts: true }).returning();

    // Ohne Luft im Zeitbudget holt die Pflege nichts.
    assert.equal(await pflegeLeistungskurven(u.id, { heute, bisMs: Date.now() - 1 }), "Leistungskurven: 0 gerechnet, 0 ohne brauchbaren Verlauf, 3 offen");
    assert.equal(await pflegeLeistungskurven(u.id, { heute }), "Leistungskurven: 2 gerechnet, 0 ohne brauchbaren Verlauf, 1 offen", "je Lauf zwei, die neuesten zuerst");
    assert.equal(await pflegeLeistungskurven(u.id, { heute }), "Leistungskurven: 0 gerechnet, 1 ohne brauchbaren Verlauf, 0 offen");
    const zeile = async (id) => (await db.select().from(activities).where(eq(activities.id, id)))[0];
    assert.deepEqual((await zeile(fahrtA.id)).leistungskurve, { bestwerte: { 300: 320, 1200: 230, 3600: 210 }, quelle: "apple" });
    assert.deepEqual((await zeile(garmin.id)).leistungskurve, { bestwerte: { 300: 240, 1200: 240, 3600: 200 }, quelle: "garmin" });
    assert.deepEqual((await zeile(ohneVerlauf.id)).leistungskurve, { bestwerte: {}, quelle: "apple" }, "geholt, kein Verlauf: nicht nochmal");
    assert.equal((await zeile(lauf.id)).leistungskurve, null, "ein Lauf mit Laufwatt ist keine Fahrt");
    assert.equal((await zeile(strava.id)).leistungskurve, null, "aus Strava-Daten wird nichts gerechnet, auch nicht mit Leistungsmesser");
    assert.equal(await pflegeLeistungskurven(u.id, { heute }), null, "nichts mehr offen");
    const b = radBestwerte(await getLeistungskurven(u.id, "2026-08-19"), heute);
    assert.equal(b.p5?.watt, 320);
    assert.equal(b.p20?.watt, 240);
    assert.equal(b.fahrten, 2);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
