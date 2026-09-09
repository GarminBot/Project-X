// Der Intervals.icu-Trainingstext (lib/uhr/intervalsText.ts).
//
// Reine Funktion, kein Netz, keine Datenbank — geprueft wird genau das, was
// bei einem Fehler NICHT auffaellt: ein Schritt, der statt 800 Meter 800
// Minuten dauert, ein Pulsziel, das als Zahl ohne Bedeutung ankommt, oder eine
// Pace-Spanne, die verkehrt herum steht. Alle drei ergeben ein gueltiges
// Training — nur ein anderes.
import { test } from "node:test";
import assert from "node:assert/strict";

const { baueIntervalsText, intervalsSportTyp, nameIstSicher, INTERVALS } = await import(
  "../lib/uhr/intervalsText.ts"
);

const SCHWELLEN = { lthrRun: 172, lthrRide: 165, ftpWatts: 250, strydCpWatts: 300, thresholdPaceMinPerKm: 4.2 };

const lauf = (steps) => ({ sport: "running", steps });
const einzeln = (o) => ({ kind: "single", stepType: "interval", ...o });

test("Distanz wird `mtr`, niemals `m` — sonst waeren aus 800 Metern 800 Minuten", () => {
  const { text } = baueIntervalsText(lauf([einzeln({ distanceMeters: 800 })]), null, SCHWELLEN);
  assert.match(text, /800mtr/);
  assert.doesNotMatch(text, /\b800m\b/, "800m waere ein 800-MINUTEN-Schritt");
});

test("Dauer: ganze Minuten als m, alles andere in Sekunden", () => {
  const { text } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 15 }), einzeln({ durationMinutes: 1.5 }), einzeln({ durationMinutes: 0.25 })]),
    null,
    SCHWELLEN,
  );
  const zeilen = text.split("\n").filter((z) => z.startsWith("-"));
  assert.equal(zeilen[0], "- 15m");
  assert.equal(zeilen[1], "- 90s", "1,5 Minuten duerfen nicht als 1m30 geraten werden");
  assert.equal(zeilen[2], "- 15s");
});

test("Puls wird in Prozent des Schwellenpulses umgerechnet — bpm kennt Intervals nicht", () => {
  const { text, verluste } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 10, target: { type: "heart_rate", min: 155, max: 165 } })]),
    null,
    SCHWELLEN,
  );
  // 155/172 = 90.1 %, 165/172 = 95.9 %
  assert.match(text, /90-96% LTHR/);
  assert.doesNotMatch(text, /bpm|155|165/);
  assert.equal(verluste.length, 0);
});

test("Ohne Schwellenpuls faellt das Pulsziel NICHT still weg, sondern wird gemeldet", () => {
  const { text, verluste } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 10, target: { type: "heart_rate", min: 155, max: 165 } })]),
    null,
    { ftpWatts: 250 },
  );
  assert.equal(text, "- 10m", "ohne Bezugsgroesse lieber kein Ziel als ein erfundenes");
  assert.equal(verluste.length, 1);
  assert.match(verluste[0].text, /Schwellenpuls/);
  assert.match(verluste[0].text, /155-165 bpm/, "der Athlet muss sehen, was fehlt");
});

test("Pace steht langsam-schnell, mit /km und Suffix Pace", () => {
  const { text } = baueIntervalsText(
    // min = 3.9 min/km ist die SCHNELLERE Vorgabe, max = 4.1 die langsamere.
    lauf([einzeln({ distanceMeters: 1000, target: { type: "pace", min: 3.9, max: 4.1 } })]),
    null,
    SCHWELLEN,
  );
  assert.match(text, /4:06-3:54\/km Pace/, "die langsamere Zahl gehoert nach vorn");
});

test("Watt gehen absolut durch, gleiche Grenzen ohne Bereich", () => {
  const a = baueIntervalsText(lauf([einzeln({ durationMinutes: 5, target: { type: "power", min: 220, max: 260 } })]), null, SCHWELLEN);
  assert.match(a.text, /220-260w/);
  const b = baueIntervalsText(lauf([einzeln({ durationMinutes: 5, target: { type: "power", min: 200, max: 200 } })]), null, SCHWELLEN);
  assert.match(b.text, /- 5m 200w/);
});

test("Wiederholungsblock: Kopfzeile mit nx, Leerzeile davor und danach", () => {
  const { text } = baueIntervalsText(
    lauf([
      einzeln({ stepType: "warmup", durationMinutes: 15, description: "Einlaufen" }),
      {
        kind: "repeat",
        iterations: 6,
        description: "Hauptsatz",
        steps: [
          einzeln({ distanceMeters: 800, description: "schnell" }),
          { kind: "single", stepType: "recovery", durationMinutes: 1.5, description: "Trabpause" },
        ],
      },
      { kind: "single", stepType: "cooldown", durationMinutes: 10, description: "Auslaufen" },
    ]),
    null,
    SCHWELLEN,
  );
  assert.equal(
    text,
    ["- Einlaufen 15m", "", "Hauptsatz 6x", "- schnell 800mtr", "- Trabpause 90s", "", "- Auslaufen 10m"].join("\n"),
  );
});

test("Ein Schrittname mit Zahl-und-Einheit wird weggelassen und gemeldet", () => {
  const { text, verluste } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 20, description: "6x800m Steigerungen" })]),
    null,
    SCHWELLEN,
  );
  assert.equal(text, "- 20m", "sonst laese Intervals die 800m als Vorgabe");
  assert.equal(verluste.length, 1);
  assert.match(verluste[0].text, /6x800m/);
});

test("Ein harmloser Name mit Zahl bleibt stehen", () => {
  assert.equal(nameIstSicher("Zone 2 locker"), true);
  assert.equal(nameIstSicher("Plank"), true);
  assert.equal(nameIstSicher("800m schnell"), false);
  assert.equal(nameIstSicher("200w halten"), false);
  assert.equal(nameIstSicher("30s Sprint"), false);
  assert.equal(nameIstSicher("6x Wiederholung"), false);
});

test("Die Prosa steht als Kopfzeile, ohne fuehrenden Bindestrich", () => {
  const { text } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 40 })]),
    "- Locker laufen, Puls unter 150 halten",
    SCHWELLEN,
  );
  const zeilen = text.split("\n");
  assert.equal(zeilen[0], "Locker laufen, Puls unter 150 halten", "ein fuehrendes - waere eine Schrittzeile");
  assert.equal(zeilen[1], "");
  assert.equal(zeilen[2], "- 40m");
});

test("Mehrzeilige Prosa wird zu einer Zeile", () => {
  const { text } = baueIntervalsText(lauf([einzeln({ durationMinutes: 40 })]), "Erste Zeile\nZweite Zeile", SCHWELLEN);
  assert.equal(text.split("\n")[0], "Erste Zeile Zweite Zeile");
});

test("Ein Schritt ohne Mass wird uebersprungen statt geraten", () => {
  const { text } = baueIntervalsText(
    lauf([einzeln({ durationMinutes: 10 }), einzeln({ description: "offen" })]),
    null,
    SCHWELLEN,
  );
  assert.equal(text, "- 10m");
});

test("Sportarten: belegtes Vokabular, Unbekanntes auf Workout statt geraten", () => {
  assert.equal(intervalsSportTyp("running"), "Run");
  assert.equal(intervalsSportTyp("cycling"), "Ride");
  assert.equal(intervalsSportTyp("swimming"), "Swim");
  assert.equal(intervalsSportTyp("strength"), "WeightTraining");
  assert.equal(intervalsSportTyp("hiit"), "Workout");
});

test("Rad nimmt den Rad-Schwellenpuls, nicht den vom Laufen", () => {
  const { text } = baueIntervalsText(
    { sport: "cycling", steps: [einzeln({ durationMinutes: 20, target: { type: "heart_rate", min: 148, max: 148 } })] },
    null,
    SCHWELLEN,
  );
  // 148/165 = 89.7 % (mit lthrRun 172 waeren es 86 %)
  assert.match(text, /90% LTHR/);
});

test("Faehigkeiten: offene Schritte nein, Uhrzeit ja, aendern ja", () => {
  assert.equal(INTERVALS.offeneSchritte, false);
  assert.equal(INTERVALS.uhrzeit, true, "start_date_local traegt eine Uhrzeit");
  assert.equal(INTERVALS.terminieren, true);
  assert.equal(INTERVALS.aendernLoeschen, true);
  assert.equal(INTERVALS.wiederholungen, true);
});
