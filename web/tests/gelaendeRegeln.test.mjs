// Abschnitt 19 (Gelaende) und 5.4.1: die rechnenden Regeln (lib/gelaendeRegeln.ts).
//
// Je Regel ein Fall, der die ZUSAGE prueft, nicht eine Formulierung — und wo
// es heikel ist, rechnet der Test die falsche Fassung daneben, damit die
// Testdaten den Fehler ueberhaupt unterscheiden koennen (siehe "hohle
// Waechter"). Die Verdrahtung in Kontext und Neuaufbau prueft
// gelaendeKontext.test.mjs gegen die lokale Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  abstiegEinheit,
  abstiegKanal,
  beschreibeSpitze,
  einheitenSpitzen,
  gelaendeAuftrag,
  gelaendeFuerFuss,
  gelaendeLage,
  gelaendeLageFuer,
  gelaendeRelevant,
  gelaendeZeilen,
  imGelaende,
  renderDistanzSpitze,
  renderGelaende,
  spitzenGrenze,
  tageNachBelastenderAbfahrt,
  EINSTIEG_M,
  SOCKEL_AB_M,
  SOCKEL_AUF_HM,
} from "../lib/gelaendeRegeln.ts";

const HEUTE = "2026-09-24";
const tag = (n) => {
  const d = new Date(Date.parse(`${HEUTE}T00:00:00Z`) + n * 86_400_000);
  return d.toISOString().slice(0, 10);
};
const lauf = (n, extra = {}) => ({
  date: tag(n),
  type: "Lauf",
  title: `Lauf ${n}`,
  durationMin: 60,
  distanceKm: 10,
  elevationGainM: 50,
  ...extra,
});

// ── R-74d: Abstieg je Einheit ────────────────────────────────────────────────

test("R-74d: gemessen, Rundlauf, Laufband — und sonst unbekannt, weder 0 noch der Aufstieg", () => {
  assert.deepEqual(abstiegEinheit(lauf(0, { elevationLossM: 420 })), { m: 420, herkunft: "gemessen" });
  assert.deepEqual(abstiegEinheit(lauf(0, { elevationGainM: 610, routeStartZielM: 35, hatSpur: true })), { m: 610, herkunft: "rundlauf" });
  assert.deepEqual(abstiegEinheit(lauf(0, { elevationGainM: 610, routeStartZielM: 200, hatSpur: true })), { m: 610, herkunft: "rundlauf" }, "200 m gilt noch");
  assert.equal(abstiegEinheit(lauf(0, { elevationGainM: 610, routeStartZielM: 201, hatSpur: true })), null, "Punkt-zu-Punkt: unbekannt");
  assert.equal(abstiegEinheit(lauf(0, { elevationGainM: 610 })), null, "ohne Spur unbekannt, nicht 0 und nicht 610");
  assert.deepEqual(abstiegEinheit(lauf(0, { type: "treadmill_running", hatSpur: false })), { m: 0, herkunft: "laufband" });
  assert.equal(abstiegEinheit(lauf(0, { type: "treadmill_running", hatSpur: true, elevationGainM: null })), null, "mit Spur ist es kein Band");
  // Gemessen gewinnt vor dem Rundlauf.
  assert.equal(abstiegEinheit(lauf(0, { elevationLossM: 580, elevationGainM: 610, routeStartZielM: 10, hatSpur: true })).herkunft, "gemessen");
});

// ── R-69a, R-72c: die Spitzengrenze ─────────────────────────────────────────

test("R-69a/R-72c: max(1.10 x, +Sockel), nie ueber das Doppelte, ohne Vorgeschichte der Einstieg", () => {
  assert.equal(spitzenGrenze(null, SOCKEL_AUF_HM), EINSTIEG_M);
  assert.equal(spitzenGrenze(0, SOCKEL_AB_M), EINSTIEG_M);
  assert.equal(spitzenGrenze(100, SOCKEL_AUF_HM), 200, "Sockel 250 waere mehr als das Doppelte");
  assert.equal(spitzenGrenze(400, SOCKEL_AUF_HM), 550);
  assert.equal(spitzenGrenze(400, SOCKEL_AB_M), 500);
  assert.equal(spitzenGrenze(1000, SOCKEL_AUF_HM), 1150);
  assert.equal(spitzenGrenze(2000, SOCKEL_AUF_HM), 2200, "ab 1500 Hm traegt der Faktor");
  assert.equal(spitzenGrenze(60, SOCKEL_AUF_HM), EINSTIEG_M, "unter dem Einstieg bleibt der Einstieg");
});

// ── R-81, R-69a, R-72c: Spitzen der letzten 7 Tage (Kriterium 1 in 5.4) ─────

test("R-81: ein Lauf mehr als 10 % ueber dem laengsten der 30 Tage ist eine Spitze — der Wochensprung spielt keine Rolle", () => {
  const historie = [lauf(-40), lauf(-28, { distanceKm: 20 }), lauf(-21, { distanceKm: 18 }), lauf(-14, { distanceKm: 16 })];
  const mit = einheitenSpitzen([...historie, lauf(-2, { distanceKm: 22.5 })], HEUTE);
  assert.equal(mit.length, 1);
  assert.equal(mit[0].art, "distanz");
  assert.equal(mit[0].grenze, 22, "1.10 x 20 km");
  assert.match(beschreibeSpitze(mit[0]), /22.5 km ueber der Grenze 22 km \(laengster Lauf der 30 Tage davor 20 km\)/);
  assert.equal(einheitenSpitzen([...historie, lauf(-2, { distanceKm: 21.9 })], HEUTE).length, 0, "21.9 km liegt darunter");
  // Aelter als 7 Tage zaehlt nicht mehr.
  assert.equal(einheitenSpitzen([...historie, lauf(-8, { distanceKm: 30 })], HEUTE).length, 0);
});

test("R-81: ohne 30 Tage Historie ist nichts eine Spitze (neues Konto)", () => {
  assert.equal(einheitenSpitzen([lauf(-20, { distanceKm: 5 }), lauf(-1, { distanceKm: 15 })], HEUTE).length, 0);
});

test("R-69a und R-72c: Aufstieg und Abstieg einer Einheit ueber ihrer Grenze", () => {
  const historie = [
    lauf(-45, { elevationGainM: 100 }),
    lauf(-25, { elevationGainM: 400, elevationLossM: 400 }),
    lauf(-10, { elevationGainM: 300, routeStartZielM: 20, hatSpur: true }),
  ];
  const s = einheitenSpitzen([...historie, lauf(-1, { elevationGainM: 700, elevationLossM: 690, distanceKm: 10 })], HEUTE);
  assert.deepEqual(
    s.map((x) => [x.art, x.grenze]),
    [
      ["aufstieg", 550],
      ["abstieg", 500],
    ],
  );
  // Knapp darunter: nichts.
  assert.equal(einheitenSpitzen([...historie, lauf(-1, { elevationGainM: 550, elevationLossM: 500 })], HEUTE).length, 0);
});

// ── R-74: Abstiegskanal ──────────────────────────────────────────────────────

test("R-74: Abdeckung nach Minuten, Wochensummen nur aus bekannten Abstiegen", () => {
  const e = [
    lauf(-2, { elevationLossM: 300, durationMin: 90 }),
    lauf(-3, { elevationGainM: 250, routeStartZielM: 50, hatSpur: true, durationMin: 60 }),
    lauf(-9, { elevationGainM: 800, durationMin: 150 }),
    lauf(-10, { type: "Laufband", hatSpur: false, durationMin: 30 }),
  ];
  const k = abstiegKanal(e, HEUTE);
  assert.equal(k.einheiten, 4);
  assert.deepEqual([k.gemessen, k.rundlauf, k.laufband, k.unbekannt], [1, 1, 1, 1]);
  assert.equal(Math.round(k.abdeckung * 100), Math.round((180 / 330) * 100), "180 von 330 Minuten");
  assert.deepEqual(k.wochen, [550, 0, 0, 0], "die 800 Hm ohne Spur zaehlen nicht als Abstieg");
  assert.equal(k.max30.wert, 300);
});

test("R-74: die Abstiegswochen sind Kalenderwochen, der Sonntag davor gehoert zur Vorwoche (07.11.2026)", () => {
  // HEUTE ist Do 24.09., die laufende Woche beginnt am Mo 21.09. (-3). Der
  // Abstieg vom So 20.09. (-4) stand im alten Fenster in "dieser Woche", der
  // vom Mo 14.09. (-10) gehoert mit ihm zur Vorwoche. Alt: [500, 200, 0, 0].
  const k = abstiegKanal([lauf(-4, { elevationLossM: 400 }), lauf(-3, { elevationLossM: 100 }), lauf(-10, { elevationLossM: 200 })], HEUTE);
  assert.deepEqual(k.wochen, [100, 600, 0, 0]);
});

test("R-74b: belastend ab max(300 m, 1.5 x Median der 6 Wochen davor) oder bei neuer Spitze", () => {
  const vorher = [lauf(-30, { elevationLossM: 200 }), lauf(-20, { elevationLossM: 220 }), lauf(-12, { elevationLossM: 240 })];
  // 320 m: ueber 300, und 1.5 x Median 220 = 330 — also nur als neue Spitze belastend.
  const k = abstiegKanal([...vorher, lauf(-1, { elevationLossM: 320 })], HEUTE);
  assert.equal(k.belastend.length, 1);
  assert.equal(k.belastend[0].neueSpitze, true);
  assert.equal(k.letzteNeueSpitze, tag(-1));
  // Gewohnte 230 m (unter dem Maximum, unter 300): nicht belastend.
  const gewohnt = abstiegKanal([...vorher, lauf(-1, { elevationLossM: 230 })], HEUTE);
  assert.equal(gewohnt.belastend.length, 0);
});

test("R-74c/R-80: die drei Tage nach einer belastenden Abfahrt", () => {
  const e = [lauf(-30, { elevationLossM: 250 }), lauf(-20, { elevationLossM: 240 }), lauf(-10, { elevationLossM: 650 })];
  assert.deepEqual([...tageNachBelastenderAbfahrt(e, HEUTE)].sort(), [tag(-9), tag(-8), tag(-7)]);
  // Ein gewohnter Abstieg unter 300 m loest nichts aus.
  assert.equal(tageNachBelastenderAbfahrt([lauf(-30, { elevationLossM: 250 }), lauf(-10, { elevationLossM: 190 })], HEUTE).size, 0);
  // Eine neue Spitze zaehlt erst ab 200 m: 190 statt 150 ist keine belastende Einheit, 220 statt 150 schon.
  assert.equal(tageNachBelastenderAbfahrt([lauf(-30, { elevationLossM: 150 }), lauf(-10, { elevationLossM: 190 })], HEUTE).size, 0);
  assert.equal(tageNachBelastenderAbfahrt([lauf(-30, { elevationLossM: 150 }), lauf(-10, { elevationLossM: 220 })], HEUTE).size, 3);
});

// ── Die Lage und ihre Zeilen ─────────────────────────────────────────────────

const anforderung = (tage, extra = {}) => ({
  name: "Bergtrail",
  date: tag(tage),
  tage,
  priority: "A",
  bereiche: ["fuss"],
  offiziell: { distanzKm: 42, hmAuf: 2300, hmAb: 2300, herkunft: "veranstalter" },
  datei: { distanzKm: 42, hmAuf: 2300, hmAb: 2300, unsicher: false },
  hmProKm: 55,
  hoechsterPunkt: null,
  steilheit: { auf: { laufbar: 8, steil: 5, sehrSteil: 1.5 }, ab: { laufbar: 7, steil: 5, sehrSteil: 1 } },
  groessterAnstieg: { vonM: 0, bisM: 5000, laengeM: 5000, hm: 900, steigungProzent: 18 },
  groessteAbfahrt: { vonM: 30000, bisM: 36000, laengeM: 6000, hm: 860, steigungProzent: -14 },
  alteDatei: false,
  ...extra,
});
const trailHistorie = [
  lauf(-40, { elevationGainM: 300, elevationLossM: 300, durationMin: 100 }),
  lauf(-33, { elevationGainM: 350, routeStartZielM: 30, hatSpur: true, durationMin: 110 }),
  lauf(-26, { elevationGainM: 380, elevationLossM: 370, durationMin: 115 }),
  lauf(-19, { elevationGainM: 400, routeStartZielM: 12, hatSpur: true, durationMin: 120 }),
  lauf(-12, { elevationGainM: 420, elevationLossM: 410, durationMin: 125 }),
  lauf(-5, { elevationGainM: 440, routeStartZielM: 40, hatSpur: true, durationMin: 130 }),
];

test("R-72b/R-73a: das Abfahrts-Ziel ist die halbe Rennabfahrt, mit Fenster und ehrlichem Stand", () => {
  const l = gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: anforderung(56) });
  const z = gelaendeZeilen(l).join("\n");
  // Rennen in 56 Tagen (19.11.), A-Rennen, Taper ab 14 Tagen: spaetestens 05.11., am besten 21–14 Tage vorher.
  assert.match(z, /halbe Rennabfahrt = 430 m am Stueck, spaetestens Do 05\.11\., am besten zwischen Do 29\.10\. und Do 05\.11\. — /);
  assert.match(z, /die 6 Wochen zeigen 440 m in einer Einheit/, "erreicht — mit dem Vorbehalt 'am Stueck'");
  assert.match(z, /naechste Spitze hoechstens 540 m/, "440 m + 100 m");
  // Die grosse Mehrheit der Minuten ist bekannt: keine Nachfrage.
  assert.doesNotMatch(z, /Abdeckung unter 80 %/);
});

test("R-72e/f: Auffrischen nach 14 Tagen, ungewohnt nach 4 Wochen — und bei Abdeckung unter 80 % fragen statt melden", () => {
  const lange = [lauf(-35, { elevationLossM: 500, durationMin: 60 }), lauf(-3, { elevationGainM: 20, durationMin: 60 })];
  const l = gelaendeLage({ einheiten: lange, heute: HEUTE, level: "amateur", anforderung: anforderung(49) });
  const z = gelaendeZeilen(l).join("\n");
  assert.match(z, /Auffrischen \(R-72e\): in den letzten 14 Tagen keine Einheit mit mindestens 215 m/);
  assert.match(z, /Gewoehnung \(R-72f\): seit mindestens 4 Wochen/);
  assert.match(z, /nachfragen, welche Abfahrten er gelaufen ist/, "die Haelfte der Minuten ist unbekannt");
  // Mit einer frischen Abfahrt: kein Auffrischen, keine Ungewohnheit.
  const frisch = gelaendeLage({ einheiten: [...lange, lauf(-6, { elevationLossM: 300, durationMin: 600 })], heute: HEUTE, level: "amateur", anforderung: anforderung(49) });
  const zf = gelaendeZeilen(frisch).join("\n");
  assert.doesNotMatch(zf, /Auffrischen/);
  assert.doesNotMatch(zf, /Gewoehnung/);
});

test("R-73: im Taper die Deckel, in den letzten 4 Tagen 150 m", () => {
  const z10 = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: anforderung(12) })).join("\n");
  assert.match(z10, /Taper \(R-73b\): ab jetzt keine neue Abstiegsspitze, keine Einheit ab 430 m/);
  assert.doesNotMatch(z10, /Abfahrts-Ziel/, "im Taper wird nichts mehr aufgebaut");
  const z3 = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: anforderung(3) })).join("\n");
  assert.match(z3, /Letzte 4 Tage: keine geplante Bergab-Einheit, unvermeidliche Abfahrten hoechstens 150 m/);
  // Einsteiger: Taper 7 Tage, der Deckel beginnt trotzdem bei 10.
  const e = gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "einsteiger", anforderung: anforderung(12) });
  assert.equal(e.rennen.taperAb, 10);
});

test("R-73h: nach einem Rennen mit mindestens 1000 m Abstieg 7 Tage, ab 5000 m oder 100 km 14", () => {
  const vergangen = (tageHer, hmAb, km) => ({
    rennen: { name: "Vorrennen", date: tag(-tageHer), priority: "B" },
    anforderung: { ...anforderung(-tageHer), offiziell: { distanzKm: km, hmAuf: hmAb, hmAb, herkunft: "veranstalter" } },
  });
  const z = (v) => gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: null, vergangene: [v] })).join("\n");
  assert.match(z(vergangen(3, 1200, 30)), /Nach dem Rennen \(R-73h\): Vorrennen am [A-Z][a-z] 21\.09\. mit 1200 m Abstieg — bis [A-Z][a-z] 28\.09\./);
  assert.doesNotMatch(z(vergangen(8, 1200, 30)), /Nach dem Rennen/, "7 Tage vorbei");
  assert.match(z(vergangen(8, 5400, 60)), /bis [A-Z][a-z] 30\.09\./, "grosses Rennen: 14 Tage");
  assert.doesNotMatch(z(vergangen(3, 800, 21)), /Nach dem Rennen/, "unter 1000 m keine Regel");
});

test("R-70, R-71, R-75, R-76, R-78: was die Strecke ausloest", () => {
  const z = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: anforderung(56) })).join("\n");
  assert.match(z, /Spezifische Vorbereitung \(R-71, spezifische Phase \(10–3 Wochen vorher\), noch 8 Wochen\): langer Lauf im renntypischen Gelaende ab 41 Hm\/km; groesste Einheit bis 3 Wochen vorher 1380–1725 Hm/);
  assert.match(z, /exzentrische Kraft fuer Quadrizeps und Waden/);
  assert.match(z, /Gehen am Steilen: ueber 20 % zuegig gehen, Gehbloecke in den letzten 8 Wochen \(R-76; 1\.5 km ueber 20 %\)/);
  assert.match(z, /genau ein HIT-Slot pro Belastungswoche als Bergintervall/);
  // Kein Flachland: 2'290 Hm auf 60 km sind 38 Hm/km, mehr als die Haelfte von 55.
  assert.doesNotMatch(z, /Flachland-Modus/);
  const flachTrainiert = trailHistorie.map((e) => ({ ...e, elevationGainM: 60 }));
  const zFlach = gelaendeZeilen(gelaendeLage({ einheiten: flachTrainiert, heute: HEUTE, level: "amateur", anforderung: anforderung(56) })).join("\n");
  assert.match(zFlach, /Flachland-Modus \(R-70\): Rennen 55 Hm\/km, Training der 8 Wochen 6 Hm\/km/);
  // Ein flaches Rennen loest keine davon aus.
  const flach = anforderung(56, { hmProKm: 5, steilheit: { auf: { laufbar: 1, steil: 0, sehrSteil: 0 }, ab: { laufbar: 1, steil: 0, sehrSteil: 0 } }, groessterAnstieg: { vonM: 0, bisM: 800, laengeM: 800, hm: 40, steigungProzent: 5 }, groessteAbfahrt: { vonM: 0, bisM: 800, laengeM: 800, hm: 40, steigungProzent: -5 }, offiziell: { distanzKm: 42, hmAuf: 200, hmAb: 200, herkunft: "veranstalter" } });
  const zf = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: flach })).join("\n");
  assert.doesNotMatch(zf, /Bergintervall|Gehen am Steilen|exzentrische Kraft|Abfahrts-Ziel|Spezifische Vorbereitung/);
});

test("R-69d: der Wochenhinweis erst ueber max(1.3 x Schnitt, Schnitt + 300 Hm)", () => {
  // HEUTE ist Do 24.09.: die laufende Woche beginnt am Mo 21.09. (-3), die
  // vier ganzen Wochen davor am Mo 24.08. (-31). Je ein Lauf in jeder davon.
  const basis = [-31, -20, -13, -6].map((n) => lauf(n, { elevationGainM: 400 }));
  const mit = (hm) => gelaendeZeilen(gelaendeLage({ einheiten: [...basis, lauf(-2, { elevationGainM: hm })], heute: HEUTE, level: "amateur", anforderung: null })).join("\n");
  assert.doesNotMatch(mit(700), /Wochenhinweis/, "400 + 300 = 700 ist die Grenze");
  assert.match(mit(701), /Wochenhinweis \(R-69d\): 701 Hm diese Woche \(seit Mo 21\.09\.\) gegen Ø 400/);
});

test("R-69d in Kalenderwochen: der Sonntag davor zaehlt nicht zu dieser Woche (07.11.2026)", () => {
  // Der huegelige Long Run am So 20.09. (-4) gehoert zur Vorwoche. Im alten
  // Fenster (die letzten sieben Tage) stand er neben dem vom Mi 23.09. in
  // "dieser Woche" und loeste den Hinweis aus.
  const basis = [-31, -20, -13].map((n) => lauf(n, { elevationGainM: 400 }));
  const e = [...basis, lauf(-4, { elevationGainM: 600 }), lauf(-1, { elevationGainM: 600 })];
  const l = gelaendeLage({ einheiten: e, heute: HEUTE, level: "amateur", anforderung: null });
  assert.deepEqual(l.wocheAuf, { diese: 600, schnitt: 450, montag: "2026-09-21" });
  assert.doesNotMatch(gelaendeZeilen(l).join("\n"), /Wochenhinweis/, "600 liegt unter max(1.3 x 450, 450 + 300) = 750");
  // Reicht die Historie nicht bis zum Montag vier Wochen zurueck, gibt es keinen Schnitt.
  const kurz = gelaendeLage({ einheiten: [lauf(-30, { elevationGainM: 400 }), lauf(-1, { elevationGainM: 900 })], heute: HEUTE, level: "amateur", anforderung: null });
  assert.equal(kurz.wocheAuf, null);
});

test("R-81 fuer jeden Laeufer und der Auftrag am Kontextende", () => {
  const e = [lauf(-20, { distanceKm: 18 }), lauf(-5, { distanceKm: 12 })];
  const l = gelaendeLage({ einheiten: e, heute: HEUTE, level: "amateur", anforderung: null });
  assert.match(renderDistanzSpitze(l), /laengster Lauf der 30 Tage 18 km \([A-Z][a-z] 04\.09\.\) → kein Lauf ueber 19.8 km/);
  // Ohne Gelaende nur R-81, mit Gelaende auch die Hoehenmeter-Grenzen.
  const ohne = gelaendeAuftrag(l, { gelaende: false });
  assert.match(ohne, /Kein Lauf ueber 19.8 km \(R-81\)/);
  assert.doesNotMatch(ohne, /Hm bergauf|bergab/);
  const mit = gelaendeAuftrag(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: anforderung(56) }), { gelaende: true });
  assert.match(mit, /Keine Einheit ueber 590 Hm bergauf \(R-69a\)/, "440 + 150");
  assert.match(mit, /Keine Einheit ueber 540 m bergab/);
  assert.equal(gelaendeAuftrag(gelaendeLage({ einheiten: [], heute: HEUTE, level: "amateur", anforderung: null }), { gelaende: false }), "");
});

test("gelaendeRelevant: Hauptsportart mit Strecke ODER kuenftiger Wettkampf einer solchen", () => {
  assert.equal(gelaendeRelevant("laufsport", [], HEUTE), true);
  assert.equal(gelaendeRelevant("fussball", [], HEUTE), false);
  assert.equal(gelaendeRelevant("fussball", [{ date: tag(40), sport: "laufsport" }], HEUTE), true);
  assert.equal(gelaendeRelevant("fussball", [{ date: tag(-4), sport: "laufsport" }], HEUTE), false, "vergangen zaehlt nicht");
  assert.equal(gelaendeRelevant("fussball", [{ date: tag(40), sport: "laufsport", kind: "trainingslager" }], HEUTE), false);
});

test("Verdrahtung: Kontext und Neuaufbau rechnen dieselbe Lage", () => {
  const ohneKommentare = (s) => s.split("\n").filter((z) => !z.trim().startsWith("//")).join("\n");
  const coach = ohneKommentare(readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8"));
  assert.match(coach, /const gelaendeLage = gelaendeLageFuer\(\{ einheiten, races,/, "Kontext rechnet nicht aus den zusammengefuehrten Einheiten");
  assert.match(coach, /const gelaendeBlock = gelaendeFuerFuss\(profile\.sport, gelaendeLage\) \? renderGelaende\(gelaendeLage\) : "";/, "Block haengt nicht an den Einheiten zu Fuss");
  assert.match(coach, /\$\{streckenBlock\}\$\{anforderungBlock\}\$\{gelaendeBlock\}/, "Block steht nicht hinter der Streckenanforderung");
  assert.match(coach, /\$\{distanzSpitze \? `\\n\$\{distanzSpitze\}` : ""\}/, "R-81 fehlt unter Trainingslast");
  const plan = ohneKommentare(readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8"));
  assert.match(plan, /const gelaendeLage = gelaendeLageFuer\(\{\s*einheiten: mergeDuplicateActivities\(activities,/);
  assert.match(plan, /gelaendeAuftrag\(gelaendeLage, \{ gelaende: gelaendeFuerFuss\(profile\.sport, gelaendeLage\) \}\)/, "Neuaufbau prueft etwas anderes als der Kontext");
  // Seit dem 26.10.2026 folgt nur noch der Block der festen Vereinbarungen aus
  // dem Wochenskelett — auch er gehoert ans Ende, die Grenzen stehen davor. Seit dem
  // 11.11.2026 schliesst der Wochenvertrag den Kontext ab (Kraft und Qualitaet je
  // Kalenderwoche, lib/wochenvertrag.ts): dort, wo das Modell zu schreiben anfaengt.
  assert.match(
    plan,
    /verwaisteEinheitenAuftrag\(verwaist\) \+\s*gelaendeGrenzen( \+\s*vereinbarungenAuftrag\([^;]*\))?(\s*\+\s*wochenAuftrag)?;/,
    "Grenzen stehen nicht am Ende des Neuaufbau-Kontexts",
  );
  // Seit dem 15.11.2026 folgt dem Wochenvertrag genau ein Block: der Auftrag der gemeldeten
  // Beschwerden (lib/beschwerden.ts). Er ist fast immer leer und steht zuletzt, weil er fuer
  // jeden Tag des Plans gilt. Seit dem 22.12.2026 steht dahinter noch der Auftrag einer offenen
  // Krankheit (lib/krankheitSperre.ts), aus demselben Grund: fast immer leer, und eine Sperre.
  assert.match(
    plan,
    /vereinbarungenAuftrag\([^;]*?\)\s*\+\s*wochenAuftrag\s*\+\s*beschwerdenAuftrag\(profile\.beschwerden, today\)\s*\+\s*krankheitsAuftrag\(krankheit, today\);/,
    "der Wochenvertrag steht nicht am Ende (nach ihm folgen nur die Sperren: Beschwerden und Krankheit)",
  );
});

// ── Aus der Produktionsmessung vom 24.09.2026 ───────────────────────────────

test("Flag 5.4.1: der erste huegelige Lauf ohne Vergleichseinheit ist ein Wiedereinstieg, keine Spitze", () => {
  // Der Radfahrer aus der Messung: ein Lauf mit 209 Hm, davor nur Rad.
  const rad = (n) => ({ date: tag(n), type: "Radfahren", title: `Rad ${n}`, durationMin: 120, distanceKm: 50, elevationGainM: 800 });
  const e = [rad(-45), rad(-30), rad(-15), rad(-5), lauf(-2, { elevationGainM: 209, elevationLossM: 205 })];
  assert.deepEqual(einheitenSpitzen(e, HEUTE), []);
  // Mit einer Vergleichseinheit in den 30 Tagen zaehlt sie: 60 Hm und 40 m → beide Grenzen 150.
  assert.deepEqual(
    einheitenSpitzen([...e, lauf(-20, { elevationGainM: 60, elevationLossM: 40 })], HEUTE).map((x) => [x.art, x.grenze]),
    [
      ["aufstieg", 150],
      ["abstieg", 150],
    ],
  );
});

test("Abschnitt 19 gilt fuer Einheiten zu Fuss: nicht fuer den Radfahrer mit einem einzelnen Lauf", () => {
  const ohne = { rennen: null, aRennen: null };
  assert.equal(gelaendeFuerFuss("laufsport", ohne), true);
  assert.equal(gelaendeFuerFuss("triathlon", ohne), true);
  assert.equal(gelaendeFuerFuss("radsport", ohne), false);
  assert.equal(gelaendeFuerFuss("mtb", ohne), false);
  assert.equal(gelaendeFuerFuss("radsport", { rennen: { bereiche: ["fuss"] }, aRennen: null }), true, "Radfahrer mit Berglauf");
  assert.equal(gelaendeFuerFuss("radsport", { rennen: { bereiche: ["rad"] }, aRennen: { bereiche: ["fuss"] } }), true);
});

test("Flach unterwegs ohne Bergrennen: eine Zeile statt des Blocks, am Kontextende nur R-81", () => {
  const flach = [lauf(-40), lauf(-25, { distanceKm: 16 }), lauf(-12, { elevationGainM: 80 }), lauf(-3, { elevationLossM: 60 })];
  const l = gelaendeLage({ einheiten: flach, heute: HEUTE, level: "amateur", anforderung: null });
  assert.equal(imGelaende(l), false);
  assert.deepEqual(gelaendeZeilen(l), [
    "- Flach unterwegs (R-69a, R-72c): in 30 Tagen hoechstens 80 Hm bergauf in einer Einheit. Wird eine Einheit huegelig: hoechstens 160 Hm bergauf und 150 m bergab.",
  ]);
  assert.equal(renderGelaende(l), `## Gelaende-Regeln (Abschnitt 19)\n${gelaendeZeilen(l)[0]}\n`);
  const auftrag = gelaendeAuftrag(l, { gelaende: true });
  assert.match(auftrag, /Kein Lauf ueber 17.6 km \(R-81\)/);
  assert.doesNotMatch(auftrag, /Hm bergauf|bergab/);
  // Ab 150 Hm in einer Einheit ist er im Gelaende: der ganze Block.
  const huegelig = gelaendeLage({ einheiten: [...flach, lauf(-2, { elevationGainM: 150 })], heute: HEUTE, level: "amateur", anforderung: null });
  assert.equal(imGelaende(huegelig), true);
  assert.match(gelaendeZeilen(huegelig).join("\n"), /Aufstieg einer Einheit \(R-69a\): groesster der 30 Tage 150 Hm/);
  assert.match(gelaendeAuftrag(huegelig, { gelaende: true }), /Keine Einheit ueber 300 Hm bergauf/);
  // Ein flaches Rennen macht ihn nicht zum Berglaeufer.
  const flachesRennen = anforderung(40, {
    hmProKm: 5,
    offiziell: { distanzKm: 21, hmAuf: 100, hmAb: 100, herkunft: "veranstalter" },
    groessteAbfahrt: null,
    groessterAnstieg: null,
    steilheit: { auf: { laufbar: 1, steil: 0, sehrSteil: 0 }, ab: { laufbar: 1, steil: 0, sehrSteil: 0 } },
  });
  assert.equal(imGelaende(gelaendeLage({ einheiten: flach, heute: HEUTE, level: "amateur", anforderung: flachesRennen })), false);
});

const nurEckdaten = (tage, extra = {}) =>
  anforderung(tage, {
    name: "Aqueduto",
    datei: null,
    steilheit: null,
    groessterAnstieg: null,
    groessteAbfahrt: null,
    offiziell: { distanzKm: 36, hmAuf: 1500, hmAb: 1500, herkunft: "veranstalter" },
    hmProKm: 42,
    ...extra,
  });

test("Nur Eckdaten (Aqueduto): R-72 gilt vorsorglich, ohne erfundene Rennabfahrt", () => {
  const z = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: nurEckdaten(17) })).join("\n");
  assert.match(z, /die groesste Abfahrt am Stueck ist ohne Streckenprofil unbekannt \(1500 m Abstieg insgesamt, 42 Hm\/km\) — R-72 gilt deshalb vorsorglich/);
  assert.doesNotMatch(z, /halbe Rennabfahrt =/, "ohne Profil keine Zahl");
  assert.match(z, /Frag nach der Streckendatei/);
  assert.match(z, /exzentrische Kraft fuer Quadrizeps und Waden/, "R-75 haengt an R-72");
  assert.match(z, /Bergintervall.*\(R-78, R-79; ohne Streckenprofil vorsorglich aus 42 Hm\/km\)/, "R-78 vorsorglich");
  // 17 Tage vorher (Rennen So 11.10.): das Fenster 21-14 Tage hat schon begonnen, sein Ende ist der
  // Termin selbst — also kein "am besten zwischen So 20.09. ...". Und R-71 baut nichts Groesseres mehr.
  assert.match(z, /die groesste Abstiegseinheit spaetestens So 27\.09\.;/);
  assert.match(z, /Spezifische Vorbereitung \(R-71c\): die groesste spezifische Einheit gehoerte bis So 20\.09\. — jetzt keine groessere mehr/);
  // Im Taper: die Deckel, aber ohne die halbe Rennabfahrt.
  const taper = gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: nurEckdaten(12) });
  assert.match(gelaendeZeilen(taper).join("\n"), /Taper \(R-73b\): ab jetzt keine neue Abstiegsspitze, keine schnellen Bergab-Intervalle/);
  assert.match(gelaendeAuftrag(taper, { gelaende: true }), /Taper vor Aqueduto/);
  // Auffrischen (R-72e) ohne Profil: die Untergrenze 200 m, nicht nichts.
  const lange = [lauf(-35, { elevationLossM: 500, durationMin: 60 }), lauf(-3, { elevationGainM: 20, durationMin: 60 })];
  assert.match(
    gelaendeZeilen(gelaendeLage({ einheiten: lange, heute: HEUTE, level: "amateur", anforderung: nurEckdaten(40) })).join("\n"),
    /Auffrischen \(R-72e\): in den letzten 14 Tagen keine Einheit mit mindestens 200 m Abstieg/,
  );
  // Zu flach fuer die Vorsorge: 10 Hm/km bei 400 m Abstieg.
  const huegelig = nurEckdaten(17, { hmProKm: 10, offiziell: { distanzKm: 40, hmAuf: 400, hmAb: 400, herkunft: "veranstalter" } });
  assert.doesNotMatch(
    gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: huegelig })).join("\n"),
    /Abfahrts-Ziel|exzentrische Kraft|Bergintervall/,
  );
});

test("R-75 verlangt R-72: 350 m Abstieg insgesamt sind keine 300 m am Stueck", () => {
  const wellig = anforderung(40, {
    hmProKm: 8,
    offiziell: { distanzKm: 42, hmAuf: 350, hmAb: 350, herkunft: "veranstalter" },
    groessteAbfahrt: { vonM: 0, bisM: 1500, laengeM: 1500, hm: 120, steigungProzent: -8 },
    groessterAnstieg: { vonM: 0, bisM: 1500, laengeM: 1500, hm: 120, steigungProzent: 8 },
    steilheit: { auf: { laufbar: 4, steil: 0, sehrSteil: 0 }, ab: { laufbar: 4, steil: 0, sehrSteil: 0 } },
  });
  const z = gelaendeZeilen(gelaendeLage({ einheiten: trailHistorie, heute: HEUTE, level: "amateur", anforderung: wellig })).join("\n");
  assert.doesNotMatch(z, /exzentrische Kraft|Abfahrts-Ziel/);
});

test("R-70, R-71, R-78 nur fuers A-Rennen — und ein Rennen davor verdeckt es nicht", () => {
  const rennen = (name, tage, priority, e) => ({
    id: name,
    name,
    date: tag(tage),
    priority,
    kind: "wettkampf",
    sport: "laufsport",
    course: null,
    eckdaten: { ...e, herkunft: "veranstalter" },
  });
  const b = rennen("Vorbereitungstrail", 20, "B", { distanzKm: 21, hmAuf: 900, hmAb: 900 });
  const a = rennen("Bergmarathon", 60, "A", { distanzKm: 42, hmAuf: 2400, hmAb: 2400 });
  const l = gelaendeLageFuer({ einheiten: trailHistorie, races: [a, b], sport: "laufsport", level: "amateur", heute: HEUTE });
  assert.equal(l.rennen.name, "Vorbereitungstrail");
  assert.equal(l.aRennen.name, "Bergmarathon");
  const z = gelaendeZeilen(l);
  const zeileB = z.find((x) => x.startsWith("- Fuer Vorbereitungstrail gilt:"));
  assert.match(zeileB, /exzentrische Kraft/, "R-75 gilt auch fuer B-Rennen");
  assert.doesNotMatch(zeileB, /R-70|R-71|R-78/, "B-Rennen: keine spezifische Vorbereitung, keine Bergintervalle");
  const zeileA = z.find((x) => x.startsWith("- Fuer Bergmarathon (A-Rennen in 60 Tagen) gilt:"));
  assert.match(zeileA, /Spezifische Vorbereitung \(R-71, spezifische Phase/);
  assert.match(zeileA, /Bergintervall/);
  assert.match(renderGelaende(l), /gerechnet fuer Vorbereitungstrail in 20 Tagen und Bergmarathon in 60 Tagen/);
  // Ein flaches Rennen davor verdeckt das Bergrennen nicht, auch nicht fuer R-72.
  const stadtlauf = rennen("Stadtlauf", 10, "B", { distanzKm: 10, hmAuf: 30, hmAb: 30 });
  const lf = gelaendeLageFuer({ einheiten: trailHistorie, races: [stadtlauf, a], sport: "laufsport", level: "amateur", heute: HEUTE });
  assert.equal(lf.rennen.name, "Bergmarathon");
  assert.equal(lf.aRennen, null, "dasselbe Rennen nicht zweimal");
  assert.match(gelaendeZeilen(lf).join("\n"), /Abfahrts-Ziel \(R-72b, R-73a\)/);
});
