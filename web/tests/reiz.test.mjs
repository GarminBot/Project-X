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
  entdoppleReizZeilen,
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
  // Ein VO2max-Format bleibt eines, auch als "schwelle" getippt: 12 Minuten, wie fuer den
  // Masters-Erhalt (lib/masters.ts vo2maxReizMitDosis) — nicht 15 (Pruefer-Befund 11.11.2026).
  const mikro = { sessionTyp: "schwelle", title: "Mikrointervalle 13x30/15", arbeitMin: 13 };
  assert.deepEqual(planDosis(mikro), { art: "vo2max", mindestMin: 12, arbeitMin: 13, dosis: "erreicht" });
  assert.equal(planDosis({ ...mikro, title: "Schwellenlauf 2x15 Min" }).dosis, "darunter", "eine echte Schwelleneinheit braucht 15");
});

test("Ein Leistungstest braucht keine Mindestdosis: er ersetzt die harte Einheit des Tages (R-39)", () => {
  // Ein Rampentest hat acht harte Minuten, und das gibt sein Protokoll vor.
  const rampe = { sessionTyp: "hit", title: "Rampentest auf dem Rad", detail: "", arbeitMin: 8 };
  assert.equal(planDosis(rampe).dosis, "unbekannt");
  assert.equal(planReizZaehlt(rampe), true);
  assert.equal(planDosis({ ...rampe, sessionTyp: "schwelle", title: "Schwellentest Lauf", arbeitMin: 12 }).dosis, "unbekannt");
  assert.equal(planDosis({ ...rampe, title: "FTP-Test 20 Min", arbeitMin: 20 }).dosis, "erreicht");
  assert.equal(planDosis({ ...rampe, title: "VO2max 13×30/15", arbeitMin: 7 }).dosis, "darunter", "eine Serie faerbt weiter nur");
  assert.equal(planDosis({ ...rampe, title: "Locker statt «Rampentest»", sessionTyp: "z1z2" }), null);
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
  // HIIT oder Hyrox: ein hoher Ø-Puls macht nicht die ganze Stunde zum Schwellenreiz —
  // ohne Runden oder Zonen mit Untergrenze ist das "nicht messbar" (Befund 11.11.2026).
  const hiit = zeile({ type: "HIIT", title: "HIIT", durationMin: 60, avgHr: 162, avgPaceMinPerKm: null, distanceKm: null });
  assert.deepEqual(messeEinheit(hiit, nurPuls), { quelle: null, genau: false, anMin: 0, ueberMin: 0 });
  // Mit Zonen, deren Untergrenze bekannt ist, zaehlt die gemessene Zeit.
  const hiitZonen = { ...hiit, pulsZonen: [{ zone: 4, minuten: 9, von: 160 }, { zone: 5, minuten: 4, von: 169 }] };
  assert.deepEqual(messeEinheit(hiitZonen, nurPuls), { quelle: "puls", genau: true, anMin: 9, ueberMin: 4 });
  // Laufen mit hohem Ø-Puls bleibt geschaetzt wie bisher.
  const lauf = zeile({ durationMin: 30, avgHr: 162, avgPaceMinPerKm: null });
  assert.deepEqual(messeEinheit(lauf, nurPuls), { quelle: "puls", genau: false, anMin: 30, ueberMin: 0 });
});

test("Entdopplung: Garmin und Strava sind EINE Einheit — mit der Messung der Zeile, die sie traegt", () => {
  // Pruefer-Befund 11.11.2026: getReizDatenSeit liest roh; die Strava-Kopie ohne Runden
  // zaehlte als geschaetzt, ein Schwellenlauf zweimal.
  const garmin = zeile({ id: "g", date: vor(4), source: "Garmin", startedAt: "07:01", durationMin: 52, distanceKm: 11.2, avgPaceMinPerKm: null, paceZonen: { gedecktSek: sek(52), zonenSek: [sek(22), sek(8), 0, sek(22), 0] } });
  const strava = zeile({ id: "s", date: vor(4), source: "Strava", startedAt: "07:01", durationMin: 50, distanceKm: 11.21, avgPaceMinPerKm: 4.46 });
  const anderer = zeile({ id: "a", date: vor(4), source: "Strava", startedAt: "18:30", durationMin: 30, distanceKm: 5, avgPaceMinPerKm: 6.0 });
  const ein = entdoppleReizZeilen([garmin, strava, anderer], ["Garmin", "Strava"]);
  assert.equal(ein.length, 2, "der Abendlauf bleibt eine eigene Einheit");
  const lauf = ein.find((z) => z.id === "g");
  assert.ok(lauf, "Garmin fuehrt nach der Reihenfolge des Athleten");
  assert.deepEqual(lauf.paceZonen, garmin.paceZonen);
  assert.equal(lauf.avgPaceMinPerKm, 4.46, "was der Garmin-Zeile fehlt, kommt aus der Kopie");
  assert.deepEqual(messeEinheit(lauf, S), { quelle: "pace", genau: true, anMin: 22, ueberMin: 0 });

  // Fuehrt Strava, kommt die Messung trotzdem von der Zeile mit Runden.
  const stravaZuerst = entdoppleReizZeilen([garmin, strava], ["Strava", "Garmin"]);
  assert.deepEqual([stravaZuerst.length, stravaZuerst[0].id, stravaZuerst[0].paceZonen?.gedecktSek], [1, "s", sek(52)]);

  // Verlauf: eine Einheit, ein Reiz — nicht zwei Einheiten, eine davon geschaetzt.
  const v = reizVerlauf({ daten: ein, schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" });
  assert.deepEqual([v.einheiten, v.letzterReiz], [2, vor(4)]);

  // Manuell fuehrt bei Titel und Art, Dauer und Distanz misst das Geraet.
  const manuell = zeile({ id: "m", date: vor(2), source: "Manuell", durationMin: 45, distanceKm: 8, avgHr: null });
  const uhr = zeile({ id: "u", date: vor(2), source: "Garmin", startedAt: "06:40", durationMin: 48, distanceKm: 8.1, avgHr: 151 });
  const m = entdoppleReizZeilen([manuell, uhr], ["Garmin"]);
  assert.deepEqual([m.length, m[0].id, m[0].durationMin, m[0].distanceKm, m[0].avgHr], [1, "m", 48, 8.1, 151]);

  // Ohne Quelle (Tests, alter Lader) wird nichts zusammengefuehrt, und die Reihenfolge bleibt.
  const ohne = [zeile({ id: "x1", date: vor(9) }), zeile({ id: "x2", date: vor(9) })];
  assert.deepEqual(entdoppleReizZeilen(ohne).map((z) => z.id), ["x1", "x2"]);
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

  // Eine geplante harte Zeile mit Dosis, als gemacht bewertet, belegt den Reiz, wo die Messung fehlt.
  const mitPlan = reizVerlauf({
    daten: daten.filter((e) => e.date !== vor(40)),
    plan: [
      { date: vor(10), sessionTyp: "schwelle", arbeitMin: 24, outcome: "gemacht" },
      { date: vor(5), sessionTyp: "hit", arbeitMin: 20, outcome: "ausgefallen" },
      { date: vor(2), sessionTyp: "hit", arbeitMin: 7, outcome: "gemacht" },
    ],
    schwellen: S,
    heute: HEUTE,
    fensterTage: 84,
    ersteEinheit: "2026-01-01",
  });
  assert.deepEqual([mitPlan.letzterReiz, mitPlan.letzteQuelle], [vor(10), "plan"], "ausgefallen und unter der Dosis zaehlen nicht");

  // "teilweise" ist nicht die Dosis, und ohne Bewertung belegt der Plan nichts.
  const halb = reizVerlauf({
    daten: daten.filter((e) => e.date !== vor(40)),
    plan: [
      { date: vor(8), sessionTyp: "schwelle", arbeitMin: 24, outcome: "teilweise" },
      { date: vor(6), sessionTyp: "schwelle", arbeitMin: 24 },
    ],
    schwellen: S,
    heute: HEUTE,
    fensterTage: 84,
    ersteEinheit: "2026-01-01",
  });
  assert.equal(halb.letzterReiz, null, "teilweise und unbewertet zaehlen nicht");

  // Die Messung widerlegt den Plan: am selben Tag ein gemessener lockerer Lauf -> kein Reiz.
  // Ist die Aufzeichnung dagegen nicht messbar (Kraft ohne Puls), belegt der Plan den Reiz.
  const widerlegt = reizVerlauf({
    daten: daten.filter((e) => e.date !== vor(40)),
    plan: [{ date: vor(3), sessionTyp: "hit", arbeitMin: 16, outcome: "gemacht" }],
    schwellen: S,
    heute: HEUTE,
    fensterTage: 84,
    ersteEinheit: "2026-01-01",
  });
  assert.equal(widerlegt.letzterReiz, null, "gemessen locker am selben Tag: der Plan belegt nichts");
  const ohneMessung = reizVerlauf({
    daten: [...daten.filter((e) => e.date !== vor(40)), zeile({ date: vor(12), type: "Kraft", title: "Kraft", avgHr: null, avgPaceMinPerKm: null })],
    plan: [{ date: vor(12), sessionTyp: "hit", arbeitMin: 16, outcome: "gemacht" }],
    schwellen: S,
    heute: HEUTE,
    fensterTage: 84,
    ersteEinheit: "2026-01-01",
  });
  assert.deepEqual([ohneMessung.letzterReiz, ohneMessung.letzteQuelle], [vor(12), "plan"], "nicht messbar: der Plan belegt");

  // Daten erst seit 30 Tagen: "kein Reiz" ist keine Aussage ueber 84 Tage.
  const jung = reizVerlauf({ daten: [locker(vor(20)), locker(vor(3))], schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: vor(30) });
  assert.deepEqual([jung.aussagekraeftig, jung.tageOhne], [false, 30]);

  // Bis vorgestern trainiert, ohne alles aufzuzeichnen (`ohnePauseBis`): was davor fehlt, ist eine Luecke und
  // nie "kein Reiz", auch wenn eine einzelne alte Einheit die Aufzeichnung lueckenlos aussehen laesst.
  const nurDrei = { daten: [locker(vor(80)), locker(vor(2)), locker(vor(1))], schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" };
  const voll = reizVerlauf({ ...nurDrei, ohnePauseBis: null });
  assert.deepEqual([voll.aussagekraeftig, voll.tageOhne, voll.lueckeBis], [true, 84, null], "ohne die Angabe zaehlt das ganze Fenster");
  const luecke = reizVerlauf({ ...nurDrei, ohnePauseBis: vor(2) });
  assert.deepEqual([luecke.aussagekraeftig, luecke.lueckeBis, luecke.datenSeit], [false, vor(2), vor(2)]);
  // Ein gemessener Reiz zaehlt trotzdem, davor wie danach.
  assert.equal(reizVerlauf({ ...nurDrei, daten: [...nurDrei.daten, hart(vor(1))], ohnePauseBis: vor(2) }).letzterReiz, vor(1));
  assert.equal(reizVerlauf({ ...nurDrei, daten: [...nurDrei.daten, hart(vor(40))], ohnePauseBis: vor(2) }).letzterReiz, vor(40));
  // Liegt sie vor dem Fenster, traegt die Aufzeichnung wieder. Ein Tag in der Zukunft gilt nicht.
  const alt = reizVerlauf({ ...nurDrei, ohnePauseBis: vor(84) });
  assert.deepEqual([alt.aussagekraeftig, alt.lueckeBis], [true, null]);
  assert.equal(reizVerlauf({ ...nurDrei, ohnePauseBis: vor(83) }).lueckeBis, vor(83), "der erste Tag des Fensters gehoert dazu");
  assert.equal(reizVerlauf({ ...nurDrei, ohnePauseBis: shiftIsoDate(HEUTE, 1) }).lueckeBis, null);

  // Mehr als die Haelfte nicht messbar (Kraft ohne Puls): nicht aussagekraeftig.
  const kraft = (d) => zeile({ date: d, type: "Kraft", title: "Kraft", avgHr: null, avgPaceMinPerKm: null });
  const unmessbar = reizVerlauf({ daten: [kraft(vor(70)), kraft(vor(40)), kraft(vor(10)), locker(vor(5))], schwellen: S, heute: HEUTE, fensterTage: 84, ersteEinheit: "2026-01-01" });
  assert.deepEqual([unmessbar.messbar, unmessbar.einheiten, unmessbar.aussagekraeftig], [1, 4, false]);
});

test("Verdrahtung: der Lader entdoppelt mit der Quellenfolge des Athleten, die Runden nur fuers Fenster der Kriterien", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const lader = lies("../lib/reizDatenLaden.ts");
  assert.match(lader, /zeilen: entdoppleReizZeilen\(zeilen, quellenFolge\)/, "der Lader gibt die rohen Zeilen weiter");
  assert.match(lader, /rundenAb: shiftIsoDate\(wochenMontag\(heute\), -7 \* KRITERIEN_WOCHEN\)/);
  const repo = lies("../lib/repo.ts");
  assert.match(repo, /a\.source as quelle, a\.started_at as start/, "ohne Quelle und Start entdoppelt nichts");
  assert.match(repo, /a\.duration_min >= \$\{RUNDEN_AB_MIN\} and a\.date >= \$\{rundenAb\} and jsonb_typeof/, "die Runden ohne Fenster");
  // Jeder Aufrufer gibt die Quellenfolge des Athleten mit — sonst fuehrt die Werkseinstellung.
  const dateien = [];
  const lauf = (dir) => {
    for (const n of readdirSync(new URL(dir, import.meta.url))) {
      const p = `${dir}/${n}`;
      if (statSync(new URL(p, import.meta.url)).isDirectory()) lauf(p);
      else if (/\.tsx?$/.test(n) && !n.startsWith("reizDatenLaden.")) dateien.push(p);
    }
  };
  lauf("../lib");
  lauf("../app");
  const aufrufe = dateien.flatMap((d) => [...lies(d).matchAll(/ladeReizDaten\(([^\n]*)/g)].map((m) => ({ d, rest: m[1] })));
  // Vier seit dem 12.11.2026 (bis dahin fuenf, mit dem Nachtlauf lib/planRoll.ts).
  assert.ok(aufrufe.length >= 4, `nur ${aufrufe.length} Aufrufe gefunden`);
  for (const a of aufrufe) assert.match(a.rest, /sourcePriority/, `${a.d}: ladeReizDaten ohne Quellenfolge`);
});
