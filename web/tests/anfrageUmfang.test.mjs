// Welche Tage und Einheiten meint er (R-148, lib/engines/anfrageUmfang.ts)? Rein, ohne Datenbank.
// Ueber das echte Werkzeug: tests/planUmfang.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anfrageUmfang, ausserhalb, genannteTage, nurFrage, willNichts } from "../lib/engines/anfrageUmfang.ts";
import { erkennePlanAbsicht } from "../lib/engines/planAbsicht.ts";

// Ein Donnerstag.
const HEUTE = "2026-12-24";
const tage = (t) => [...genannteTage(t, HEUTE)].sort();
const umfang = (text, mehr = {}) => anfrageUmfang({ text, heute: HEUTE, ...mehr });

test("Tage: ausgeschrieben, kurz, als Datum — ein Wochentag kann diese oder nächste Woche meinen", () => {
  assert.deepEqual(tage("Heute geht nicht, lieber morgen"), ["2026-12-24", "2026-12-25"]);
  assert.deepEqual(tage("übermorgen"), ["2026-12-26"]);
  assert.deepEqual(tage("Verschieb es auf Dienstag"), ["2026-12-29", "2027-01-05"]);
  assert.deepEqual(tage("Di und Do tauschen"), ["2026-12-24", "2026-12-29", "2026-12-31", "2027-01-05"]);
  assert.deepEqual(tage("am so auf dem Velo"), ["2026-12-27", "2027-01-03"]);
  assert.deepEqual(tage("Sa und So bin ich weg"), ["2026-12-26", "2026-12-27", "2027-01-02", "2027-01-03"]);
  assert.deepEqual(tage("am 27.12. und am 3.1."), ["2026-12-27", "2027-01-03"]);
  assert.deepEqual(tage("am 30. bitte frei"), ["2026-12-30"]);
  assert.deepEqual(tage("am Wochenende"), ["2026-12-26", "2026-12-27", "2027-01-02", "2027-01-03"]);
});

test("Tage: was keiner ist", () => {
  // «Mittwoch Morgen» ist nicht der Tag nach heute, und «so» und «do» sind Woerter.
  assert.deepEqual(tage("Mittwoch morgen ist ok"), ["2026-12-30", "2027-01-06"]);
  assert.deepEqual(tage("am Morgen lieber"), []);
  for (const t of ["Ich fahre so 200 Watt", "mach es so", "eine To-do-Liste", "4.45 min/km war hart", "5.5 km gelaufen", "82 kg, 1.5 h"]) assert.deepEqual(tage(t), [], t);
});

test("«Ändere noch nichts»: erkannt in seinen Worten, nicht bei einer Bitte daneben", () => {
  for (const t of [
    "Ändere noch nichts, sag mir zuerst, was du anpassen würdest",
    "Schau dir das an. Noch nichts ändern bitte.",
    "Also Plan nicht ändern",
    "Bitte noch nicht anpassen, aber sag mir, was sich ändern würde",
    "Lass den Plan so",
    "Den Plan bitte noch nicht umstellen",
  ]) {
    assert.equal(willNichts(t), true, t);
    assert.equal(erkennePlanAbsicht(`${t} Morgen anpassen?`).erkannt, false, "und niemand verlangt vom Modell, es doch zu tun");
  }
  for (const t of [
    "Am Dienstag nichts ändern, aber schieb den Longrun auf Sonntag",
    "Kannst du am Dienstag etwas ändern?",
    "Ich mache heute nichts mehr",
    "Heute habe ich nichts gemacht, verschieb es auf morgen",
    "Warum hast du nichts geändert?",
    "Den Dienstag nicht kürzen",
  ]) assert.equal(willNichts(t), false, t);
});

test("Eine Frage ist kein Auftrag (R-152): erkannt nur, wenn die ganze Nachricht eine Auskunft will", () => {
  for (const t of [
    "Warum habe ich keine langen Läufe?",
    "Wieso steht am Dienstag Kraft?",
    "Was bringt mir diese Einheit?",
    "Hallo! Warum ist der Lauf morgen so kurz? Danke",
    "Ist das eine gute Idee? Sag ehrlich.",
    "Welche Strecke ist am Sonntag geplant?",
    "Macht es Sinn, zweimal am Tag zu trainieren?",
  ]) assert.deepEqual([nurFrage(t), umfang(t).frage], [true, true], t);
  for (const t of [
    "Kannst du am Dienstag etwas anderes planen?",
    "Warum steht da immer noch der alte Lauf?",
    "Warum ist die Kraft noch im Plan?",
    "Warum hast du das nicht eingetragen?",
    "Warum so viel? Mach es bitte kürzer.",
    "Warum ist der Lauf so lang? Ich laufe am Freitag mit Lea.",
    "Warum steht am Dienstag Kraft, tausch sie mit dem Lauf?",
    "Wie lange soll ich mit der Erkältung pausieren?",
    "Warum habe ich Schmerzen im Knie?",
    "Wie wäre es mit Freitag?",
    "Der Lauf war gut",
    "Ja",
  ]) assert.equal(nurFrage(t), false, t);
});

test("Hat er eben um etwas gebeten, ist die Frage danach die Erinnerung daran", () => {
  const frage = "Wann ist das Training mit Lea?";
  assert.equal(umfang(frage).frage, true);
  assert.equal(umfang(frage, { davor: ["Trag bitte ein Training mit Lea ein"] }).frage, false);
  assert.equal(umfang(frage, { davor: ["Kannst du am Freitag etwas mit Lea planen?"] }).frage, false);
  assert.equal(umfang(frage, { davor: [frage, "Der Lauf war gut"] }).frage, true, "die Frage selbst und ein Bericht sind keine Bitte");
});

test("Der ganze Plan: Woche, Zeitspanne, Dauerhaftes, Gesundheit", () => {
  for (const t of [
    "Kein Schwimmen dieses und nächstes Wochenende. Bitte umplanen",
    "Pass den Plan an die neuen Zeiten an",
    "Diese Woche habe ich am Dienstag und Freitag keine Zeit",
    "Ab jetzt laufe ich immer am Morgen",
    "Ich bin erkältet, der Lauf morgen geht nicht",
    "Ich möchte mehr Krafttraining",
    "Kein Fussball mehr",
    "Die Doppeltage am Dienstag gehen nicht",
    "Bereite mich bis dahin auf den Lauf vor",
  ]) assert.deepEqual([umfang(t).ganz, umfang(t).nur], [true, null], t);
});

const SCHWELLE = { date: "2026-12-29", title: "Schwelle 3x8", sessionTyp: "schwelle" };
const LAUF = { date: "2026-12-31", title: "Lockerer Lauf", sessionTyp: "z1z2" };
const KRAFT = { date: "2027-01-01", title: "Kraftausdauer Beine", sessionTyp: "kraft" };
const VELO = { date: "2026-12-30", title: "Rad locker", watchSport: "cycling" };
const aus = (text, z, mehr) => ausserhalb(umfang(text, mehr), [z.date], [z]);

test("Ausserhalb ist, was weder am genannten Tag liegt noch die genannte Einheit ist", () => {
  const t = "Stell die Schwelle am Dienstag auf Tempo um";
  assert.deepEqual([SCHWELLE, KRAFT, VELO].map((z) => aus(t, z)), [false, true, true]);
  // Nur die Sportart genannt: jede Einheit dieser Sportart ist gemeint, in jeder Schreibweise.
  assert.deepEqual([VELO, KRAFT].map((z) => aus("Mach das Fahrrad kürzer", z)), [false, true]);
  assert.deepEqual([KRAFT, VELO].map((z) => aus("Bau andere Kraftübungen ein", z)), [false, true]);
  // Die Einheit ohne Sportart: am Wort erkannt.
  assert.equal(aus("Kannst du die Schwelle verschieben?", { ...SCHWELLE, date: "2027-01-05" }), false);
  // Ein anderer Tag, aber dorthin soll sie: Quelle oder Ziel genuegt.
  assert.equal(ausserhalb(umfang("Schieb es auf Freitag"), [VELO.date, "2027-01-01"], [VELO]), false);
});

test("Nichts Bestimmtes genannt: nichts wird aufgehalten", () => {
  for (const t of ["Mach es kürzer", "Kannst du auf 9 Minuten kürzen?", "Aktualisiere den Plan, ich schaue nach", "Das passt mir so nicht"]) {
    assert.deepEqual([umfang(t).ganz, umfang(t).nur], [false, null], t);
    assert.equal(aus(t, KRAFT), false, t);
  }
});

test("Der Verlauf: was er eben nannte, gilt weiter; ein Ja übernimmt, was der Coach vorschlug", () => {
  assert.equal(aus("Mach ihn bitte kürzer", LAUF, { davor: ["Der Lauf am Donnerstag ist mir zu lang"] }), false);
  assert.equal(aus("Mach ihn bitte kürzer", KRAFT, { davor: ["Der Lauf am Donnerstag ist mir zu lang"] }), true);
  const coach = "Dann würde ich am Freitag die Kraft streichen. Soll ich?";
  for (const ja of ["Ja", "ok", "Ja, mach das", "👍", "Passt, aber die Schwelle bleibt"]) assert.equal(aus(ja, KRAFT, { coach }), false, ja);
  assert.equal(aus("Ja", VELO, { coach }), true, "nur, was er vorschlug");
  // Nennt er selbst etwas anderes, gilt der Vorschlag nicht.
  assert.equal(aus("Verschieb lieber das Velo vom Mittwoch auf den Samstag", KRAFT, { coach }), true);
});
