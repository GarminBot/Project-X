// Was ein Reiz ist und ob er zaehlt (lib/reiz.ts) — Fynns Trainingsdokument vom
// 11.11.2026, 4.2 Punkt 4 (Mindestdosis) und 11.4 (Waechter R-86).
//
// Der bestaetigte Fall: sechs Monate formal "mit VO2max-Formaten" geplant, real rund
// sechs Minuten harte Zeit pro Woche. Und die Messung vom 11.11.: die Pulszonen der
// Uhr zeigten 16 harte Einheiten, nach der Pace lagen 1.9 % der Laufzeit ueber der
// Schwelle. Gemessen wird deshalb an der Steuergroesse der Sportart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ARBEIT_MIN_REGEL,
  ARBEIT_MIN_SCHEMA,
  MINDESTDOSIS_MIN,
  arbeitMinFuer,
  messeEinheit,
  planDosis,
  planReizZaehlt,
  reizSchwellenAus,
  reizVerlauf,
  urteilAusMessung,
} from "../lib/reiz.ts";
import { shiftIsoDate } from "../lib/time.ts";

const HEUTE = "2026-11-11";
const vor = (n) => shiftIsoDate(HEUTE, -n);
const S = reizSchwellenAus({ thresholdPaceMinPerKm: 4.5, ftpWatts: 250, lthrRun: 170, lthrRide: 160 });

/** Eine Zeile, wie getReizDatenSeit sie liefert. */
const zeile = (extra = {}) => ({
  id: extra.id ?? `e-${Math.round(Math.random() * 1e9)}`,
  date: HEUTE,
  type: "Lauf",
  title: "Lauf",
  durationMin: 60,
  distanceKm: 10,
  avgHr: 140,
  avgPaceMinPerKm: 5.8,
  avgWatts: null,
  normalizedWatts: null,
  elevationGainM: null,
  trainingseffektAnaerob: null,
  paceZonen: null,
  pulsRunden: null,
  leistungsZonen: null,
  pulsZonen: null,
  runden: null,
  ...extra,
});
const sek = (min) => min * 60;

test("die Mindestdosis ist das untere Ende der Spannen im Dokument: 15 Min Schwelle, 12 Min VO2max", () => {
  assert.deepEqual(MINDESTDOSIS_MIN, { schwelle: 15, vo2max: 12 });
  const doc = readFileSync(new URL("../docs/TRAININGSWISSENSCHAFT.md", import.meta.url), "utf8");
  assert.match(doc, /Schwellen-Reiz ≥ ~15–25min, VO2max-Reiz ≥ ~12–15min/, "die Zahlen stehen so im Dokument (4.2 Punkt 4)");
});

test("Plan: eine harte Zeile zaehlt erst mit der Dosis — eine 30/15-Serie faerbt, drei fuellen", () => {
  // Das Beispiel des Dokuments: 13x30/15 sind 6.5 Min harte Zeit, drei Serien 19.5.
  assert.deepEqual(planDosis({ sessionTyp: "hit", arbeitMin: 7 }), { art: "vo2max", mindestMin: 12, arbeitMin: 7, dosis: "darunter" });
  assert.equal(planDosis({ sessionTyp: "hit", arbeitMin: 20 }).dosis, "erreicht");
  assert.equal(planDosis({ sessionTyp: "schwelle", arbeitMin: 14 }).dosis, "darunter");
  assert.equal(planDosis({ sessionTyp: "schwelle", arbeitMin: 15 }).dosis, "erreicht");
  // Altbestand ohne Zahl: unbekannt, zaehlt wie bisher.
  assert.equal(planDosis({ sessionTyp: "schwelle", arbeitMin: null }).dosis, "unbekannt");
  assert.equal(planReizZaehlt({ sessionTyp: "schwelle", arbeitMin: null }), true);
  assert.equal(planReizZaehlt({ sessionTyp: "hit", arbeitMin: 7 }), false);
  // Kein Qualitaetstyp: kein Reiz, keine Dosis.
  for (const typ of ["z1z2", "kraft", "ruhe", "wettkampf", "fix", null]) assert.equal(planDosis({ sessionTyp: typ, arbeitMin: 40 }), null);
});

test("arbeitMinFuer: nur fuer harte Typen, ganze Minuten, Unsinn wird null", () => {
  assert.equal(arbeitMinFuer({ sessionTyp: "hit", arbeitMin: 19.5 }), 20);
  assert.equal(arbeitMinFuer({ sessionTyp: "schwelle", arbeitMin: "30" }), 30);
  assert.equal(arbeitMinFuer({ sessionTyp: "z1z2", arbeitMin: 30 }), null, "eine lockere Einheit hat keine Arbeitszeit im Zielband");
  assert.equal(arbeitMinFuer({ sessionTyp: "hit", arbeitMin: -3 }), null);
  assert.equal(arbeitMinFuer({ sessionTyp: "hit", arbeitMin: 900 }), null, "Sekunden statt Minuten");
  assert.equal(arbeitMinFuer({ sessionTyp: "hit" }), null);
  // Schema und Regel nennen das Beispiel des Dokuments und dieselben Zahlen.
  assert.deepEqual(ARBEIT_MIN_SCHEMA.type, ["integer", "null"]);
  assert.match(ARBEIT_MIN_SCHEMA.description, /3 Serien 13x30\/15 s = 19\.5/);
  assert.match(ARBEIT_MIN_REGEL, /ab 15 Minuten, ein VO2max-Reiz erst ab 12 Minuten/);
});

test("Urteil: 12 Min darueber ist VO2max, 15 Min ab der Schwelle ist Schwelle, darunter faerbt es nur", () => {
  const u = (an, ueber) => urteilAusMessung({ quelle: "pace", genau: true, anMin: an, ueberMin: ueber });
  assert.deepEqual([u(0, 12).art, u(0, 12).zaehlt], ["vo2max", true]);
  assert.deepEqual([u(10, 6).art, u(10, 6).zaehlt], ["schwelle", true], "an + darueber zaehlen zusammen fuer die Schwelle");
  assert.deepEqual([u(10, 4).zaehlt, u(10, 4).darunter], [false, true]);
  // Der bestaetigte Fall: rund sechs Minuten harte Zeit pro Woche — kein Reiz.
  assert.deepEqual([u(0, 6).zaehlt, u(0, 6).darunter], [false, true]);
  // Eine Minute Puls-Spitze ist nicht einmal "darunter".
  assert.equal(u(0, 1).darunter, false);
  const nicht = urteilAusMessung({ quelle: null, genau: false, anMin: 0, ueberMin: 0 });
  assert.deepEqual([nicht.art, nicht.zaehlt, nicht.darunter], [null, false, false]);
});

test("Laufen: die Pace der Runden, ohne tragende Runden die Ø-Pace — nie die Pulszonen der Uhr", () => {
  // 3x4 Min schneller als die Schwelle, sauber aus Runden.
  const intervalle = zeile({ durationMin: 45, paceZonen: { gedecktSek: sek(45), zonenSek: [sek(20), sek(10), sek(3), 0, sek(12)] } });
  assert.deepEqual(messeEinheit(intervalle, S), { quelle: "pace", genau: true, anMin: 0, ueberMin: 12 });
  // Runden decken weniger als zwei Drittel: die Ø-Pace der ganzen Einheit (geschaetzt).
  const duenn = zeile({ durationMin: 45, avgPaceMinPerKm: 5.6, paceZonen: { gedecktSek: sek(10), zonenSek: [0, 0, 0, 0, sek(10)] } });
  assert.deepEqual(messeEinheit(duenn, S), { quelle: "pace", genau: false, anMin: 0, ueberMin: 0 });
  // Ein Tempodauerlauf an der Schwelle (4:35/km ueber 30 Min) zaehlt auch geschaetzt.
  assert.deepEqual(messeEinheit(zeile({ durationMin: 30, avgPaceMinPerKm: 4.58 }), S), { quelle: "pace", genau: false, anMin: 30, ueberMin: 0 });
  // Die Pulszonen der Uhr sagen "16 Min Zone 4/5" — das zaehlt beim Laufen mit Schwellenpace NICHT.
  const uhr = zeile({ avgPaceMinPerKm: 6.1, pulsZonen: [{ zone: 4, minuten: 10 }, { zone: 5, minuten: 6 }] });
  assert.equal(urteilAusMessung(messeEinheit(uhr, S)).zaehlt, false);
});

test("Rad: Leistungszonen gegen die FTP (nach Untergrenze oder Coggan-Nummer), sonst NP; ohne FTP der Puls", () => {
  const mitGrenze = zeile({
    type: "Rad",
    durationMin: 90,
    leistungsZonen: [
      { zone: 3, minuten: 50, von: 190 },
      { zone: 4, minuten: 16, von: 226 },
      { zone: 5, minuten: 4, von: 263 },
    ],
  });
  // 226 W = 0.904 FTP -> an der Schwelle; 263 W = 1.05 FTP -> darueber.
  assert.deepEqual(messeEinheit(mitGrenze, S), { quelle: "watt", genau: true, anMin: 16, ueberMin: 4 });
  const nachNummer = zeile({ type: "Rad", durationMin: 90, leistungsZonen: [{ zone: 4, minuten: 10 }, { zone: 6, minuten: 3 }] });
  assert.deepEqual(messeEinheit(nachNummer, S), { quelle: "watt", genau: true, anMin: 10, ueberMin: 3 });
  // Nur Ø-Leistung: 240 W NP = 0.96 FTP ueber 40 Min -> Schwellenreiz (geschaetzt).
  const np = messeEinheit(zeile({ type: "Rad", durationMin: 40, normalizedWatts: 240 }), S);
  assert.deepEqual([np.quelle, np.genau, np.anMin], ["watt", false, 40]);
  // Ohne FTP: Puls gegen den Rad-Schwellenpuls aus den Runden.
  const ohneFtp = reizSchwellenAus({ lthrRide: 160 });
  const puls = zeile({ type: "Rad", durationMin: 60, pulsRunden: { gedecktSek: sek(60), lauf: null, rad: { an: sek(10), ueber: sek(8) } } });
  assert.deepEqual(messeEinheit(puls, ohneFtp), { quelle: "puls", genau: true, anMin: 10, ueberMin: 8 });
});

test("Puls ist der Rueckfall: gegen den EIGENEN Schwellenpuls, Zonen nur mit bekannter Untergrenze", () => {
  const nurPuls = reizSchwellenAus({ lthrRun: 170 });
  // Zonen mit Untergrenze in bpm: 160 = 0.94 LTHR -> an; 169 ist knapp unter 0.99 (168.3)? 169/170 = 0.994 -> darueber.
  const z = zeile({ pulsZonen: [{ zone: 3, minuten: 30, von: 150 }, { zone: 4, minuten: 12, von: 160 }, { zone: 5, minuten: 5, von: 169 }] });
  assert.deepEqual(messeEinheit(z, nurPuls), { quelle: "puls", genau: true, anMin: 12, ueberMin: 5 });
  // Zonen OHNE Untergrenze (Geraetezonen nach Nummer) zaehlen beim Puls nie: dann der Ø-Puls.
  const geraet = zeile({ avgHr: 140, pulsZonen: [{ zone: 4, minuten: 20 }, { zone: 5, minuten: 10 }] });
  assert.deepEqual(messeEinheit(geraet, nurPuls), { quelle: "puls", genau: false, anMin: 0, ueberMin: 0 });
});

test("MX und Fussball: die Moto und das Training sind der Reiz der Sportart; ohne alles 'nicht messbar'", () => {
  const moto = zeile({ type: "other", title: "Balm bei Guensberg Mo", avgHr: null, avgPaceMinPerKm: null });
  assert.equal(messeEinheit(moto, S, "mx").quelle, "sportart");
  assert.equal(urteilAusMessung(messeEinheit(moto, S, "mx")).zaehlt, true);
  assert.equal(messeEinheit(moto, S, "laufsport").quelle, null, "beim Laeufer ist dieselbe Zeile nicht messbar");
  assert.equal(messeEinheit(zeile({ type: "Fussball", title: "Training", avgHr: null, avgPaceMinPerKm: null }), S, "fussball").quelle, "sportart");
  // Kraft ohne Puls: nicht messbar — eine eigene Antwort, nie "kein Reiz".
  const kraft = zeile({ type: "Kraft", title: "Kraft", avgHr: null, avgPaceMinPerKm: null });
  assert.deepEqual(messeEinheit(kraft, reizSchwellenAus(null)), { quelle: null, genau: false, anMin: 0, ueberMin: 0 });
});

test("Verlauf: der letzte Reiz aus Messung ODER Plan; 'kein Reiz' ist nur bei tragender Messung eine Aussage", () => {
  const locker = (d) => zeile({ date: d, durationMin: 50, avgPaceMinPerKm: 5.9, paceZonen: { gedecktSek: sek(50), zonenSek: [sek(30), sek(20), 0, 0, 0] } });
  const hart = (d) => zeile({ date: d, durationMin: 50, paceZonen: { gedecktSek: sek(50), zonenSek: [sek(25), sek(5), 0, sek(20), 0] } });
  const daten = [locker(vor(80)), locker(vor(60)), hart(vor(40)), locker(vor(20)), locker(vor(3))];
  const v = reizVerlauf({ daten, schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" });
  assert.deepEqual([v.letzterReiz, v.letzteQuelle, v.tageOhne, v.aussagekraeftig], [vor(40), "pace", 40, true]);

  // Ohne harte Einheit: 84 Tage ohne Reiz — aussagekraeftig, weil alles gemessen ist und die Daten reichen.
  const ohne = reizVerlauf({ daten: daten.filter((e) => e.date !== vor(40)), schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" });
  assert.deepEqual([ohne.letzterReiz, ohne.tageOhne, ohne.aussagekraeftig], [null, 84, true]);

  // Eine geplante harte Zeile mit Dosis, nicht ausgefallen, belegt den Reiz, wo die Messung fehlt.
  const mitPlan = reizVerlauf({
    daten: daten.filter((e) => e.date !== vor(40)),
    plan: [
      { date: vor(10), sessionTyp: "schwelle", arbeitMin: 24 },
      { date: vor(5), sessionTyp: "hit", arbeitMin: 20, outcome: "ausgefallen" },
      { date: vor(2), sessionTyp: "hit", arbeitMin: 7 },
    ],
    schwellen: S,
    heute: HEUTE,
    fensterTage: 84,
    ersteEinheit: "2026-01-01",
  });
  assert.deepEqual([mitPlan.letzterReiz, mitPlan.letzteQuelle], [vor(10), "plan"], "ausgefallen und unter der Dosis zaehlen nicht");

  // Daten erst seit 30 Tagen: "kein Reiz" ist keine Aussage ueber 84 Tage.
  const jung = reizVerlauf({ daten: [locker(vor(20)), locker(vor(3))], schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: vor(30) });
  assert.deepEqual([jung.aussagekraeftig, jung.tageOhne], [false, 30]);

  // Mehr als die Haelfte nicht messbar (Kraft ohne Puls): nicht aussagekraeftig.
  const kraft = (d) => zeile({ date: d, type: "Kraft", title: "Kraft", avgHr: null, avgPaceMinPerKm: null });
  const unmessbar = reizVerlauf({ daten: [kraft(vor(70)), kraft(vor(40)), kraft(vor(10)), locker(vor(5))], schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" });
  assert.deepEqual([unmessbar.messbar, unmessbar.einheiten, unmessbar.aussagekraeftig], [1, 4, false]);
});
