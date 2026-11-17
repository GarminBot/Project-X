// MX ausserhalb einer Rennserie: die Qualitaetsreize richten sich nach den Fahrtagen der Woche
// (Fynns Delta vom 14.11.2026, "Qualitaetsreize nach Anzahl MX-Tage").
//
// 2-3 Fahrtage: Rad und Lauf nur Grundlage. 1 Fahrtag: dazu ein Qualitaetsreiz im Support.
// 0 Fahrtage: der Support uebernimmt den Katalog nach Wochenstunden. Harte Tage hoechstens 3.
// Ohne Masters-Deckel: R-83 gilt fuer MX nicht (Entscheid Fynn, 24.10.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baueWochenKontext, mxFensterFuer } from "../lib/planPruefKontext.ts";
import { pruefePlan, wochenBilanzenFuer } from "../lib/planSanity.ts";
import { mxLuecke } from "../lib/wochenvertrag.ts";
import { MX_WOCHE_AUFTRAG } from "../lib/mx.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const HEUTE = "2026-11-23"; // ein Montag, keine Entlastungswoche (Anmeldung 05.01.2026)
const profil = (o = {}) => ({ sport: "mx", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null, ...o });
const kontext = (o = {}, races = []) => baueWochenKontext({ profile: profil(o), races, heute: HEUTE, aktivitaeten: [], krank: false, terminTage: [] }).kontext;
const tag = (i, title, sessionTyp, mehr = {}) => ({ date: `2026-11-${23 + i}`, title, detail: "", sessionTyp, durationMin: 60, ...mehr });
const locker = (i) => tag(i, "Lockere Ausfahrt Rad", "z1z2");
const mx = (i) => tag(i, "MX Training (Strecke)", "hit", { durationMin: 120 });
const radSchwelle = (i) => tag(i, "Rad Schwelle 3×10 Min", "schwelle", { arbeitMin: 30 });
const woche = (...tage) => tage.sort((a, b) => a.date.localeCompare(b.date));

test("Das Fenster folgt den Fahrtagen, harte Tage hoechstens 3", () => {
  const f = mxFensterFuer({ wochenstunden: 8, level: "amateur" });
  assert.deepEqual(f(3), { min: 3, max: 3 });
  assert.deepEqual(f(2), { min: 2, max: 2 }, "Rad und Lauf nur Grundlage");
  assert.deepEqual(f(1), { min: 2, max: 2 }, "dazu ein Reiz im Support");
  assert.deepEqual(f(0), { min: 2, max: 3 }, "der Katalog nach Wochenstunden (6-10 h)");
  assert.deepEqual(f(4), { min: 3, max: 3 });
  assert.deepEqual(mxFensterFuer({ wochenstunden: 8, level: "einsteiger" })(1), { min: 1, max: 1 }, "Einsteiger ohne zusaetzlichen Reiz");
  assert.equal(kontext({ sport: "laufsport" }).wochen.mxFenster, undefined, "nur MX");
});

test("Zwei Fahrtage und eine Rad-Schwelle: die Schwelle kommt obendrauf", () => {
  const plan = woche(mx(0), locker(1), tag(2, "Kraft", "kraft"), mx(3), tag(4, "Ruhetag", "ruhe", { durationMin: 0 }), radSchwelle(5), locker(6));
  const ctx = kontext();
  const b = wochenBilanzenFuer(plan, ctx).find((x) => x.montag === HEUTE);
  assert.equal(b.qualitaet.fahrtage, 2);
  assert.deepEqual([b.qualitaet.min, b.qualitaet.max, b.qualitaet.ist], [2, 2, 3]);
  const befund = pruefePlan(plan, OHNE_HISTORIE, ctx).find((x) => x.art === "intensitaet" && x.datum === HEUTE);
  assert.equal(befund.stufe, "warnung");
  assert.match(befund.text, /davon 2 MX\. Die MX-Einheiten belegen das Kontingent bereits/);
  // Ohne die Rad-Schwelle passt die Woche.
  const ohne = woche(mx(0), locker(1), tag(2, "Kraft", "kraft"), mx(3), tag(4, "Ruhetag", "ruhe", { durationMin: 0 }), locker(5), locker(6));
  assert.deepEqual(pruefePlan(ohne, OHNE_HISTORIE, ctx).filter((x) => x.art === "intensitaet" && x.stufe === "warnung"), []);
});

test("Ein Fahrtag: es fehlt der Reiz im Support — Hinweis auf /plan, Zeile im Zweitversuch", () => {
  const plan = woche(mx(0), locker(1), tag(2, "Kraft", "kraft"), locker(3), tag(4, "Ruhetag", "ruhe", { durationMin: 0 }), locker(5), locker(6));
  const ctx = kontext();
  const b = wochenBilanzenFuer(plan, ctx).find((x) => x.montag === HEUTE);
  assert.deepEqual([b.qualitaet.fahrtage, b.qualitaet.min, b.qualitaet.ist], [1, 2, 1]);
  const l = mxLuecke(b);
  assert.match(l.text, /1 Fahrtag — dazu gehoert ein Qualitaetsreiz im Rad oder Lauf \(Schwelle und VO2max im Wechsel, mit Mindestdosis\)/);
  assert.match(l.athletenText, /^In der Woche ab Mo 23\.11\. steht nur ein Fahrtag\./);
  const hinweis = pruefePlan(plan, OHNE_HISTORIE, ctx).find((x) => x.art === "intensitaet" && x.datum === HEUTE);
  assert.equal(hinweis.stufe, "hinweis");
  assert.equal(hinweis.athletenText, l.athletenText);
  // Mit dem Reiz im Support ist die Woche voll.
  const voll = woche(mx(0), locker(1), tag(2, "Kraft", "kraft"), radSchwelle(3), tag(4, "Ruhetag", "ruhe", { durationMin: 0 }), locker(5), locker(6));
  assert.equal(mxLuecke(wochenBilanzenFuer(voll, ctx).find((x) => x.montag === HEUTE)), null);
});

test("Kein Fahrtag: Rad und Lauf uebernehmen den Katalog; eine Wettkampf- oder Serienwoche bleibt aussen vor", () => {
  const plan = woche(locker(0), radSchwelle(1), tag(2, "Kraft", "kraft"), locker(3), tag(4, "Ruhetag", "ruhe", { durationMin: 0 }), locker(5), locker(6));
  const b = wochenBilanzenFuer(plan, kontext()).find((x) => x.montag === HEUTE);
  assert.deepEqual([b.qualitaet.fahrtage, b.qualitaet.min, b.qualitaet.ist], [0, 2, 1]);
  assert.match(mxLuecke(b).text, /kein Fahrtag — Rad und Lauf uebernehmen die Reize nach Wochenstunden \(es fehlen 1\)/);
  // Ein Rennen in der Woche hebt die Qualitaet auf (Wettkampfwoche).
  const rennen = [{ name: "MX Lauf", date: "2026-11-29", priority: "B", sport: "mx", kind: "wettkampf" }];
  const mitRennen = wochenBilanzenFuer(plan, kontext({}, rennen)).find((x) => x.montag === HEUTE);
  assert.equal(mxLuecke(mitRennen), null);
});

test("Verdrahtung: Wochenvertrag, Zweitversuch und Auftrag des Neuaufbaus", () => {
  assert.match(lies("../lib/planPruefKontext.ts"), /mxFenster: sport === "mx" \? mxFensterFuer\(\{ wochenstunden: profile\.weeklyGoalHours, level \}\) : undefined,/);
  assert.match(lies("../lib/planSanity.ts"), /    mxFenster: w\.mxFenster,/);
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /mxLuecke\(b\)\?\.text \?\?/, "der Zweitversuch zaehlt die Luecke");
  assert.match(plan, /\(profile\.sport === "mx" \? MX_WOCHE_AUFTRAG : ""\)/);
  assert.match(MX_WOCHE_AUFTRAG, /^\n\nMX-WOCHE AUSSERHALB EINER RENNSERIE: die Fahrtage zaehlen zuerst, harte Tage insgesamt hoechstens 3\./);
  assert.match(MX_WOCHE_AUFTRAG, /dieselbe Tagesstruktur hoechstens zweimal in Folge/);
});
