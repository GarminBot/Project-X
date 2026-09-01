/**
 * Die Startzeit-Erkennung, geprueft an ECHTEN Produktionstexten.
 *
 * Der Anlass: eine Einheit mit "Fester Vereinstermin 19:30-21:00 Uhr" im
 * Freitext stand auf der Tagesachse mittags, weil nur der Tagesabschnitt
 * ausgewertet wurde. Die Gegenrichtung ist genauso wichtig: Trainingstexte
 * sind voll von Zahlenpaaren, die wie Uhrzeiten aussehen. Eine falsch
 * gelesene Startzeit ist schlimmer als gar keine.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { startzeitAusText, startzeitAusSpalte, startzeitVon } from "../lib/planStartzeit.ts";

// ── ECHTE TEXTE AUS PRODUKTION, die eine Startzeit TRAGEN ─────────────────
const TRIFFT = [
  ["Fester Vereinstermin 19:30–21:00 Uhr, nicht verschiebbar — Tag 2 deiner Trainingswoche", 19.5],
  ["Fester Vereinstermin 19:30-21:00 Uhr, nicht verschiebbar", 19.5],
  ["Fester Vereinstermin 19:30–21:00 — gemäss deinem Wochenskelett", 19.5],
  ["FC Meisterschwanden 1b, 20:00-22:00 — das Spiel IST heute die Belastung", 20],
  ["FC Tägerig 1a, 17:30-19:30 — das Spiel ist die Belastung des Tages", 17.5],
  ["FC Tägerig (19:00–21:00, Prio C) ist die Tagesbelastung", 19],
  ["FC Othmarsingen (20:00-22:00, Prio C) — dein reguläres Vereinstraining fällt aus", 20],
  ["Treffpunkt 18:45, Abfahrt kurz danach", 18.75],
  ["Start 07:00 Uhr beim Sportplatz", 7],
  ["Beginnt um 6:30 Uhr", 6.5],
];

// ── ECHTE TEXTE AUS PRODUKTION, die KEINE Startzeit tragen ────────────────
const TRIFFT_NICHT = [
  "75-80 Min, ~11-12 km, komplett Z1-Z2 bei 6:10-6:30/km, HF unter 155",
  "Deine Zonen basieren auf dem 23.08-Test (4:34/km Testpace)",
  "Pacing-Regel: die ersten 3 Wiederholungen bewusst am oberen Ende des Bandes NICHT beginnen — eher 4:06",
  "Nach deiner FTP-Testwoche mit 4:11/km Ø über 20 Min sind die 3-Minuten-Blöcke hart",
  "100 Min locker, Zone 2, HF 125-133 bpm, Pace 5:55-6:10/km, Kadenz 170-180",
  "50 Min locker, HF 125-132 bpm, Pace 5:50-6:10/km (deine reale Locker-Mediane liegt bei 5:52-6:07)",
  "Struktur: 10 Min sehr locker einschwingen (ab 6:20/km), dann 55 Min stabiles Z2-Tempo um 6:00-6:10/km",
  "10min Einlaufen, 25min Hauptteil bei 6:00-6:20/km, HF 145-155bpm",
  "Lockere Ausfahrt 60min bei deinem üblichen Grundlagen-Tempo (~2:39min/km)",
  "WATTGESTEUERT: 295-310 W (Stryd), Band aus deinen letzten lockeren Läufen bei 5:50-6:00/km",
  "Morgen startet die erste Schwelleneinheit mit dem neu kalibrierten Wert 4:48/km",
  "Vollständige Erholung nach dem Feldtest gestern (8.19 km/45 Min, Ø-Puls 139, RPE 8/10)",
  "Statt Schwelleneinheit: lockerer Lauf, 45 Min, 6:00-6:20/km, HF 145-155bpm",
  "5 km bei 6:10-6:30/km, HF unter 155 bpm, Kadenz 170-180 Schritte/min",
  "Nach dem Feldtest vom 23.08 (Schwellenpace 4:48/km)",
  "50-55 Min gesamt: 10 Min einlaufen, 3 Steigerungen à 20 s, dann 2×13 Min @ 90-95 % LT2",
];

test("echte Produktionstexte mit Startzeit werden gelesen", () => {
  for (const [text, erwartet] of TRIFFT) {
    assert.equal(startzeitAusText(text), erwartet, `sollte ${erwartet} ergeben: ${text.slice(0, 60)}`);
  }
});

test("echte Trainingstexte ohne Startzeit ergeben nichts", () => {
  for (const text of TRIFFT_NICHT) {
    assert.equal(startzeitAusText(text), null, `sollte NICHTS ergeben: ${text.slice(0, 70)}`);
  }
});

test("SKEPTIKER: eine Zeitspanne mit Einheit ist keine Uhrzeit", () => {
  // Gemeldet als kritisch: "8:00-10:00 Min" ergab 08:00, weil nur hinter der
  // ERSTEN Zahl auf eine Einheit geprueft wurde.
  assert.equal(startzeitAusText("Bergintervalle 8:00-10:00 Min am Stueck, dazwischen locker runter"), null);
  assert.equal(startzeitAusText("Bloecke von 6:00-8:00 Min steigern"), null);
  assert.equal(startzeitAusText("Fahrtspiel 5:00-7:00 Min wechseln"), null);
  assert.equal(startzeitAusText("6x 3:00 hart, 2:00 locker"), null, "ein Faktor davor macht es zur Dauer");
});

test("SKEPTIKER: ein Fachwort anderswo im Satz kippt die Uhrzeit nicht", () => {
  // Gemeldet als kritisch: der ganze Satz wurde verworfen, sobald irgendwo
  // ein Messwort stand — und das ist die haeufigste Satzform ueberhaupt.
  assert.equal(startzeitAusText("Longrun 21 km, Start 07:00 Uhr, Pace 5:20/km"), 7);
  assert.equal(startzeitAusText("Vereinstraining 19:30 Uhr, Zone 1-2 einlaufen"), 19.5);
  assert.equal(startzeitAusText("Longrun mit Schnitt 5:30, Start 08:00 Uhr"), 8);
  assert.equal(startzeitAusText("Einheit auf der Bahn, Start 18:30 Uhr, HF-Zonen beachten"), 18.5);
});

test("SKEPTIKER: der Morgen als Tageszeit ist nicht der Folgetag", () => {
  assert.equal(startzeitAusText("Lockerer Dauerlauf am Morgen, Start 06:30 Uhr"), 6.5);
  assert.equal(startzeitAusText("Heute Morgen um 07:00 Uhr locker starten"), 7);
  assert.equal(startzeitAusText("morgen um 07:00 Uhr"), null, "klein geschrieben = Folgetag");
});

test("SKEPTIKER: der EIGENE Wochentag ist kein Fremdbezug", () => {
  assert.equal(
    startzeitAusText("Dienstag 19:30-21:00 Fussballtraining — fester Termin", { wochentag: "Di" }),
    19.5,
  );
  assert.equal(
    startzeitAusText("Bewusst frei vor dem Auswärtsspiel am Samstag 17:30", { wochentag: "Fr" }),
    null,
    "ein ANDERER Wochentag bleibt ein Fremdbezug",
  );
});

test("SKEPTIKER: die deutsche Punkt-Schreibweise, aber nur mit Uhr", () => {
  assert.equal(startzeitAusText("Vereinstraining um 19.30 Uhr"), 19.5);
  assert.equal(startzeitAusText("Fussballtraining 19.30-21.00 Uhr, fester Termin"), 19.5);
  // Ohne "Uhr" bleibt der Punkt gesperrt — sonst wird aus dem Datum eine Zeit.
  assert.equal(startzeitAusText("Nach dem Test vom 23.08"), null);
  assert.equal(startzeitAusText("Lager vom 08.09-12.09"), null, "ein Datumsbereich ist keine Uhrzeit");
});

test("SKEPTIKER: eine gelesene Zeit muss zum Tagesabschnitt passen", () => {
  // "Morgens locker, weil abends um 19:30 Vereinstraining ist" zog die
  // Morgeneinheit sonst in den Abend.
  assert.equal(startzeitAusText("Morgens locker, weil abends um 19:30 Uhr Vereinstraining ist", { slot: "am" }), null);
  assert.equal(startzeitAusText("Abends um 19:30 Uhr", { slot: "pm" }), 19.5);
  assert.equal(startzeitAusText("Morgens um 07:00 Uhr", { slot: "am" }), 7);
  // Ohne Slot-Angabe gilt die Zeit wie bisher.
  assert.equal(startzeitAusText("um 19:30 Uhr"), 19.5);
});

test("ein Termin an einem anderen Tag zaehlt nicht fuer heute", () => {
  // Genau dieser Satz steht in Produktion an einem Ruhetag. Ohne die Regel
  // haette der Ruhetag eine Einheit um 17:30 bekommen.
  assert.equal(
    startzeitAusText("Bewusster freier Freitag vor dem Auswärtsspiel am Samstag 17:30 — nach Fussballtraining"),
    null,
  );
  assert.equal(startzeitAusText("Wie gestern um 19:30"), null);
  assert.equal(startzeitAusText("Morgen um 07:00 Uhr"), null);
});

test("ein Datum wird nie als Uhrzeit gelesen", () => {
  // Der Punkt ist bewusst kein Trennzeichen: aus "23.08" wuerde sonst 23:08.
  assert.equal(startzeitAusText("Nach dem Test vom 23.08"), null);
  assert.equal(startzeitAusText("Longrun am 29.08 über 109 Min"), null);
  assert.equal(startzeitAusText("Termin am 18.00"), null);
});

test("ohne Anker keine Uhrzeit", () => {
  // Eine nackte Zahl im Text ist zu wenig — sie koennte alles sein.
  assert.equal(startzeitAusText("Wir sehen uns 19:30"), null);
  assert.equal(startzeitAusText("Wir sehen uns um 19:30"), 19.5);
  assert.equal(startzeitAusText("19:30 Uhr"), 19.5);
  assert.equal(startzeitAusText("19:30-21:00"), 19.5);
});

test("unplausible Stunden werden verworfen", () => {
  assert.equal(startzeitAusText("um 4:30"), null, "vor 5 Uhr trainiert niemand, dort liegen die Pace-Werte");
  assert.equal(startzeitAusText("um 25:00 Uhr"), null);
  assert.equal(startzeitAusText("um 19:75 Uhr"), null);
  assert.equal(startzeitAusText("um 23:00 Uhr"), 23);
  assert.equal(startzeitAusText("um 5:00 Uhr"), 5);
});

test("die Spalte wird streng gelesen", () => {
  assert.equal(startzeitAusSpalte("19:30"), 19.5);
  assert.equal(startzeitAusSpalte("7:05"), 7 + 5 / 60);
  assert.equal(startzeitAusSpalte("00:00"), 0, "Mitternacht ist eine gueltige Angabe");
  assert.equal(startzeitAusSpalte(null), null);
  assert.equal(startzeitAusSpalte(""), null);
  assert.equal(startzeitAusSpalte("abends"), null);
  assert.equal(startzeitAusSpalte("19:30 Uhr"), null, "Zusatz macht die Angabe unklar");
  assert.equal(startzeitAusSpalte("25:00"), null);
});

test("die Spalte schlaegt den Freitext", () => {
  const e = { startTime: "06:15", title: "Fussballtraining", detail: "Fester Vereinstermin 19:30-21:00 Uhr" };
  assert.deepEqual(startzeitVon(e), { std: 6.25, herkunft: "gesetzt" });
});

test("ohne Spalte gilt der Freitext, ohne beides nichts", () => {
  assert.deepEqual(
    startzeitVon({ startTime: null, title: "Fussballtraining (fix)", detail: "Fester Vereinstermin 19:30-21:00 Uhr" }),
    { std: 19.5, herkunft: "gelesen" },
  );
  assert.equal(startzeitVon({ startTime: null, title: "Longrun", detail: "90 Min locker in Zone 2" }), null);
  assert.equal(startzeitVon({}), null);
});

test("der Titel wird vor der Beschreibung gelesen", () => {
  assert.deepEqual(startzeitVon({ title: "Spiel um 14:00 Uhr", detail: "Anpfiff 16:00 Uhr" }), {
    std: 14,
    herkunft: "gelesen",
  });
});

test("ein Messwert weiter hinten reisst eine echte Uhrzeit nicht mit", () => {
  // Satzweise: der erste Satz traegt den Termin, der zweite die Pace.
  assert.equal(
    startzeitAusText("Fester Vereinstermin 19:30-21:00 Uhr. Danach locker auslaufen bei 6:10/km, HF unter 140."),
    19.5,
  );
});
