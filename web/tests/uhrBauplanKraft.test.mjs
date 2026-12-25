// Die Schrittfolge fuer die Uhr aus dem Text der Planzeile (R-135, 25.12.2026): Kraft, Dehnen, Yoga, Motocross
// (lib/uhr/bauplanKraft.ts, lib/uhr/bauplan.ts). Ausdauer steht in uhrBauplan.test.mjs, die Schreibweise der
// rechten Seite in uhrBauplanHilfe.mjs.
//
// ALLE EINHEITEN SIND ERFUNDEN. Was sie festhalten: je Uebung ein Block mit der Satzpause, die untere Zahl der
// Wiederholungen, die Last nur, wenn der Text eine nennt, und keine Uebung, die der Coach nicht genannt hat.
//
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { kurzform } from "./uhrBauplanHilfe.mjs";

const baue = (title, detail, durationMin, sport = "strength") => bauePlan({ title, detail, sport, durationMin });
/** Eine Tabelle: [Text, Minuten, Kurzform, Titel?, Sportart?] */
function tabelle(name, zeilen) {
  for (const [detail, dauer, soll, title = "Kraft", sport] of zeilen) {
    test(`${name}: ${detail.slice(0, 90)}`, () => {
      const r = baue(title, detail, dauer, sport);
      assert.equal(r.ok ? kurzform(r.steps) : `NEIN: ${r.grund}`, soll);
    });
  }
}

const SQUAT = "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)";

// ── 1. SAETZE, WIEDERHOLUNGEN, LAST ─────────────────────────────────────────

tabelle("Kraft", [
  // Spannen: unten anfangen, die obere Zahl steht daneben. Haltezeit je Seite: die Uhr laeuft fuer beide Seiten.
  ["8 Min aufwärmen. Kniebeuge 3×8–10 bei RPE 7, Pause 2 Min. Ausfallschritte 3×10 je Bein mit 10 kg. Side Plank 2×30–45 s je Seite. Dead Bug 2×10.", 45,
    "auf 8 | 3x(32s 8Wdh «Kniebeuge 8 Wdh.» {bis 10 Wdh., RPE 7}, R 2 «Pause») | 3x(1.33 10Wdh 10kg «Ausfallschritte 10 Wdh. je Bein», R 2 «Pause») | 2x(1.5 «Side Plank 30–45 s je Seite», R 1.5 «Pause») | 2x(40s 10Wdh «Dead Bug 10 Wdh.», R 2 «Pause»)"],
  // Kilogramm als Zahl, Prozent und Spannen als Hinweis. Volle Pausen bei schweren Saetzen.
  ["10 Min aufwärmen. Kniebeuge 4×5 mit 60 kg, Kreuzheben 3×5 @ 80–85 % 1RM, Pause 2–3 Min. Rumpf: Plank 3×40 s.", 50,
    "auf 10 | 4x(20s 5Wdh 60kg «Kniebeuge 5 Wdh.», R 3 «Pause») | 3x(20s 5Wdh «Kreuzheben 5 Wdh.» {80–85 % 1RM}, R 3 «Pause») | 3x(40s «Plank 40 s», R 1.5 «Pause»)"],
  ["Hip Thrust 3×10 mit 40–50 kg. Pallof Press 2×10 je Seite.", 20, "3x(40s 10Wdh «Hip Thrust 10 Wdh.» {40–50 kg}, R 2 «Pause») | 2x(1.33 10Wdh «Pallof Press 10 Wdh. je Seite», R 2 «Pause»)"],
  // Jede Uebung behaelt ihre eigene Pause, und eine genannte Zahl bleibt genau stehen.
  ["Kniebeugen 3 x 8 Wdh., Pause 120 s; Rudern 3 x 10 Wdh., Pause 90 s", 25, "3x(32s 8Wdh «Kniebeugen 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 1.5 «Pause»)"],
  ["Plank 3×45 s, Pause 45 s. Swings 5×15 mit 16 kg, 60 s Pause.", 20, "3x(45s «Plank 45 s», R 45s «Pause») | 5x(1 15Wdh 16kg «Swings 15 Wdh.», R 1 «Pause»)"],
  // Dieselben Angaben ausgeschrieben.
  ["3 Sätze Kniebeugen à 8 Wiederholungen, 3 Sätze Rudern à 10 Wiederholungen, 2 Sätze Plank à 45 Sekunden. Zwischen den Sätzen 90 Sekunden Pause.", 30,
    "3x(32s 8Wdh «Kniebeugen 8 Wdh.», R 1.5 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 1.5 «Pause») | 2x(45s «Plank 45 s», R 1.5 «Pause»)"],
  ["Klimmzüge: 3 Sätze à 6–8, Pause 2 Min. Liegestütze: 3 Sätze à 12, Pause 90 s.", 25, "3x(24s 6Wdh «Klimmzüge 6 Wdh.» {bis 8 Wdh.}, R 2 «Pause») | 3x(48s 12Wdh «Liegestütze 12 Wdh.», R 1.5 «Pause»)"],
  // Ohne Zahl keine erfundene Zahl: maximale Haltezeit, bis kurz vor dem Versagen, Tragen als Zeit.
  ["Dead Hang 3× max. Haltezeit (Pause 90 s). Farmers Carry 3×40 m. Rudern 3×10.", 30, "3x(1 «Dead Hang, maximale Haltezeit», R 1.5 «Pause») | 3x(48s «Farmers Carry 40 m», R 1.5 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Dips 2× bis kurz vor dem Versagen, Pause 2 Min. Rudern 3×8.", 25, "2x(1 «Dips bis kurz vor dem Versagen», R 2 «Pause») | 3x(32s 8Wdh «Rudern 8 Wdh.», R 2 «Pause»)"],
  // Eine Wahl bleibt EINE Uebung, ein Hinweis bleibt an seiner Uebung.
  ["Kniebeuge oder Beinpresse 3×8, Rudern 3×10.", 25, "3x(32s 8Wdh «Kniebeuge 8 Wdh.» {oder Beinpresse}, R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Kniebeuge 3×8. Ausfallschritte 2×8 je Bein mit leichtem Gewicht.", 20, `${SQUAT} | 2x(1.07 8Wdh «Ausfallschritte 8 Wdh. je Bein» {mit leichtem Gewicht}, R 2 «Pause»)`],
]);

// ── 2. RUNDEN, GRUPPEN, SPRUENGE ────────────────────────────────────────────

tabelle("Zirkel", [
  ["3 Runden: 12 Kniebeugen, 10 Liegestütze, 30 s Plank. Zwischen den Runden 90 s Pause.", 25, "3x(48s 12Wdh «Kniebeugen 12 Wdh.», 40s 10Wdh «Liegestütze 10 Wdh.», 30s «Plank 30 s», R 1.5 «Pause»)"],
  ["Zirkel mit 4 Runden: Ausfallschritte 10 je Bein, Rudern 12, Side Plank 30 s je Seite, 20 s Pause nach jeder Übung.", 35,
    "4x(1.33 10Wdh «Ausfallschritte 10 Wdh. je Bein», R 20s «Pause», 48s 12Wdh «Rudern 12 Wdh.», R 20s «Pause», 1 «Side Plank 30 s je Seite», R 20s «Pause»)"],
  ["8 Runden: 20 s Burpees, 10 s Pause.", 10, "8x(20s «Burpees 20 s», R 10s «Pause»)", "HIIT", "hiit"],
]);

tabelle("Gruppe", [
  // Eine Gruppe mit Zeit statt Saetzen ist ein Block, die Uebungen stehen daneben.
  ["Kniebeuge 3×8. Rumpf 8 Min: Plank, Dead Bug, Side Plank im Wechsel.", 25, `${SQUAT} | 8 «Rumpf» {Plank, Dead Bug, Side Plank}`],
  ["Kniebeuge 3×8. Arm-Pump 5–8 Min: Curls und Trizepsdrücken im Wechsel, zügig ohne lange Pausen.", 30, `${SQUAT} | 8 «Arm-Pump» {Curls, Trizepsdrücken}`],
  ["Kniebeuge 3×8. Rumpf (Plank oder Pallof Press) 2 Sätze. Volle Pausen von 2 Min.", 25, `${SQUAT} | 2x(40s «Plank» {oder Pallof Press}, R 2 «Pause»)`],
]);

tabelle("Sprünge", [
  // Bodenkontakte sind EIN Schritt mit einer Zahl: 25 einzelne Landungen wurden beim Modell 25 Schritte à 9 s.
  ["Aufwärmen 8 Min. Plyometrie Stufe 1: 30 Bodenkontakte, weich landen. Danach Kniebeuge 3×8.", 35, `auf 8 | 4 30Wdh «Plyometrie Stufe 1, 30 Bodenkontakte» {weich landen} | R 1.5 «Pause» | ${SQUAT}`],
  ["Zuerst 3×5 Sprung-Kniebeugen, 2 Min Pause. Dann Kniebeuge 3×5 bei 80 % 1RM, Pause 3 Min. Zum Schluss Wadenheben 3×15.", 40,
    "3x(20s 5Wdh «Sprung-Kniebeugen 5 Wdh.», R 2 «Pause») | 3x(20s 5Wdh «Kniebeuge 5 Wdh.» {80 % 1RM}, R 3 «Pause») | 3x(1 15Wdh «Wadenheben 15 Wdh.», R 2 «Pause»)"],
]);

// ── 3. AUFWAERMEN, AUSKLANG, UND WAS KEINE UEBUNG IST ───────────────────────

tabelle("Rahmen", [
  ["10 Min Radfahren zum Aufwärmen. Kniebeuge 3×8. Auslockern 5 Min.", 30, `auf 10 «Radfahren» | ${SQUAT} | aus 5 «Auslockern»`],
  ["10 Min aufwärmen (Rudergerät). Kniebeuge 3×8.", 25, `auf 10 «Rudergerät» | ${SQUAT}`],
  ["Kniebeuge 3×8. 3–5 Min Mobility zum Schluss.", 20, `${SQUAT} | aus 5 «Mobility»`],
  // «Hüfte», «Brustwirbelsäule» und «Knie» sind Koerperstellen, keine Uebungen, und «Knie» steckt in «Kniebeuge».
  ["Kniebeuge 3×8, Pause 2 Min. Zum Schluss Mobility für Hüfte, Brustwirbelsäule und Schultern (je 1–2 Übungen, 60–90 s).", 30, `${SQUAT} | aus 5 «Mobility für Hüfte, Brustwirbelsäule und Schultern»`],
  // Ein Verbot, ein Ersatz und eine Begruendung werden nie zum Schritt oder zum Hinweis.
  ["Rudern 3×10. Farmers Hold 2× max. Keine Sprünge.", 25, "3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | 2x(1 «Farmers Hold, maximale Haltezeit», R 1.5 «Pause»)"],
  ["Pallof Press 3×10 je Seite (statt Dead Bug, Hüfte), Side Plank 2×30 s je Seite.", 20, "3x(1.33 10Wdh «Pallof Press 10 Wdh. je Seite», R 2 «Pause») | 2x(1 «Side Plank 30 s je Seite», R 1.5 «Pause»)"],
  ["Nordic Curls 2×5, sie senken das Risiko an der Rückseite. Kniebeuge 3×8 in kontrolliertem Tempo.", 25, "2x(20s 5Wdh «Nordic Curls 5 Wdh.», R 3 «Pause») | 3x(32s 8Wdh «Kniebeuge 8 Wdh.» {in kontrolliertem Tempo}, R 2 «Pause»)"],
  ["Kniebeuge 3×8, letzte Wiederholung noch sauber. Bei Knieschmerz über 3/10 weglassen.", 20, SQUAT],
]);

// ── 4. DEHNEN, YOGA, MOTOCROSS ──────────────────────────────────────────────

tabelle("Dehnen", [
  // Ein Block: das Modell schrieb hier Uebungen hin, die niemand genannt hatte.
  ["15 Min ruhig dehnen, Fokus Hüfte und Rücken.", 15, "15 «Stretching» {Fokus Hüfte und Rücken}", "Stretching nach der Ausfahrt", "other"],
  ["Ruhige Folge: 5 Min ankommen, 15 Min Hüftöffner, 5 Min Entspannung.", 25, "5 «Ankommen» | 15 «Hüftöffner» | 5 «Entspannung»", "Yoga für die Hüfte", "yoga"],
]);

test("Motocross: auf der Uhr steht nur der Rahmen, und das sagt die Schrittfolge selbst", () => {
  // Wann eine Moto beginnt, gibt die Strecke vor. Das Modell machte aus acht Starts «8×50 m mit 1 Min Pause».
  const r = baue("Motocross-Training (MX)", "10–15 Min einfahren, dann 4×12 Min auf der Strecke, dazwischen Pause nach Gefühl. Griffe locker halten.", 90, "other");
  assert.equal(kurzform(r.steps), "auf 10 «Einfahren» | 80 «Motocross-Training»");
  assert.equal(r.nurRahmen, true);
  const ohne = baue("MX: Fahrtag", "Freies Fahren mit Pausen, Schwerpunkt Kurven.", 120, "other");
  assert.equal(kurzform(ohne.steps), "120 «MX: Fahrtag»");
  assert.equal(ohne.nurRahmen, true);
  assert.equal(baue("Kraft", "Kniebeuge 3×8.", 20).nurRahmen, undefined, "überall sonst ist die Schrittfolge die ganze Einheit");
});

// ── 5. NIE RATEN ────────────────────────────────────────────────────────────

for (const [detail, grund] of [
  ["3–4 Übungen mit je 2–3 Sätzen, ganzer Körper.", /^Übungen ohne Namen$/],
  ["Kniebeuge 3×8, Rudern 3×10, Plank.", /^Übung ohne Satzzahl: Plank$/],
  ["Kniebeuge: 2 Aufwärmsätze, dann 4×4 bei 85 % 1RM, 3 Min Pause.", /^Zahl ohne Erklärung: 2 Aufwärmsätze/],
  ["A1 Kniebeuge 3×8, A2 Klimmzug 3×6. 90 s Pause nach jedem Paar.", /^Zahl ohne Erklärung: A1/],
]) {
  test(`Nie raten: ${detail}`, () => {
    const r = baue("Kraft", detail, 30);
    assert.equal(r.ok, false, r.ok ? kurzform(r.steps) : "");
    assert.match(r.grund, grund);
  });
}

// ── 6. DER SATZ UEBER DEM AUFBAU ────────────────────────────────────────────

for (const [titel, detail, satz, sport] of [
  ["Kraft Oberkörper", "Rudern 3×8.", "Sauber und kontrolliert: Technik vor Gewicht."],
  ["Maximalkraft Beine", "Kniebeuge 4×5, volle Pausen.", "Schwer, aber sauber: Technik vor Gewicht, mit vollen Pausen."],
  ["Maximalkraft Beine", "Plyometrie: 30 Bodenkontakte. Kniebeuge 4×5, volle Pausen.", "Zuerst frisch springen, dann schwer und sauber heben, mit vollen Pausen."],
  ["Kraft und Sprünge", "Plyometrie: 30 Bodenkontakte. Kniebeuge 3×8.", "Zuerst frisch springen und weich landen, dann sauber und kontrolliert arbeiten."],
  ["Kraft (Erhalt)", "Kniebeuge 2×5.", "Kraft halten, nicht steigern: sauber arbeiten und mit Reserve aufhören."],
  ["Kraft leicht", "Kniebeuge 2×8.", "Leicht und kontrolliert: sauber bewegen, nie bis zum Versagen."],
  ["Rumpf", "Plank 3×40 s.", "Ruhig und kontrolliert: Haltung vor Tempo."],
  // «Rumpf» im Titel neben den Beinen: dort liegt Gewicht auf.
  ["Kraft: Beine und Rumpf", "Kniebeuge 3×8, Plank 3×40 s.", "Sauber und kontrolliert: Technik vor Gewicht."],
  ["Pilates", "Roll-up 2×8.", "Ruhig und kontrolliert: Haltung vor Tempo.", "pilates"],
  ["HIIT", "8 Runden: 20 s Burpees, 10 s Pause.", "Zügig, aber sauber: lieber eine Wiederholung weniger als eine unsaubere.", "hiit"],
  ["Stretching", "15 Min ruhig dehnen.", "Ruhig und ohne Druck: in die Dehnung hineinatmen, nichts erzwingen.", "other"],
]) {
  test(`Satz: ${titel}, ${detail}`, () => assert.equal(baue(titel, detail, sport === "hiit" ? 10 : sport === "other" ? 15 : 20, sport).kurz, satz));
}
