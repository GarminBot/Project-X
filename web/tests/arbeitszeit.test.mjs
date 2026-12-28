// Die Arbeitszeit je Reizart steigt ueber den Block (lib/arbeitszeit.ts, Fynns Delta vom 14.11.2026).
//
// Anlass aus seiner Gegenprobe eines Rad-Kontos: die Formate rotierten richtig, aber jedes neue
// Format begann wieder bei der Mindestdosis. Das Delta: Schwelle 30 → 40 → 50 → 60 Min, VO2max
// 15 → 20 → 25 Min; ein neues Format startet mit der erreichten Arbeitszeit, nach einer
// Entlastungswoche oder einem Test eine Stufe zurueck. Die Stufen gelten als Auftrag fuer Rad und
// MTB; fuer alle mit Ausdauerkern meldet /plan ein Zuruecksetzen als Hinweis.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ARBEITSZEIT_STUFEN,
  arbeitszeitAuftrag,
  arbeitszeitBefunde,
  arbeitszeitStand,
  eineStufeZurueck,
  naechsteStufe,
} from "../lib/arbeitszeit.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { pruefePlan } from "../lib/planSanity.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const schwelle = (date, arbeitMin, mehr = {}) => ({ date, title: "Schwelle", detail: `${arbeitMin} Min an der Schwelle`, sessionTyp: "schwelle", arbeitMin, ...mehr });
const vo2 = (date, arbeitMin, mehr = {}) => ({ date, title: "VO2max 4×4 Min", detail: "4×4 Min", sessionTyp: "hit", arbeitMin, ...mehr });
const keine = () => false;

test("Stufen: die naechste ueber dem Erreichten, eine zurueck nach Entlastung oder Test", () => {
  assert.deepEqual(ARBEITSZEIT_STUFEN, { schwelle: [30, 40, 50, 60], vo2max: [15, 20, 25] });
  assert.equal(naechsteStufe("schwelle", 40), 50);
  assert.equal(naechsteStufe("schwelle", 45), 50);
  assert.equal(naechsteStufe("schwelle", 60), 60, "oben bleibt es oben — dann steigt die Intensitaet");
  assert.equal(naechsteStufe("vo2max", 16), 20);
  assert.equal(eineStufeZurueck("schwelle", 50, true), 40);
  assert.equal(eineStufeZurueck("schwelle", 30, true), 30, "unter die erste Stufe geht es nicht");
  assert.equal(eineStufeZurueck("vo2max", 20, false), 15, "ohne Stufenliste eine Stufenbreite");
  assert.equal(eineStufeZurueck("schwelle", 25, false), 15);
});

test("Stand: die juengste Woche mit Dosis zaehlt, ihr laengster Reiz; Ausfall, zu wenig und Ausnahmen nicht", () => {
  const vergangen = [
    schwelle("2026-11-03", 30),
    schwelle("2026-11-10", 40),
    schwelle("2026-11-12", 20),
    vo2("2026-11-11", 16),
    schwelle("2026-11-13", 50, { outcome: "ausgefallen" }),
    schwelle("2026-11-14", 10, { detail: "10 Min" }),
  ];
  const s = arbeitszeitStand(vergangen, "2026-11-17", keine);
  assert.deepEqual(s.schwelle, { woche: "2026-11-09", arbeitMin: 40, nachEntlastung: false });
  assert.deepEqual(s.vo2max, { woche: "2026-11-09", arbeitMin: 16, nachEntlastung: false });
  // Eine Ausnahme-Woche (Entlastung) zaehlt nicht als Stand, und sie erlaubt danach eine Stufe zurueck.
  const mitEntlastung = arbeitszeitStand(vergangen, "2026-11-17", (m) => m === "2026-11-09");
  assert.deepEqual(mitEntlastung.schwelle, { woche: "2026-11-02", arbeitMin: 30, nachEntlastung: true });
  // Ein Test nach der Woche: ebenfalls eine Stufe zurueck.
  const mitTest = arbeitszeitStand([...vergangen, { date: "2026-11-15", title: "FTP-Test (Rampe)", detail: "", sessionTyp: "schwelle", arbeitMin: 12 }], "2026-11-17", keine);
  assert.equal(mitTest.schwelle.nachEntlastung, true);
  assert.deepEqual(arbeitszeitStand([], "2026-11-17", keine), {});
  // Ein Reiz unter der Mindestdosis ist keiner: die Woche mit nur 10 Min Schwelle zaehlt nicht als Stand.
  assert.deepEqual(arbeitszeitStand([...vergangen, schwelle("2026-11-16", 10, { detail: "10 Min" })], "2026-11-17", keine).schwelle, {
    woche: "2026-11-09",
    arbeitMin: 40,
    nachEntlastung: false,
  });
});

test("Befund: eine kommende Woche unter dem Erreichten, ausser nach Entlastung oder Test", () => {
  const stand = { schwelle: { woche: "2026-11-09", arbeitMin: 40, nachEntlastung: false } };
  const opts = (mehr = {}) => ({ ab: "2026-11-17", mitStufen: true, ausnahmeAm: keine, ...mehr });
  const b = arbeitszeitBefunde([schwelle("2026-11-19", 30)], stand, opts());
  assert.equal(b.length, 1);
  assert.match(b[0].text, /^Woche ab 16\.11\.: Schwelle mit hoechstens 30 Min Arbeitszeit — zuletzt waren es 40 Min \(Woche ab 09\.11\.\)\./);
  assert.match(b[0].athletenText, /^In der Woche ab 16\.11\. ist die Schwellenarbeit kürzer geplant als zuletzt \(30 statt 40 Minuten\)\./);
  assert.deepEqual(arbeitszeitBefunde([schwelle("2026-11-19", 40)], stand, opts()), []);
  assert.deepEqual(arbeitszeitBefunde([schwelle("2026-11-19", 38.5)], stand, opts()), [], "Rundung ist kein Zuruecksetzen");
  // Die zweite Woche misst sich an der ersten geplanten.
  const zwei = arbeitszeitBefunde([schwelle("2026-11-19", 50), schwelle("2026-11-26", 40)], stand, opts());
  assert.equal(zwei.length, 1);
  assert.match(zwei[0].text, /Woche ab 23\.11\.: .* zuletzt waren es 50 Min \(Woche ab 16\.11\.\)/);
  // Nach einer Entlastungswoche im Plan eine Stufe zurueck — mit Stufen (Rad) und ohne (Laufen).
  const nachEntlastung = [schwelle("2026-11-19", 20, { detail: "kurz" }), schwelle("2026-11-26", 30)];
  assert.deepEqual(arbeitszeitBefunde(nachEntlastung, stand, opts({ ausnahmeAm: (m) => m === "2026-11-16" })), []);
  assert.deepEqual(arbeitszeitBefunde(nachEntlastung, stand, opts({ mitStufen: false, ausnahmeAm: (m) => m === "2026-11-16" })), []);
  assert.equal(arbeitszeitBefunde([schwelle("2026-11-26", 25)], stand, opts({ ausnahmeAm: (m) => m === "2026-11-16" })).length, 1, "mehr als eine Stufe zurueck");
  // Ein Test in der Woche: die Woche selbst wird nicht gemessen, die naechste darf eine Stufe tiefer.
  const mitTest = [{ date: "2026-11-18", title: "FTP-Test (Rampe)", detail: "", sessionTyp: "schwelle", arbeitMin: 12 }, schwelle("2026-11-26", 30)];
  assert.deepEqual(arbeitszeitBefunde(mitTest, stand, opts()), []);
  // Die laufende Woche hat ihr Erreichtes schon: eine kuerzere zweite Einheit setzt nichts zurueck.
  const laufend = { schwelle: { woche: "2026-11-16", arbeitMin: 40, nachEntlastung: false } };
  assert.deepEqual(arbeitszeitBefunde([schwelle("2026-11-19", 25)], laufend, opts()), []);
});

test("Auftrag: mit Stufen die naechste, ohne Stufen das Erreichte, nach Entlastung eine zurueck", () => {
  const stand = { schwelle: { woche: "2026-11-09", arbeitMin: 40, nachEntlastung: false }, vo2max: { woche: "2026-11-09", arbeitMin: 16, nachEntlastung: false } };
  const rad = arbeitszeitAuftrag(stand, true);
  assert.match(rad, /ARBEITSZEIT JE REIZART \(gerechnet aus den letzten Planwochen\): Schwelle zuletzt 40 Min \(Woche ab 09\.11\.\), als naechste Stufe 50 Min; VO2max zuletzt 16 Min \(Woche ab 09\.11\.\), als naechste Stufe 20 Min\./);
  assert.match(rad, /Stufen: Schwelle\/Sweet Spot 30 → 40 → 50 → 60 Min, VO2max 15 → 20 → 25 Min/);
  const lauf = arbeitszeitAuftrag(stand, false);
  assert.match(lauf, /Schwelle zuletzt 40 Min \(Woche ab 09\.11\.\), also mindestens 40 Min/);
  assert.doesNotMatch(lauf, /Stufen:/, "die Stufen des Rad-Profils gehen nicht an Laeufer");
  assert.match(arbeitszeitAuftrag({ schwelle: { ...stand.schwelle, nachEntlastung: true } }, true), /danach Entlastung, Test, Krankheit oder Ausfall: eine Stufe zurueck, also 30 Min/);
  assert.equal(arbeitszeitAuftrag({}, true), "");
});

test("Pruef-Kontext: nur mit vergangenen Planzeilen, mit Ausdauerkern, nicht fuer Einsteiger; /plan zeigt den Hinweis", () => {
  const profil = (o = {}) => ({ sport: "radsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 8.5, trainingSkeleton: null, beschwerden: null, performanceSettings: null, ...o });
  const baue = (o = {}, vergangen = [schwelle("2026-11-10", 40)]) =>
    baueWochenKontext({ profile: profil(o), races: [], heute: "2026-11-17", vergangen, aktivitaeten: [], krank: false, terminTage: [] });
  const k = baue();
  assert.deepEqual(k.kontext.arbeitszeit.stand.schwelle, { woche: "2026-11-09", arbeitMin: 40, nachEntlastung: false });
  assert.equal(k.kontext.arbeitszeit.stufen, true);
  assert.equal(baue({ sport: "laufsport" }).kontext.arbeitszeit.stufen, false);
  assert.equal(baue({ level: "einsteiger" }).kontext.arbeitszeit, null);
  assert.equal(baue({ sport: "hyrox" }).kontext.arbeitszeit, null, "ohne Ausdauerkern");
  assert.equal(baueWochenKontext({ profile: profil(), races: [], heute: "2026-11-17", aktivitaeten: [], krank: false, terminTage: [] }).kontext.arbeitszeit, null, "der Chat kennt keine vergangenen Planzeilen");
  const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const befunde = pruefePlan([{ ...schwelle("2026-11-19", 30), durationMin: 70 }], OHNE_HISTORIE, k.kontext).filter((b) => b.art === "arbeitszeit");
  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].stufe, "hinweis");
  assert.match(befunde[0].athletenText, /kürzer geplant als zuletzt \(30 statt 40 Minuten\)/);
});

test("Verdrahtung: Neuaufbau bekommt den Auftrag, /plan die Pruefung", () => {
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /const az = wochenKontext\.kontext\.arbeitszeit;\n\s*if \(az\) wochenAuftrag \+= arbeitszeitAuftrag\(az\.stand, az\.stufen\);/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefeArbeitszeit\(plan, ctx\)\);/);
  assert.match(lies("../lib/planPruefKontext.ts"), /a\.vergangen && mitAusdauerkern\(sport\) && level !== "einsteiger" && !fundament\.laeuft/);
});
