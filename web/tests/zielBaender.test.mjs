// Zielwerte fuer Intervalle rechnet der Code (lib/zielBaender.ts, Fynns Delta vom 14.11.2026).
//
// Anlass: bei einem Rad-Konto standen Bossi-Intervalle mit einer Grundlast von 265–275 W und
// Surges von 300–320 W bei einer FTP von 223 W, im Mittel rund 125 % der FTP. Bei einem Laeufer
// beruehrten sich das Schwellen- und das VO2max-Band bei 4:05/km. Die Faelle hier sind die aus
// seinen Gegenproben, die Zahlen stehen nur im Test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zielbaenderAus, zielbaenderBlock, zielwertAuftrag, zielwertBefunde, BOSSI_ANTEILE, RAD_ANTEILE, LAUF_ANTEILE } from "../lib/zielBaender.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { shiftIsoDate } from "../lib/time.ts";

const RAD = zielbaenderAus({ ftpWatts: 223 });
const LAUF = zielbaenderAus({ thresholdPaceMinPerKm: 247 / 60 }); // 4:07/km
const zeile = (title, detail, sessionTyp = "hit", date = "2026-11-21") => ({ date, title, detail, sessionTyp });
const pruefe = (b, z, hauptFamilie) => zielwertBefunde([z], b, { ab: "2026-11-17", hauptFamilie });
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Baender aus dem Test: Rad in Watt, Laufen in Pace, zwei Reizarten ueberlappen nie", () => {
  assert.equal(RAD.lauf, null);
  assert.equal(LAUF.rad, null);
  assert.deepEqual(zielbaenderAus(null), { rad: null, lauf: null });
  assert.deepEqual(zielbaenderAus({ ftpWatts: 0, thresholdPaceMinPerKm: -1 }), { rad: null, lauf: null });
  const r = RAD.rad.baender;
  assert.deepEqual(r.schwelle, { von: 213, bis: 227 });
  assert.deepEqual(r.vo2max, { von: 242, bis: 268 }, "108–120 % von 223 W, die Grenze zur Ueber-Schwelle einen Watt darueber");
  assert.deepEqual(RAD.rad.bossi.grundlast, { von: 239, bis: 250 });
  // Die Reizarten liegen hintereinander: jedes Band beginnt nach dem vorigen.
  const reihe = ["grundlage", "subschwelle", "schwelle", "ueberschwelle", "vo2max", "kurzintervall"];
  for (let i = 1; i < reihe.length; i++) assert.ok(r[reihe[i]].von > r[reihe[i - 1]].bis, `${reihe[i]} beginnt nach ${reihe[i - 1]}`);
  // Laufen: Sekunden je km, die kleinere Zahl ist schneller. Schwelle 99–103 %, VO2max 93–97 %.
  const l = LAUF.lauf.baender;
  assert.deepEqual(l.schwelle, { von: 245, bis: 254 });
  assert.deepEqual(l.vo2max, { von: 230, bis: 240 });
  assert.ok(l.vo2max.bis < l.schwelle.von && l.schwelle.bis < l.subschwelle.von && l.subschwelle.bis < l.grundlage.von);
  assert.equal(l.ueberschwelle, undefined, "beim Laufen nennt das Delta kein Ueber-Schwellen-Band");
  // Die Anteile stehen als Konstanten, nicht in den Saetzen.
  assert.deepEqual(RAD_ANTEILE.vo2max, [1.08, 1.2]);
  assert.deepEqual(LAUF_ANTEILE.vo2max, [0.93, 0.97]);
});

test("Rad: die Faelle aus Fynns Gegenprobe (Bossi zu hoch, Schwelle zu hoch, Grundlage zu hart)", () => {
  const bossi = pruefe(RAD, zeile("VO2max Bossi 5×5 Min", "5×5 Min Bossi: Grundlast 265–275 W, Surges 300–320 W, dazwischen 2:30 locker 130 W"), "rad");
  assert.equal(bossi.length, 1);
  assert.match(bossi[0].text, /265–275 W liegt ausserhalb des gerechneten Bands \(Bossi-Grundlast 239–250 W; aus FTP 223 W\)/);
  assert.match(bossi[0].athletenText, /^Die Wattvorgabe am 21\.11\. passt nicht zu deinem letzten Test \(FTP 223 W\)\./);
  assert.doesNotMatch(bossi[0].athletenText, /Zielbänder|Band/, "der Athlet liest keinen Auftrag ans Modell");
  assert.deepEqual(pruefe(RAD, zeile("VO2max Bossi 5×5 Min", "5×5 Min Bossi: Grundlast 240–250 W, Surges 290–300 W, Pausen 2:30 locker"), "rad"), []);
  assert.match(pruefe(RAD, zeile("Schwelle 3×10 Min", "3×10 Min an der Schwelle 230–240 W", "schwelle"), "rad")[0].text, /\(Schwelle 213–227 W;/);
  assert.match(pruefe(RAD, zeile("Lockere Ausfahrt", "90 Min locker im Grundlagenbereich 170–190 W", "z1z2"), "rad")[0].text, /\(Grundlage 125–167 W;/);
  // Was in seinem Band liegt, bleibt still — auch ueber zwei aneinander grenzende Baender.
  for (const z of [
    zeile("Sweet Spot 2×15 Min", "2×15 Min Sweet Spot bei 200–210 W, 5 Min Pause", "schwelle"),
    zeile("Over-Unders 3×9 Min", "3×(2 Min 212 W / 1 Min 234 W) ×3, dazwischen 5 Min locker", "schwelle"),
    zeile("Over-Unders 3×9 Min", "3×9 Min Over-Unders 213–238 W", "schwelle"),
    zeile("Rønnestad 30/15", "3 Serien 13×30/15 bei 280–300 W, 3 Min Pause"),
    zeile("Lockere Ausfahrt", "90 Min Grundlage 140–160 W, am Ende 4×10 s Sprints 500 W", "z1z2"),
    zeile("Erholung", "45 Min ganz locker 100–120 W", "z1z2"),
    zeile("VO2max 5×4 Min", "5×4 Min bei 250–260 W, Einrollen 15 Min 140 W, Ausrollen 10 Min"),
  ]) {
    assert.deepEqual(pruefe(RAD, z, "rad"), [], `${z.title}: ${z.detail}`);
  }
});

test("Laufen: das Bossi-Band beruehrt die Schwelle nicht mehr, die Schwelle bleibt im Band", () => {
  const vo2 = pruefe(LAUF, zeile("Bossi-VO2max 5×5 Min", "5×5 Min mit Wechseln 3:55–4:05/km, 2:30 Trabpause"), "lauf");
  assert.equal(vo2.length, 1);
  assert.match(vo2[0].text, /3:55–4:05\/km liegt ausserhalb .*VO2max \(3–5 Min, mittlere Leistung\) 3:50–4:00\/km; aus Schwelle 4:07\/km/);
  assert.match(vo2[0].athletenText, /^Die Tempovorgabe am 21\.11\./);
  assert.deepEqual(pruefe(LAUF, zeile("Schwellenlauf 3×8 Min", "3×8 Min Schwelle 4:05–4:15/km, 2 Min Trabpause", "schwelle"), "lauf"), []);
  assert.deepEqual(pruefe(LAUF, zeile("VO2max 4×4 Min", "4×4 Min bei 3:52–3:58/km, 3 Min Trabpause"), "lauf"), []);
  // Nennt ein Satzteil zwei Reizarten, passt eine Zahl in eines ihrer Baender — mit dem Spielraum
  // beim Laufen auch knapp daneben, dazwischen beim Rad nicht (Grundlage bis 167, Schwelle ab 213 W).
  assert.deepEqual(pruefe(LAUF, zeile("Wechsel", "6×3 Min im Wechsel Schwelle und VO2max 3:58/km", "schwelle"), "lauf"), []);
  assert.equal(pruefe(RAD, zeile("Grundlage mit Schwelle", "90 Min Grundlage mit 3×10 Min Schwelle bei 190 W", "schwelle"), "rad").length, 1);
  assert.deepEqual(pruefe(RAD, zeile("Grundlage mit Schwelle", "90 Min Grundlage mit 3×10 Min Schwelle bei 215 W", "schwelle"), "rad"), []);
  // Die Grundlage hat nur die harte Seite: langsamer ist nie zu hart, schneller schon.
  assert.deepEqual(pruefe(LAUF, zeile("Lockerer Dauerlauf", "50 Min locker 5:30–5:50/km", "z1z2"), "lauf"), []);
  assert.equal(pruefe(LAUF, zeile("Lockerer Dauerlauf", "50 Min locker 4:20–4:30/km", "z1z2"), "lauf").length, 1);
  // Watt in einem Lauf sind Stryd-Watt, nicht die FTP: nicht gegen das Rad pruefen.
  assert.deepEqual(pruefe({ rad: RAD.rad, lauf: LAUF.lauf }, zeile("Schwellenlauf", "3×10 Min bei 290 W (Stryd)", "schwelle"), "lauf"), []);
});

test("Produktionsprobe 17.11.2026: keine Fehlalarme bei langsamen lockeren Laeufen, Ueber-Schwelle beim Laufen und «Spitzen»", () => {
  // Ein langsamer Longrun, der die Schwelle nur erwaehnt, ist nicht zu hart.
  assert.deepEqual(pruefe(LAUF, zeile("Longrun locker (Negative Split)", "90 Min deutlich unter der Schwelle, 6:10–6:30/km, zweite Haelfte etwas zuegiger", "z1z2"), "lauf"), []);
  // Steht in einer lockeren Einheit ein harter Teil, gilt trotzdem das Grundlagenband: die Zeile
  // ist als locker getippt und traegt Intensitaet — das soll der Coach sehen.
  assert.equal(pruefe(LAUF, zeile("Lockerer Lauf", "40 Min locker, dann 4×1 Min über der Schwelle 4:00/km", "z1z2"), "lauf").length, 1);
  // Fuer Ueber-Schwellen-Mikrointervalle kennt das Laufen kein Band: kein Urteil statt des Bands daneben.
  assert.deepEqual(pruefe(LAUF, zeile("Schwellenlauf — Über-Schwellen-Mikrointervalle", "8×3 Min leicht über der Schwelle 3:58–4:02/km, 1 Min Trab", "schwelle"), "lauf"), []);
  // Ohne eigenes Wort im Satzteil gilt, was die Zeile nennt: Schwelle, Ueber-Schwelle und
  // Kurzintervalle — beim Laufen ohne Band fuer zwei davon, also kein Urteil.
  assert.deepEqual(pruefe(LAUF, zeile("Schwellenlauf — Über-Schwellen-Mikrointervalle", "8×3 Min bei 3:58–4:02/km, 1 Min Trab", "schwelle"), "lauf"), []);
  // «Spitzen» und «Grundlast» ausserhalb einer Bossi-Einheit sind keine Surges.
  assert.deepEqual(pruefe(RAD, zeile("Über-Schwellen-Mikrointervalle (Rad)", "8×3 Min leicht über der Schwelle 230–240 W, keine Spitzen darüber", "schwelle"), "rad"), []);
  assert.deepEqual(pruefe(RAD, zeile("Über-Schwellen-Mikrointervalle (Rad)", "8×3 Min bei 230–240 W, keine Spitzen darüber", "schwelle"), "rad"), []);
  // Die Reizart steht in der Meldung einmal, auch wenn der Text sie doppelt nennt.
  const b = pruefe(RAD, zeile("Ueber-Schwellen-Mikrointervalle (Rad)", "Über-Schwellen-Mikrointervalle 250 W über der Schwelle", "schwelle"), "rad");
  assert.equal(b.length, 1);
  assert.equal(b[0].text.split("Über-Schwelle 230–241 W").length - 1, 1, b[0].text);
});

test("Eine Klammer gehoert zum Teil davor: das Tempo des Einlaufens ist nicht das der Schwelle (27.12.2026)", () => {
  const harmlos = [
    [LAUF, zeile("Schwelle 3×8 Min", "Cruise-Intervalle: 10 Min locker einlaufen (5:10–5:40/km, kurze, schnelle Schritte), dann 3×8 Min an der Schwelle (4:05–4:14/km), dazwischen 2 Min Trab. 7 Min auslaufen.", "schwelle")],
    [LAUF, zeile("Bossi-Variation", "Bossi-Variation: 10 Min einlaufen (5:10–5:40/km), dann 6×5 Min im VO2max-Band 3:50–4:00/km")],
    [LAUF, zeile("Schwelle 3×8 Min", "10 Min einlaufen, 5:10–5:40/km, dann 3×8 Min an der Schwelle 4:05–4:14/km", "schwelle")],
    [RAD, zeile("Longride mit Block", "90 Min locker, in der zweiten Hälfte 18 Min knapp unter der Schwelle (ca. 200–210 W)", "z1z2")],
  ];
  for (const [b, z] of harmlos) assert.deepEqual(pruefe(b, z, b === RAD ? "rad" : "lauf"), [], z.detail);
  assert.deepEqual(pruefe(RAD, zeile("VO2max 4×4 Min", "4×4 Min VO2max bei 245–260 W, danach 5 Sprints (400–450 W), 10 Min ausrollen"), "rad"), [], "Sprints haben kein Band, auch nicht in der Klammer");
  assert.deepEqual(pruefe(RAD, zeile("Rad VO2max", "15 Min einrollen (120–150 W), 4×4 Min bei 245–260 W"), "rad"), [], "«VO2max.» am Ende des Titels ist keine Abkuerzung wie «max.»");
  // Was in der Klammer steht, wird weiter geprueft, gegen das Band seines Teils.
  const gemischt = pruefe(RAD, zeile("Schwelle und VO2max", "2×10 Min an der Schwelle (245–260 W), dann 4×3 Min VO2max (245–260 W)"), "rad");
  assert.equal(gemischt.length, 1);
  assert.match(gemischt[0].text, /245–260 W liegt ausserhalb des gerechneten Bands \(Schwelle/, "gemessen an der Schwelle, nicht am VO2max daneben");
  assert.match(pruefe(LAUF, zeile("Schwelle 3×8 Min", "10 Min locker einlaufen (5:10–5:40/km), dann 3×8 Min an der Schwelle (3:50–3:55/km)", "schwelle"), "lauf")[0].text, /3:50–3:55\/km liegt ausserhalb des gerechneten Bands \(Schwelle/);
  assert.match(pruefe(LAUF, zeile("Schwelle 4×8 Min", "15 Min einlaufen, 4×8 Min an der Schwelle, Pause 90 s (3:50–3:55/km), 10 Min auslaufen", "schwelle"), "lauf")[0].text, /3:50–3:55\/km/, "die Klammer hinter der Pause meint die Arbeit");
  assert.match(pruefe(RAD, zeile("Longride", "90 Min locker (150–190 W), am Ende 4 Antritte", "z1z2"), "rad")[0].text, /150–190 W/);
  assert.match(pruefe(RAD, zeile("Longride mit Block", "90 Min locker, darin 18 Min knapp unter der Schwelle (230–240 W)", "z1z2"), "rad")[0].text, /230–240 W/, "ueber der Schwelle ist es kein Block darunter");
});

test("Was keinen Zielwert hat, wird nicht geprueft: Tests, Ersatzzeilen, MX, Sprints, Wettkampftempo, Vergangenes", () => {
  assert.deepEqual(pruefe(RAD, zeile("FTP-Test (Rampe)", "Rampe: jede Minute +20 W ab 150 W bis zum Abbruch", "schwelle"), "rad"), [], "Rampe ist Protokoll, der Test hat eigene Regeln");
  assert.deepEqual(pruefe(RAD, zeile("Locker aufs Rad statt «Intervalle»", "60 Min locker 200 W", "z1z2"), "rad"), []);
  assert.deepEqual(pruefe(RAD, zeile("MX Training", "3×20 Min Motos", "hit"), "rad"), []);
  assert.deepEqual(pruefe(RAD, zeile("Antritte", "8×15 s Sprints 600–700 W, lange Pause"), "rad"), []);
  assert.deepEqual(pruefe(LAUF, zeile("Wettkampftempo", "5×1 km im Wettkampftempo 3:45/km"), "lauf"), []);
  assert.deepEqual(zielwertBefunde([zeile("Schwelle", "3×10 Min 240 W", "schwelle", "2026-11-10")], RAD, { ab: "2026-11-17", hauptFamilie: "rad" }), [], "vor `ab`");
  // Ohne Sportart im Titel gilt die Hauptsportart; bei Triathlon nennt der Titel sie.
  assert.deepEqual(pruefe(RAD, zeile("Schwelle 3×10 Min", "3×10 Min 240 W", "schwelle"), null), [], "ohne Sportart kein Bezug");
  assert.equal(pruefe(RAD, zeile("Rad: Schwelle 3×10 Min", "3×10 Min 240 W", "schwelle"), null).length, 1);
});

test("Der Block im Kontext und der Auftrag des Neuaufbaus nennen die Zahlen und den Ausweg", () => {
  const block = zielbaenderBlock({ rad: RAD.rad, lauf: LAUF.lauf });
  assert.match(block, /^## Zielbänder \(gerechnet aus dem letzten Test\)\nRad \(FTP 223 W\): Grundlage 125–167 W · /);
  assert.match(block, /Bossi: Grundlast 239–250 W, Surges 290–301 W \(das Mittel im VO2max-Band\)/);
  assert.match(block, /\nLaufen \(Schwelle 4:07\/km\): Grundlage 4:42–5:19\/km · /);
  assert.match(block, /«Test fällig, Zonen prüfen»/);
  assert.equal(zielbaenderBlock({ rad: null, lauf: null }), "");
  assert.match(zielwertAuftrag(RAD), /ZIELWERTE \(gerechnet\)/);
  assert.equal(zielwertAuftrag({ rad: null, lauf: null }), "");
});

test("/plan, Chat und Neuaufbau pruefen gegen dieselben Baender aus dem Pruef-Kontext", () => {
  const profile = (ps) => ({ sport: "radsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: null, beschwerden: null, performanceSettings: ps });
  const k = baueWochenKontext({ profile: profile({ ftpWatts: 223 }), races: [], heute: "2026-11-17", aktivitaeten: [], krank: false, terminTage: [] });
  assert.deepEqual(k.kontext.zielbaender.rad.baender.schwelle, { von: 213, bis: 227 });
  // Eine unplausible Schwelle (lib/thresholds.ts sichtbareSchwellen) gibt kein Band.
  assert.equal(baueWochenKontext({ profile: profile({ ftpWatts: 5000 }), races: [], heute: "2026-11-17", aktivitaeten: [], krank: false, terminTage: [] }).kontext.zielbaender.rad, null);
  const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: true, laufLeistung: false } };
  const plan = [
    { date: "2026-11-19", title: "VO2max Bossi 5×5 Min", detail: "5×5 Min Bossi: Grundlast 265–275 W, Surges 300–320 W", sessionTyp: "hit", durationMin: 75, arbeitMin: 25 },
    { date: "2026-11-20", title: "Grundlage", detail: "90 Min Grundlage 140–160 W", sessionTyp: "z1z2", durationMin: 90 },
  ];
  const befunde = pruefePlan(plan, OHNE_HISTORIE, k.kontext).filter((b) => b.art === "zielwert");
  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].stufe, "warnung");
  assert.equal(befunde[0].datum, "2026-11-19");
  assert.match(befunde[0].athletenText, /Wattvorgabe am 19\.11\./);
  // Ausgefallene Einheiten und Tage vor heute nicht.
  assert.deepEqual(pruefePlan([{ ...plan[0], outcome: "ausgefallen" }], OHNE_HISTORIE, k.kontext).filter((b) => b.art === "zielwert"), []);
  assert.deepEqual(pruefePlan([{ ...plan[0], date: shiftIsoDate("2026-11-17", -1) }], OHNE_HISTORIE, k.kontext).filter((b) => b.art === "zielwert"), []);
});

test("Verdrahtung: Pruef-Kontext, Pruefung, Neuaufbau, Kontext und Edit-Werkzeug", () => {
  // Seit dem 23.12.2026 mit derselben Sperre wie der Kontext (lib/messbar.ts ohneZielwerteFuer), seit dem
  // 26.12.2026 an allen Stellen mit dem Profil: ein neues Konto ohne Test bekommt keine Zahl (lib/aufnahme.ts).
  assert.match(lies("../lib/planPruefKontext.ts"), /const schwellen = sichtbareSchwellen\(profile\.performanceSettings\);[\s\S]{0,1600}zielbaender: zielbaenderAus\(schwellen, ohneZielwerteFuer\(schwellen, gemessen, heute, profile\)\),/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefeZielwerte\(plan, ctx\)\);/);
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /if \(wochenKontext\.kontext\.zielbaender\) wochenAuftrag \+= zielwertAuftrag\(wochenKontext\.kontext\.zielbaender\);/);
  assert.match(plan, /zielwertBefunde\(r\.workouts, wochenKontext\.kontext\.zielbaender, \{ ab: fenster\.von, hauptFamilie: sportFamilie\(profile\.sport \?\? undefined\) \}\)\.map\(\(b\) => b\.text\)/, "der Zweitversuch zaehlt sie");
  // Eine Rechnung fuer Zielbaender UND Wettkampftempo: «KEINE Pace» und eine Pace im selben Kontext gab es am 26.12.2026.
  assert.match(lies("../lib/coach.ts"), /const ohneWerte = ohneZielwerteFuer\(schwellen, einheiten, todayIsoZurich\(\), profile\);/);
  assert.match(lies("../lib/coach.ts"), /const block = zielbaenderBlock\(zielbaenderAus\(schwellen, ohneWerte\)\);/);
  assert.match(lies("../lib/coach.ts"), /performanceSettings: schwellen \?\? null,/, "der Chat prueft gegen dieselben Schwellen wie der Block");
  const edit = lies("../lib/planEditTool.ts");
  assert.match(edit, /const zielwert = planGeaendert \? await zielwertVerletzt\(userId, operations\) : "";/);
  assert.match(edit, /ACHTUNG, eine Watt- oder Pace-Vorgabe passt nicht zum letzten Test oder nicht zur Pulsgrenze daneben/);
  assert.match(lies("../lib/wochenvertragNetz.ts"), /export async function zielwertVerstoesseAn\(/);
});

test("Validator 25: bei Grundlast mit Spitzen liegt das Mittel im Zielband und die Grundlast darunter", () => {
  // 5-Minuten-Intervall mit drei Spitzen zu 30 s (lib/sessionVarianten.ts): 210 s Grundlast, 90 s Spitze.
  const mittel = (g, s) => (210 * g + 90 * s) / 300;
  const [gVon, gBis] = BOSSI_ANTEILE.grundlast;
  const [sVon, sBis] = BOSSI_ANTEILE.surges;
  const [von, bis] = RAD_ANTEILE.vo2max;
  for (const m of [mittel(gVon, sVon), mittel(gBis, sBis)]) assert.ok(m >= von && m <= bis, `Mittel ${m.toFixed(3)} liegt nicht in ${von}–${bis}`);
  assert.ok(gBis < mittel(gVon, sVon), "auch die hoechste Grundlast liegt unter dem tiefsten Mittel");
});
