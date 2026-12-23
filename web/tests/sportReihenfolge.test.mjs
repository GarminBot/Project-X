// Welche Daten zuerst kommen — je Hauptsportart, an EINER Stelle.
//
// Der Anlass (25.10.2026, Fynn): "wenn jemand Rad als Hauptsportart gewaehlt
// hat, kann es stoerend sein, wenn immer zuerst die Laufdaten kommen". In der
// Produktion fuhr ein Radsport-Konto in 90 Tagen 60 Mal Rad und lief 3 Mal —
// und sah auf /analytics zuerst Lauf-Tempo, Lauf-Oekonomie und die
// Laufprognose, auf dem Dashboard "Ø Tempo Laufen: —, kein Lauf".
//
// Die Tabelle ist ein Entscheid (per Rueckfrage, nicht neu aufrollen). Der
// zweite Teil haelt fest, dass Seiten und Coach nur ueber lib/sportreihe.ts
// ordnen — sonst baut die naechste Stelle wieder fest "Laufen, Rad".
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  disziplinReihenfolge,
  disziplinDerEinheit,
  hauptSportBucket,
  kilometerJeSportart,
  kommtVor,
  laufRadFolge,
  ordneNachDisziplin,
  disziplinNamen,
  umfangJeSportart,
  DISZIPLIN_NAME,
} from "../lib/sportreihe.ts";
import { classifySport } from "../lib/trainingLoad.ts";
import { SPORTS } from "../lib/framework.ts";

const quelle = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const vorn = (sport, n, opts) => disziplinReihenfolge(sport, opts).slice(0, n);

test("Reihenfolge je Hauptsportart — der Entscheid vom 25.10.2026", () => {
  assert.deepEqual(vorn("laufsport", 2), ["lauf", "rad"]);
  assert.deepEqual(vorn("radsport", 2), ["rad", "lauf"]);
  assert.deepEqual(vorn("mtb", 2), ["rad", "lauf"]);
  assert.deepEqual(vorn("triathlon", 3), ["lauf", "rad", "schwimmen"], "Triathlon: Laufen zuerst, wie heute");
  assert.deepEqual(vorn("hyrox", 2), ["lauf", "kraft"]);
  assert.deepEqual(vorn("fussball", 4), ["lauf", "fussball", "kraft", "rad"]);
  assert.deepEqual(vorn("mx", 4), ["kraft", "mx", "rad", "lauf"], "MX: Athletik, Motos, Rad, Laufen");
  assert.deepEqual(vorn("ski", 3), ["ski", "lauf", "rad"], "Langlauf-Reihe zuerst, dann Laufen");
  assert.equal(vorn("fitness", 1)[0], "kraft", "Fitness: Athletik zuerst");
});

test("jede der neun Sportarten hat einen Kopf, und jede Liste enthaelt alle Disziplinen genau einmal", () => {
  assert.equal(SPORTS.length, 9);
  const alle = Object.keys(DISZIPLIN_NAME).sort();
  for (const s of SPORTS) {
    const r = disziplinReihenfolge(s.id);
    assert.deepEqual([...r].sort(), alle, s.id);
    assert.equal(new Set(r).size, r.length, s.id);
  }
  // Unbekannt oder leer: keine Ausnahme, Laufen vor Rad wie bisher.
  assert.deepEqual(vorn(null, 2), ["lauf", "rad"]);
  assert.deepEqual(vorn("gibtsnicht", 2), ["lauf", "rad"]);
});

test("Fitness: erst die Zweitsportart, sonst die Stunden der letzten 4 Wochen", () => {
  // Alains Profil: fitness + hyrox, fussball, laufsport → Laufen nach der Athletik.
  assert.deepEqual(vorn("fitness", 2, { zweitsportarten: ["hyrox", "fussball", "laufsport"] }), ["kraft", "lauf"]);
  assert.deepEqual(vorn("fitness", 2, { zweitsportarten: ["radsport"] }), ["kraft", "rad"]);

  const heute = "2026-10-25";
  const rad = (date, min) => ({ type: "cycling", date, durationMin: min });
  const lauf = (date, min) => ({ type: "running", date, durationMin: min });
  assert.deepEqual(vorn("fitness", 3, { heute, einheiten: [rad("2026-10-20", 120), lauf("2026-10-21", 60)] }), ["kraft", "rad", "lauf"]);
  assert.deepEqual(vorn("fitness", 3, { heute, einheiten: [rad("2026-10-20", 60), lauf("2026-10-21", 90)] }), ["kraft", "lauf", "rad"]);
  // Gleichstand und Einheiten ausserhalb des Fensters: Laufen zuerst.
  assert.deepEqual(vorn("fitness", 3, { heute, einheiten: [rad("2026-10-20", 60), lauf("2026-10-21", 60)] }), ["kraft", "lauf", "rad"]);
  assert.deepEqual(vorn("fitness", 3, { heute, einheiten: [rad("2026-09-20", 600), lauf("2026-10-21", 30)] }), ["kraft", "lauf", "rad"], "vor 28 Tagen zaehlt nicht mehr");
  // Die Stunden ueberstimmen nie einen Kopf: ein Radsportler mit vielen Laeufen bleibt Rad zuerst.
  assert.deepEqual(vorn("radsport", 2, { heute, einheiten: [lauf("2026-10-21", 900)] }), ["rad", "lauf"]);
});

test("Zweitsportarten aendern den Kopf der Hauptsportart nicht", () => {
  assert.deepEqual(vorn("laufsport", 2, { zweitsportarten: ["radsport"] }), ["lauf", "rad"]);
  assert.deepEqual(vorn("radsport", 3, { zweitsportarten: ["fitness"] }), ["rad", "lauf", "kraft"]);
});

test("Disziplin einer Einheit: Laufen, Rad, Schwimmen ueber classifySport, der Rest ueber Typ und Titel", () => {
  assert.equal(disziplinDerEinheit({ type: "running" }), "lauf");
  assert.equal(disziplinDerEinheit({ type: "Lauf" }), "lauf");
  assert.equal(disziplinDerEinheit({ type: "virtual_ride" }), "rad");
  assert.equal(disziplinDerEinheit({ type: "E-Bike" }), "rad");
  assert.equal(disziplinDerEinheit({ type: "lap_swimming" }), "schwimmen");
  assert.equal(disziplinDerEinheit({ type: "strength_training" }), "kraft");
  assert.equal(disziplinDerEinheit({ type: "Kraft" }), "kraft");
  assert.equal(disziplinDerEinheit({ type: "Fussball" }), "fussball");
  assert.equal(disziplinDerEinheit({ type: "Sonstiges", title: "Fussballtraining FC" }), "fussball");
  assert.equal(disziplinDerEinheit({ type: "cross_country_skiing_ws" }), "ski");
  assert.equal(disziplinDerEinheit({ type: "Ski" }), "ski");
  assert.equal(disziplinDerEinheit({ type: "Motocross" }), "mx");
  // Was classifySport nicht als Lauf kennt, wird ueber den Titel auch kein Lauf
  // — sonst stuende es im Wochenbalken als Lauf und fehlte im Tempo-Trend.
  assert.equal(disziplinDerEinheit({ type: "Sonstiges", title: "Morning Run" }), null);
  assert.equal(disziplinDerEinheit({ type: "Wandern" }), null);
});

test("Pruefbefunde 25.10.: Motos, Rollski und Pistentage", () => {
  // Die Motos des MX-Kontos in der Produktion: type "other", Titel "<Ort> Mo"
  // (lib/mx.ts) — dieselbe Erkennung wie Trainingslast und Planung.
  assert.equal(disziplinDerEinheit({ type: "other", title: "Rixheim Mo" }), "mx");
  assert.equal(disziplinDerEinheit({ type: "other", title: "Balm bei Guensberg Mo Rennen" }), "mx");
  assert.equal(disziplinDerEinheit({ type: "motorcycling" }), "mx", "nicht ueber 'cycl' beim Rad");
  // "Mo" allein ist auch der Montag — ein Lauf bleibt ein Lauf.
  assert.equal(disziplinDerEinheit({ type: "running", title: "Lauf Mo" }), "lauf");
  assert.equal(disziplinDerEinheit({ type: "Sonstiges", title: "Rollski am Abend" }), "ski");
  assert.equal(disziplinDerEinheit({ type: "Sonstiges", title: "Rollerski Skating" }), "ski");
  assert.equal(disziplinDerEinheit({ type: "resort_skiing_snowboarding_ws" }), null, "Piste ist kein Langlauf");
  assert.equal(disziplinDerEinheit({ type: "Ski", title: "Abfahrt Piste" }), null);
  assert.equal(disziplinDerEinheit({ type: "skate_skiing_ws" }), "ski");
});

test("Langlauf ist kein Lauf — COROS liefert 'Skilanglauf'", () => {
  assert.equal(classifySport("Skilanglauf"), "other");
  assert.equal(classifySport("Langlauf"), "other");
  assert.equal(disziplinDerEinheit({ type: "Skilanglauf" }), "ski");
  // Die Lauf-Woerter selbst bleiben Laeufe.
  assert.equal(classifySport("Lauf"), "run");
  assert.equal(classifySport("trail_running"), "run");
});

test("Umfang: Kilometer stehen je Sportart da, nie als Summe ueber alle", () => {
  const e = (type, distanceKm, durationMin) => ({ type, distanceKm, durationMin });
  const woche = [e("running", 10.4, 60), e("running", 5.1, 30), e("cycling", 61, 150), e("strength_training", 0, 45), e("Yoga", 0, 30)];
  assert.equal(umfangJeSportart(woche), "Laufen 2× 16 km, Rad 1× 61 km, Athletik 1× 45 Min, Sonstiges 1× 30 Min");
  assert.match(umfangJeSportart(woche, disziplinReihenfolge("radsport")), /^Rad 1× 61 km, Laufen 2× 16 km/);
  assert.equal(umfangJeSportart([]), "");
  // Die Kachel hat wenig Platz: die ersten zwei Sportarten mit Weg.
  const namen = disziplinNamen("laufsport");
  assert.equal(kilometerJeSportart(woche, disziplinReihenfolge("laufsport"), namen), "Laufen 16 km · Rad 61 km");
  assert.equal(kilometerJeSportart([e("strength_training", 0, 45)], disziplinReihenfolge("fitness"), namen), "");
  // Kein Leser zaehlt Kilometer ueber alle Einheiten der Woche zusammen.
  for (const datei of ["app/page.tsx", "lib/engines/decision.ts"]) {
    assert.doesNotMatch(quelle(datei), /reduce\(\(\w+, \w+\) => \w+ \+ \w+\.distanceKm/, datei);
  }
});

test("Hilfen: kommtVor, laufRadFolge, ordneNachDisziplin", () => {
  const rad = disziplinReihenfolge("radsport");
  const mx = disziplinReihenfolge("mx");
  assert.equal(kommtVor(rad, "rad", "lauf"), true);
  assert.deepEqual(laufRadFolge(rad), ["ride", "run"]);
  assert.deepEqual(laufRadFolge(mx), ["ride", "run"]);
  assert.deepEqual(laufRadFolge(disziplinReihenfolge("ski")), ["run", "ride"]);
  const zeilen = [{ d: "lauf", n: 1 }, { d: null, n: 2 }, { d: "rad", n: 3 }, { d: "lauf", n: 4 }];
  assert.deepEqual(ordneNachDisziplin(zeilen, (z) => z.d, rad).map((z) => z.n), [3, 1, 4, 2], "stabil, ohne Disziplin am Ende");
});

test("hauptSportBucket kommt aus derselben Tabelle", () => {
  for (const s of SPORTS) {
    const b = hauptSportBucket(s.id);
    if (b === undefined) continue;
    const r = disziplinReihenfolge(s.id);
    assert.equal(laufRadFolge(r)[0], b, `${s.id}: Reihe und Reihenfolge widersprechen sich`);
  }
  assert.equal(hauptSportBucket("fitness", ["laufsport"]), "run");
  assert.equal(hauptSportBucket("fitness", ["radsport"]), "ride");
});

// ── Verhalten an den Stellen, die der Athlet sieht ─────────────────────────
//
// Die Tabelle allein sagt nichts, wenn eine Seite sie nicht benutzt. Deshalb
// hier das gerenderte bzw. berechnete Ergebnis — fuer ein Radsport- und ein
// Laufsport-Profil, jeweils umgekehrt.

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const { renderGarminSnapshot, garminVo2maxZellen } = await import("../lib/garminMetrics.ts");
const { baueWochenvergleich } = await import("../lib/wochenvergleich.ts");
const { computeWeeklyVolume, formatTempo } = await import("../lib/analyticsShaping.ts");
const { sessionVariantenBlock } = await import("../lib/sessionVarianten.ts");
const { eingabenAusHistorie } = await import("../lib/levelRule.ts");
const { berechneTrainingsRealitaet, renderTrainingsRealitaet } = await import("../lib/trainingsRealitaet.ts");
const { SPORT_BEISPIELE, sportBeispiele } = await import("../lib/sportBeispiele.ts");

const vor = (text, a, b) => {
  const i = text.indexOf(a);
  const j = text.indexOf(b);
  assert.ok(i >= 0, `"${a}" fehlt`);
  assert.ok(j >= 0, `"${b}" fehlt`);
  return i < j;
};

test("Uhr-Block und Zonen auf /analytics (gerendert): Radsport Rad zuerst, Laufsport Laufen zuerst", () => {
  const web = fileURLToPath(new URL("..", import.meta.url));
  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/sportReihenfolgeRender.mjs"], { cwd: web, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }));
  const text = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const rad = text(html.panel_radsport);
  const lauf = text(html.panel_laufsport);
  assert.ok(vor(rad, "VO2max Rad", "VO2max Laufen"), "Radsport: VO2max Rad zuerst");
  assert.ok(vor(lauf, "VO2max Laufen", "VO2max Rad"), "Laufsport: VO2max Laufen zuerst");
  assert.ok(vor(rad, "FTP", "Schwellenpuls"), "Radsport: FTP vor den Lauf-Schwellen");
  assert.ok(vor(lauf, "Schwellenpuls", "FTP"), "Laufsport: Lauf-Schwellen vor der FTP");
  assert.ok(vor(rad, "Rad · Längste Fahrt", "Lauf · 5 km"), "Radsport: Rad-Rekorde zuerst");
  assert.ok(vor(lauf, "Lauf · 5 km", "Rad · Längste Fahrt"), "Laufsport: Lauf-Rekorde zuerst");
  assert.ok(vor(rad, "Rennvelo Beta", "Laufschuh Alpha"), "Radsport: Raeder vor Schuhen");
  assert.ok(vor(lauf, "Laufschuh Alpha", "Rennvelo Beta"), "Laufsport: Schuhe vor Raedern");
  // Alltag bleibt hinten, egal welche Sportart.
  assert.ok(vor(rad, "Lauf · 5 km", "Alltag ·"));

  const zr = text(html.zonen_radsport);
  const zl = text(html.zonen_laufsport);
  assert.ok(vor(zr, "Herzfrequenz, Rad", "Herzfrequenz, Laufen") && vor(zr, "Leistung, Rad", "Pace, Laufen"), "Radsport: Rad-Zonen zuerst");
  assert.ok(vor(zl, "Herzfrequenz, Laufen", "Herzfrequenz, Rad") && vor(zl, "Pace, Laufen", "Leistung, Rad"), "Laufsport: Lauf-Zonen zuerst");
});

test("VO2max-Zellen: bei Rad als Hauptsportart Rad zuerst", () => {
  const s = { vo2maxRunning: 53.5, vo2maxCycling: 56, date: "2026-10-25" };
  assert.deepEqual(garminVo2maxZellen(s, "ride").map((z) => z.label), ["VO2max Rad", "VO2max Laufen"]);
  assert.deepEqual(garminVo2maxZellen(s, "run").map((z) => z.label), ["VO2max Laufen", "VO2max Rad"]);
  assert.deepEqual(garminVo2maxZellen(s).map((z) => z.label), ["VO2max Laufen", "VO2max Rad"], "ohne Angabe wie bisher");
});

test("Coach-Kontext, Uhr-Block: dieselbe Folge wie die Seite, die Laufprognose fuer Radfahrer am Ende", () => {
  const snap = {
    date: "2026-10-25",
    erfolgreich: [],
    fehlgeschlagen: [],
    leer: [],
    vo2maxRunning: 53.5,
    vo2maxCycling: 56,
    lactateThresholdHr: 171,
    lactateThresholdPace: 4.5,
    ftpWatts: 242,
    race5kSec: 1260,
    // Die Labels setzt der Sync aus REKORD_ARTEN (lib/garminMetrics.ts).
    bestleistungen: [
      { typeId: 3, label: "Schnellste 5 km", wert: 1290, einheit: "sekunden", datum: "2026-08-17" },
      { typeId: 8, label: "Laengste Fahrt", wert: 114940, einheit: "meter", datum: "2026-08-30" },
    ],
  };
  const rad = renderGarminSnapshot(snap, { reihenfolge: disziplinReihenfolge("radsport") });
  const lauf = renderGarminSnapshot(snap, { reihenfolge: disziplinReihenfolge("laufsport") });
  assert.ok(vor(rad, "VO2max Rad 56", "VO2max Lauf 53.5"));
  assert.ok(vor(lauf, "VO2max Lauf 53.5", "VO2max Rad 56"));
  assert.ok(vor(rad, "FTP 242 W", "Schwellenpuls Lauf 171"));
  assert.ok(vor(lauf, "Schwellenpuls Lauf 171", "FTP 242 W"));
  assert.ok(vor(rad, "FTP 242 W", "Garmin-Prognose (Laufen)"), "Radfahrer: Laufprognose nach den Schwellen");
  assert.ok(vor(lauf, "Garmin-Prognose (Laufen)", "FTP 242 W"), "Laeufer: Prognose wie bisher vor den Schwellen");
  assert.ok(vor(rad, "Laengste Fahrt", "Schnellste 5 km"), "Radfahrer: Rad-Rekorde zuerst");
  // Ohne Reihenfolge: Laufen zuerst wie bisher.
  assert.ok(vor(renderGarminSnapshot(snap), "VO2max Lauf", "VO2max Rad"));
});

test("Dashboard, letzte 7 Tage: die Tempo-Kachel der eigenen Sportart, Farben nach Rang", () => {
  const heute = "2026-10-25";
  const fahrt = (date) => ({ date, durationMin: 120, distanceKm: 60, type: "cycling", title: "Ausfahrt" });
  const lauf = (date) => ({ date, durationMin: 50, distanceKm: 10, type: "running", title: "Lauf" });
  const akt = [fahrt("2026-10-24"), fahrt("2026-10-21"), fahrt("2026-10-15"), lauf("2026-10-22")];
  const r = baueWochenvergleich(akt, heute, { reihenfolge: disziplinReihenfolge("radsport") });
  const kachel = r.kennzahlen.find((k) => /Tempo|Geschwindigkeit/.test(k.label));
  assert.equal(kachel.label, "Ø Geschwindigkeit Rad");
  assert.equal(kachel.wert, "30.0");
  assert.equal(kachel.einheit, "km/h");
  assert.equal(kachel.vorher, "war 30.0 km/h");
  assert.equal(r.reihenfolge[0], "rad", "die Anzeige faerbt Rad voll");
  const l = baueWochenvergleich(akt, heute, { reihenfolge: disziplinReihenfolge("laufsport") });
  assert.equal(l.kennzahlen.find((k) => /Tempo|Geschwindigkeit/.test(k.label)).label, "Ø Tempo Laufen");
  // Ohne Fahrt im Fenster sagt die Rad-Kachel "keine Fahrt", nicht "kein Lauf".
  assert.equal(baueWochenvergleich([], heute, { reihenfolge: disziplinReihenfolge("radsport") }).kennzahlen.find((k) => k.label === "Ø Geschwindigkeit Rad").leer, "keine Fahrt");
  // Kraft heisst Athletik, wie ueberall.
  const k = baueWochenvergleich([{ date: "2026-10-24", durationMin: 45, distanceKm: 0, type: "strength_training", title: "Kraft" }], heute);
  assert.equal(k.sportAnteile[0].label, "Athletik");
  // Dieselbe Zuordnung wie /analytics (disziplinDerEinheit): ein "Sonstiges"
  // mit Lauf-Titel ist auf beiden Seiten "Anderes", die Motos sind Motocross.
  const z = baueWochenvergleich(
    [
      { date: "2026-10-24", durationMin: 40, distanceKm: 8, type: "Sonstiges", title: "Morning Run" },
      { date: "2026-10-23", durationMin: 60, distanceKm: 0, type: "other", title: "Rixheim Mo" },
    ],
    heute,
    { reihenfolge: disziplinReihenfolge("mx") },
  );
  assert.deepEqual(z.sportAnteile.map((a) => a.label).sort(), ["Anderes", "Motocross"]);
});

test("Langlauf: in km/h ueberall, auch in Karte und Coach-Kontext", () => {
  // 15 km in 60 Min = 4:00 min/km. Vorher entschied die Physik (erst unter 3:00 km/h).
  assert.equal(formatTempo(4, "cross_country_skiing_ws"), "15.0 km/h");
  assert.equal(formatTempo(4, "Skilanglauf"), "15.0 km/h");
  assert.equal(formatTempo(5, "running"), "5:00/km", "ein Lauf bleibt Pace");
});

test("Wochenbalken: je Disziplin ein Teil, auch Motos, Matches und Athletik", () => {
  const akt = [
    { date: "2026-10-20", type: "Motocross", title: "Moto", durationMin: 60, distanceKm: 0, avgHr: null, avgPaceMinPerKm: null },
    { date: "2026-10-21", type: "strength_training", title: "Kraft", durationMin: 45, distanceKm: 0, avgHr: null, avgPaceMinPerKm: null },
    { date: "2026-10-22", type: "Sonstiges", title: "Fussballtraining", durationMin: 90, distanceKm: 0, avgHr: null, avgPaceMinPerKm: null },
    { date: "2026-10-23", type: "cycling", title: "Rad", durationMin: 120, distanceKm: 50, avgHr: null, avgPaceMinPerKm: 2.4 },
    { date: "2026-10-24", type: "Wandern", title: "Wanderung", durationMin: 180, distanceKm: 12, avgHr: null, avgPaceMinPerKm: null },
  ];
  const woche = computeWeeklyVolume(akt, "2026-10-25", 1)[0].jeDisziplin;
  assert.deepEqual(Object.keys(woche).sort(), ["andere", "fussball", "kraft", "mx", "rad"]);
  assert.equal(woche.rad.stunden, 2);
  assert.equal(woche.mx.einheiten, 1);
});

test("Planung: Session-Varianten in der Folge des Athleten", () => {
  const lauf = sessionVariantenBlock({ heute: "2026-10-26", level: "amateur", masters: false, radZuerst: false });
  const rad = sessionVariantenBlock({ heute: "2026-10-26", level: "amateur", masters: false, radZuerst: true });
  assert.match(lauf, /Lockere Lauf-\/Rad-Einheit/);
  assert.match(lauf, /: Lauf .*; Rad /);
  assert.match(rad, /Lockere Rad-\/Lauf-Einheit/);
  assert.match(rad, /: Rad .*; Lauf /);
});

test("Planung: eine Rad-Gruppe steht in km/h, nicht in min/km", () => {
  const fahrten = Array.from({ length: 6 }, (_, i) => ({ date: `2026-10-${String(10 + i).padStart(2, "0")}`, type: "cycling", durationMin: 90, distanceKm: 40, avgHr: 125, avgPaceMinPerKm: 2.25 }));
  const text = renderTrainingsRealitaet(berechneTrainingsRealitaet(fahrten, { lthrRide: 160 }, "2026-10-25"));
  assert.match(text, /Median-Tempo 26\.7 km\/h/);
  assert.doesNotMatch(text, /Median-Pace 2:15/);
});

test("Einrichtung: die laengste Strecke kommt aus der eigenen Sportart", () => {
  const akt = [
    { date: "2026-10-20", distanceKm: 80, durationMin: 180, type: "cycling" },
    { date: "2026-10-22", distanceKm: 12, durationMin: 65, type: "running" },
  ];
  assert.equal(eingabenAusHistorie(akt, "2026-10-25", "run").longestKm, 12, "eine Laeuferin: der Lauf, nicht die Radtour");
  assert.equal(eingabenAusHistorie(akt, "2026-10-25", "ride").longestKm, 80);
  assert.equal(eingabenAusHistorie(akt, "2026-10-25").longestKm, 80, "ohne Sportart wie bisher");
});

test("Beispieltexte: jede der neun Sportarten hat jedes Feld, ohne Eszett und ohne «Begleiter»", () => {
  const felder = Object.keys(SPORT_BEISPIELE.laufsport);
  for (const s of SPORTS) {
    const b = SPORT_BEISPIELE[s.id];
    assert.ok(b, `${s.id} fehlt`);
    for (const f of felder) {
      assert.ok(typeof b[f] === "string" && b[f].trim().length > 0, `${s.id}.${f} leer`);
      assert.doesNotMatch(b[f], /ß|Begleiter/, `${s.id}.${f}`);
    }
  }
  // Ein Radfahrer liest keine Lauf-Beispiele mehr.
  for (const f of felder) assert.notEqual(sportBeispiele("radsport")[f], sportBeispiele("laufsport")[f], `radsport.${f} ist noch das Lauf-Beispiel`);
  assert.equal(sportBeispiele(null).wettkampf, "Zürich Marathon", "unbekannt: wie bisher");
});

// ── Verdrahtung: niemand ordnet daneben selbst ─────────────────────────────


test("Seiten, Coach und Werkzeug holen die Reihenfolge aus lib/sportreihe.ts", () => {
  const analytics = quelle("app/analytics/page.tsx");
  assert.match(analytics, /disziplinReihenfolge\(profile\.sport, \{ zweitsportarten: profile\.secondarySports, einheiten: activities, heute: todayIso \}\)/);
  assert.match(analytics, /reihenfolge=\{reihenfolge\}\s*\/>/, "GarminPanel bekommt die Reihenfolge");
  assert.match(analytics, /<ZonenHeute settings=\{schwellen\} reihenfolge=\{reihenfolge\} \/>/);
  assert.match(analytics, /<PerformanceThresholdsForm settings=\{profile\.performanceSettings\} radZuerst=\{radZuerst\} \/>/);
  assert.match(analytics, /radZuerst \? \(\s*<>\s*\{radLeistungAbschnitt\}\s*\{prognoseAbschnitt\}/, "Rad-Leistung vor der Laufprognose");
  // Die alten festen Folgen sind weg.
  assert.doesNotMatch(analytics, /\["alle", "ride", "run"\]/);
  assert.doesNotMatch(analytics, /name: "Laufen",\s*inhalt/);
  assert.doesNotMatch(analytics, /\{ name: "Rad", wert: v\.rad, farbe: "brand" \}/);

  const dashboard = quelle("app/page.tsx");
  assert.match(dashboard, /disziplinReihenfolge\(profile\.sport, \{ zweitsportarten: profile\.secondarySports, einheiten: activities, heute: todayIso \}\)/);
  assert.match(dashboard, /\{ reihenfolge, namen: disziplinNamen\(profile\.sport, profile\.secondarySports\) \}/, "der Wochenvergleich bekommt sie");

  const coach = quelle("lib/coach.ts");
  // Am Zuercher Datum wie die Seiten (Pruefbefund 25.10.).
  assert.match(coach, /disziplinReihenfolge\(profile\.sport, \{ zweitsportarten: profile\.secondarySports, einheiten, heute: todayIsoZurich\(\) \}\)/);
  assert.match(coach, /renderGarminSnapshot\(garmin, \{ ohneTageszaehler: ohneJetzt, nurStabil: ohneJetzt, reihenfolge \}\)/);
  assert.match(coach, /sessionVariantenBlock\(\{[^}]*radZuerst \}\)/);

  const live = quelle("lib/liveGarminTool.ts");
  assert.equal((live.match(/await reihenfolgeFuer\(userId\)/g) ?? []).length, 2, "Profil und Kennzahlen ordnen beide");

  // Pruefbefunde 25.10.: REDs im Zustand mit derselben Vorgabe wie der Coach,
  // die Einrichtung filtert nur, wo sie nach einer Distanz fragt.
  assert.match(quelle("lib/redsLage.ts"), /hauptSportBucket\(hauptSport, zweitsportarten\)/);
  assert.match(quelle("lib/redsLage.ts"), /oekonomieAus\(einheiten, profile\.performanceSettings, profile\.sport, profile\.secondarySports\)/);
  assert.match(quelle("app/einrichten/page.tsx"), /distanzOptionenFuer\(profile\.sport\)\.length > 0 \? hauptSportBucket\(profile\.sport\) : undefined/);
});

test("der Stryd-Riegel bleibt eng: Fussball und Langlauf zaehlen dort nicht als Laeufer", () => {
  // hauptSportBucket zeigt seit dem 25.10. auch Fussball und Langlauf aufs
  // Laufen (Reihenfolge der Daten) — der Riegel darf das nicht erben.
  const tool = quelle("lib/performanceTool.ts");
  assert.match(tool, /const LAUF_MIT_STRYD = new Set\(\["laufsport", "triathlon", "hyrox"\]\);/);
  assert.match(tool, /\.some\(\(sp\) => LAUF_MIT_STRYD\.has\(sp\)\)/);
  assert.doesNotMatch(tool, /hauptSportBucket\(sp\)/);
});

test("die alten Lauf-Beispiele stehen nur noch in lib/sportBeispiele.ts", () => {
  const alt = ["vor dem Longrun essen", "Zürich Marathon", "10x400m", '"Longrun Zone 1-2"', "wie ein Lauf war", "Laufschuhe einpacken", "Bestzeit über 10 km", "Velo statt zusätzlichem Laufen", "Laufschuhe dabei"];
  const dateien = [
    "app/plan/page.tsx",
    "app/profil/page.tsx",
    "components/einrichten/SchrittZiel.tsx",
    "components/einrichten/SchrittPlan.tsx",
    "lib/einrichten.ts",
    "app/verbindungen/page.tsx",
    "components/CoachChat.tsx",
    "app/coach/page.tsx",
    "components/coach/CoachEinstellungen.tsx",
    "lib/briefing.ts",
    "lib/coach.ts",
  ];
  for (const f of dateien) {
    const s = quelle(f);
    for (const a of alt) assert.ok(!s.includes(a), `${f} enthaelt noch "${a}"`);
  }
});
