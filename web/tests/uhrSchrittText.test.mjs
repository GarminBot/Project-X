// Was in einem Abschnitt des Trainings auf der Uhr zu lesen ist (lib/uhr/schrittText.ts)
// und der Ablauf in seiner Beschreibung (lib/uhr/garminGemeinsam.ts, lib/planRender.ts).
//
// Fynn, 24.12.2026: der Ablauf der Einheit soll bei Garmin in die Abschnitte. Die
// Texte unten sind aus der Produktion abgeschrieben (30.09. bis 27.12.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockNotiz, schrittNotiz, schrittText } from "../lib/uhr/schrittText.ts";
import { gehoertZurZeile, istVonUns, trainingsBeschreibung, workoutMarker } from "../lib/uhr/garminGemeinsam.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const s = (mehr = {}) => ({ kind: "single", stepType: "interval", durationMinutes: 1, ...mehr });

test("Name, Beschriftung und Hinweis werden eine Zeile, nichts steht doppelt", () => {
  for (const [felder, erwartet] of [
    [{ uebung: "Sprint (maximal)" }, "Sprint (maximal)"],
    [{ uebung: "Stretching", hinweis: "Ruhig halten, keine Dehnung erzwingen." }, "Stretching: Ruhig halten, keine Dehnung erzwingen."],
    [{ uebung: "Kadenz-Block", description: "95-105 U/min, gleichmaessig treten" }, "Kadenz-Block: 95-105 U/min, gleichmaessig treten"],
    [{ uebung: "Kniebeuge", description: "Kniebeuge 55 kg", hinweis: "Knie über den Zehen" }, "Kniebeuge 55 kg - Knie über den Zehen"],
    [{ uebung: "Kniebeugen", description: "Kniebeuge 55 kg" }, "Kniebeuge 55 kg"],
    [{ uebung: "Sprungkniebeuge", description: "Sprung-Kniebeuge, 5 Wdh." }, "Sprung-Kniebeuge, 5 Wdh."],
    [{ description: "Plank, Becken stabil halten", hinweis: "Becken stabil, nicht durchhängen" }, "Plank, Becken stabil halten - nicht durchhängen"],
    // normalisiereSchritte legt einen Hinweis gekuerzt in die leere Beschriftung.
    [{ description: "Locker weiterlaufen, Schritte kurz", hinweis: "Locker weiterlaufen; Schritte kurz und leicht halten" }, "Locker weiterlaufen; Schritte kurz und leicht halten"],
    [{ description: "Locker weiterlaufen" }, "Locker weiterlaufen"],
    [{}, null],
  ]) {
    assert.equal(schrittText(s(felder)), erwartet, JSON.stringify(felder));
  }
});

test("Rohdaten, interne Kennungen und die Art des Schritts gehen nicht auf die Uhr", () => {
  assert.equal(schrittText(s({ description: 'Locker und gleichmässig bleiben. **watchSteps** ```json {"steps":[{"kind":"repeat"' })), "Locker und gleichmässig bleiben.");
  assert.equal(schrittText(s({ description: "Knieheben (R-66), ruhig" })), "Knieheben, ruhig");
  assert.equal(schrittText(s({ uebung: "warmup" })), null);
  assert.equal(schrittText(s({ uebung: "Warmup", hinweis: "Locker einpedalieren oder traben" })), "Locker einpedalieren oder traben");
  assert.equal(blockNotiz("Serie 1 (R-66)"), "Serie 1");
  assert.equal(blockNotiz(undefined), null);
});

test("eine Belastung hat immer ein Wort; was Garmin selbst beschriftet, bleibt ohne Text leer", () => {
  assert.deepEqual([schrittNotiz(s(), "running", true), schrittNotiz(s(), "running", false)], ["Belastung", "Hauptteil"]);
  for (const stepType of ["warmup", "recovery", "rest", "cooldown"]) assert.equal(schrittNotiz(s({ stepType }), "running", true), null, stepType);
  assert.equal(schrittNotiz(s({ stepType: "rest", uebung: "Seitenwechsel" }), "other", true), "Seitenwechsel");
});

test("eine sehr lange Notiz endet an einer Wortgrenze", () => {
  const t = schrittText(s({ uebung: "Grundlage", hinweis: "locker rollen und trinken, ".repeat(20) }));
  assert.ok(t.length <= 200, String(t.length));
  assert.match(t, /^Grundlage: locker rollen.*(?:rollen|und|trinken|locker) \.\.\.$/);
});

// ── Die Beschreibung ─────────────────────────────────────────────────────────
//
// Garmin Connect zeigt sie zweimal, unter dem Titel und bei «Notizen» (Fynn,
// 26.12.2026: «es ist jetzt doppelt die beschreibung», «kurzfassung»). Die
// Einheiten unten sind echte aus der Produktion.

const MARKE = "Sniixx Coach · 11111111";
/** Die Zeilen des Ablaufs, ohne den Marker darunter. */
const ablauf = (plan) => {
  const t = trainingsBeschreibung(plan, ID);
  assert.ok(t.endsWith(`\n\n${MARKE}`), t);
  return t.slice(0, -MARKE.length - 2).split("\n");
};
const ziel = (type, min, max) => ({ target: { type, min, max } });
const mal = (iterations, ...steps) => ({ kind: "repeat", iterations, steps });
const pause = (durationMinutes) => s({ stepType: "rest", durationMinutes });
const lauf = (...steps) => ({ sport: "running", steps });
const LOCKER = ziel("pace", 5.25, 5.9167);

test("die Beschreibung hat eine Zeile je Abschnitt: Menge, Name, Zielwert — und darunter den Marker", () => {
  // Fynns Lauf vom 26.12.2026, Wort fuer Wort die Fassung, die er gewaehlt hat.
  const einheit = {
    ...lauf(
      s({ stepType: "warmup", durationMinutes: 5, description: "Lockeres Einlaufen, 170-180 Schritte/min", ...ziel("heart_rate", 133, 152) }),
      s({ durationMinutes: 30, description: "Gleichmässig locker, 170-180 Schritte/min", ...LOCKER }),
    ),
    kurz: "Locker ausspulen, damit die Beine frisch sind.",
  };
  assert.equal(trainingsBeschreibung(einheit, ID), "5 Min Einlaufen · Puls 133–152\n30 Min Hauptteil · Pace 5:15–5:55\n\nSniixx Coach · 11111111");
  assert.equal(trainingsBeschreibung(einheit, ID, { ohneAblauf: true }), MARKE, "der zweite Versuch nach einer Ablehnung");
  assert.equal(trainingsBeschreibung(lauf(), ID), MARKE);
});

test("«Hauptteil» steht nur, wo er genug sagt; sonst heisst der Abschnitt, wie ihn der Coach nennt", () => {
  // Mehrere Abschnitte unterscheiden sich nur am Namen.
  assert.deepEqual(
    ablauf(lauf(
      s({ durationMinutes: 20, description: "Lockerer Einstieg, Grundlagen 5:15-5:55/km, 170-180 Schritte/min", ...LOCKER }),
      mal(3, s({ durationMinutes: 5, description: "Kadenzblock: 170-180 Schritte/min, entspannt bleiben" }), s({ stepType: "recovery", durationMinutes: 2, description: "Locker traben, Kadenz lösen" })),
      s({ durationMinutes: 21, description: "Locker auslaufen, Grundlagen 5:15-5:55/km", ...LOCKER }),
    )),
    ["20 Min Lockerer Einstieg · Pace 5:15–5:55", "3 × 5 Min Kadenzblock: 170–180 Schritte/min / 2 Min Locker traben", "21 Min Locker auslaufen · Pace 5:15–5:55"],
  );
  // Einer neben Intervallen ist nicht der Hauptteil.
  assert.deepEqual(
    ablauf(lauf(s({ durationMinutes: 28, description: "Grundlage locker, ruhig", ...LOCKER }), mal(6, s({ durationMinutes: undefined, distanceMeters: 200, description: "Locker-schnell, schnelle Schritte" })))),
    ["28 Min Grundlage locker · Pace 5:15–5:55", "6 × 200 m Locker-schnell"],
  );
  // «Negative Split»: am ersten Satzteil sieht man den Unterschied nicht, also steht der zweite dabei. Sonst hiesse es «2 × 21 Min Locker».
  assert.deepEqual(
    ablauf(lauf(
      s({ durationMinutes: 21, description: "Locker, ruhig, 170-180 Schritte/min" }),
      s({ durationMinutes: 21, description: "Locker, etwas zügiger, 170-180 Schritte/min" }),
      mal(6, s({ durationMinutes: 1 / 3, uebung: "Steigerung" }), s({ stepType: "recovery", durationMinutes: 1 })),
    )),
    ["21 Min Locker, ruhig", "21 Min Locker, etwas zügiger", "6 × 20 Sek Steigerung / 1 Min Erholung"],
  );
  // Derselbe Text davor und danach bleibt kurz.
  assert.deepEqual(
    ablauf(lauf(s({ durationMinutes: 9, description: "Locker, 85-95 U/min" }), mal(3, s({ durationMinutes: 5, description: "170-180 Schritte/min" }), s({ stepType: "recovery", durationMinutes: 2 })), s({ durationMinutes: 8, description: "Locker, 85-95 U/min" }))),
    ["9 Min Locker", "3 × 5 Min 170–180 Schritte/min / 2 Min Erholung", "8 Min Locker"],
  );
  // Ohne Zielwert sagt «30 Sek Hauptteil» nichts.
  const allein = (felder) => ablauf({ sport: "other", steps: [s(felder)] });
  assert.deepEqual(allein({ durationMinutes: 0.5, uebung: "Sprint (maximal)" }), ["30 Sek Sprint (maximal)"]);
  assert.deepEqual(allein({ durationMinutes: 14, description: "Hüftöffner und Hüftbeuger, tief atmen." }), ["14 Min Hüftöffner und Hüftbeuger"]);
  assert.deepEqual(allein({ durationMinutes: 15, description: "1. Hälfte. Danach steigern." }), ["15 Min 1. Hälfte"], "der Punkt nach einer Zahl endet keinen Satz");
  assert.deepEqual(allein({ durationMinutes: 20 }), ["20 Min Hauptteil"], "ohne Text bleibt nur das");
  const [lang] = allein({ durationMinutes: 10, description: "Ruhig weiterlaufen und dabei die Arme locker mitschwingen lassen bis zum Schluss" });
  assert.match(lang, /^10 Min Ruhig weiterlaufen .{10,30} …$/);
});

test("keine Zahl steht zweimal in einer Zeile, und «Belastung» neben der Strecke sagt nichts", () => {
  for (const [felder, erwartet] of [
    [{ durationMinutes: 0.5, description: "30 s hart — 85-95 Schritte", ...ziel("power", 271, 315) }, "30 Sek hart · Watt 271–315"],
    [{ durationMinutes: 0.5, uebung: "Kurzintervall", hinweis: "30 s hart, maximal aerob" }, "30 Sek Kurzintervall"],
    [{ durationMinutes: 0.5, description: "Steigerung (30 Sek)" }, "30 Sek Steigerung"],
    [{ durationMinutes: 8, description: "Zügig mit 2 min Endspurt" }, "8 Min Zügig mit 2 min Endspurt"],
    [{ durationMinutes: 8, description: "Schwellenband 4:05-4:15/km, gleichmässig", ...ziel("pace", 4.05, 4.15) }, "8 Min Schwellenband · Pace 4:03–4:09"],
    [{ durationMinutes: 5, description: "Nahe VO2max, 440-460 W", ...ziel("power", 440, 460) }, "5 Min Nahe VO2max · Watt 440–460"],
    [{ durationMinutes: 8, description: "Schwellenband 4:05-4:15/km, gleichmässig" }, "8 Min Schwellenband 4:05–4:15/km"],
    [{ durationMinutes: undefined, distanceMeters: 1000, description: "1 km im Wettkampftempo — ruhig bleiben" }, "1 km im Wettkampftempo"],
    [{ durationMinutes: 5, uebung: "Kadenz-Block", hinweis: "170-180 Schritte/min, kurze Schritte" }, "5 Min Kadenz-Block: 170–180 Schritte/min"],
    [{ durationMinutes: undefined, distanceMeters: 800, ...ziel("pace", 4, 4.5) }, "800 m · Pace 4:00–4:30"],
  ]) {
    assert.deepEqual(ablauf(lauf(mal(4, s(felder), s({ stepType: "recovery", durationMinutes: 2 })))), [`4 × ${erwartet} / 2 Min Erholung`], JSON.stringify(felder));
  }
  // «Locker» allein ist noch kein Kadenz-Block, und beim Gehen ist das Tempo die Vorgabe. In der Pause bleibt beides weg.
  const locker = s({ stepType: "recovery", durationMinutes: 3, description: "Locker, 85-95 U/min" });
  assert.deepEqual(ablauf(lauf(mal(3, s({ durationMinutes: 6, description: "Locker, 170-180 Schritte/min" }), locker))), ["3 × 6 Min Locker, 170–180 Schritte/min / 3 Min Locker"]);
  assert.deepEqual(ablauf({ sport: "walking", steps: [s({ durationMinutes: 26, description: "Zügig gehen, 4,8–5,2 km/h, 170-180 Schritte/min" })] }), ["26 Min Zügig gehen, 4,8–5,2 km/h"]);
  assert.deepEqual(ablauf(lauf(s({ durationMinutes: 80, description: "Gleichmässig, Locker, 170-180 Schritte/min" }))), ["80 Min Locker"]);
  // Ab drei Teilen steht «Runden», sonst liest man das «4 ×» nur auf den ersten.
  assert.deepEqual(ablauf(lauf(mal(5, s({ durationMinutes: 4, uebung: "Grundlast" }), s({ durationMinutes: 0.5, uebung: "Surge" }), s({ stepType: "recovery", durationMinutes: 3 })))), ["5 Runden: 4 Min Grundlast / 30 Sek Surge / 3 Min Erholung"]);
  // Dasselbe Paar dreimal in jeder Runde steht einmal da.
  const [vo2, surge, traben] = [s({ durationMinutes: 7 / 6, description: "VO2max", ...ziel("pace", 3.9167, 4.0833) }), s({ durationMinutes: 0.5, description: "Surge" }), s({ stepType: "recovery", durationMinutes: 3, description: "Traben" })];
  assert.deepEqual(ablauf(lauf(mal(5, vo2, surge, vo2, surge, vo2, surge, traben))), ["5 Runden: 3 × (1:10 Min VO2max · Pace 3:55–4:05 / 30 Sek Surge) / 3 Min Traben"]);
  assert.deepEqual(ablauf(lauf(mal(5, vo2, surge, vo2, traben))), ["5 Runden: 1:10 Min VO2max · Pace 3:55–4:05 / 30 Sek Surge / 1:10 Min VO2max · Pace 3:55–4:05 / 3 Min Traben"]);
});

test("gleiche Abschnitte hintereinander sind eine Zeile", () => {
  const sprint = s({ durationMinutes: 0.25, uebung: "Sprint (maximal)" });
  const rad = (...steps) => ablauf({ sport: "cycling", steps });
  assert.deepEqual(rad(sprint, pause(3.5), sprint, pause(3.5), sprint, pause(3.5)), ["3 × 15 Sek Sprint (maximal), Pause 3:30 Min"]);
  assert.deepEqual(rad(sprint, pause(3.5), sprint), ["2 × 15 Sek Sprint (maximal), Pause 3:30 Min"], "nach dem letzten steht keine Pause mehr");
  const serie = mal(13, s({ durationMinutes: 0.5, description: "30 s hart" }), s({ stepType: "recovery", durationMinutes: 0.25, description: "15 s locker" }));
  assert.deepEqual(rad(serie, pause(3), serie, pause(3), serie), ["3 Serien: 13 × 30 Sek hart / 15 Sek locker, Pause 3 Min"]);
  // Eine andere Pause oder etwas dazwischen: zwei Zeilen.
  assert.deepEqual(rad(sprint, pause(2), sprint, pause(4)), ["15 Sek Sprint (maximal), Pause 2 Min", "15 Sek Sprint (maximal), Pause 4 Min"]);
  assert.deepEqual(rad(sprint, s({ durationMinutes: 5, uebung: "Rollen" }), sprint), ["15 Sek Sprint (maximal)", "5 Min Rollen", "15 Sek Sprint (maximal)"]);
  // Gekoppelt: derselbe Text auf dem Rad und zu Fuss ist nicht derselbe Abschnitt.
  const zwanzig = { durationMinutes: 20, uebung: "Locker" };
  assert.deepEqual(rad(s(zwanzig), s({ ...zwanzig, sport: "running" })), ["Rad:", "20 Min Locker", "Lauf:", "20 Min Locker"]);
  // Eine Übung steht vorne mit ihrem Namen, «2 × Kniebeuge 3 × 8 Wdh.» gibt es nicht.
  const kniebeuge = mal(3, s({ uebung: "Kniebeuge", reps: 8 }), pause(1));
  assert.deepEqual(ablauf({ sport: "strength", steps: [kniebeuge, kniebeuge] }), ["Kniebeuge 3 × 8 Wdh., Pause 1 Min", "Kniebeuge 3 × 8 Wdh., Pause 1 Min"]);
});

test("Kraft: Übung, Sätze mal Wiederholungen, Pause; ein Zirkel ist eine Zeile", () => {
  assert.deepEqual(
    ablauf({ sport: "strength", steps: [
      s({ stepType: "warmup", durationMinutes: 5, description: "Hüfte und Schultern mobilisieren" }),
      mal(4, s({ uebung: "Kniebeuge", reps: 4, gewichtKg: 85, hinweis: "Knie über den Zehen" }), pause(2.5)),
      mal(2, s({ uebung: "Seitstütz", description: "Seitstütz 45 s pro Seite" }), pause(0.5)),
      mal(2, s({ uebung: "Dead Hang", description: "Dead Hang, maximale Haltezeit" }), pause(1.5)),
      s({ uebung: "Plank", durationMinutes: 1 }),
      mal(3, s({ uebung: "Plyometrie Stufe 1", reps: 10 }), pause(1)),
      mal(3, s({ uebung: "Liegestütz", reps: 10 }), pause(0.25), s({ uebung: "Superman", reps: 10 }), pause(0.5)),
    ] }),
    [
      "5 Min Aufwärmen",
      "Kniebeuge 4 × 4 Wdh. · 85 kg, Pause 2:30 Min",
      "Seitstütz 2 × 45 Sek pro Seite, Pause 30 Sek",
      "Dead Hang 2 × maximale Haltezeit, Pause 1:30 Min",
      "Plank 1 Min",
      "Plyometrie Stufe 1: 3 × 10 Wdh., Pause 1 Min",
      "3 Runden: Liegestütz 10 Wdh. / Superman 10 Wdh., Pause 15 Sek zwischen den Übungen, 30 Sek nach jeder Runde",
    ],
  );
  // Gekoppelt: die Sportart steht ueber ihrem Teil.
  assert.deepEqual(ablauf({ sport: "cycling", steps: [s({ durationMinutes: 40, uebung: "Grundlage" }), s({ sport: "strength", uebung: "Plank" })] }), ["Rad:", "40 Min Grundlage", "Kraft:", "Plank 1 Min"]);
});

test("wird es zu lang, fallen Zeilen am Ende weg — der Marker nie", () => {
  const kraft = (n) => ({ sport: "strength", steps: Array.from({ length: n }, (_, i) => mal(3, s({ uebung: `Übung Nummer ${i + 1}`, reps: 8 }), pause(1.5))) });
  assert.equal(ablauf(kraft(18)).length, 18, "achtzehn Übungen passen");
  const viele = ablauf(kraft(60));
  assert.deepEqual([viele.at(-2), viele.at(-1)], [`Übung Nummer ${viele.length - 1}: 3 × 8 Wdh., Pause 1:30 Min`, "..."]);
  assert.ok(viele.join("\n").length <= 900 - MARKE.length - 2, String(viele.join("\n").length));
});

test("Motocross: auf der Uhr steht nur der Rahmen, also steht der Text der Einheit da", () => {
  const rahmen = { sport: "other", nurRahmen: true, steps: [s({ durationMinutes: 60, description: "MX-Fahrtag" })] };
  assert.equal(trainingsBeschreibung(rahmen, ID, { text: " 3 Motos zu 15 Min, dazwischen 10 Min Pause. " }), `3 Motos zu 15 Min, dazwischen 10 Min Pause.\n\n${MARKE}`);
  assert.equal(trainingsBeschreibung(rahmen, ID), `60 Min MX-Fahrtag\n\n${MARKE}`, "ohne Text bleibt der Rahmen");
  const lang = trainingsBeschreibung(rahmen, ID, { text: "Moto fahren und Linien suchen. ".repeat(60) });
  assert.ok(lang.length <= 900, String(lang.length));
  assert.match(lang, /(?:Moto|fahren|und|Linien|suchen\.) \.\.\.\n\nSniixx Coach · 11111111$/, "gekürzt an einer Wortgrenze");
});

test("der Marker ist kurz, und die alte Form bleibt lesbar: solche Trainings liegen noch auf Uhren", () => {
  const ANDERE = "11111112-1111-4111-8111-111111111111";
  const ALT = `Von deinem AI-Coach geplant. [ref:${ID}]`;
  assert.equal(workoutMarker(ID), MARKE);
  for (const text of [MARKE, `30 Min Hauptteil\n\n${MARKE}`, ALT, `A  Hauptteil — 30 Min\n\n${ALT}`, "Sniixx Coach 11111111", "Sniixx Coach Â· 11111111", MARKE.toUpperCase()]) {
    assert.deepEqual([istVonUns(text), gehoertZurZeile(text, ID), gehoertZurZeile(text, ANDERE)], [true, true, false], text);
  }
  assert.deepEqual([istVonUns("Von deinem AI-Coach geplant."), gehoertZurZeile("Von deinem AI-Coach geplant.", ID)], [true, false], "ganz alt, ohne Rückbezug");
  for (const text of [null, undefined, "", "Bergauf mit Ruben", "nach dem Plan von Sniixx Coach", "Sniixx Coach · 1111", "Sniixx Coach · 111111112"]) {
    assert.deepEqual([istVonUns(text), gehoertZurZeile(text, ID)], [false, false], String(text));
  }
});
