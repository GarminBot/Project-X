// 16.5 (R-61 Kontingent, R-62 Compromised/Roxzone, R-63 Kraft-Block, R-64
// Renntaktik) — die Hyrox-Vorbereitung aus dem Rennabstand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hyroxLage, renderHyroxLage, renderHyroxRahmen, renngewichte, HYROX_HARTE_TAGE_MAX, HYROX_FENSTER } from "../lib/hyrox.ts";
import { buildFrameworkContext } from "../lib/framework.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { testBefehl } from "../lib/zyklus.ts";

const lage = (t, level = "amateur") => hyroxLage({ sport: "hyrox", daysUntilRace: t, level });

test("Compromised-Progression laeuft in der Reihenfolge des Dokuments rueckwaerts vom Rennen", () => {
  const folge = [100, 80, 65, 50, 35, 21, 10, 3].map((t) => lage(t).compromised);
  assert.match(folge[0], /Technikblock/);
  assert.match(folge[1], /4 Runden/);
  assert.match(folge[2], /6 Runden/);
  assert.match(folge[3], /Halbsimulation/);
  assert.match(folge[4], /GROSSER BLOCK, 8 Runden/);
  assert.match(folge[5], /VOLLSIMULATION/);
  assert.match(folge[6], /Scharf und kurz/);
  assert.match(folge[7], /nichts Neues/);
  // Einsteiger: kein 8-Runden-Block (Cocktail: Stationen technisch, nicht maximal).
  assert.match(lage(35, "einsteiger").compromised, /Einsteiger/);
  assert.doesNotMatch(lage(35, "einsteiger").compromised, /8 Runden/);
});

test("Roxzone mit der Uhr erst ab Planmitte, dann 75 -> 70 -> 60 s; Kraft-Block Basis -> Maximalkraft -> Spezifik -> Taper", () => {
  assert.equal(lage(60).roxzoneZielSek, null);
  assert.equal(lage(HYROX_FENSTER.planmitteTage).roxzoneZielSek, 75);
  assert.equal(lage(21).roxzoneZielSek, 70);
  assert.equal(lage(10).roxzoneZielSek, 60);
  assert.match(lage(100).kraftBlock, /BASIS/);
  assert.match(lage(60).kraftBlock, /MAXIMALKRAFT/);
  assert.match(lage(21).kraftBlock, /SPEZIFIK/);
  assert.match(lage(10).kraftBlock, /TAPER.*Saetze halbieren, Gewichte halten.*Tag -5/);
  // Renntaktik-Fenster: erst nach dem grossen Block.
  assert.equal(lage(35).renntaktikFixieren, false);
  assert.equal(lage(21).renntaktikFixieren, true);
  assert.equal(lage(3).wettkampfwoche, true);
});

test("nur fuer Hyrox-Rennen: fremde Sportart, Lager und vergangene Rennen ergeben nichts", () => {
  assert.equal(hyroxLage({ sport: "laufsport", daysUntilRace: 30, level: "amateur" }), null);
  assert.equal(hyroxLage({ sport: "laufsport", raceSport: "hyrox", daysUntilRace: 30, level: "amateur" })?.compromised.length > 0, true);
  assert.equal(hyroxLage({ sport: "hyrox", kind: "trainingslager", daysUntilRace: 30, level: "amateur" }), null);
  assert.equal(hyroxLage({ sport: "hyrox", daysUntilRace: -1, level: "amateur" }), null);
});

test("Renngewichte: Division und Geschlecht bestimmen die Spalte, ohne Geschlecht beide Werte", () => {
  const mo = renngewichte({ sex: "m", division: "open" });
  assert.match(mo.division, /Open Maenner/);
  assert.ok(mo.zeilen.some((z) => /Sled Push 152 kg/.test(z)), "Sled Push 152 kg ist die Referenz aus 16.5.4");
  const wp = renngewichte({ sex: "w", division: "pro" });
  assert.ok(wp.zeilen.some((z) => /Sled Push 152 kg/.test(z)));
  const unbekannt = renngewichte({ sex: null, division: undefined });
  assert.match(unbekannt.division, /beide Werte/);
  assert.ok(unbekannt.zeilen.some((z) => /Sled Push 102\/152/.test(z)));
  const rahmen = renderHyroxRahmen({ sex: "m", division: undefined });
  assert.match(rahmen, /Open angenommen/);
  assert.match(rahmen, /bleibt das Gewicht eine Woche stehen/);
  assert.match(rahmen, /IDENTISCHEN Bedingungen/);
});

test("der Framework-Block traegt die Hyrox-Lage neben dem Taper-Satz", () => {
  const heute = "2026-09-14";
  const ctx = buildFrameworkContext(
    "hyrox",
    "amateur",
    null,
    [{ id: "r", name: "Hyrox Zuerich", date: "2026-10-05", priority: "A", sport: "hyrox" }],
    heute,
  );
  assert.match(ctx, /HYROX-VORBEREITUNG \(16\.5, 21 Tage\)/);
  assert.match(ctx, /VOLLSIMULATION/);
  assert.match(ctx, /Zielwert 70 s/);
  assert.match(ctx, /RENNTAKTIK jetzt final fixieren/);
  // Ein Laufrennen desselben Athleten bekommt keinen Hyrox-Satz.
  const lauf = buildFrameworkContext("hyrox", "amateur", null, [{ id: "r", name: "10k", date: "2026-10-05", priority: "A", sport: "laufsport" }], heute);
  assert.doesNotMatch(lauf, /HYROX-VORBEREITUNG/);
  assert.match(testBefehl("hyrox", "amateur"), /IDENTISCHEN Bedingungen/);
});

const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const woche = (mo, mi, sa) => [
  { date: "2026-08-17", ...mo },
  { date: "2026-08-18", title: "Technik Stationen", detail: "Sled Push Technik", durationMin: 45, sessionTyp: "z1z2" },
  { date: "2026-08-19", ...mi },
  { date: "2026-08-20", title: "Locker", detail: "", durationMin: 40, sessionTyp: "z1z2" },
  { date: "2026-08-21", title: "Kraft leicht", detail: "Technik, 6-8 Wdh.", durationMin: 45, sessionTyp: "kraft" },
  { date: "2026-08-22", ...sa },
  { date: "2026-08-23", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
];
const SCHWER = { title: "Kraft schwer", detail: "Maximalkraft 4-5 Wdh.", durationMin: 60, sessionTyp: "kraft" };
const COMPROMISED = { title: "Compromised Running 6 Runden", detail: "Lauf + Station", durationMin: 70, sessionTyp: "schwelle" };
const HIT = { title: "Intervalle", detail: "", durationMin: 60, sessionTyp: "hit" };
const LOCKER = { title: "Locker", detail: "", durationMin: 40, sessionTyp: "z1z2" };

test("Sanity: mehr als zwei harte Tage sind bei Hyrox eine Warnung — bei Laufen nicht", () => {
  const hart = (plan, sport) => pruefePlan(plan, OHNE_HISTORIE, { sport, kraftphase: "maximalkraft" }).filter((b) => /harte Tage — Hyrox/.test(b.text));
  assert.equal(HYROX_HARTE_TAGE_MAX, 2);
  assert.equal(hart(woche(SCHWER, COMPROMISED, LOCKER), "hyrox").length, 0);
  const drei = hart(woche(SCHWER, COMPROMISED, HIT), "hyrox");
  assert.equal(drei.length, 1);
  assert.equal(drei[0].stufe, "warnung");
  assert.match(drei[0].text, /3 harte Tage/);
  // Zwei Zeilen an EINEM Tag zaehlen als ein Tag.
  const paar = [...woche(SCHWER, COMPROMISED, LOCKER), { date: "2026-08-17", ...HIT, slot: "pm" }];
  assert.equal(hart(paar, "hyrox").length, 0);
  // Fuer Laufen gilt Abschnitt 1, nicht 16.5.2.
  assert.equal(hart(woche(SCHWER, COMPROMISED, HIT), "laufsport").length, 0);
});
