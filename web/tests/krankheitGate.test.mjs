// Krankheitszeichen aus Apples Symptom-Protokoll (lib/krankheit.ts) und ihre
// Wirkung im Tages-Gate (lib/gating.ts) und in den Alarmen (lib/alerts.ts).
//
// Abschnitt 11.2: unterhalb des Halses (Fieber, Husten, Gliederschmerzen)
// heisst Trainingsstopp bis 48 h symptomfrei; oberhalb (Schnupfen, Halsweh)
// heisst leicht, ohne Intensitaet. Vorher stand das nur im Dokument — der
// Coach musste die Symptome im Kontext SELBST mit der Regel verknuepfen, und
// der Kontext kannte die Symptome gar nicht.
import { test } from "node:test";
import assert from "node:assert/strict";

const { krankheitAus, FIEBER_AB_C } = await import("../lib/krankheit.ts");
const { gateFuerEinheit } = await import("../lib/gating.ts");
const { detectHealthAlerts } = await import("../lib/alerts.ts");

const H = "2026-09-08";
const tag = (date, tagesDetail) => ({ date, tagesDetail });

test("Husten heute -> unterhalb, mit Freigabedatum 48 h nach dem letzten Symptomtag", () => {
  const k = krankheitAus([tag(H, { symptome: { Husten: 3 } })], H);
  assert.equal(k.lage, "unterhalb");
  assert.equal(k.letzterTag, H);
  assert.equal(k.freiAb, "2026-09-11");
  assert.match(k.text, /Trainingsstopp/);
  assert.match(k.text, /Husten \(mittel, 2026-09-08\)/);
});

test("Husten vorgestern, seither nichts -> immer noch unterhalb (die 48 h laufen); vor drei Tagen -> keine", () => {
  assert.equal(krankheitAus([tag("2026-09-06", { symptome: { Husten: 2 } })], H).lage, "unterhalb");
  assert.equal(krankheitAus([tag("2026-09-05", { symptome: { Husten: 4 } })], H).lage, "keine");
});

test("Fieber zaehlt als unterhalb, auch ohne Symptomeintrag — und erst ab der Fieber-Grenze", () => {
  const f = krankheitAus([tag(H, { koerpertempC: 38.4 })], H);
  assert.equal(f.lage, "unterhalb");
  assert.equal(f.fieberC, 38.4);
  assert.match(f.text, /Fieber 38.4 °C/);
  assert.equal(krankheitAus([tag(H, { koerpertempC: FIEBER_AB_C - 0.1 })], H).lage, "keine");
});

test("Schnupfen und Halsweh -> oberhalb; nur heute oder gestern, vorgestern ist vorbei", () => {
  const o = krankheitAus([tag("2026-09-07", { symptome: { Schnupfen: 2, Halsschmerzen: 1 } })], H);
  assert.equal(o.lage, "oberhalb");
  assert.match(o.text, /Intensitaet meiden/);
  assert.equal(krankheitAus([tag("2026-09-06", { symptome: { Schnupfen: 2 } })], H).lage, "keine");
});

test("unterhalb schlaegt oberhalb; Symptome ohne Infektbezug (Akne, Blaehungen) loesen nichts aus", () => {
  const beides = krankheitAus([tag(H, { symptome: { Schnupfen: 2, Gliederschmerzen: 2 } })], H);
  assert.equal(beides.lage, "unterhalb");
  assert.equal(krankheitAus([tag(H, { symptome: { Akne: 2, Blaehungen: 3, Kopfschmerzen: 0 } })], H).lage, "oberhalb");
  assert.equal(krankheitAus([tag(H, { symptome: { Akne: 2, Blaehungen: 3 } })], H).lage, "keine");
  assert.equal(krankheitAus([tag(H, null), tag("2026-09-07", {})], H).lage, "keine");
});

const basis = { stress: null, returnToTraining: false, nfor: false, erholungssignale: false, hrvZweiTageTief: false, trend: "stabil", phase: "aufbau" };

test("Gate: unterhalb -> Ruhetag anbieten fuer JEDEN Typ (auch Z1/Z2), oberhalb -> nur HIT/Schwelle eine Stufe runter", () => {
  for (const typ of ["z1z2", "schwelle", "hit", "kraft"]) {
    const w = gateFuerEinheit({ ...basis, typ, krankheit: "unterhalb" });
    assert.equal(w.art, "ruhetag-anbieten", typ);
    assert.equal(w.regel, "R-07");
    assert.match(w.grund, /11\.2/);
  }
  assert.equal(gateFuerEinheit({ ...basis, typ: "hit", krankheit: "oberhalb" }).art, "eine-stufe-runter");
  assert.equal(gateFuerEinheit({ ...basis, typ: "schwelle", krankheit: "oberhalb" }).art, "eine-stufe-runter");
  assert.equal(gateFuerEinheit({ ...basis, typ: "z1z2", krankheit: "oberhalb" }).art, "unveraendert");
  assert.equal(gateFuerEinheit({ ...basis, typ: "kraft", krankheit: "oberhalb" }).art, "unveraendert");
  // Regression: ohne das Feld verhaelt sich das Gate wie bisher.
  assert.equal(gateFuerEinheit({ ...basis, typ: "hit" }).art, "unveraendert");
  assert.equal(gateFuerEinheit({ ...basis, typ: "hit", krankheit: "keine" }).art, "unveraendert");
  // Ruhetag und Wettkampf bleiben unangetastet — der Block im Kontext traegt die Aussage.
  assert.equal(gateFuerEinheit({ ...basis, typ: "wettkampf", krankheit: "unterhalb" }).art, "unveraendert");
});

test("Krankheit ist strenger als der Wiedereinstieg und steht davor", () => {
  const w = gateFuerEinheit({ ...basis, typ: "z1z2", krankheit: "unterhalb", returnToTraining: true });
  assert.equal(w.art, "ruhetag-anbieten");
  assert.match(w.grund, /11\.2/);
});

const day = (date, over = {}) => ({ date, restingHr: 48, restingHrMethod: "device", hrv: 60, sleepHours: 7.5, sleepStatus: null, ...over });
const historie = Array.from({ length: 20 }, (_, i) => day(`2026-08-${String(19 + i).padStart(2, "0")}`, { handgelenkTempC: 35.6 }));

test("Alarme: Herz-Ereignis der Uhr und Fieber sind Alarme, eingetragene Symptome ein Hinweis", () => {
  const heute = day(H, {
    tagesDetail: { ereignisse: ["Unregelmaessiger Herzrhythmus 03:10", "Gehstabilitaet niedrig (Apple-Warnung) 09:00"], koerpertempC: 38.2, symptome: { Husten: 2, Akne: 1 } },
  });
  const alerts = detectHealthAlerts([heute, ...historie]);
  const ereignis = alerts.find((a) => a.key === `ereignis-${H}`);
  assert.equal(ereignis?.level, "alarm");
  assert.match(ereignis.detail, /Unregelmaessiger Herzrhythmus 03:10/);
  assert.doesNotMatch(ereignis.detail, /Gehstabilitaet/);
  assert.equal(alerts.find((a) => a.key === `fieber-${H}`)?.level, "alarm");
  const symptome = alerts.find((a) => a.key === `symptome-${H}`);
  assert.equal(symptome?.level, "hinweis");
  assert.match(symptome.detail, /Husten/);
  assert.doesNotMatch(symptome.detail, /Akne/);
});

test("Alarme: Handgelenktemperatur nur gegen die eigene Norm, nur als Hinweis, nur mit genug Naechten", () => {
  const warm = detectHealthAlerts([day(H, { handgelenkTempC: 36.3 }), ...historie]);
  const hinweis = warm.find((a) => a.key === `handgelenk-${H}`);
  assert.equal(hinweis?.level, "hinweis");
  assert.match(hinweis.detail, /\+0\.7 °C/);
  assert.equal(detectHealthAlerts([day(H, { handgelenkTempC: 35.8 }), ...historie]).some((a) => a.key.startsWith("handgelenk")), false);
  assert.equal(detectHealthAlerts([day(H, { handgelenkTempC: 36.3 }), ...historie.slice(0, 3)]).some((a) => a.key.startsWith("handgelenk")), false);
  // Ohne die neuen Felder: unveraendert kein Alarm.
  assert.equal(detectHealthAlerts([day(H), ...historie]).length, 0);
});

test("Alarme: die fertige Abweichung der Uhr zaehlt genauso, aber nur ohne eigene Rechnung", () => {
  const schluessel = `handgelenk-${H}`;
  const mit = (over, tage = historie) => detectHealthAlerts([day(H, over), ...tage]).find((a) => a.key === schluessel);
  assert.match(mit({ hautAbweichungC: 0.8 }).detail, /\+0\.8 °C/);
  assert.equal(mit({ hautAbweichungC: 0.2 }), undefined);
  assert.equal(mit({ hautAbweichungC: -0.9 }), undefined, "kaelter ist kein Zeichen eines Infekts");
  assert.equal(mit({ handgelenkTempC: 35.7, hautAbweichungC: 0.8 }), undefined, "die eigene Rechnung geht vor");
  assert.match(mit({ handgelenkTempC: 36.3, hautAbweichungC: 0.8 }, historie.slice(0, 3)).detail, /\+0\.8 °C/, "zu wenig Naechte fuer die eigene");
});
