// Wettkampfprognose im Verlauf (lib/prognoseVerlauf.ts, repo, Analyse-Seite).
//
// Was hier festgehalten wird, in dieser Reihenfolge:
//  1. das tolerante Lesen der Jahres-Antwort (Liste, Umschlag, Einzeltag,
//     Muell, Unplausibles, heute und Zukunft fallen weg, doppeltes Datum);
//  2. die Regel, wann das Nachladen faellig ist — einmal, dann nie wieder,
//     ausser Garmin hatte nichts und die Uhr rechnet inzwischen doch;
//  3. der MERGE in garmin_metrics gegen die echte lokale Datenbank: ein
//     bestehender Wert wird nie ueberschrieben, eine Luecke gefuellt, ein
//     fehlender Tag angelegt — und der schlanke Leser liefert nur Datum und
//     vier Zeiten;
//  4. die Ansicht: Achse bis heute, Kennzahlen mit dem 4-Wochen-Vergleich,
//     der Grund fuer eine leere Ansicht;
//  5. Waechter im Quelltext: der Sync ruft das Nachladen, aber nicht bei
//     `force` und nicht ohne durchgekommene Abfrage; die Seite liest ueber die
//     schlanke Funktion; der Katalog fuehrt den Endpunkt als eingebunden.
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

const {
  lesePrognoseVerlauf,
  nachladeZeitraum,
  prognoseNachladenFaellig,
  lesePrognoseVerlaufStand,
  bauePrognoseVerlauf,
  prognoseKennzahlen,
  prognoseLeerGrund,
  deltaText,
  PROGNOSE_MAX_TAGE,
  PROGNOSE_FENSTER,
  NACHLADEN_TAGE,
  NACHLADEN_WIEDERHOLUNG_MS,
} = await import("../lib/prognoseVerlauf.ts");
const { shiftIsoDate } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, garminMetrics } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { getGarminPrognosen, ergaenzeGarminPrognosen, merkePrognoseVerlaufStand, upsertGarminSnapshot, getConnectionOhneToken, upsertConnection } =
  await import("../lib/repo.ts");

const HEUTE = "2026-09-15";
const tag = (d) => shiftIsoDate(HEUTE, d);

// --- 1. Lesen der Jahres-Antwort ------------------------------------------

test("lesePrognoseVerlauf: Liste, Umschlag und Einzeltag; heute und Zukunft fallen weg; das spaetere Datum gewinnt", () => {
  const liste = [
    { calendarDate: tag(-3), time5K: 1334, time10K: 2827, timeHalfMarathon: 6384, timeMarathon: 14145 },
    { calendarDate: tag(-2), time5K: 1330, time10K: 2820, timeHalfMarathon: 6370, timeMarathon: 14100 },
    { calendarDate: tag(-2), time5K: 1331, time10K: 2821, timeHalfMarathon: 6371, timeMarathon: 14101 }, // doppelt: der spaetere gewinnt
    { calendarDate: HEUTE, time5K: 1300, time10K: 2800, timeHalfMarathon: 6300, timeMarathon: 14000 }, // heute: schreibt der Schnappschuss
    { calendarDate: tag(3), time5K: 1300, time10K: 2800, timeHalfMarathon: 6300, timeMarathon: 14000 }, // Zukunft
  ];
  const bis = tag(-1);
  const { tage, form } = lesePrognoseVerlauf(liste, { bis });
  assert.deepEqual(
    tage.map((t) => t.date),
    [tag(-3), tag(-2)],
  );
  assert.equal(tage[1].race5kSec, 1331);
  assert.equal(tage[0].raceMarathonSec, 14145);
  assert.match(form, /^Liste\[5\]/);

  // Umschlag: dieselbe Liste unter einem Schluessel.
  assert.equal(lesePrognoseVerlauf({ racePredictions: liste }, { bis }).tage.length, 2);
  // Einzeltag in der Form von `latest`.
  assert.equal(lesePrognoseVerlauf({ userId: 1, calendarDate: tag(-5), time5K: 1340 }, { bis }).tage.length, 1);
  // Verschachtelte Zeiten eine Ebene tiefer.
  assert.equal(lesePrognoseVerlauf([{ calendarDate: tag(-4), prediction: { time10K: 2900 } }], { bis }).tage[0].race10kSec, 2900);
});

test("lesePrognoseVerlauf: Muell ergibt nichts, Unplausibles faellt je Feld weg, ein Tag ohne einen einzigen Wert faellt ganz weg", () => {
  const bis = tag(-1);
  for (const muell of [null, undefined, "text", 42, [], {}, [1, 2], [{ ohne: "datum", time5K: 1300 }]]) {
    assert.equal(lesePrognoseVerlauf(muell, { bis }).tage.length, 0, JSON.stringify(muell));
  }
  // 5 Sekunden fuer 5 km ist keine Prognose (andere Einheit), die 10 km bleiben.
  const { tage } = lesePrognoseVerlauf([{ calendarDate: tag(-2), time5K: 5, time10K: 2900 }], { bis });
  assert.equal(tage.length, 1);
  assert.equal(tage[0].race5kSec, null);
  assert.equal(tage[0].race10kSec, 2900);
  // Alle vier unplausibel: der Tag verschwindet, statt als leerer Tag aufzutauchen.
  assert.equal(lesePrognoseVerlauf([{ calendarDate: tag(-2), time5K: 1, time10K: 999999 }], { bis }).tage.length, 0);
  // Gleitkomma wird gerundet.
  assert.equal(lesePrognoseVerlauf([{ calendarDate: tag(-2), time5K: 1334.6 }], { bis }).tage[0].race5kSec, 1335);
});

test("nachladeZeitraum endet gestern und reicht NACHLADEN_TAGE zurueck", () => {
  assert.deepEqual(nachladeZeitraum(HEUTE), { von: tag(-NACHLADEN_TAGE), bis: tag(-1) });
  assert.equal(NACHLADEN_TAGE, 365);
});

// --- 2. Faelligkeit ---------------------------------------------------------

test("prognoseNachladenFaellig: einmal, dann nie wieder — ausser Garmin hatte nichts und die Uhr rechnet jetzt doch", () => {
  const jetzt = Date.parse("2026-09-15T10:00:00Z");
  const vor = (tageZurueck) => new Date(jetzt - tageZurueck * 24 * 3600 * 1000).toISOString();
  assert.equal(prognoseNachladenFaellig(null, jetzt, false), true, "noch nie versucht");
  assert.equal(prognoseNachladenFaellig(undefined, jetzt, true), true);
  assert.equal(prognoseNachladenFaellig({ am: vor(400), ergebnis: "ok" }, jetzt, true), false, "ok bleibt ok, auch nach einem Jahr");
  assert.equal(prognoseNachladenFaellig({ am: vor(2), ergebnis: "leer" }, jetzt, false), false, "leer vor zwei Tagen: warten");
  assert.equal(prognoseNachladenFaellig({ am: vor(8), ergebnis: "leer" }, jetzt, false), true, "leer vor acht Tagen: erneut");
  // Der Kern: "sofort" gilt nur fuer eine AENDERUNG (damals keine Prognose,
  // heute eine). Ohne diese Einschraenkung war die Bedingung bei jedem
  // Athleten dauerhaft wahr, dessen latest-Endpunkt liefert und dessen
  // Jahres-Endpunkt 404 sagt — aus EINEM Abruf wurden rund 32 am Tag.
  assert.equal(
    prognoseNachladenFaellig({ am: vor(0.01), ergebnis: "leer", hattePrognose: false }, jetzt, true),
    true,
    "damals keine Prognose, heute eine: sofort (neue Uhr)",
  );
  assert.equal(
    prognoseNachladenFaellig({ am: vor(0.01), ergebnis: "leer", hattePrognose: true }, jetzt, true),
    false,
    "schon damals eine Prognose und Garmin hatte trotzdem nichts: KEINE Wiederholung — das ist die Endlosschleife",
  );
  assert.equal(
    prognoseNachladenFaellig({ am: vor(0.01), ergebnis: "leer" }, jetzt, true),
    false,
    "alter Stand ohne das Feld gilt als unbekannt: der Wochen-Takt entscheidet, nicht sofort",
  );
  assert.equal(
    prognoseNachladenFaellig({ am: vor(8), ergebnis: "leer" }, jetzt, true),
    true,
    "derselbe alte Stand nach einer Woche: erneut — und schreibt dabei das fehlende Feld",
  );
  assert.equal(prognoseNachladenFaellig({ am: vor(1), ergebnis: "fehler" }, jetzt, true), false, "fehler gestern: warten, auch mit Prognose");
  assert.equal(prognoseNachladenFaellig({ am: vor(7), ergebnis: "unlesbar" }, jetzt, false), true, "genau eine Woche reicht");
  assert.equal(prognoseNachladenFaellig({ am: "kein datum", ergebnis: "fehler" }, jetzt, false), true, "kaputter Zeitstempel: lieber erneut");
  assert.equal(NACHLADEN_WIEDERHOLUNG_MS, 7 * 24 * 3600 * 1000);
});

test("lesePrognoseVerlaufStand liest nur einen gueltigen Stand", () => {
  assert.equal(lesePrognoseVerlaufStand(null), null);
  assert.equal(lesePrognoseVerlaufStand({}), null);
  assert.equal(lesePrognoseVerlaufStand({ prognoseVerlauf: { am: "2026-09-15T00:00:00Z", ergebnis: "irgendwas" } }), null);
  assert.equal(lesePrognoseVerlaufStand({ prognoseVerlauf: { ergebnis: "ok" } }), null, "ohne Zeitstempel");
  const s = lesePrognoseVerlaufStand({ prognoseVerlauf: { am: "2026-09-15T00:00:00Z", ergebnis: "ok", tage: 300 } });
  assert.equal(s?.tage, 300);
});

// --- 3. Merge gegen die echte Datenbank -------------------------------------

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `prognose-${id}@test.invalid`, name: "Prognose-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

async function zeile(id, date) {
  const [r] = await db
    .select({ payload: garminMetrics.payload })
    .from(garminMetrics)
    .where(and(eq(garminMetrics.userId, id), eq(garminMetrics.date, date)));
  return r?.payload ?? null;
}

test("ergaenzeGarminPrognosen fuellt Luecken und legt Tage an, ueberschreibt aber nie einen bestehenden Wert", async () => {
  const id = await testkonto();
  try {
    // D-3: voller Schnappschuss MIT Prognose — muss unveraendert bleiben.
    await upsertGarminSnapshot(id, tag(-3), { date: tag(-3), vo2maxRunning: 51, race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145, erfolgreich: ["Wettkampfprognosen"] });
    // D-2: Schnappschuss OHNE Prognose (explizit null, wie leererSnapshot) — wird gefuellt.
    await upsertGarminSnapshot(id, tag(-2), { date: tag(-2), vo2maxRunning: 51.1, race5kSec: null, race10kSec: null, raceHalfSec: null, raceMarathonSec: null, erfolgreich: ["Trainingsstatus"] });
    // D-1: nur Trainingsstatus, keine Prognose, nichts nachzuladen — darf im Verlauf nicht auftauchen.
    await upsertGarminSnapshot(id, tag(-1), { date: tag(-1), trainingStatus: "MAINTAINING", race5kSec: null });

    const n = await ergaenzeGarminPrognosen(id, [
      { date: tag(-3), race5kSec: 9999, race10kSec: 9999, raceHalfSec: 9999, raceMarathonSec: 9999 }, // Konkurrenzwert: darf NICHT gewinnen
      { date: tag(-2), race5kSec: 1338, race10kSec: 2835, raceHalfSec: null, raceMarathonSec: 14160 }, // fuellt
      { date: tag(-10), race5kSec: 1350, race10kSec: 2860, raceHalfSec: 6450, raceMarathonSec: 14300 }, // neu
    ]);
    assert.equal(n, 3, "drei Zeilen beruehrt (eine davon nur geprueft)");

    const d3 = await zeile(id, tag(-3));
    assert.equal(d3.race5kSec, 1334, "bestehender Wert bleibt");
    assert.equal(d3.raceMarathonSec, 14145);
    assert.equal(d3.vo2maxRunning, 51, "die uebrigen Felder des Schnappschusses bleiben");
    assert.deepEqual(d3.erfolgreich, ["Wettkampfprognosen"]);
    assert.equal(d3.nachgeladen, undefined, "eine bestehende Zeile wird nicht als nachgeladen markiert");

    const d2 = await zeile(id, tag(-2));
    assert.equal(d2.race5kSec, 1338, "Luecke gefuellt");
    assert.equal(d2.raceMarathonSec, 14160);
    assert.equal(d2.raceHalfSec, null, "was auch das Nachladen nicht hat, bleibt null");
    assert.equal(d2.vo2maxRunning, 51.1, "der Rest der Zeile bleibt");
    assert.deepEqual(d2.erfolgreich, ["Trainingsstatus"]);

    const d10 = await zeile(id, tag(-10));
    assert.equal(d10.nachgeladen, true, "neue Zeile traegt die Herkunft");
    assert.equal(d10.race5kSec, 1350);
    assert.equal(d10.date, tag(-10));
    assert.equal(d10.erfolgreich, undefined, "keine erfundene Diagnose");

    // Der schlanke Leser: aufsteigend, nur Tage mit Prognose, nur die vier Zeiten.
    const verlauf = await getGarminPrognosen(id, tag(-30));
    assert.deepEqual(
      verlauf.map((z) => z.date),
      [tag(-10), tag(-3), tag(-2)],
    );
    assert.deepEqual(verlauf[1], { date: tag(-3), race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
    assert.equal(verlauf[2].raceHalfSec, null);
    assert.equal(Object.keys(verlauf[0]).length, 5, "kein voller Schnappschuss");
    // Die Grenze `vonIso` greift.
    assert.equal((await getGarminPrognosen(id, tag(-2))).length, 1);

    // Ein zweiter Lauf mit denselben Tagen aendert nichts (idempotent).
    await ergaenzeGarminPrognosen(id, [{ date: tag(-10), race5kSec: 1, race10kSec: 1, raceHalfSec: 1, raceMarathonSec: 1 }]);
    assert.equal((await zeile(id, tag(-10))).race5kSec, 1350, "auch eine nachgeladene Zeile wird nicht ueberschrieben");
    assert.equal(await ergaenzeGarminPrognosen(id, []), 0);
  } finally {
    await weg(id);
  }
});

test("das Plausibilitaets-Band gilt beim LESEN — egal welcher Pfad die Zeile geschrieben hat", async () => {
  const id = await testkonto();
  try {
    // Der taegliche Schnappschuss schreibt Garmins Zahl ungeprueft. Kaeme
    // time5K dort einmal in Millisekunden, stuende sonst "370:33:20" in der
    // Kennzahl und die Achse skalierte auf 370 Stunden — das Band beim
    // Nachladen allein haette das nie gesehen.
    await upsertGarminSnapshot(id, tag(-4), { date: tag(-4), race5kSec: 1334000, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
    await upsertGarminSnapshot(id, tag(-3), { date: tag(-3), race5kSec: 1334, race10kSec: 2827, raceHalfSec: 6384, raceMarathonSec: 14145 });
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
  const { getGarminSnapshots } = await import("../lib/repo.ts");
  const id = await testkonto();
  try {
    // Ein echter Schnappschuss vor 9 Tagen, dazu acht nachgeladene
    // Prognose-Zeilen dazwischen. Mit einer ZEILENgrenze von 5 waere der
    // echte Tag aus dem Fenster gedraengt worden — auf /analytics waeren
    // VO2max- und Readiness-Verlauf am hinteren Ende stillschweigend kuerzer
    // geworden, obwohl die Daten da sind.
    await upsertGarminSnapshot(id, tag(-9), { date: tag(-9), vo2maxRunning: 51, readinessScore: 79 });
    await ergaenzeGarminPrognosen(
      id,
      [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ date: tag(-i), race5kSec: 1330 + i, race10kSec: null, raceHalfSec: null, raceMarathonSec: null })),
    );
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
test("merkePrognoseVerlaufStand schreibt in connections.meta, ohne die anderen Schluessel zu verlieren", async () => {
  const id = await testkonto();
  try {
    await upsertConnection(id, "garmin", { meta: { autoPushWorkouts: true } });
    await merkePrognoseVerlaufStand(id, { am: "2026-09-15T08:00:00.000Z", ergebnis: "ok", tage: 312, von: tag(-365), bis: tag(-1) });
    const conn = await getConnectionOhneToken(id, "garmin");
    assert.equal(conn.meta.autoPushWorkouts, true, "Read-Merge-Write: der Auto-Push bleibt");
    const stand = lesePrognoseVerlaufStand(conn.meta);
    assert.equal(stand.ergebnis, "ok");
    assert.equal(stand.tage, 312);
    // Ein neuer Stand ersetzt den alten vollstaendig (kein Mischmasch aus zwei Versuchen).
    await merkePrognoseVerlaufStand(id, { am: "2026-09-16T08:00:00.000Z", ergebnis: "leer", tage: 0 });
    const neu = lesePrognoseVerlaufStand((await getConnectionOhneToken(id, "garmin")).meta);
    assert.equal(neu.ergebnis, "leer");
    assert.equal(neu.von, undefined);
    // Ohne Garmin-Verbindung passiert nichts — und nichts wirft.
    const ohne = await testkonto();
    try {
      await merkePrognoseVerlaufStand(ohne, { am: "2026-09-15T08:00:00.000Z", ergebnis: "ok" });
      assert.equal(await getConnectionOhneToken(ohne, "garmin"), undefined, "keine Geisterzeile");
    } finally {
      await weg(ohne);
    }
  } finally {
    await weg(id);
  }
});

// --- 4. Die Ansicht -----------------------------------------------------------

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

test("prognoseLeerGrund nennt den tatsaechlichen Grund und immer den Satz zu Strava", () => {
  const ohneGarmin = prognoseLeerGrund({ garminVerbunden: false, stand: null });
  assert.match(ohneGarmin, /nur Garmin/);
  assert.match(ohneGarmin, /Strava .*nicht über die Schnittstelle/);
  // Seit dem 23.09.2026 steht der Satz UNTER der eigenen Rechnung — er sagt,
  // warum der Reiter "Garmin" fehlt, nicht mehr, dass es keine Prognose gibt.
  assert.match(ohneGarmin, /nur unsere eigene Rechnung/);
  assert.doesNotMatch(ohneGarmin, /bewusst nicht/);
  const nochNicht = prognoseLeerGrund({ garminVerbunden: true, stand: null });
  assert.match(nochNicht, /nächsten Garmin-Abgleich/);
  const leer = prognoseLeerGrund({ garminVerbunden: true, stand: { am: "2026-09-15T08:00:00.000Z", ergebnis: "leer" } });
  assert.match(leer, /keine Wettkampfprognose \(geprüft am 15\.09\.\)/);
  assert.match(leer, /Forerunner 645/);
  const unlesbar = prognoseLeerGrund({ garminVerbunden: true, stand: { am: "2026-09-15T08:00:00.000Z", ergebnis: "unlesbar", form: "Liste[3] von {x}" } });
  assert.match(unlesbar, /Liste\[3\] von \{x\}/);
  const fehler = prognoseLeerGrund({ garminVerbunden: true, stand: { am: "2026-09-14T08:00:00.000Z", ergebnis: "fehler" } });
  assert.match(fehler, /fehlgeschlagen \(14\.09\.\)/);
  // Der Zeitstempel ist UTC. Ein Abruf um 01:30 Ortszeit gehoert auf den
  // heutigen Tag des Athleten, nicht auf den gestrigen in UTC.
  const spaet = { am: "2026-09-15T23:30:00.000Z", ergebnis: "leer" };
  assert.match(prognoseLeerGrund({ garminVerbunden: true, stand: spaet, zone: "Europe/Zurich" }), /geprüft am 16\.09\./);
  assert.match(prognoseLeerGrund({ garminVerbunden: true, stand: spaet }), /geprüft am 15\.09\./, "ohne Zone bleibt es beim UTC-Datum");
  for (const g of [ohneGarmin, nochNicht, leer, unlesbar, fehler]) assert.ok(g.length > 60, g);
});

// --- 5. Waechter im Quelltext ------------------------------------------------

test("der Sync laedt den Verlauf nach — nicht bei force, nicht ohne durchgekommene Abfrage, vor dem Wochenblock", () => {
  const src = readFileSync(new URL("../lib/garminMetrics.ts", import.meta.url), "utf8");
  const aufruf = src.indexOf("await ladePrognoseVerlaufNach(userId, {");
  assert.ok(aufruf > 0, "syncGarminSnapshot ruft ladePrognoseVerlaufNach");
  // Der Aufruf muss IM Block des Riegels stehen, nicht bloss in seiner Naehe:
  // ein Zeichenabstand laesst sich erfuellen, indem man den Block leert und
  // den Aufruf unbedingt danebensetzt. Geprueft wird deshalb der
  // ausgeschnittene Block bis zur schliessenden Klammer auf gleicher Einrueckung.
  const guard = src.lastIndexOf("if (!opts.force && snap.erfolgreich.length > 0 && zusammen.displayName)", aufruf);
  assert.ok(guard > 0, "der Riegel gegen force und tote Sitzung steht vor dem Aufruf");
  const blockEnde = src.indexOf(String.fromCharCode(10) + "  }" + String.fromCharCode(10), guard);
  assert.ok(blockEnde > guard, "der Block hat ein Ende");
  const block = src.slice(guard, blockEnde);
  assert.match(block, /await ladePrognoseVerlaufNach\(/, "der Aufruf steht INNERHALB des Riegels");
  const wochenblock = src.indexOf("const blockFaellig =");
  assert.ok(wochenblock > aufruf, "das Nachladen (ein Abruf) laeuft VOR dem Wochenblock (bis 13 Abrufe)");
  // Der Jahres-Endpunkt mit beiden Datumsgrenzen, wie in der Bibliothek.
  assert.match(src, /racepredictions\/daily\/\$\{opts\.displayName\}/);
  assert.match(src, /fromCalendarDate: von/);
  assert.match(src, /toCalendarDate: bis/);
  // Ein Rate-Limit wird INNEN durchgereicht, damit es nicht als "fehler"
  // verbucht wird und die Wochen-Sperre auf einen Zustand setzt, der in
  // Minuten vorbei ist.
  const fn = src.slice(src.indexOf("export async function ladePrognoseVerlaufNach"), src.indexOf("export async function syncGarminSnapshot"));
  assert.match(fn, /if \(err instanceof GarminRateLimitError\) throw err;/);
  // AUSSEN aber NICHT: der Aufrufer arbeitet sonst mit snapshot = null weiter,
  // und dann fehlt Garmins eigener Ruhepuls fuer diesen Lauf — der
  // Methodenwechsel mitten in der Reihe war die Ursache von "Readiness 7".
  assert.doesNotMatch(block, /throw err/, "ein Rate-Limit beendet den Schnappschuss-Lauf nicht");
  assert.match(block, /prognoseRateLimit = true/);
  assert.match(src, /const blockFaellig = !opts\.force && !prognoseRateLimit/, "der Wochenblock wird nach einem Rate-Limit uebersprungen");
});

test("die Analyse-Seite liest den Verlauf schlank und rendert den Grund, wenn nichts da ist", () => {
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  // Mit der Sichtgrenze der Seite (lib/sichtgrenze.ts, seit 16.11.2026).
  assert.match(seite, /getGarminPrognosen\(user\.sub, shiftIsoDate\(todayIso, -\(PROGNOSE_MAX_TAGE - 1\)\), bisSicht\)/);
  assert.match(seite, /<PrognoseVerlauf tage=\{prognose\.tage\} reihen=\{prognose\.reihen\} detail=\{prognose\.detail\} wer="Garmins Prognose" \/>/);
  assert.match(seite, /prognoseLeerGrund\(\{/);
  // Den Grund zu BERECHNEN reicht nicht: die Gegenprobe (Ausgabe durch {null}
  // ersetzen) liess den alten Waechter gruen, waehrend der Athlet vor einer
  // leeren Flaeche ohne Erklaerung stand.
  assert.match(seite, /\{prognoseGrund\}/, "der Grund wird auch ausgegeben");
  assert.match(seite, /zone: profile\.timezone/, "das Pruefdatum steht in der Zeitzone des Athleten");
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

// --- 6. Das Nachladen AUSGEFUEHRT, nicht nur gelesen -----------------------
//
// Alle fuenf Verzweigungen von ladePrognoseVerlaufNach laufen hier gegen die
// echte lokale Datenbank; nur Garmins Antwort ist eine Attrappe
// (globalThis.__garminRohAny, siehe tests/hook.mjs). Ein Quelltext-Waechter
// haette weder die Verzweigungen noch das festgehalten, was am Ende in
// connections.meta und garmin_metrics steht — und genau dort sass der
// Fehler, der aus EINEM Abruf je Athlet rund 32 am Tag gemacht hat.

test("ladePrognoseVerlaufNach: Erfolg, leer, unlesbar — und die Endlos-Wiederholung ist zu", async () => {
  const { ladePrognoseVerlaufNach } = await import("../lib/garminMetrics.ts");
  const id = await testkonto();
  await upsertConnection(id, "garmin", { externalId: "prognose-test" });
  const rufe = [];
  const antwort = (daten) => {
    globalThis.__garminRohAny = async (_u, pfad, query) => {
      rufe.push({ pfad, query });
      return daten;
    };
  };
  const stand = async () => lesePrognoseVerlaufStand(((await getConnectionOhneToken(id, "garmin"))?.meta) ?? null);

  try {
    // 1) Erfolg: die Tage landen in garmin_metrics, der Stand auf ok.
    antwort([
      { calendarDate: tag(-3), time5K: 1334, timeMarathon: 14145 },
      { calendarDate: tag(-2), time5K: 1330, timeMarathon: 14100 },
    ]);
    const ok = await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    assert.equal(ok?.ergebnis, "ok");
    assert.equal(ok?.tage, 2);
    assert.equal(ok?.hattePrognose, true);
    assert.equal(rufe.length, 1, "genau EIN Abruf");
    assert.match(rufe[0].pfad, /racepredictions\/daily\/wer$/);
    assert.equal(rufe[0].query.fromCalendarDate, shiftIsoDate(HEUTE, -NACHLADEN_TAGE));
    assert.equal(rufe[0].query.toCalendarDate, tag(-1), "bis GESTERN — heute schreibt der Schnappschuss");
    const zeilen = await getGarminPrognosen(id, tag(-10));
    assert.deepEqual(
      zeilen.map((z) => [z.date, z.race5kSec]),
      [
        [tag(-3), 1334],
        [tag(-2), 1330],
      ],
    );

    // 2) "ok" heisst nie wieder: der zweite Lauf ruft Garmin gar nicht.
    rufe.length = 0;
    await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    assert.equal(rufe.length, 0, "ok wird nicht wiederholt");

    // 3) Leer (404 oder leere Liste) bei einem Konto, dessen Schnappschuss
    //    sehr wohl eine Prognose hat — der gemeldete Dauerzustand.
    await merkePrognoseVerlaufStand(id, { am: new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), ergebnis: "fehler" });
    antwort(null);
    const leer = await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    assert.equal(leer?.ergebnis, "leer");
    assert.equal(leer?.hattePrognose, true, "der Schnappschuss-Zustand wird mitgeschrieben");
    assert.equal(rufe.length, 1);

    // DAS IST DER KERN: derselbe Athlet, derselbe Zustand, naechster
    // Schnappschuss — und es wird NICHT erneut abgerufen. Vorher lief hier
    // bei jedem Sync ein Jahresabruf gegen Garmins inoffizielle Schnittstelle.
    rufe.length = 0;
    for (let i = 0; i < 5; i++) {
      await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    }
    assert.equal(rufe.length, 0, "fuenf Schnappschuesse, null Abrufe");

    // 4) Kommt die Prognose NEU dazu (damals keine, heute eine), wird sofort
    //    erneut versucht — die Absicht der Regel bleibt erhalten.
    await merkePrognoseVerlaufStand(id, { am: new Date().toISOString(), ergebnis: "leer", hattePrognose: false });
    rufe.length = 0;
    await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    assert.equal(rufe.length, 1, "neue Uhr: sofort");

    // 5) Antwort da, aber kein Feld lesbar: die FORM landet im Stand, damit
    //    der Feldname belegt statt geraten wird.
    await merkePrognoseVerlaufStand(id, { am: new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), ergebnis: "leer", hattePrognose: true });
    antwort([{ calendarDate: tag(-4), irgendwas: 5 }]);
    const unlesbar = await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: false });
    assert.equal(unlesbar?.ergebnis, "unlesbar");
    assert.match(unlesbar?.form ?? "", /calendarDate/);
    assert.equal(unlesbar?.hattePrognose, false);

    // 6) Ein Abruffehler wird als solcher verbucht, nicht als leer.
    await merkePrognoseVerlaufStand(id, { am: new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), ergebnis: "leer", hattePrognose: true });
    globalThis.__garminRohAny = async () => {
      throw new Error("Netz weg");
    };
    const fehler = await ladePrognoseVerlaufNach(id, { displayName: "wer", heute: HEUTE, snapHatPrognose: true });
    assert.equal(fehler?.ergebnis, "fehler");
    assert.match(fehler?.fehler ?? "", /Netz weg/);
  } finally {
    delete globalThis.__garminRohAny;
    await weg(id);
  }
});

test("Garmins Zeiten als Zeichenkette werden gelesen — genau wie im taeglichen Schnappschuss", () => {
  // findeZahl (lib/garminMetrics.ts, latest-Pfad) nimmt Zeichenketten
  // ausdruecklich an. Ein zweiter Leser derselben Felder mit strengerer
  // Toleranz haette bedeutet: der heutige Stand steht da, der Verlauf bleibt
  // leer — und die Diagnose meldet "unlesbar" fuer Daten, die lesbar sind.
  const { tage } = lesePrognoseVerlauf(
    [{ calendarDate: tag(-2), time5K: "1334", time10K: "2827", timeHalfMarathon: "6384", timeMarathon: "14145" }],
    { bis: tag(-1) },
  );
  assert.equal(tage.length, 1);
  assert.equal(tage[0].race5kSec, 1334);
  assert.equal(tage[0].raceMarathonSec, 14145);
  // Leer und Unsinn bleiben draussen: Number("") ist 0, und 0 waere eine Zeit.
  assert.equal(lesePrognoseVerlauf([{ calendarDate: tag(-2), time5K: "" }], { bis: tag(-1) }).tage.length, 0);
  assert.equal(lesePrognoseVerlauf([{ calendarDate: tag(-2), time5K: "schnell" }], { bis: tag(-1) }).tage.length, 0);
});

test("ein Umschlag mit eigenem Datum verdeckt die Jahresliste nicht", () => {
  // Garmins Antworten tragen oft selbst ein calendarDate. Stand der
  // Einzeltag-Zweig zuerst, wurde genau EIN Tag gelesen, das Ergebnis hiess
  // "ok" — und "ok" heisst "nie wieder versuchen". Ein ganzes Jahr Historie
  // waere so dauerhaft verloren gewesen.
  const umschlag = {
    userProfilePK: 4711,
    calendarDate: tag(-1),
    time5K: 1340,
    racePredictions: [
      { calendarDate: tag(-3), time5K: 1334 },
      { calendarDate: tag(-2), time5K: 1330 },
    ],
  };
  const { tage } = lesePrognoseVerlauf(umschlag, { bis: tag(-1) });
  assert.deepEqual(
    tage.map((t) => t.date),
    [tag(-3), tag(-2)],
  );
  // Ohne Liste bleibt der Einzeltag der Rueckfall — es geht nichts verloren.
  const einzeln = lesePrognoseVerlauf({ calendarDate: tag(-2), time5K: 1334 }, { bis: tag(-1) });
  assert.equal(einzeln.tage.length, 1);
});
test("der Katalog fuehrt den Jahres-Endpunkt als eingebunden, mit der Funktion, die ihn ruft", async () => {
  const { GARMIN_KATALOG } = await import("../lib/garminCatalog.ts");
  const e = GARMIN_KATALOG.find((x) => x.id === "get_race_predictions_history");
  assert.ok(e, "Eintrag da");
  assert.equal(e.status, "eingebunden");
  assert.match(e.verwendetIn ?? "", /ladePrognoseVerlaufNach/);
  assert.equal(e.luecke, null);
  assert.match(e.pfad ?? "", /racepredictions\/daily/);
});
