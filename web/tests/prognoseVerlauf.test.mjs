// Wettkampfprognose im Verlauf (lib/prognoseVerlauf.ts, repo, Analyse-Seite): unsere eigene und
// Garmins Prognose aus gespeicherten Tagen. Neue Tage von Garmin kommen nicht dazu.
//
//  1. das Lesen: nur Tage mit Prognose, nur Datum und vier Zeiten, Unplausibles faellt weg;
//  2. die Ansicht: Achse bis heute, Kennzahlen mit dem 4-Wochen-Vergleich;
//  3. Waechter im Quelltext: die Seite liest ueber die schlanke Funktion.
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

const { bauePrognoseVerlauf, prognoseKennzahlen, deltaText, PROGNOSE_LEER_GRUND, PROGNOSE_MAX_TAGE, PROGNOSE_FENSTER } = await import("../lib/prognoseVerlauf.ts");
const { shiftIsoDate } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, garminMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getGarminPrognosen, getGarminSnapshots } = await import("../lib/repo.ts");

const HEUTE = "2026-09-15";
const tag = (d) => shiftIsoDate(HEUTE, d);

// --- 1. Lesen aus der Datenbank ----------------------------------------------

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `prognose-${id}@test.invalid`, name: "Prognose-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
/** Ein gespeicherter Tag. */
const speichere = (id, date, payload) => db.insert(garminMetrics).values({ userId: id, date, payload: { date, ...payload } });

test("getGarminPrognosen liest nur Tage mit Prognose, aufsteigend, und nur Datum und vier Zeiten", async () => {
  const id = await testkonto();
  try {
    await speichere(id, tag(-3), { vo2maxRunning: 51, race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
    await speichere(id, tag(-1), { trainingStatus: "MAINTAINING", race5kSec: null });
    await speichere(id, tag(-10), { race5kSec: 1350, race10kSec: 2860, raceHalfSec: null, raceMarathonSec: 14300 });
    const verlauf = await getGarminPrognosen(id, tag(-30));
    assert.deepEqual(verlauf, [
      { date: tag(-10), race5kSec: 1350, race10kSec: 2860, raceHalfSec: null, raceMarathonSec: 14300 },
      { date: tag(-3), race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 },
    ]);
    assert.equal((await getGarminPrognosen(id, tag(-5))).length, 1, "die Grenze vonIso greift");
  } finally {
    await weg(id);
  }
});

test("das Plausibilitaets-Band gilt beim LESEN — egal welcher Pfad die Zeile geschrieben hat", async () => {
  const id = await testkonto();
  try {
    // Garmins Zahl steht ungeprueft in den Tagen. Eine in Millisekunden ergaebe
    // sonst "370:33:20" in der Kennzahl, und die Achse skalierte auf 370 Stunden.
    await speichere(id, tag(-4), { race5kSec: 1334000, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
    await speichere(id, tag(-3), { race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
    const verlauf = await getGarminPrognosen(id, tag(-10));
    const vier = verlauf.find((z) => z.date === tag(-4));
    assert.equal(vier.race5kSec, null, "unplausibel: lieber kein Wert als ein falscher");
    assert.equal(vier.race10kSec, 2827, "die uebrigen Felder derselben Zeile bleiben");
    assert.equal(verlauf.find((z) => z.date === tag(-3)).race5kSec, 1334);
  } finally {
    await weg(id);
  }
});

test("getGarminSnapshots begrenzt nach Datum, nicht nach Zeilenzahl", async () => {
  const id = await testkonto();
  try {
    // Ein voller Schnappschuss vor 9 Tagen, dazu acht nachgeladene
    // Prognose-Zeilen dazwischen. Mit einer ZEILENgrenze von 5 waere der
    // volle Tag aus dem Fenster gedraengt worden — auf /analytics waeren
    // VO2max- und Readiness-Verlauf am hinteren Ende stillschweigend kuerzer
    // geworden, obwohl die Daten da sind.
    await speichere(id, tag(-9), { vo2maxRunning: 51, readinessScore: 79 });
    for (let i = 1; i <= 8; i++) await speichere(id, tag(-i), { race5kSec: 1330 + i, nachgeladen: true });
    const zehn = await getGarminSnapshots(id, 10, HEUTE);
    assert.ok(zehn.some((r) => r.date === tag(-9)), "der echte Schnappschuss bleibt im Fenster");
    assert.equal(zehn.length, 9);
    // Die Grenze wirkt weiterhin: fuenf Tage sind fuenf Tage.
    const fuenf = await getGarminSnapshots(id, 5, HEUTE);
    assert.deepEqual(
      fuenf.map((r) => r.date),
      [tag(-1), tag(-2), tag(-3), tag(-4)],
    );
  } finally {
    await weg(id);
  }
});

// --- 2. Die Ansicht -----------------------------------------------------------

test("bauePrognoseVerlauf: lueckenlose Achse bis heute, null an Tagen ohne Eintrag, ein Satz je Tag", () => {
  const zeilen = [
    { date: tag(-5), race5kSec: 1340, race10kSec: 2840, raceHalfSec: 6400, raceMarathonSec: 14200 },
    { date: tag(-1), race5kSec: 1334, race10kSec: null, raceHalfSec: 6384, raceMarathonSec: 14145 },
  ];
  const v = bauePrognoseVerlauf(zeilen, HEUTE, 10);
  assert.equal(v.tage.length, 10);
  assert.equal(v.tage[9], HEUTE);
  assert.equal(v.tage[0], tag(-9));
  assert.equal(v.reihen.length, 4);
  const fuenf = v.reihen.find((r) => r.key === "race5kSec");
  assert.equal(fuenf.werte[4], 1340);
  assert.equal(fuenf.werte[8], 1334);
  assert.equal(fuenf.werte[9], null, "heute ohne Eintrag: Luecke, keine Linie");
  assert.equal(v.reihen.find((r) => r.key === "race10kSec").werte[8], null);
  assert.equal(v.detail[8], "5 km 22:14 · Halbmarathon 1:46:24 · Marathon 3:55:45");
  assert.equal(v.detail[9], "kein Wert", 'ein Tag ohne Eintrag traegt den Text selbst — die Zeile unter dem Bild faengt "" nicht ab');
  assert.equal(v.hatWerte, true);
  const leer = bauePrognoseVerlauf([], HEUTE);
  assert.equal(leer.tage.length, PROGNOSE_MAX_TAGE);
  // PROGNOSE_MAX_TAGE MUSS das laengste Fenster sein — sonst schneidet die
  // Ansicht "6 Monate" auf weniger Tage zu, ohne dass etwas auffaellt. Der
  // Vergleich oben allein ist blind dafuer: er misst gegen dieselbe Konstante.
  assert.equal(PROGNOSE_MAX_TAGE, Math.max(...PROGNOSE_FENSTER.map((f) => f.tage)));
  assert.deepEqual(
    PROGNOSE_FENSTER.map((f) => f.label),
    ["1 Woche", "1 Monat", "4 Monate", "6 Monate"],
  );
  assert.equal(leer.hatWerte, false);
});

test("prognoseKennzahlen: Vergleich mit dem letzten Wert von vor mindestens 28 Tagen, Ton nach Richtung, Stand wenn nicht heute", () => {
  const z = (d, k5) => ({ date: tag(d), race5kSec: k5, race10kSec: null, raceHalfSec: null, raceMarathonSec: null });
  // 30 Tage alt: 1360; 27 Tage alt: 1350 (zu jung fuer den Vergleich); heute: 1334.
  const [k5, k10] = prognoseKennzahlen([z(-30, 1360), z(-27, 1350), z(0, 1334)], HEUTE);
  assert.equal(k5.wert, "22:14");
  assert.equal(k5.datum, HEUTE);
  assert.equal(k5.deltaSek, -26);
  assert.equal(k5.vergleichDatum, tag(-30), "der letzte Eintrag VOR der 28-Tage-Grenze, nicht der naechste danach");
  assert.equal(k5.notiz, "vor 4 Wochen 22:40 · 26 s schneller");
  assert.equal(k5.ton, "gut");
  assert.equal(k10.wert, null, "keine 10-km-Prognose: keine Zahl, keine erfundene");
  assert.equal(k10.notiz, null);

  // Langsamer, und der neueste Wert ist nicht von heute. Der Abstand ist hier
  // 37 Tage — nicht vier Wochen, also wird das Datum genannt statt eine Spanne
  // behauptet, die nicht stimmt.
  const [alt] = prognoseKennzahlen([z(-40, 1300), z(-3, 1425)], HEUTE);
  assert.equal(alt.notiz, "Stand 12.09. · gegenüber 06.08. 21:40 · 2 min 5 s langsamer");

  // Nach einer Luecke (Uhr nicht getragen) ist der Vergleichswert Monate alt.
  // "vor 4 Wochen" waere dann eine Falschaussage ueber den Zeitraum — der
  // Athlet laese einen Fortschritt, den es in vier Wochen nie gab.
  const [lang] = prognoseKennzahlen([z(-106, 1510), z(-5, 1360)], HEUTE);
  assert.match(lang.notiz, /gegenüber 01\.06\. 25:10/);
  assert.doesNotMatch(lang.notiz, /vor 4 Wochen/);
  assert.equal(lang.vergleichDatum, tag(-106));
  // Genau an der Grenze bleibt es bei der kurzen Form.
  assert.match(prognoseKennzahlen([z(-35, 1360), z(0, 1334)], HEUTE)[0].notiz, /vor 4 Wochen/);
  assert.match(prognoseKennzahlen([z(-36, 1360), z(0, 1334)], HEUTE)[0].notiz, /gegenüber/);

  // Springende Werte (zwei Geraete am selben Konto): die Zahl bleibt die
  // gemessene, aber der Vergleichstag wird genannt — sonst sieht ein
  // Geraetewechsel wie ein Formsprung aus.
  const springend = [z(-60, 866), z(-59, 1394), z(-2, 1394), z(0, 866)];
  const [sp] = prognoseKennzahlen(springend, HEUTE);
  assert.equal(sp.wert, "14:26");
  assert.equal(sp.vergleichDatum, tag(-59));
  assert.match(sp.notiz, /gegenüber 18\.07\./);
  assert.equal(alt.ton, "warn");
  // Unter 5 Sekunden: unveraendert, kein Ton.
  const [gleich] = prognoseKennzahlen([z(-35, 1336), z(0, 1334)], HEUTE);
  assert.equal(gleich.notiz, "vor 4 Wochen 22:16 · unverändert");
  assert.equal(gleich.ton, null);
  // Ohne alten Wert: kein Vergleich, aber der Wert steht.
  const [jung] = prognoseKennzahlen([z(-2, 1334)], HEUTE);
  assert.equal(jung.notiz, "Stand 13.09. · noch kein Vergleich von vor 4 Wochen");
  assert.equal(jung.deltaSek, null);
  // Zukunft zaehlt nicht.
  assert.equal(prognoseKennzahlen([z(2, 1000)], HEUTE)[0].wert, null);
  assert.equal(deltaText(-26), "26 s");
  assert.equal(deltaText(125), "2 min 5 s");
  assert.equal(deltaText(120), "2 min");
});

test("ohne Garmins Prognose sagt ein Satz, warum nur unsere dasteht", () => {
  assert.match(PROGNOSE_LEER_GRUND, /Garmin und Strava .*geben sie nicht weiter/);
  assert.match(PROGNOSE_LEER_GRUND, /nur unsere Rechnung/);
});

// --- 3. Waechter im Quelltext ------------------------------------------------

test("die Analyse-Seite liest den Verlauf schlank und rendert den Grund, wenn nichts da ist", () => {
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  // Mit der Sichtgrenze der Seite (lib/sichtgrenze.ts, seit 16.11.2026).
  assert.match(seite, /getGarminPrognosen\(user\.sub, shiftIsoDate\(todayIso, -\(PROGNOSE_MAX_TAGE - 1\)\), bisSicht\)/);
  assert.match(seite, /<PrognoseVerlauf tage=\{prognose\.tage\} reihen=\{prognose\.reihen\} detail=\{prognose\.detail\} wer="Garmins Prognose" \/>/);
  // Den Grund zu BERECHNEN reicht nicht: die Gegenprobe (Ausgabe durch {null}
  // ersetzen) liess den alten Waechter gruen, waehrend der Athlet vor einer
  // leeren Flaeche ohne Erklaerung stand.
  assert.match(seite, /\{prognoseGrund\}/, "der Grund wird auch ausgegeben");
  assert.match(seite, /id="prognose-titel"/);
  assert.match(seite, /info=\{ERKLAERUNG\.wettkampfprognose\(\)\}/);
  // Die Ansicht liest NICHT die vollen Schnappschuesse fuer die Prognose.
  assert.doesNotMatch(seite, /garminVerlauf[^\n]*race5kSec/);
  const komponente = readFileSync(new URL("../components/analytics/klartext/PrognoseVerlauf.tsx", import.meta.url), "utf8");
  assert.match(komponente, /PROGNOSE_FENSTER\.map/);
  assert.match(komponente, /format: "dauer"/);
  const zeitreihe = readFileSync(new URL("../components/analytics/klartext/Zeitreihe.tsx", import.meta.url), "utf8");
  // Die Definitionszeile allein ist kein Beleg: die Gegenprobe (an der
  // Verwendungsstelle wieder netteTicks aufrufen und die Definition stehen
  // lassen) blieb gruen. Geprueft wird deshalb, dass der gewaehlte Ticker
  // auch benutzt wird — und nirgends mehr direkt netteTicks.
  assert.match(zeitreihe, /p\.links\?\.format === "dauer" \? netteZeitTicks : netteTicks/);
  assert.match(zeitreihe, /tickerL\(/, "der gewaehlte Ticker wird aufgerufen");
  assert.match(zeitreihe, /tickerR\(/);
  assert.equal((zeitreihe.match(/[^a-zA-Z]netteTicks\(/g) ?? []).length, 0, "kein direkter netteTicks-Aufruf mehr — sonst waere die Wahl wirkungslos");
  // Der Endwert traegt den Namen nur, wenn es einen gibt: in der Prognose
  // steht die Distanz als Ueberschrift, und "Halbmarathon 1:53:20" lief aus
  // dem viewBox.
  assert.match(zeitreihe, /const text = gross && name/);
  assert.match(komponente, /kurz: ""/);
  assert.match(zeitreihe, /p\.detail\[aktiv\] \|\| "kein Wert"/, "ein leerer Text wird abgefangen, nicht nur null");
});
