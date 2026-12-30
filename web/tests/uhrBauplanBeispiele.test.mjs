// Mehr Beispiele fuer den Weg vom Plantext zur Uhr (lib/uhr/bauplan*.ts, R-135, 25.12.2026).
//
// uhrBauplan.test.mjs und uhrBauplanKraft.test.mjs zeigen die Grundformen. Hier stehen die Schreibweisen, die
// beim Gegenlesen Lesefehler gezeigt haben oder an denen eine einzelne Leseregel haengt (gefunden, indem jede
// Regel einmal abgeschaltet wurde und kein Test rot war).
//
// ALLE EINHEITEN SIND ERFUNDEN und von Hand gegen ihren Text gelesen. Schreibweise rechts: uhrBauplanHilfe.mjs.
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { gleichLang } from "../lib/uhr/bauplanLesen.ts";
import { kurzform, zweiteLesung } from "./uhrBauplanHilfe.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
const baue = ([title, detail, sport, durationMin], mehr = {}) => bauePlan({ title, detail, sport, durationMin, schwellen: SCHWELLEN, ...mehr });

/** Alle Zeilen tragen denselben Satz auf der Uhr: [Titel, Text, Sportart, Minuten, Kurzform, weitere Eingaben?] */
function gruppe(satz, zeilen) {
  for (const [title, detail, sport, dauer, soll, mehr] of zeilen) {
    test(`${title}, ${dauer ?? "ohne Dauer"}: ${detail.slice(0, 90)}`, () => {
      const r = baue([title, detail, sport, dauer], mehr);
      assert.equal(r.ok ? kurzform(r.steps) : `NEIN: ${r.grund}`, soll);
      if (r.ok) assert.deepEqual(zweiteLesung({ detail, sport, durationMin: dauer, steps: r.steps, schwellen: SCHWELLEN, nurRahmen: r.nurRahmen }), [], "Die zweite Lesung sieht es anders");
      assert.equal(r.kurz ?? null, satz);
      assert.equal(!!r.nurRahmen, satz === null, "nur beim Motocross steht bloss der Rahmen auf der Uhr");
    });
  }
}

gruppe("Sauber und kontrolliert: Technik vor Gewicht.", [
  ["Kraft Oberkörper", "Klimmzüge 4×5 mit Band z. B. im Türrahmen, Liegestütze 3×10. Dead Hang 2× max. Haltezeit, Farmers Hold 2× max. Keine Sprünge.", "strength", 35,
    "4x(20s 5Wdh «Klimmzüge 5 Wdh.» {mit Band z. B. im Türrahmen}, R 3 «Pause») | 3x(40s 10Wdh «Liegestütze 10 Wdh.», R 2 «Pause») | 2x(1 «Dead Hang, maximale Haltezeit», R 1.5 «Pause») | 2x(1 «Farmers Hold, maximale Haltezeit», R 1.5 «Pause»)"],
  ["Kraft", "Kniebeuge 3×8. Hollow Hold 3×20 s und Side Plank 2×25 s je Seite.", "strength", 25,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(20s «Hollow Hold 20 s», R 1.5 «Pause») | 2x(50s «Side Plank 25 s je Seite», R 1.5 «Pause»)"],
  ["Kraft", "Kraft, ab 17:30 Uhr: Kniebeuge 3×8, Rudern 3×10.", "strength", 25, "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Kraft + Griffkraft", "Griffkraft-Baustein (10 Min): Farmers Hold 2×30 s, Dead Hang 2×20 s. Danach Rudern 3×10.", "strength", 25,
    "2x(30s «Farmers Hold 30 s», R 1.5 «Pause») | 2x(20s «Dead Hang 20 s», R 1.5 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Farmers Hold 2 Sätze bis zur maximalen Haltezeit, Pause 90 s. Rudern 3×10.", "strength", 20,
    "2x(1 «Farmers Hold, maximale Haltezeit», R 1.5 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Langsame exzentrische Wadenheber 3×10. Exzentrische Handgelenk-Curls 2×12. Schwere Kniebeuge 3×5. Leichtes Seitheben 2×12.", "strength", 35,
    "3x(40s 10Wdh «Wadenheber 10 Wdh.» {langsam exzentrisch}, R 2 «Pause») | 2x(48s 12Wdh «Handgelenk-Curls 12 Wdh.» {exzentrisch}, R 2 «Pause») | 3x(20s 5Wdh «Kniebeuge 5 Wdh.» {schwer}, R 3 «Pause») | 2x(48s 12Wdh «Seitheben 12 Wdh.» {leicht}, R 2 «Pause»)"],
  ["Kraft", "Kreuzheben 3×6 je Satz kontrolliert, Kniebeuge 3×5 moderat-lastig, volle Pausen.", "strength", 30,
    "3x(24s 6Wdh «Kreuzheben 6 Wdh.» {je Satz kontrolliert}, R 3 «Pause») | 3x(20s 5Wdh «Kniebeuge 5 Wdh.» {moderat-lastig}, R 3 «Pause»)"],
  ["Kraft", "Diagonalheber 2×10 je Seite, Wood Chops 3×10 je Seite, Y-T-W am Band 2×10 je Position, Gripper 2×20, Überkopf-Halten 2×30 s.", "strength", 30,
    "2x(1.33 10Wdh «Diagonalheber 10 Wdh. je Seite», R 1.5 «Pause») | 3x(1.33 10Wdh «Wood Chops 10 Wdh. je Seite», R 1.5 «Pause») | 2x(2 10Wdh «Y-T-W am Band 10 Wdh. je Position», R 1.5 «Pause») | 2x(1.33 20Wdh «Gripper 20 Wdh.», R 1.5 «Pause») | 2x(30s «Überkopf-Halten 30 s», R 1 «Pause»)"],
  ["Kraft", "Glute-Ham-Raise 2×6, Brustpresse 3×10, Trizeps am Seil 3×12, Bizeps-Curls 3×12.", "strength", 30,
    "2x(24s 6Wdh «Glute-Ham-Raise 6 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Brustpresse 10 Wdh.», R 2 «Pause») | 3x(48s 12Wdh «Trizeps am Seil 12 Wdh.», R 2 «Pause») | 3x(48s 12Wdh «Bizeps-Curls 12 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Kniebeuge oder Beinpresse und Ausfallschritte, 2–3 Sätze zu 10–12 Wiederholungen, dazu Rumpf (Plank, Side Plank) und Mobilität für Hüfte und Sprunggelenk.", "strength", 35,
    "2x(40s 10Wdh «Kniebeuge 10 Wdh.» {bis 12 Wdh., oder Beinpresse}, R 2 «Pause») | 2x(40s 10Wdh «Ausfallschritte 10 Wdh.» {bis 12 Wdh.}, R 2 «Pause») | 10 «Rumpf» {Plank, Side Plank} | 10 «Mobilität für Hüfte und Sprunggelenk» {für Hüfte und Sprunggelenk}"],
  ["Kraft", "Latzug 3×10, Klimmzüge als Ersatz. Bankdrücken 3×8 oder Liegestütze.", "strength", 20,
    "3x(40s 10Wdh «Latzug 10 Wdh.» {Klimmzüge als Ersatz}, R 2 «Pause») | 3x(32s 8Wdh «Bankdrücken 8 Wdh.» {oder Liegestütze}, R 2 «Pause»)"],
  ["Kraft", "Rudern 3×10. Face Pulls + Y-T-W 2×12. Face Pulls und Seitheben 2×15.", "strength", 25,
    "3x(40s 10Wdh «Rudern 10 Wdh.», R 1.5 «Pause») | 2x(48s 12Wdh «Face Pulls 12 Wdh.», R 1.5 «Pause») | 2x(48s 12Wdh «Y-T-W 12 Wdh.», R 1.5 «Pause») | 2x(1 15Wdh «Face Pulls 15 Wdh.», R 1.5 «Pause») | 2x(1 15Wdh «Seitheben 15 Wdh.», R 1.5 «Pause»)"],
  ["Kraft", "Kniebeuge, Kreuzheben, Ausfallschritt — je 3 Sätze à 6 Wdh.", "strength", 30,
    "3x(24s 6Wdh «Kniebeuge 6 Wdh.», R 3 «Pause») | 3x(24s 6Wdh «Kreuzheben 6 Wdh.», R 3 «Pause») | 3x(24s 6Wdh «Ausfallschritt 6 Wdh.», R 3 «Pause»)"],
  ["Kraft", "Grundübungen Kniebeuge und Kreuzheben bzw. Rudern, je 2 Sätze à 5 Wiederholungen, volle Pausen 2–3 Min.", "strength", 25,
    "2x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause») | 2x(20s 5Wdh «Kreuzheben 5 Wdh.» {bzw. Rudern}, R 3 «Pause»)"],
  ["Kraft", "Rumpf 2 Übungen à 2 Sätze. Kniebeuge 3×8.", "strength", 20,
    "2x(40s «Rumpf, Übung 1», R 1.5 «Pause») | 2x(40s «Rumpf, Übung 2», R 1.5 «Pause») | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Rumpfübungen 3×12. Kniebeuge 3×8.", "strength", 25, "3x(48s 12Wdh «Rumpfübungen 12 Wdh.», R 2 «Pause») | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Kurz aufwärmen mit Band, dann Kniebeuge 3×8, Rudern 3×10, kurz dehnen.", "strength", 35,
    "auf 10 «Band» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | aus 5 «Dehnen»"],
  ["Kraft", "5 Min Rudergerät, dann Kniebeuge 3×8, Rudern 3×10. Zum Schluss 5 Min Velo.", "strength", 35,
    "auf 5 «Rudergerät» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | aus 5 «Velo»"],
  ["Kraft", "10 Min einwarmern (Seilspringen leicht, Hüfte und Schultern mobil machen). Kniebeuge 3×8. Kurzes lockeres Ausdehnen.", "strength", 30,
    "auf 10 «Seilspringen leicht, Hüfte und Schultern mobil machen» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | aus 5 «Ausdehnen»"],
  ["Kraft", "Aufwärmen 5 Min (Velo). Kniebeuge 3×8, Rudern 3×10. Ausklingen 3 Min, danach 5 Min dehnen.", "strength", 35,
    "auf 5 «Velo» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | aus 8 «Ausklingen, dehnen»"],
  ["Kraft", "Kniebeuge 3×5, Pause 2–3 Min; Rudern 3×10; Plank 3×30 s, Pause 45 s.", "strength", 35,
    "3x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | 3x(30s «Plank 30 s», R 45s «Pause»)"],
  ["Kraft", "Kniebeuge 3×6; Bankdrücken 3×6; Rudern 3×6 — je Satz volle Pausen. Side Plank 2×30 s je Seite.", "strength", 45,
    "3x(24s 6Wdh «Kniebeuge 6 Wdh.», R 3 «Pause») | 3x(24s 6Wdh «Bankdrücken 6 Wdh.», R 3 «Pause») | 3x(24s 6Wdh «Rudern 6 Wdh.», R 3 «Pause») | 2x(1 «Side Plank 30 s je Seite», R 1.5 «Pause»)"],
  ["Kraft", "Volle Pausen (2–3 Min). Kniebeuge 3×5, Kreuzheben 3×5.", "strength", 35, "3x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause») | 3x(20s 5Wdh «Kreuzheben 5 Wdh.», R 3 «Pause»)"],
  ["Kraft", "Kniebeuge 3×5 mit 2 Min Satzpause. Rudern 3×10, 60 s Pause.", "strength", 25, "3x(20s 5Wdh «Kniebeuge 5 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 1 «Pause»)"],
  ["Kraft", "Hip Thrust 3×10, Bankdrücken 3×10, 60 s Pause.", "strength", 25, "3x(40s 10Wdh «Hip Thrust 10 Wdh.», R 1 «Pause») | 3x(40s 10Wdh «Bankdrücken 10 Wdh.», R 1 «Pause»)"],
  ["Kraft: Zirkel", "Zirkel (3 Runden, 60 s Pause): Kniebeuge 12, Liegestütze 10, Plank 30 s.", "strength", 20,
    "3x(48s 12Wdh «Kniebeuge 12 Wdh.», R 1 «Pause», 40s 10Wdh «Liegestütze 10 Wdh.», R 1 «Pause», 30s «Plank 30 s», R 1 «Pause»)"],
  ["Kraft", "Side Plank 2x30 s je Seite, Dead Bug 2x8 je Seite. Danach Hüftmobilität (90/90-Übergänge, Ausfallschritt mit Rotation) und Brustwirbelsäule (Katze-Kuh) je 4–5 Min.", "strength", 25,
    "2x(1 «Side Plank 30 s je Seite», R 1.5 «Pause») | 2x(1.07 8Wdh «Dead Bug 8 Wdh. je Seite», R 2 «Pause») | 5 «Hüftmobilität» {90/90-Übergänge, Ausfallschritt mit Rotation} | 5 «Brustwirbelsäule» {Katze-Kuh}"],
  ["Kraft", "Kniebeuge 3×8. 8 Min Mobility für Hüfte, Brustwirbelsäule, Schultern.", "strength", 25,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 8 «Mobility für Hüfte, Brustwirbelsäule, Schultern» {für Hüfte, Brustwirbelsäule, Schultern}"],
  ["Koordination", "Kniebeuge 2×8. Koordination auf dem Balancebrett 6 Min.", "strength", 20, "2x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 6 «Koordination auf dem Balancebrett»"],
  ["Kraft", "Kniebeuge 3×8, Y-T-W am Band 2×10 (Gripper und Handgelenk-Curls bleiben raus). Davor eine vollständige Mahlzeit.", "strength", 25,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 2x(40s 10Wdh «Y-T-W am Band 10 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Keine Sprünge, keine Face Pulls. Bird Dog 2×10 je Seite (statt Dead Bug, Hüfte), Kniebeuge 3×8.", "strength", 25,
    "2x(1.33 10Wdh «Bird Dog 10 Wdh. je Seite», R 2 «Pause») | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Zwei Runden: Kniebeuge 12, Liegestütze 10. Danach eine vollständige Mahlzeit mit 30 g Protein.", "strength", 15,
    "2x(48s 12Wdh «Kniebeuge 12 Wdh.», 40s 10Wdh «Liegestütze 10 Wdh.», R 1.5 «Pause»)"],
  ["Kraft", "Alle Sätze RPE 7–8. Kniebeuge 3×6, Rudern 3×8, Plank 2×30 s.", "strength", 30,
    "3x(24s 6Wdh «Kniebeuge 6 Wdh.» {RPE 7–8}, R 3 «Pause») | 3x(32s 8Wdh «Rudern 8 Wdh.» {RPE 7–8}, R 2 «Pause») | 2x(30s «Plank 30 s», R 1.5 «Pause»)"],
  ["Kraft", "Kniebeuge 4×4 mit 2 Wdh. in Reserve, Hip Thrust 3×8 (ca. 40 cm Bank).", "strength", 30,
    "4x(20s 4Wdh «Kniebeuge 4 Wdh.» {mit 2 Wdh. in Reserve}, R 3 «Pause») | 3x(32s 8Wdh «Hip Thrust 8 Wdh.» {ca. 40 cm Bank}, R 2 «Pause»)"],
  ["Kraft", "Kniebeuge 3×8, Rudern 3×10.", "strength", null, "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 1.5 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 1.5 «Pause»)"],
  ["Kraft", "Kniebeuge 3–5×5, Kreuzheben 3–5×5, Rudern 3–5×8.", "strength", 60,
    "5x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause») | 5x(20s 5Wdh «Kreuzheben 5 Wdh.», R 3 «Pause») | 5x(32s 8Wdh «Rudern 8 Wdh.», R 2 «Pause»)"],
  ["Kraft", "Kniebeuge 3–5×5, Kreuzheben 3–5×5, Rudern 3–5×8.", "strength", 25,
    "3x(20s 5Wdh «Kniebeuge 5 Wdh.», R 2.75 «Pause») | 3x(20s 5Wdh «Kreuzheben 5 Wdh.», R 2.75 «Pause») | 3x(32s 8Wdh «Rudern 8 Wdh.», R 1.75 «Pause»)"],
  ["Zirkel", "Kniebeuge 10 Wdh., Liegestütze 10 Wdh., Plank 30 s — 3 Runden, 60 s Pause.", "strength", 20,
    "3x(40s 10Wdh «Kniebeuge 10 Wdh.», R 1 «Pause», 40s 10Wdh «Liegestütze 10 Wdh.», R 1 «Pause», 30s «Plank 30 s», R 1 «Pause»)"],
  ["Halten im Kopf", "3 Sätze zu 8–10 Wdh. bzw. 30–40 s Halten: Kniebeuge, Rudern, Side Plank.", "strength", 25,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.» {bis 10 Wdh.}, R 2 «Pause») | 3x(32s 8Wdh «Rudern 8 Wdh.» {bis 10 Wdh.}, R 2 «Pause») | 3x(40s «Side Plank 30–40 s», R 1.5 «Pause»)"],
  ["Kraft zu Hause", "Zirkel mit 4 Runden: Ausfallschritte 10 je Bein, Rudern 12, Side Plank 30 s je Seite, 20 s Pause nach jeder Übung.", "strength", 35,
    "4x(1.33 10Wdh «Ausfallschritte 10 Wdh. je Bein», R 20s «Pause», 48s 12Wdh «Rudern 12 Wdh.», R 20s «Pause», 1 «Side Plank 30 s je Seite», R 20s «Pause»)"],
  ["Kraft Oberkörper", "Aufwärmen 5 Min. Klimmzüge 3×5, Liegestütze 3× bis kurz vor dem Versagen, Schulterdrücken 3×10–12 mit 8 kg. Kein Beintraining heute.", "strength", 35,
    "auf 5 | 3x(20s 5Wdh «Klimmzüge 5 Wdh.», R 3 «Pause») | 3x(1 «Liegestütze bis kurz vor dem Versagen», R 2 «Pause») | 3x(40s 10Wdh 8kg «Schulterdrücken 10 Wdh.» {bis 12 Wdh.}, R 2 «Pause»)"],
  ["Kraft zu Hause", "3 Runden: 12 Kniebeugen, 10 Liegestütze, 30 s Plank. Zwischen den Runden 90 s Pause.", "strength", 25,
    "3x(48s 12Wdh «Kniebeugen 12 Wdh.», 40s 10Wdh «Liegestütze 10 Wdh.», 30s «Plank 30 s», R 1.5 «Pause»)"],
  ["Ganzkörper", "10 Min aufwärmen (Rudergerät). Kreuzheben 3×6 bei RPE 7–8, Pause 2–3 Min. Bankdrücken 3×8, Pause 90 s. Klimmzüge 3×5–8. Plank 3×45 s, Pause 45 s.", "strength", 50,
    "auf 10 «Rudergerät» | 3x(24s 6Wdh «Kreuzheben 6 Wdh.» {RPE 7–8}, R 3 «Pause») | 3x(32s 8Wdh «Bankdrücken 8 Wdh.», R 1.5 «Pause») | 3x(20s 5Wdh «Klimmzüge 5 Wdh.» {bis 8 Wdh.}, R 3 «Pause») | 3x(45s «Plank 45 s», R 45s «Pause»)"],
  ["Kraft zu Hause", "Zirkel, 3 Runden: Ausfallschritte 10 je Bein, Liegestütze 10, Glute Bridge 15, Plank 40 s. 90 s Pause zwischen den Runden.", "strength", 25,
    "3x(1.33 10Wdh «Ausfallschritte 10 Wdh. je Bein», 40s 10Wdh «Liegestütze 10 Wdh.», 1 15Wdh «Glute Bridge 15 Wdh.», 40s «Plank 40 s», R 1.5 «Pause»)"],
  ["Kraft: Hüfte und Rumpf", "Hip Thrust 3×10 mit 40–50 kg. Monster Walk 2×12 Schritte je Seite. Copenhagen Plank 2×20 s je Seite. Pallof Press 2×10 je Seite.", "strength", 30,
    "3x(40s 10Wdh «Hip Thrust 10 Wdh.» {40–50 kg}, R 2 «Pause») | 2x(1.6 12Wdh «Monster Walk 12 Wdh. je Seite» {Schritte}, R 2 «Pause») | 2x(40s «Copenhagen Plank 20 s je Seite», R 1.5 «Pause») | 2x(1.33 10Wdh «Pallof Press 10 Wdh. je Seite», R 2 «Pause»)"],
  ["Kraft und Mobilität", "Kniebeuge 3×8, Pause 2 Min. Zum Schluss Mobility für Hüfte, Brustwirbelsäule und Schultern (je 1–2 Übungen, 60–90 s).", "strength", 30,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | aus 5 «Mobility für Hüfte, Brustwirbelsäule und Schultern»"],
  ["Kraft", "Carries: Farmers Carry 3×30 m mit je 16 kg. Kniebeuge 3×8.", "strength", 25, "3x(36s 16kg «Farmers Carry 30 m», R 1.5 «Pause») | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
]);

gruppe("Locker: du kannst dich die ganze Zeit unterhalten.", [
  ["Ausfahrt: Negative Split", "STRUKTUR (50 Min): 10 Min @ 110–125 W einrollen, 17 Min untere Grenze @ 130–138 W, 18 Min obere Grenze @ 142–150 W, 5 Min ausfahren @ 105–115 W. Kadenz 85–95 U/min.", "cycling", 50,
    "auf 10 [110-125 W] | 17 [130-138 W] «85-95 U/min» | 18 [142-150 W] «85-95 U/min» | aus 5 [105-115 W]"],
  ["Lockere Einheit", "Ca. 45 Min locker, ggf. wieder erste Schwellen-Anteile.", "running", 45, "45 «Locker»"],
  ["Lauf locker", "40 Min laufen, Puls immer deutlich unter der Schwelle.", "running", 40, "40 «Locker»"],
  ["Locker aufs Rad", "Ein Fahrtspiel wäre auch möglich, heute aber gleichmässig: 50 Min locker auf dem Rad.", "cycling", 50, "50 «Locker»"],
  ["Lauf locker", "35 Min locker, nach dem Tempolauf gestern bewusst ruhig.", "running", 35, "35 «Locker»"],
  ["Lauf locker", "35 Min gleichmäßig locker, danach Beine lockern.", "running", 35, "35 «Gleichmässig, Locker»"],
  ["Lauf locker", "40 Min locker. Zuletzt 5:50/km war zu schnell, heute 6:20–6:40/km.", "running", 40, "40 [6:20-6:40] «Locker»"],
  ["Rad locker", "50 Min locker nach Gefühl; der Pulsdeckel liegt bei 135 bpm, darüber sofort herausnehmen.", "cycling", 50, "50 [119-135 bpm] «Locker»"],
  ["Rad locker", "60 Min locker (Z1/Z2, 120–145 W), such dir eine flache Strecke (z. B. 30 Min hin, 30 Min zurück).", "cycling", 60, "60 [120-145 W] «Locker»"],
  ["Lauf locker", "5 Min. einlaufen, 30 Min. locker bei 6:10–6:40/km. 5 Min. auslaufen.", "running", 40, "auf 5 | 30 [6:10-6:40] «Locker» | aus 5"],
  ["Lauf locker", "Steady: 3 Min einlaufen, 34 Min gleichmässig, 3 Min auslaufen, insgesamt 40 Min bei 6:00–6:30/km.", "running", 40, "auf 3 | 34 [6:00-6:30] «Gleichmässig» | aus 3"],
  ["Lauf locker", "45 Min locker. Struktur: 5 Min einlaufen, 35 Min locker, 5 Min auslaufen.", "running", 45, "auf 5 | 35 «Locker» | aus 5"],
  ["Lauf locker", "Gemütlich, 40 Min: 5 Min einlaufen, dann 35 Min locker, Kadenz 170–180.", "running", 40, "auf 5 | 35 «Locker, 170-180 Schritte/min»"],
  ["Rad locker, danach Dehnen", "30 Min locker rollen bei 100–130 W. Danach 20 Min Stretching, Fokus Beine und Rücken.", "cycling", 30, "30 [100-130 W] «Locker»"],
  ["Rad locker (grob)", "Kadenz-Blöcke, ca. 30 Min locker.", "cycling", 30, "30 «Locker, immer wieder ein paar Minuten mit schnellen Beinen»"],
  ["Lauf locker (grob)", "Kadenz-Blöcke, ca. 30 Min locker.", "running", 30, "30 «Locker, immer wieder ein paar Minuten mit kurzen, schnellen Schritten»"],
  ["Rad oder Lauf, locker", "Ca. 35 Min Rad oder Lauf ganz locker (Laufen: Puls unter 145 bpm; Rad: Puls unter 135 bpm).", "running", 35, "35 [128-145 bpm] «Locker»"],
  ["Lauf locker", "Ganz locker traben, 30–35 Min (RPE 3–4). Wenn es sich zäh anfühlt, die letzten 10 Min nur noch gehen.", "running", 35, "35 «Locker, RPE 3–4»"],
  ["Rad locker", "10 Min @ 110–125 W einrollen, 35 Min @ 130–150 W mit HF-Deckel 130 bpm, 10 Min ausfahren @ 105–115 W. Kadenz 85–95 U/min.", "cycling", 55,
    "auf 10 [110-125 W] | 35 [130-150 W] «Locker, 85-95 U/min» | aus 10 [105-115 W]"],
  ["Langer Lauf", "Struktur (~16 km, flach): 10 Min sehr locker ~6:20–6:30/km; Hauptteil ~80 Min 5:55–6:20/km, Kadenz 170–180; 5 Min ausschwingen.", "running", 95,
    "10 [6:20-6:30] «Locker» | 80 [5:55-6:20] «170-180 Schritte/min» | aus 5"],
  ["Lauf locker", "5 Min sehr locker einlaufen (~6:20/km), dann 35 Min flach bei 6:00–6:20/km, Kadenz 170–180. Fühlst du dich müde, lieber 30–35 statt 45 Min.", "running", 45,
    "auf 5 [6:15-6:25] | 35 [6:00-6:20] «Locker, 170-180 Schritte/min» | aus 5"],
  ["Rollski locker", "60 Min locker auf den Rollski, Puls 120–140 bpm.", "other", 60, "60 [120-140 bpm] «Locker»"],
  ["Lauf locker", "45 Min locker, Puls nie unter 120 bpm.", "running", 45, "45 «Locker»"],
  ["Lauf locker", "45 Min locker, Puls nicht über 150 bpm.", "running", 45, "45 [132-150 bpm] «Locker»"],
  ["Lauf locker", "45 Min locker, HF-Obergrenze 150.", "running", 45, "45 [132-150 bpm] «Locker»"],
  ["Rad locker", "60 Min bei 60–70 % FTP.", "cycling", 60, "60 [144-168 W] «Locker»"],
  ["Rad locker", "60 Min bei 60–70 % FTP.", "cycling", 60, "60 «Locker»", { schwellen: null }],
  ["Rad locker", "60 Min locker, unter 180 W.", "cycling", 60, "60 [135-180 W] «Locker»"],
  ["Rad locker", "60 Min locker bei 150 W.", "cycling", 60, "60 [146-154 W] «Locker»"],
  ["Rad locker", "60 Min locker bei 135 bpm.", "cycling", 60, "60 [132-138 bpm] «Locker»"],
  ["Lauf locker", "45 Min bei 6:00–6:30/km, Puls 130–145 bpm.", "running", 45, "45 «Locker»", { fuehrt: "gefuehl" }],
  ["Lauf locker", "45 Min bei 6:00–6:30/km, Puls 130–145 bpm.", "running", 45, "45 [130-145 bpm] «Locker»", { fuehrt: "puls" }],
  ["Lauf locker", "45 Min bei 6:00–6:30/km, Puls 130–145 bpm.", "running", 45, "45 [6:00-6:30] «Locker»"],
  ["Lauf locker", "10 Min einlaufen, 30 Min locker, 5 Min auslaufen.", "running", null, "auf 10 | 30 «Locker» | aus 5"],
  ["Lauf locker", "45 Min locker bei 6:00–6:30/km. Trinken und essen gleichmässig verteilen, bitte.", "running", 45, "45 [6:00-6:30] «Locker»"],
  ["Lauf locker", "45 Min locker bei 6:00–6:30/km. Ruhig.", "running", 45, "45 [6:00-6:30] «Locker»"],
  ["Lauf locker", "45 Min locker bei 6:00–6:30/km. Gleichmässig einrollen und auch am Schluss ruhig.", "running", 45, "45 [6:00-6:30] «Locker»"],
  ["Langer Lauf", "Kadenzfokus bei 170–180 Schritte/min, sonst entspannt. Höhe bleibt deutlich unter der Grenze, ca. 10–11 km.", "running", 60, "60 «Locker, 170-180 Schritte/min»"],
  ["Bergwanderung", "4–5 h wandern, 900 Hm, Puls unter 140, alle 45 Min kurz sitzen.", "hiking", 270, "270 [123-140 bpm] «Locker»"],
  ["Regenerationslauf", "30 Min sehr locker, Puls unter 130. Wenn die Beine schwer sind: 20 Min gehen.", "running", 30, "30 [114-130 bpm] «Locker»"],
  ["Rad locker", "90 Min locker in Z2 (125–155 W), Trittfrequenz 85–95. Zwei Anstiege im Sitzen mit 60 U/min.", "cycling", 90,
    "90 [125-155 W] «Locker, 85-95 U/min» {zwei Anstiege im Sitzen mit 60 U/min}"],
  ["Lauf mit Lauf-ABC", "10 Min einlaufen, 10 Min Lauf-ABC, danach 25 Min locker bei 6:00–6:30/km.", "running", 45, "auf 10 | 10 «Lauf-ABC» | 25 [6:00-6:30] «Locker»"],
]);

gruppe("Fordernd, aber kontrolliert: kurze Sätze gehen noch.", [
  ["Schwelle in Blöcken", "10 Min einlaufen, drei 8-Min-Blöcke bei 4:50–5:00/km mit je 2 Min Trabpause, 8 Min auslaufen.", "running", 46,
    "auf 10 | 3x(8 [4:50-5:00] «An der Schwelle», P 2 «Traben») | aus 8", { arbeitMin: 24 }],
  ["Schwelle auf der Rolle", "8 Min einrollen; 3×8 Min bei 215–225 W; dazwischen je 3 Min locker bei 100–130 W; 5 Min ausrollen.", "cycling", 43,
    "auf 8 | 3x(8 [215-225 W] «An der Schwelle», P 3 [100-130 W] «Locker») | aus 5", { arbeitMin: 24 }],
  ["Schwelle", "Aufwärmen: 12 Min locker traben, danach 3×20 s Steigerungen. Hauptteil: 4×6 Min am Schwellenrand, Pause je 1 Min Trab. Auslaufen: 10 Min locker.", "running", 53,
    "auf 12 | 3x(20s «Steigerung», P 1) | 4x(6 «An der Schwelle», P 1 «Traben») | aus 10", { arbeitMin: 24 }],
  ["Schwelle", "(1) 10 Min sehr ruhig einlaufen. (2) 4×6 Min an der Schwelle (4:50–5:00/km), je 1 Min Trabpause. (3) 5 Min auslaufen.", "running", 43,
    "auf 10 | 4x(6 [4:50-5:00] «An der Schwelle», P 1 «Traben») | aus 5", { arbeitMin: 24 }],
  ["Schwelle", "1) 10 Min einlaufen\n2) 4×6 Min an der Schwelle, je 1 Min Trabpause\n3) 5 Min auslaufen", "running", 43,
    "auf 10 | 4x(6 «An der Schwelle», P 1 «Traben») | aus 5", { arbeitMin: 24 }],
  ["Schwelle", "50 Min: 10 Min einlaufen, 3×8 Min an der Schwelle mit je 2 Min Trabpause, 10 Min auslaufen.", "running", 50,
    "auf 10 | 3x(8 «An der Schwelle», P 2 «Traben») | aus 10", { arbeitMin: 24 }],
  ["Schwelle", "Ca. 50 Min. 10 Min einlaufen, dann 3×8 Min an der Schwelle, Pause je 2 Min (4:50–5:00/km), 10 Min auslaufen. Arbeitszeit im Zielband: 24 Min.", "running", 50,
    "auf 10 | 3x(8 [4:50-5:00] «An der Schwelle», P 2) | aus 10", { arbeitMin: 24 }],
  ["Schwelle", "3×8 Min an der Schwelle, je 2 Min Trabpause, 24 Min Arbeitszeit. Gesamt ca. 50 Min.", "running", 50,
    "auf 12 | 3x(8 «An der Schwelle», P 2 «Traben») | aus 8", { arbeitMin: 24 }],
  ["Schwelle", "Mit Einlaufen und Auslaufen: 10 Min einlaufen, 3×8 Min an der Schwelle, je 2 Min Trabpause, 10 Min auslaufen.", "running", 50,
    "auf 10 | 3x(8 «An der Schwelle», P 2 «Traben») | aus 10", { arbeitMin: 24 }],
  ["Unter der Schwelle", "12 Min locker einlaufen. 3×10 Min @ 90–95 % der Schwelle (Puls 155–162), dazwischen je 3 Min Traben. 10 Min auslaufen.", "running", 60,
    "auf 12 | 3x(10 [155-162 bpm] «Knapp unter der Schwelle», P 3 «Traben») | aus 10", { arbeitMin: 30 }],
  ["Schwelle", "10 Min einlaufen. 5×6 Min an der Schwelle (RPE 7–8, Puls Richtung 168 bpm), Pause nur 1 Min Trab. 5 Min auslaufen.", "running", 50,
    "auf 10 | 5x(6 [165-171 bpm] «An der Schwelle, RPE 7–8», P 1 «Traben») | aus 5", { arbeitMin: 30 }],
  ["Schwelle", "8 Min Einlaufen, dann 5×6 Min bei 4:50–5:00/km mit je 1 Min lockeren Trabpausen, 5 Min Auslaufen. Kurze Pausen: der Puls bleibt oben, alle fünf Wiederholungen gleichmässig.", "running", 48,
    "auf 8 | 5x(6 [4:50-5:00] «An der Schwelle», P 1 «Traben») | aus 5", { arbeitMin: 30 }],
  ["Schwelle", "12 Min einlaufen, 3–4 x 20 Sek Steigerungen, danach 2 x 10 Min bei 4:50–5:00/km mit 3 Min lockerem Trab dazwischen (20 Min Arbeitszeit), 10 Min Auslaufen.", "running", 52,
    "auf 12 | 3x(20s «Steigerung», P 1) | 2x(10 [4:50-5:00] «An der Schwelle», P 3 «Traben») | aus 10", { arbeitMin: 20 }],
  ["Schwelle auf der Rolle", "Kurze Intervalle: 5×6 Min an der Schwelle mit je 1 Min Pause. 6 Min einrollen bei 100–130 W. Dann 5×6 Min bei 215–225 W, dazwischen je 1 Min locker bei 100–130 W. Danach 5 Min ausrollen.", "cycling", 45,
    "auf 6 [100-130 W] | 5x(6 [215-225 W] «An der Schwelle», P 1 [100-130 W] «Locker») | aus 5", { arbeitMin: 30 }],
  ["Schwelle", "12 Min einlaufen mit 3 Steigerungen, dann 4x8 Min an der Schwelle, Pause je 1.5 Min (4:50–5:00/km), 10 Min auslaufen. Genau das Tempo für die 4:30/km im Rennen.", "running", 62,
    "auf 12 | 3x(20s «Steigerung», P 1) | 4x(8 [4:50-5:00] «An der Schwelle», P 1.5) | aus 10", { arbeitMin: 32 }],
  ["Schwelle", "10 Min einlaufen, 5×4 Min an der Schwelle mit 1:30 Trabpause, 10 Min auslaufen.", "running", 48,
    "auf 10 | 5x(4 «An der Schwelle», P 1.5 «Traben») | aus 10", { arbeitMin: 20 }],
  ["Schwelle", "10 Min einlaufen, 5×4 Min an der Schwelle, dazwischen 1:30–2:00 Trabpause, 10 Min auslaufen.", "running", 48,
    "auf 10 | 5x(4 «An der Schwelle», P 1.5 «Traben») | aus 10", { arbeitMin: 20 }],
  ["Schwelle", "10' einlaufen, 3×10' an der Schwelle, 2' Trabpause, 10' auslaufen.", "running", 56, "auf 10 | 3x(10 «An der Schwelle», P 2 «Traben») | aus 10", { arbeitMin: 30 }],
  ["Schwelle in zwei Blöcken", "12 Min einlaufen. 2 Blöcke à 12 Min an der Schwelle (Puls 164–170), 3 Min Pause. 10 Min auslaufen.", "running", 50,
    "auf 12 | 2x(12 [164-170 bpm] «An der Schwelle», P 3) | aus 10", { arbeitMin: 24 }],
  ["Over-Unders", "15 Min einrollen. 3×(4 Min bei 210–220 W + 2 Min bei 245–255 W), dazwischen 4 Min locker rollen. 10 Min ausrollen.", "cycling", 60,
    "auf 15 | 3x(4 [210-220 W] «Over-Under», 2 [245-255 W], P 4 «Locker rollen») | aus 10", { arbeitMin: 18 }],
]);

gruppe("Hart, aber gleichmässig: die letzte Wiederholung so sauber wie die erste.", [
  ["VO2max: Kurzintervalle", "Kurzintervalle, ca. 50 Min: 8 Min einrollen, 3 Serien à 10×40/20 s (40 s bei 250–270 W, 20 s locker bei 100–130 W) mit je 3 Min Serienpause, Rest locker ausrollen.", "cycling", 50,
    "auf 8 | 10x(40s [250-270 W] «VO2max», P 20s [100-130 W]) | P 3 «Serienpause» | 10x(40s [250-270 W] «VO2max», P 20s [100-130 W]) | P 3 «Serienpause» | 10x(40s [250-270 W] «VO2max», P 20s [100-130 W]) | aus 6", { arbeitMin: 20 }],
  ["VO2max: Kurzintervalle", "10 Min einlaufen. 3 Serien à 12×30 s hart (RPE 9) / 15 s locker traben, 3 Min lockeres Traben als Serienpause. 8 Min auslaufen.", "running", 50,
    "auf 10 | 12x(30s «Hart, RPE 9», P 15s «Traben») | P 3 «Serienpause» | 12x(30s «Hart, RPE 9», P 15s «Traben») | P 3 «Serienpause» | 12x(30s «Hart, RPE 9», P 15s «Traben») | aus 8", { arbeitMin: 18 }],
  ["VO2max: Kurzintervalle", "12 Min einrollen bei 100–130 W. Dann 3 Serien à 12x30 s bei 250–270 W, dazwischen je 15 s locker; zwischen den Serien 3 Min locker bei 100–120 W. Zum Schluss 8 Min ausrollen.", "cycling", 53,
    "auf 12 [100-130 W] | 12x(30s [250-270 W] «VO2max», P 15s «Locker») | P 3 [100-120 W] «Serienpause» | 12x(30s [250-270 W] «VO2max», P 15s «Locker») | P 3 [100-120 W] «Serienpause» | 12x(30s [250-270 W] «VO2max», P 15s «Locker») | aus 8", { arbeitMin: 18 }],
  ["Rad locker", "8 Min locker einrollen, RPE 3-4, + 3 Steigerungen à 20 s. Dann 4×3 Min bergauf bei RPE 8–9, dazwischen je 2:30 Min locker rollen, nach der letzten Wiederholung 2 Min. Zum Schluss 4 Min locker ausrollen.", "cycling", 36,
    "auf 8 | 3x(20s «Steigerung», P 1) | 4x(3 «Bergauf, RPE 8–9», P 2.5 «Locker rollen») | aus 4", { arbeitMin: 12 }],
  ["VO2max", "10 Min einlaufen bei 6:00–6:30/km, dazu 3 kurze Steigerungen. Hauptteil: 6 Wiederholungen bei 4:15–4:25/km — zuerst 4×4 Min, danach 2×3 Min, zwischen allen Wiederholungen 3 Min Traben. Danach 5 Min auslaufen.", "running", 57,
    "auf 10 [6:00-6:30] | 3x(20s «Steigerung», P 1) | 4x(4 [4:15-4:25] «VO2max», P 3 «Traben») | 2x(3 [4:15-4:25] «VO2max», P 3 «Traben») | aus 5", { arbeitMin: 22 }],
  ["VO2max mit Surges", "10 Min einrollen bei 110–130 W, danach 4×5 Min: Grundlast 225–235 W, in jedem Intervall 3×30 s Surges auf 265–280 W (kurze 15–30 s locker zwischen den Surges), dazwischen je 3 Min locker. 10 Min ausrollen.", "cycling", 52,
    "auf 10 [110-130 W] | 4x(1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», 1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», 1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», P 3 «Locker») | aus 10", { arbeitMin: 20 }],
  ["VO2max mit Surges", "15 Min einrollen, 4× 5 Min mit Grundlast ~225–235 W und je 3× 30 s Surges auf ~265–280 W innerhalb des Intervalls, Pause 3–4 Min locker, 10 Min ausrollen. ArbeitMin 20.", "cycling", 60,
    "auf 15 | 4x(1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», 1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», 1.17 [225-235 W] «VO2max», 30s [265-280 W] «Surge», P 3 «Locker») | aus 10", { arbeitMin: 20 }],
  ["VO2max mit Surges", "12 Min einlaufen. 4×5 Min bei RPE 8–9 (Puls 165–172), innerhalb jedes Intervalls 3 kurze 30-s-Surges leicht darüber. Pause je 3 Min Traben. 10 Min auslaufen.", "running", 54,
    "auf 12 | 4x(1.17 [165-172 bpm] «VO2max, RPE 8–9», 30s «Surge», 1.17 [165-172 bpm] «VO2max, RPE 8–9», 30s «Surge», 1.17 [165-172 bpm] «VO2max, RPE 8–9», 30s «Surge», P 3 «Traben») | aus 10", { arbeitMin: 20 }],
  ["VO2max am Hügel", "10 Min Einlaufen, dann 6×2 Min bergauf bei RPE 8–9, Trabpause je ca. 1,5 Min bergab, 5 Min Auslaufen.", "running", 36,
    "auf 10 | 6x(2 «Bergauf, RPE 8–9», P 1.5 «Traben») | aus 5", { arbeitMin: 12 }],
  ["800er", "15 Min einlaufen. 6×800 m in 3:20, dazwischen 2 Min traben. 10 Min auslaufen.", "running", 58, "auf 15 | 6x(800m [4:05-4:15], P 2 «Traben») | aus 10", { arbeitMin: 20 }],
  ["VO2max", "12 Min einlaufen. 2 Serien à 8×30 s hart, dazwischen je 30 s traben, zwischen den Serien ganz locker traben. 10 Min auslaufen.", "running", 41,
    "auf 12 | 8x(30s «Hart», P 30s «Traben») | P 3 «Serienpause» | 8x(30s «Hart», P 30s «Traben») | aus 10", { arbeitMin: 8 }],
  ["VO2max: 5×4 Min", "15 Min einlaufen, dann 5×4 Min bei RPE 8–9, dazwischen 3 Min traben. Auslaufen.", "running", 60,
    "auf 15 | 5x(4 «VO2max, RPE 8–9», P 3 «Traben») | aus 10", { arbeitMin: 20 }],
  ["Bergauf-Intervalle", "15 Min einlaufen, 5×3 Min bergauf bei RPE 8, bergab traben als Pause. 10 Min auslaufen.", "running", 55,
    "auf 15 | 5x(3 «Bergauf, RPE 8», P 3 «Traben») | aus 10", { arbeitMin: 15 }],
  ["Rad: 5×5 VO2max", "20 Min einrollen inklusive 2×1 Min zügig. 5×5 Min bei 260–275 W, dazwischen 5 Min locker. 10 Min ausrollen.", "cycling", 80,
    // «inklusive»: Einrollen und Antritte sind zusammen 20 Minuten. Bis zum 30.12.2026 waren es 24.
    "auf 14 | 2x(1 «Zügig», P 2) | 5x(5 [260-275 W] «VO2max», P 5 «Locker») | aus 10", { arbeitMin: 25 }],
]);

gruppe("Locker bleiben, die Steigerungen flott, aber nie im Sprint.", [
  ["Lauf locker mit Steigerungen", "35 Min locker, danach 6×20'' Steigerungen mit 1' Gehpause.", "running", 43, "35 «Locker» | 6x(20s «Steigerung», P 1 «Gehen»)"],
  ["Lauf locker mit 200-m-Wiederholungen", "Gleichmässig locker: 30 Min (6:00–6:20/km). Am Ende 200-m-Wiederholungen: 5 × 200 m locker-schnell mit 200 m Trabpause. Danach locker auslaufen.", "running", 50,
    "auf 4 | 30 [6:00-6:20] «Gleichmässig, Locker» | 5x(200m «Locker-schnell», P 200m «Traben») | aus 5"],
  ["Lauf locker: Kadenz-Blöcke", "5 Min ruhig anlaufen (6:20–6:50/km), dann locker mit Kadenzfokus: 170–180 Schritte/min gesamt, mehrmals 3 Min bewusst mit kurzen Schritten, dazwischen frei. Am Ende 5–6× 20 s Steigerungen, volle Erholung dazwischen, kurzes Auslaufen. Gesamtdauer ca. 40 Min.", "running", 40,
    "auf 5 [6:20-6:50] | 24 «Locker, 170-180 Schritte/min, mehrmals 3 Min bewusst mit kurzen Schritten» | 5x(20s «Steigerung», P 1) | aus 4"],
  ["Lauf locker mit Steigerungen", "10 Min locker einlaufen, 25 Min gleichmässig locker, am Ende 4–5 Steigerungsläufe à 15–20 Sek über 80–100 m, jeweils locker zurücklaufen.", "running", 42,
    "auf 10 | 25 «Gleichmässig, Locker» | 4x(15s «Steigerung», P 1)"],
  ["Lauf locker mit Steigerungen", "35 Min locker, Puls-Deckel 145 bpm. Zum Schluss 4x20 Sek Steigerungen: ruhig antraben, über 20 Sek hochziehen, danach 60–90 Sek Trabpause.", "running", 42,
    "35 [128-145 bpm] «Locker» | 4x(20s «Steigerung», P 1.5 «Traben»)"],
  ["Lauf kurz mit Steigerungen", "12 Min locker bei 6:00–6:30/km, dann 6 Steigerungen à 20 Sek mit voller Erholung dazwischen, kurz auslaufen.", "running", 15,
    "12 [6:00-6:30] «Locker» | 6x(20s «Steigerung», P 1)"],
  ["Kurzer Lauf vor dem Rennen", "Struktur (ca. 25 Min, flach): 5 Min sehr locker einlaufen ca. 6:20/km; ca. 17 Min locker ~6:10–6:25/km, Kadenz 170–180; am Schluss 3–4 × 15–20 Sek. locker angezogen (~4:40–4:50/km), danach 2 Min ausschwingen.", "running", 25,
    "auf 5 [6:15-6:25] | 17 [6:10-6:25] «Locker, 170-180 Schritte/min» | 3x(15s [4:40-4:50] «Steigerung», P 1) | aus 2"],
  ["Lauf locker mit Steigerungen", "40 Min locker, am Ende 4×20 s Steigerungen mit 185 Schritten/min, dazwischen 1 Min traben.", "running", 46,
    "40 «Locker» | 4x(20s «Steigerung, 185 Schritte/min», P 1 «Traben»)"],
  ["Lauf locker mit Steigerungen", "40 Min locker, zum Schluss 4×20 s Steigerungen, Kadenz 170–180.", "running", 46, "40 «Locker, 170-180 Schritte/min» | 4x(20s «Steigerung», P 1)"],
  ["Lauf locker mit Steigerungen", "35 Min locker, danach 5×20 s Steigerungen (Kadenz 180–190), dazwischen 1 Min traben.", "running", 42,
    "35 «Locker» | 5x(20s «Steigerung, 180-190 Schritte/min», P 1 «Traben»)"],
  ["Lauf locker mit Steigerungen", "40 Min locker, Puls unter 138. Zum Schluss 4×20 s Steigerungen, dazwischen 1 Min gehen.", "running", 46,
    "40 [121-138 bpm] «Locker» | 4x(20s «Steigerung», P 1 «Gehen»)"],
]);

gruppe("Zuerst frisch springen und weich landen, dann sauber und kontrolliert arbeiten.", [
  ["Kraft + Sprünge", "Sprungkraft zuerst: 25 weiche Landungen von einer Stufe, auf 2–3 Sätze verteilt. Danach Kniebeuge 3×8.", "strength", 25,
    "3 25Wdh «Plyometrie, 25 Bodenkontakte» {weiche Landungen von einer Stufe} | R 1.5 «Pause» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft + Sprünge", "Plyometrie Stufe 1 am Anfang: 30 beidbeinige Landungen von einer niedrigen Stufe, auf 2–3 Sätze verteilt. Danach Ganzkörper-Kreis, 3 Runden à 10–12 Wiederholungen: Kniebeuge mit 3 Sekunden Absenken, Ausfallschritt, Liegestütz, zum Abschluss Plank 3x30 s. Kurze Pausen.", "strength", 30,
    "3x(1.33 10Wdh «Plyometrie Stufe 1, 10 Bodenkontakte» {beidbeinige Landungen von einer niedrigen Stufe}, R 1.5 «Pause») | 3x(1 10Wdh «Kniebeuge 10 Wdh.» {bis 12 Wdh., mit 3 Sekunden Absenken}, 40s 10Wdh «Ausfallschritt 10 Wdh.» {bis 12 Wdh.}, 40s 10Wdh «Liegestütz 10 Wdh.» {bis 12 Wdh.}, R 45s «Pause») | 3x(30s «Plank 30 s», R 45s «Pause»)"],
  ["Kraft + Sprünge", "Kniebeuge 3×8, Rudern 3×10. Ganz am Anfang frisch — Plyometrie Stufe 1, 24 Bodenkontakte.", "strength", 30,
    "3 24Wdh «Plyometrie Stufe 1, 24 Bodenkontakte» | R 1.5 «Pause» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause»)"],
  ["Kraft + Sprünge", "Kurz aufwärmen, ganz am Anfang frisch — Sprungseil und Landungen Stufe 1, 30 Bodenkontakte; Sprung-Kniebeuge 3×5 mit voller Erholung; Kniebeuge 3×5, volle Pausen.", "strength", 35,
    "auf 10 | 4 30Wdh «Plyometrie Stufe 1, 30 Bodenkontakte» {Sprungseil und Landungen} | R 1.5 «Pause» | 3x(20s 5Wdh «Sprung-Kniebeuge 5 Wdh.», R 3 «Pause») | 3x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause»)"],
  ["Kraft + Sprünge", "Kniebeuge 3×8. Dazu 8–10 Min Plyometrie Stufe 1: beidbeinige Landungen auf weichem Boden, ca. 25 Bodenkontakte, immer am Anfang.", "strength", 35,
    "10 25Wdh «Plyometrie Stufe 1, 25 Bodenkontakte» {beidbeinige Landungen auf weichem Boden} | R 1.5 «Pause» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft + Sprünge", "Plyometrie-Baustein am Anfang: Stufe 1 (Landen), ca. 20–30 Bodenkontakte — beidbeinige Landungen und Sprungseil. Danach Kniebeuge 3×10, Rumpf (Pallof Press, Plank-Varianten) 2–3×30–40 s.", "strength", 35,
    "3 20Wdh «Plyometrie Stufe 1, 20–30 Bodenkontakte» {beidbeinige Landungen und Sprungseil} | R 1.5 «Pause» | 3x(40s 10Wdh «Kniebeuge 10 Wdh.», R 2 «Pause») | 3x(40s «Pallof Press 30–40 s», R 1.5 «Pause») | 3x(40s «Plank-Varianten 30–40 s», R 1.5 «Pause»)"],
  ["Plyo", "Kniebeuge 3×8. Dazu 10 Min Plyometrie Stufe 1, 25 Bodenkontakte, immer am Anfang.", "strength", 35,
    "10 25Wdh «Plyometrie Stufe 1, 25 Bodenkontakte» | R 1.5 «Pause» | 3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause»)"],
  ["Kraft + Plyometrie", "Plyometrie mit 40 Bodenkontakten; Sprung-Kniebeuge 3×5, Landungen 2×5. Kniebeuge 3×6.", "strength", 35,
    "5 40Wdh «Plyometrie, 40 Bodenkontakte» | R 1.5 «Pause» | 3x(20s 5Wdh «Sprung-Kniebeuge 5 Wdh.», R 3 «Pause») | 2x(20s 5Wdh «Landungen 5 Wdh.», R 2 «Pause») | 3x(24s 6Wdh «Kniebeuge 6 Wdh.», R 3 «Pause»)"],
]);

gruppe("Locker treten: in den Blöcken drehen nur die Beine schneller, der Druck bleibt klein.", [
  ["Rad locker: Kadenz-Blöcke", "Kadenz-Blöcke: 4×5 Min @ 140–155 W mit 95–105 U/min, dazwischen 3 Min frei weiterrollen — die hohe Trittfrequenz schont die Beine. STRUKTUR (75 Min): 10 Min @ 110–125 W einrollen, die 4 Kadenz-Blöcke (Deckel 135 bpm), 15 Min locker @ 115–125 W, 5 Min ausfahren. Kadenz im Rest 85–95 U/min, nie unter 50 rpm.", "cycling", 75,
    "auf 10 [110-125 W] | 4x(5 [140-155 W] «95-105 U/min», P 3 «Locker rollen») | 15 [115-125 W] «Locker, 85-95 U/min» | 13 «Locker» | aus 5"],
  ["Rad locker: Kadenz-Blöcke", "Kadenz-Blöcke: 4×5 Min mit 95–105 U/min, dazwischen frei weiterrollen — ruhig vor morgen. STRUKTUR (50 Min): 10 Min @ 110–125 W einrollen, 4×5 Min @ 140–155 W mit 95–105 U/min, 5 Min ausfahren @ 105–115 W.", "cycling", 50,
    "auf 10 [110-125 W] | 4x(5 [140-155 W] «95-105 U/min», P 4 «Locker rollen») | aus 5 [105-115 W]"],
  ["Rad locker: Kadenz-Blöcke", "20 Min locker. 3×5 Min mit 95–105 U/min, dazwischen je 2 Min frei treten.", "cycling", 25, "2 «Locker» | 3x(5 «95-105 U/min», P 2 «Locker») | 2 «Locker»"],
  ["Rad locker: Kadenz-Blöcke", "Kadenz-Blöcke: 60 Min locker (125–150 W). 3×5 Min mit 95–105 U/min, dazwischen frei rollen, sonst 85–95 U/min.", "cycling", 60,
    "15 [125-150 W] «Locker, 85-95 U/min» | 3x(5 [125-150 W] «95-105 U/min», P 5 «Locker rollen») | 15 [125-150 W] «Locker, 85-95 U/min»"],
  ["Rad locker: Kadenz-Blöcke", "8 Min locker einrollen (125–150 W), dann 3×5 Min bei 95–105 U/min, dazwischen je 3 Min frei rollen, danach locker ausrollen. Gesamt ca. 50 Min.", "cycling", 50,
    // Bis zum 30.12.2026 «… | 10 «Locker» | aus 8»: der Text nennt nur das Ausrollen.
    "auf 8 [125-150 W] | 3x(5 «95-105 U/min», P 3 «Locker rollen») | aus 18"],
  ["Rad mit schnellen Beinen", "60 Min locker, zum Schluss 3×2 Min mit 100–110 U/min, dazwischen locker.", "cycling", 60,
    "39 «Locker» | 3x(2 «Schnelle Beine, 100-110 U/min», P 5 «Locker»)"],
  ["Lockere Ausfahrt: Kadenz-Blöcke", "Kadenz-Blöcke: 4×5 Min mit 95–105 U/min, dazwischen frei weiterrollen. Puls 118–139 bpm.", "cycling", 70,
    "17 [118-139 bpm] «Locker» | 4x(5 [118-139 bpm] «95-105 U/min», P 4 «Locker rollen») | 17 [118-139 bpm] «Locker»"],
]);

gruppe("Ruhig und kontrolliert: Haltung vor Tempo.", [
  ["Kraft: Rumpf-Kreis", "Rudern 3×10. Danach Rumpf-Kreis (40 s Plank, 30 s Side Plank je Seite, Glute Bridge 15, Pallof Press 2×10 je Seite) und 8 Min Mobility.", "strength", 35,
    "3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | 2x(40s «Plank 40 s», 1 «Side Plank 30 s je Seite», 1 15Wdh «Glute Bridge 15 Wdh.», 1.33 10Wdh «Pallof Press 10 Wdh. je Seite», R 1.5 «Pause») | 8 «Mobility»"],
  ["Kraft: Rumpf-Kreis", "Rumpf-Kreis 2 Runden (Plank 40 s, Side Plank 30 s je Seite, Bird Dog 2×8). Abschluss 8 Min Mobility (Hüfte, Schultergürtel).", "strength", 25,
    "2x(40s «Plank 40 s», 1 «Side Plank 30 s je Seite», 32s 8Wdh «Bird Dog 8 Wdh.», R 1.5 «Pause») | aus 8 «Mobility, Hüfte, Schultergürtel»"],
  ["Kraft: Rumpf in Runden", "Rumpf in 3 Runden: Pallof Press 12 je Seite, Suitcase Carry 25 m je Seite, Bird Dog 10 je Seite, dazu Hollow Hold 3x25 s und Side Plank 2x25 s je Seite.", "strength", 35,
    "3x(1.6 12Wdh «Pallof Press 12 Wdh. je Seite», 1 «Suitcase Carry 25 m je Seite», 1.33 10Wdh «Bird Dog 10 Wdh. je Seite», R 1.5 «Pause») | 3x(25s «Hollow Hold 25 s», R 1.5 «Pause») | 2x(50s «Side Plank 25 s je Seite», R 1.5 «Pause»)"],
  ["Mobility und Rumpf", "20 Min locker: Mobility für Hüfte, Brustwirbelsäule und Schultern (je 1–2 Übungen, 60–90 s), dazu Rumpf: Pallof Press 2×10 je Seite, Bird Dog 2×8 je Seite, Hollow Hold 2×20 s.", "strength", 25,
    "9 «Mobility für Hüfte, Brustwirbelsäule und Schultern» {für Hüfte, Brustwirbelsäule und Schultern} | 2x(1.33 10Wdh «Pallof Press 10 Wdh. je Seite», R 1.75 «Pause») | 2x(1.07 8Wdh «Bird Dog 8 Wdh. je Seite», R 1.75 «Pause») | 2x(20s «Hollow Hold 20 s», R 1.5 «Pause»)"],
  ["Rumpf", "Rumpf 12 Min: Plank, Side Plank, Dead Bug.", "strength", 12, "12 «Rumpf» {Plank, Side Plank, Dead Bug}"],
  ["Mobilität + Rumpf", "Plank 3×40 s. Dead Bug 2×10.", "strength", 15, "3x(40s «Plank 40 s», R 1.5 «Pause») | 2x(40s 10Wdh «Dead Bug 10 Wdh.», R 2 «Pause»)"],
  ["Rumpf", "Rumpf 10 Min: Plank, Side Plank, Dead Bug im Wechsel.", "strength", 10, "10 «Rumpf» {Plank, Side Plank, Dead Bug}"],
]);

gruppe("Ruhig anfangen, danach etwas zügiger, aber immer locker.", [
  ["Longrun", "90 Min locker bei 5:40–6:00/km, Puls unter 150. Letzte 10 Min etwas zügiger.", "running", 90, "80 [5:40-6:00] «Locker, ruhig» | 10 [5:40-6:00] «Locker, etwas zügiger»"],
  ["Lauf locker: Negative Split", "1. Hälfte bei 6:30–6:45/km, 2. Hälfte bei 6:05–6:20/km.", "running", 50, "25 [6:30-6:45] «Locker, ruhig» | 25 [6:05-6:20] «Locker, etwas zügiger»"],
  ["Lauf locker: Negative Split", "1. Hälfte (~25 Min) im unteren Bereich, Puls gut unter der Schwelle, 2. Hälfte (~25 Min) etwas zügiger. Kadenz 170–180 Schritte/min gesamt.", "running", 50,
    "25 «Locker, ruhig, 170-180 Schritte/min» | 25 «Locker, etwas zügiger, 170-180 Schritte/min»"],
  ["Lauf locker", "50 Min locker — die erste Hälfte am unteren Ende (6:20–6:40/km), die zweite am oberen (5:55–6:15/km).", "running", 50,
    "25 [6:20-6:40] «Locker, ruhig» | 25 [5:55-6:15] «Locker, etwas zügiger»"],
  ["Lauf locker", "Ca. 40 Min locker, 1. Hälfte bei 6:10–6:20/km, 2. Hälfte bei 5:50–6:00/km. Vorher kurz aufwärmen.", "running", 40,
    "20 [6:10-6:20] «Locker, ruhig» | 20 [5:50-6:00] «Locker, etwas zügiger»"],
  ["Rad locker", "Lockere Ausfahrt als Negative Split, ca. 40 Min.", "cycling", 40, "20 «Locker, ruhig» | 20 «Locker, etwas zügiger»"],
  ["Lauf locker: Negative Split", "Negative Split: erste Hälfte bei 6:35–6:50/km, zweite Hälfte bei 6:05–6:20/km.", "running", 60,
    "30 [6:35-6:50] «Locker, ruhig» | 30 [6:05-6:20] «Locker, etwas zügiger»"],
]);

gruppe("Spiel mit dem Tempo, aber bleib so locker, dass du reden kannst.", [
  ["Fahrtspiel locker", "40 Min lockeres Fahrtspiel, genau wie am Sonntag beim Negative Split.", "running", 40, "40 «Locker, Fahrtspiel»"],
  ["Lauf locker: Fahrtspiel", "60 Min lockeres Fahrtspiel. Kein Tempo unter 6:00/km, es bleibt Grundlage.", "running", 60, "60 «Locker, Fahrtspiel»"],
  ["Fahrtspiel locker", "5 Min locker einlaufen, 22 Min locker mit 3–4 kurzen Einschüben nach Gefühl (Puls bis 140), 3 Min auslaufen.", "running", 30,
    "auf 5 | 22 [123-140 bpm] «Locker, Fahrtspiel, mit 3–4 kurzen Einschüben nach Gefühl» | aus 3"],
  ["Rad locker: Fahrtspiel", "Fahrtspiel locker — 50 Min auf dem Rad. Einfahren 10 Min bei 105–120 bpm. Hauptteil 28 Min wechselndes Tempo nach Gefühl. Ausfahren 12 Min locker, Trittfrequenz 85–95 U/min.", "cycling", 50,
    "auf 10 [105-120 bpm] | 28 «Locker, Fahrtspiel» | aus 12"],
  ["Lauf locker", "60 Min locker — die ersten 10 Min ruhig einlaufen (6:20–6:50/km), dann lockeres Fahrtspiel nach Gefühl. Kadenz 170–180 Schritte/min gesamt.", "running", 60,
    "auf 10 [6:20-6:50] | 50 «Locker, Fahrtspiel, 170-180 Schritte/min»"],
  ["Lauf locker: Fahrtspiel", "Fahrtspiel nach Gefühl: das Tempo wechselt mit dem Gelände, mal etwas zügiger, mal ruhig, Puls höchstens 145.", "running", 40,
    "40 [128-145 bpm] «Locker, Fahrtspiel»"],
]);

gruppe("Zügig, aber so, dass du dich die ganze Zeit unterhalten kannst.", [
  ["Zügig gehen", "3 Min locker einsteigen, dann 3 x 7 Min zügiges Gehen Richtung 5,0–5,4 km/h (dein Gehtempo vom 03.11. lag bei 5,5 km/h), dazwischen je 1–2 Min ganz locker, 3 Min ausklingen.", "walking", 30,
    "auf 3 | 3x(7 «Zügig gehen», P 1 «Locker») | aus 3"],
  ["Gehen mit Kadenz-Blöcken", "Kadenz-Blöcke beim Gehen, sonst locker, ca. 40 Min.", "walking", 40, "40 «Locker, immer wieder ein paar Minuten mit kurzen, schnellen Schritten»"],
  ["Gehen und Laufen", "Geh-Lauf-Mix, ca. 40 Min, rund 4,2 km — zügiges Gehen mit drei kurzen Laufabschnitten, flach.", "running", 40, "40 «Zügig gehen, mit drei kurzen Laufabschnitten»"],
  ["Gehen mit Steigerungen", "Ca. 40 Min zügiges Gehen mit ein paar Steigerungen am Ende, locker gehalten.", "walking", 40, "40 «Zügig gehen, mit ein paar Steigerungen am Ende»"],
  ["Gehen und Traben", "5 Min locker eingehen, dann 25 Min zügiges Gehen, unterbrochen von 3 Kadenz-Abschnitten à 3 Min mit 170–180 Schritten/min, dazwischen frei gehen. Letzte 5 Min locker ausklingen.", "walking", 35,
    "auf 5 | 5 «Zügig gehen» | 3x(3 «170-180 Schritte/min», P 2 «Gehen») | 5 «Zügig gehen» | aus 5"],
  ["Spaziergang", "35 Min zügig gehen, 5–6 km/h, flach.", "walking", 35, "35 «Zügig gehen, 5–6 km/h»"],
]);

gruppe("Locker und mit langen Zügen, die Pausen so lang wie nötig.", [
  ["Schwimmen locker", "Gleichmässig schwimmen, ca. 30 Min, Tempo etwa 2:10–2:20/100 m, Fokus Wasserlage.", "swimming", 30, "30 «Gleichmässig, Locker»"],
  ["Schwimmen Technik", "200 m locker einschwimmen, Beinschlag mit Brett 4×25 m, Armzug-Übung (Faust- oder Einarm-Übung) 4×25 m, zum Abschluss 100 m ganz locker.", "swimming", 25,
    "auf 200m | 4x(25m «Beinschlag mit Brett», R 2) | 4x(25m «Armzug-Übung», R 2) | aus 100m"],
  ["Schwimmen", "200 m einschwimmen. 8×100 m in 1:50, je 20 s Pause. 200 m ausschwimmen.", "swimming", 30, "auf 200m | 8x(100m, R 20s) | aus 200m"],
  ["Schwimmen Technik", "Ca. 200 m locker einschwimmen, dann Technik-Drills: 4×50 m mit Fokus auf die Wasserlage, zwischen den Bahnen viel Pause an der Wand. Locker ausschwimmen.", "swimming", 20,
    "auf 200m | 4x(50m «Technik», R 2 «Pause an der Wand») | aus 5"],
  ["Schwimmen Technik", "200 m lockeres Kraulen zum Eingewöhnen, Beinschlag mit Brett 4×25 m, Gleiten 4×25 m, zum Abschluss 100–200 m ganz locker. Pausen so lang, dass jede Bahn sauber bleibt, ca. 30 Min.", "swimming", 30,
    "auf 200m | 4x(25m «Beinschlag mit Brett», R 2.5) | 4x(25m «Gleiten», R 2.5) | aus 100m"],
]);

gruppe("Locker bleiben, die Antritte kurz und frisch, danach ganz erholen.", [
  ["Lauf mit Antritten", "Grundlage 40 Min als EIN Block, am Ende 6–8 Antritte 40–60 m, volle Pausen nach Gefühl, 5 Min locker auslaufen.", "running", 55,
    "40 «Locker» | 6x(40m «Antritt», P 1) | aus 5"],
  ["Lauf mit Antritten", "Grundlage 40 Min als EIN Block, nur ein Warm-up-Block davor, am Ende 6×40 m Antritte mit 1 Min Gehpause, 5 Min locker auslaufen.", "running", 55,
    "40 «Locker» | 6x(40m «Antritt», P 1 «Gehen») | aus 5"],
  ["Lauf mit Antritten", "10 Min einlaufen, 40 Min locker, am Ende 6×40 m Antritte mit 1 Min Gehpause, 5 Min auslaufen.", "running", 62,
    "auf 10 | 40 «Locker» | 6x(40m «Antritt», P 1 «Gehen») | aus 5"],
  ["Lauf mit Antritten", "40 Min locker, am Ende 6×40 m Antritte mit 1 Min Gehpause, 5 Min auslaufen.", "running", 52, "40 «Locker» | 6x(40m «Antritt», P 1 «Gehen») | aus 5"],
  ["Lauf mit Antritten", "Einlaufen, 40 Min locker, am Ende 6×40 m Antritte mit 1 Min Gehpause, 5 Min auslaufen.", "running", 55, "40 «Locker» | 6x(40m «Antritt», P 1 «Gehen») | aus 5"],
]);

gruppe("Locker bleiben, die Sprints kurz und frisch, danach ganz erholen.", [
  ["Lauf locker mit Hügelsprints", "Gleichmässig locker, Kadenz 170–180 Schritte/min. Am Ende 6 Hügelsprints: 6×8–10 s steil bergauf, je 2 Min Gehpause. Gesamt ~50 Min.", "running", 50,
    "37 «Gleichmässig, Locker, 170-180 Schritte/min» | 6x(8s «Hügelsprint», P 2 «Gehen»)"],
  ["Lauf locker mit Hügelsprints", "Einlaufen, 3×5 Min mit 170–180 Schritten/min, danach 6×8–10 s steile Hügelsprints mit je 2 Min Gehpause. Locker auslaufen.", "running", 50,
    "auf 8 | 3x(5 «170-180 Schritte/min», P 2) | 6x(8s «Hügelsprint», P 2 «Gehen») | aus 8"],
  ["Rad locker mit Sprints", "Sprints: 6–8×10–12 s maximal am Ende der Ausfahrt, dazwischen 3–5 Min locker rollen; vorab locker (120–145 W).", "cycling", 60,
    "41 [120-145 W] «Locker» | 6x(10s «Sprint», P 3 «Locker rollen»)"],
  ["Lauf locker mit Hügelsprints", "Einlaufen, 25 Min locker bei 6:05–6:35/km. Am Ende 6–8 × 8–10 s steil bergauf als Hügelsprints, je 2 Min Gehpause. Locker auslaufen.", "running", 50,
    "auf 7 | 25 [6:05-6:35] «Locker» | 6x(8s «Hügelsprint», P 2 «Gehen») | aus 5"],
]);

gruppe("Locker rollen, die Antritte kurz und frisch, danach ganz erholen.", [
  ["Rad oder Lauf, locker mit Antritten", "Ca. 35 Min Rad oder Lauf ganz locker (Laufen: Puls unter 145 bpm; Rad: Puls unter 135 bpm), in den letzten 10 Minuten 4 lockere Antritte à 15–20 Sekunden, dazwischen locker ausrollen.", "cycling", 35,
    "26 [119-135 bpm] «Locker» | 4x(15s «Antritt», P 2 «Locker rollen»)"],
  ["Rad locker mit Antritten", "35 Min ruhig bei 120–145 W. Am Ende 4× 15–20 s lockere Antritte mit je 2–3 Min lockerem Ausrollen dazwischen.", "cycling", 47,
    "35 [120-145 W] «Locker» | 4x(15s «Antritt», P 2 «Locker rollen»)"],
  ["Rad locker mit Antritten", "50 Min locker, am Ende 5×15 s Antritte mit 110–120 U/min, dazwischen 2 Min rollen.", "cycling", 62,
    "50 «Locker» | 5x(15s «Antritt, 110-120 U/min», P 2 «Locker rollen»)"],
  ["Lockere Ausfahrt mit Antritten", "Locker in Z2 bei 130–160 W. Am Ende 5–6 Antritte à 15–20 s, dazwischen ganz erholen.", "cycling", 60,
    "49 [130-160 W] «Locker» | 5x(15s «Antritt», P 2)"],
]);

gruppe("Leicht und kontrolliert: sauber bewegen, nie bis zum Versagen.", [
  ["Kraft leicht", "Kniebeuge 3×8 - Rudern 3×10 + Plank 3×30 s.", "strength", 30,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 2 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.», R 2 «Pause») | 3x(30s «Plank 30 s», R 1.5 «Pause»)"],
  ["Kraft leicht", "Kniebeuge 3×8, Ausfallschritte 3×10 je Bein, dazwischen kurze Pausen. Dead Hang 2× entspannt.", "strength", 25,
    "3x(32s 8Wdh «Kniebeuge 8 Wdh.», R 45s «Pause») | 3x(1.33 10Wdh «Ausfallschritte 10 Wdh. je Bein», R 45s «Pause») | 2x(40s «Dead Hang, entspannt», R 1.5 «Pause»)"],
  ["Kraft leicht: Rumpf", "8 Min einwärmen mit Band; dann Plank, Pallof Press, Suitcase Carry und Bird Dog — je 2–3 Sätze à 10–12 Wdh. bzw. 30–40 s Halten, ruhig; 5 Min ausklingen lassen.", "strength", 35,
    "auf 8 «Band» | 2x(40s «Plank 30–40 s», R 1.5 «Pause») | 2x(40s 10Wdh «Pallof Press 10 Wdh.» {bis 12 Wdh.}, R 2 «Pause») | 2x(40s «Suitcase Carry 30–40 s», R 1.5 «Pause») | 2x(40s 10Wdh «Bird Dog 10 Wdh.» {bis 12 Wdh., ruhig}, R 2 «Pause») | aus 5 «Ausklingen lassen»"],
]);

gruppe("Schwer, aber sauber: Technik vor Gewicht, mit vollen Pausen.", [
  ["Kraft + Arm-Pump", "Ganzkörper schwer, Arm-Pump-Baustein 10 Min. Aufwärmen 8 Min locker (Velo oder Rudergerät) + Mobilität. Hauptteil (35–40 Min, volle Pausen): Kniebeuge oder Beinpresse 4×5 schwer (80–85 % 1RM), Kreuzheben 3×5, Ausfallschritte 3×6 je Bein. Arm-Pump (10 Min): Farmers Hold 2× max. Haltezeit (Pause 90 s), langsame exzentrische Handgelenk-Curls 3×10 (3–4 s ablassen), Face Pulls 2×12.", "strength", 60,
    "auf 8 «Locker, Velo oder Rudergerät, Mobilität» | 4x(20s 5Wdh «Kniebeuge 5 Wdh.» {80–85 % 1RM, oder Beinpresse, schwer}, R 2.75 «Pause») | 3x(20s 5Wdh «Kreuzheben 5 Wdh.», R 2.75 «Pause») | 3x(48s 6Wdh «Ausfallschritte 6 Wdh. je Bein», R 2.75 «Pause») | 2x(1 «Farmers Hold, maximale Haltezeit», R 1.5 «Pause») | 3x(1 10Wdh «Handgelenk-Curls 10 Wdh.» {langsam exzentrisch, 3–4 s ablassen}, R 1.75 «Pause») | 2x(48s 12Wdh «Face Pulls 12 Wdh.», R 1.75 «Pause»)"],
  ["Kraft", "10 Min Aktivierung und Mobilisation, dann Kniebeuge 4×4, Kreuzheben 3×4, Ausfallschritte 3×5 je Bein bei 80–85 % 1RM, volle Pausen 2–3 Min.", "strength", 55,
    "auf 10 «Aktivierung und Mobilisation» | 4x(20s 4Wdh «Kniebeuge 4 Wdh.» {80–85 % 1RM}, R 3 «Pause») | 3x(20s 4Wdh «Kreuzheben 4 Wdh.» {80–85 % 1RM}, R 3 «Pause») | 3x(40s 5Wdh «Ausfallschritte 5 Wdh. je Bein» {80–85 % 1RM}, R 3 «Pause»)"],
  ["Kraft", "Kniebeuge 3×5 mit 60 kg, Kreuzheben 3×5 bei 80–85 % 1RM. Rudern 3×10 mit 12–16 kg.", "strength", 35,
    "3x(20s 5Wdh 60kg «Kniebeuge 5 Wdh.», R 3 «Pause») | 3x(20s 5Wdh «Kreuzheben 5 Wdh.» {80–85 % 1RM}, R 3 «Pause») | 3x(40s 10Wdh «Rudern 10 Wdh.» {12–16 kg}, R 2 «Pause»)"],
]);

gruppe("Ruhig und ohne Druck: in die Dehnung hineinatmen, nichts erzwingen.", [
  ["Dehnen", "15 Min Dehnen: Beine, Hüfte und Waden ruhig halten, nach dem Training.", "other", 15, "15 «Dehnen» {Beine, Hüfte und Waden ruhig halten}"],
  ["Mobilität und Dehnen", "25 Min Mobilität und Dehnen in ruhigem Tempo: Hüfte, Beine, Rücken und Schultergürtel, ohne Belastung.", "other", 25,
    "25 «Mobilität und Dehnen» {Hüfte, Beine, Rücken und Schultergürtel}"],
  ["Yoga", "5 Min ankommen, danach 15 Min Hüftöffner, zum Schluss 5 Min Entspannung.", "yoga", 25, "5 «Ankommen» | 15 «Hüftöffner» | 5 «Entspannung»"],
]);

gruppe(null, [
  ["Motocross: Training", "10–15 Min Aufwärmen, MX05 Corner Repeats 8–12 Kurvenwiederholungen, danach 2 Race Motos à 15 Min, Puls und RPE je Moto. Plan B: Bei Absage 60 Min Rad — 6 x 4 Min bei 200–220 W mit 3 Min locker.", "other", 80,
    "auf 10 | 70 «Motocross: Training»"],
  ["Motocross: Training", "Freies Fahren. Bei Absage: 15 Min einrollen, dann 60 Min Rad.", "other", 75, "75 «Motocross: Training»"],
  ["Motocross: Training", "10 Min Aufwärmen per leichtem Radfahren, dann freies Fahren.", "other", 90, "auf 10 «Per leichtem Radfahren» | 80 «Motocross: Training»"],
]);

gruppe("Fast alles locker, nur der schnellere Teil darf fordern.", [
  ["Schwelle zum Schluss", "Longrun locker, ca. 80 Min (~12 km, unter der Grenze von 13,5 km). 10 Min ruhig einlaufen (6:20–6:50/km), dann locker weiter. In der zweiten Hälfte 15 Min knapp unter der Schwelle: 5:20–5:30/km, danach wieder locker.", "running", 80,
    "auf 10 [6:20-6:50] | 33 «Locker» | 15 [5:20-5:30] «Knapp unter der Schwelle» | 22 «Locker»"],
  ["Rad locker mit Schwelle", "30 Min locker, dann 20 Min an der Schwelle bei 215–225 W, danach 30 Min locker.", "cycling", 80,
    "30 «Locker» | 20 [215-225 W] «An der Schwelle» | 30 «Locker»", { arbeitMin: 20 }],
]);

gruppe("Locker laufen: in den Blöcken werden nur die Schritte schneller, nicht das Tempo.", [
  ["Lauf locker", "35 Min locker, davon 4×4 Min mit 170–180 Schritten/min, dazwischen frei.", "running", 35, "6 «Locker» | 4x(4 «170-180 Schritte/min», P 2 «Locker») | 5 «Locker»"],
  ["Lockerer Dauerlauf: Kadenz-Blöcke", "10 Min einlaufen, dann 5×4 Min mit kurzen, schnellen Schritten, dazwischen 2 Min frei traben. Rest gleichmässig locker bis zum Ende, 5 Min auslaufen.", "running", 60,
    "auf 10 | 5x(4 «Kurze, schnelle Schritte», P 2 «Traben») | 15 «Gleichmässig, Locker» | aus 5"],
]);

gruppe("Fordernd mit kurzen Pausen: nach jedem Intervall ginge gerade noch eines.", [
  ["Über der Schwelle", "60 Min total: 12 Min einlaufen (~6:10/km) + 3×20 s Steigerungen, dann 8×3 Min leicht supra-schwellig bei 4:35–4:45/km, Pause je 1 Min Trab. Danach 6–8 Min auslaufen.", "running", 60,
    "auf 12 [6:05-6:15] | 3x(20s «Steigerung», P 1) | 8x(3 [4:35-4:45] «Über der Schwelle», P 1 «Traben») | aus 8", { arbeitMin: 24 }],
  ["Über der Schwelle", "10 Min einrollen, 8× 3 Min über der Schwelle bei 245–255 W mit je 1 Min lockerer Pause, dazwischen Grundlage, 10 Min ausrollen.", "cycling", 60,
    "auf 10 | 8x(3 [245-255 W] «Über der Schwelle», P 1 «Locker») | 8 «Locker» | aus 10", { arbeitMin: 24 }],
]);

gruppe("Renntempo einüben: ruhig anlaufen, jede Wiederholung gleich.", [
  ["Renntempo", "10 Min einlaufen, 2 Steigerungen. Hauptteil: 4 × 2 Min im Renntempo 4:20–4:25/km, dazwischen 2 Min Trabpause, plus 4 × 30 s locker-schnell. 8 Min auslaufen.", "running", 40,
    "auf 10 | 2x(20s «Steigerung», P 1) | 4x(2 [4:20-4:25] «Renntempo», P 2 «Traben») | 4x(30s «Locker-schnell», P 1) | aus 8", { arbeitMin: 10 }],
  ["Langer Lauf mit Marathontempo", "20 Min locker, dann 3×15 Min im Marathontempo bei 5:00–5:10/km, dazwischen 5 Min locker. 15 Min locker zum Schluss.", "running", 95,
    "20 «Locker» | 3x(15 [5:00-5:10] «Marathontempo», P 5 «Locker») | 15 «Locker»", { arbeitMin: 45 }],
]);

gruppe("Ruhig angehen und dann so hart, wie du es gleichmässig bis zum Schluss halten kannst.", [
  ["Feldtest", "Einwärmen 15 Min locker, mit 2–3 kurzen Beschleunigungen. Dann 20–30 Min Zeitfahren: gleichmässig hart. Auslaufen 10–15 Min locker.", "running", 55,
    "auf 15 | 2x(20s «Beschleunigung», P 1) | 22 «Zeitfahren, Hart» | aus 15", { arbeitMin: 20 }],
  ["30-Min-Feldtest", "10 Min einlaufen. Test: 30 Min durchgehend zügig, so hart wie du es gleichmässig halten kannst — gewertet werden NUR die letzten 20 Min. 5 Min auslaufen.", "running", 45,
    "auf 10 | 30 «Feldtest» | aus 5", { arbeitMin: 30 }],
]);

gruppe("Zuerst frisch springen, dann schwer und sauber heben, mit vollen Pausen.", [
  ["Kraft + Sprünge", "8 Min aufwärmen (Seilspringen, Hüfte mobil machen). Plyometrie frisch am Beginn: Stufe 2, 45 Bodenkontakte — 3×8 einbeinige Sprünge je Bein, 3×6 Sprünge mit Richtungswechsel, je 90 s Pause. Danach Kniebeuge 4×4 bei 80–85 % 1RM, 3 Min Pause. Ca. 45 Min gesamt.", "strength", 45,
    "auf 8 «Seilspringen, Hüfte mobil machen» | 3x(1.07 8Wdh «Einbeinige Sprünge 8 Wdh. je Bein», R 1.5 «Pause») | 3x(24s 6Wdh «Sprünge 6 Wdh.» {mit Richtungswechsel}, R 1.5 «Pause») | 4x(20s 4Wdh «Kniebeuge 4 Wdh.» {80–85 % 1RM}, R 3 «Pause»)"],
  ["Kraft + Sprünge", "Plyometrie Stufe 3, 40 Bodenkontakte — einbeinige Sprünge und Richtungswechsel, weicher Untergrund, volle Pausen. Dann Kniebeuge 4×4 bei 80–85 % 1RM. Kurz dehnen.", "strength", 35,
    "8 40Wdh «Plyometrie Stufe 3, 40 Bodenkontakte» {einbeinige Sprünge und Richtungswechsel, weicher Untergrund} | R 1.5 «Pause» | 4x(20s 4Wdh «Kniebeuge 4 Wdh.» {80–85 % 1RM}, R 3 «Pause») | aus 5 «Dehnen»"],
]);

gruppe("Langsam und mit Druck treten, der Oberkörper bleibt ruhig.", [
  ["Rad locker mit Kraftausdauer", "15 Min einrollen, 3×6 Min mit niedriger Trittfrequenz bei 180–195 W, dazwischen je 4 Min locker, 10 Min ausrollen.", "cycling", 55,
    "auf 15 | 3x(6 [180-195 W] «Schwerer Gang», P 4 «Locker») | aus 10"],
]);

gruppe("Spürbar fordernd, aber du kannst noch in ganzen Sätzen sprechen.", [
  ["Moderater Tempolauf", "10 Min einlaufen, dann 3×5 Min moderat (RPE 6), dazwischen je 3 Min traben, 10 Min auslaufen. Tempo 5:25–5:40 min/km (nahe deinem Longrun-5:20).", "running", 41,
    "auf 10 | 3x(5 [5:25-5:40] «Moderat, RPE 6», P 3 «Traben») | aus 10", { arbeitMin: 15 }],
]);

gruppe("Zügig und gleichmässig, nie am Anschlag.", [
  ["Lauf", "10 Min einlaufen, 15 Min flott, 10 Min auslaufen.", "running", 35, "auf 10 | 15 «Flott» | aus 10"],
]);

gruppe("Bleib locker und gleichmässig bis zum Schluss.", [
  ["Lauf locker", "45 Min locker bei 6:00–6:30/km. Bleib locker und gleichmässig bis zum Schluss.", "running", 45, "45 [6:00-6:30] «Locker»"],
]);

gruppe("Locker laufen, so dass du dich unterhalten kannst.", [
  ["Lauf locker", "Locker laufen, so dass du dich unterhalten kannst. Puls bis 140.", "running", 45, "45 [123-140 bpm] «Locker»"],
]);

gruppe("Kraft halten, nicht steigern: sauber arbeiten und mit Reserve aufhören.", [
  ["Kraft (Erhalt)", "Kniebeuge 2×5, Kreuzheben 2×5, Rumpf: Plank 2×40 s.", "strength", 25,
    "2x(20s 5Wdh «Kniebeuge 5 Wdh.», R 3 «Pause») | 2x(20s 5Wdh «Kreuzheben 5 Wdh.», R 3 «Pause») | 2x(40s «Plank 40 s», R 1.5 «Pause»)"],
]);

// ── NIE RATEN ───────────────────────────────────────────────────────────────
// Was der Code nicht ganz erklaeren kann, baut er nicht: dann uebernimmt der bisherige Weg (lib/watchStepGen.ts).
for (const [title, detail, sport, dauer, grund, mehr] of [
  ["Tempo über 5 km", "Einlaufen 10 Min – 5 km bei 4:50–5:00/km – Auslaufen 10 Min.", "running", 45, "Strecke und Zeit gemischt", { arbeitMin: 25 }],
  ["Schwelle", "Schwellenreiz in Intervallen, ca. 50 Min, 24 Min Arbeitszeit.", "running", 50, "0 statt 24 Min Arbeitszeit", { arbeitMin: 24 }],
  ["Mobil und locker", "10 Min Mobilität, dann 35 Min locker laufen.", "running", 45, "Summe 35 statt 45 Min"],
  ["Gehtest", "Aufwärmen 5 Min locker gehen, dann 1 km zügig, Zeit notieren, danach 3 Min gehen zur Pause, 2 Min leichtes Traben, 4 Min Ausklingen.", "walking", 45, "In Kilometern: passt nicht zu 45 Min"],
  ["Kraft", "Kniebeuge zur Bank 10–12, Liegestütze erhöht (Hände auf der Tischkante) 6–8, Plank 2x15 s — 3 Runden.", "strength", 25, "Zahl ohne Erklärung"],
  ["Kraft Zirkel", "3 Runden: Kniebeuge 12, Liegestütze erhöht (Hände auf der Tischkante) 8, Rudern 12, Nordic Hamstring Curls 4 langsame Wiederholungen. Pausen 30–45 s.", "strength", 25, "Zahl ohne Erklärung"],
  ["Kraft: Zirkel", "Kniebeuge 10, Liegestütze 10, Plank 30 s — 3 Runden, 60 s Pause.", "strength", 20, "Zahl ohne Erklärung"],
  ["Kraft: Zirkel", "Zirkel: Kniebeuge 12, Liegestütze 10.", "strength", 20, "Zirkel ohne Rundenzahl"],
  ["Kraft: Zirkel", "3 Runden. Kniebeuge 3×8.", "strength", 20, "Zirkel ohne Übungen"],
  ["Kraft + Sprünge", "Kraft leicht, ca. 35 Min, Plyometrie moderat.", "strength", 35, "Plyometrie ohne Menge"],
  ["Kraft leicht: Rumpf und Stabilität", "25 Min Rumpf und Stabilität ohne schwere Beinlast: Unterarmstütz, Seitstütz, Dead Bug (Pallof ersetzt, kein Gerät), Hüftmobilität. Keine Kniebeugen.", "strength", 25, "Übung ohne Satzzahl"],
  ["Mobility + Rumpf", "Mobility für Hüfte und Schultern plus kurzer Rumpfblock, ca. 25 Min.", "strength", 25, "keine Übung mit Sätzen"],
  ["Kraft", "Kniebeuge 3×8, Übung 7.", "strength", 25, "Zahl ohne Erklärung"],
  ["Kraft", "3×12.", "strength", 25, "Sätze ohne Übung"],
  ["Kraft", "Kniebeuge 3×8, 12 Min.", "strength", 25, "Zahl ohne Erklärung"],
  ["Kraft", "3–4 Übungen à 3 Sätze.", "strength", 25, "Übungen ohne Namen"],
  ["Kraft", "Kniebeuge, Rudern und Plank.", "strength", 25, "Übung ohne Satzzahl"],
  ["Kraft", "Plyometrie Stufe 2, danach Kniebeuge 3×8.", "strength", 25, "Plyometrie ohne Menge"],
  ["Dehnen", "15 Min dehnen, Bild 7 im Heft.", "other", 15, "Zahl ohne Erklärung"],
  ["Dehnen", "Hüftbeuger 2×30 s, Waden 2×30 s.", "other", 15, "Dehnen mit einzelnen Übungen"],
  ["Dehnen", "Ganzen Körper ruhig dehnen.", "other", null, "keine Dauer"],
  ["Yoga", "10 Min Yin, 10 Min Hüftöffner.", "yoga", 20, "Dehnen in mehreren Teilen"],
  ["Dehnen", "10 Min dehnen.", "other", 30, "Dehnen in mehreren Teilen"],
  ["Motocross: Training", "Freies Fahren.", "other", null, "keine geplante Dauer"],
  ["Rad und Stretching", "30 Min locker rollen, danach 10 Min Stretching.", "cycling", 40, "Summe 30 statt 40 Min"],
  ["VO2max mit Surges", "10 Min einrollen, 4×2 Min bei 240–250 W mit 3×45 s Surges auf 280–300 W, dazwischen 2 Min locker. 10 Min ausrollen.", "cycling", 34, "Surges länger als der Block", { arbeitMin: 8 }],
  ["Lauf locker", "Locker laufen, so dass du reden kannst.", "running", null, "keine Dauer"],
]) {
  test(`Nie raten, ${dauer ?? "ohne Dauer"}: ${detail.slice(0, 90)}`, () => {
    const r = baue([title, detail, sport, dauer], mehr);
    assert.equal(r.ok, false, r.ok ? kurzform(r.steps) : "");
    assert.ok(r.grund.startsWith(grund), r.grund);
  });
}

// ── NEBENSAETZE MIT ZAHLEN ──────────────────────────────────────────────────
// An eine lockere Einheit gehaengt, aendern sie an der Schrittfolge nichts: keine Zahl wird zum Schritt, keine
// zum Zielwert, und keine macht den Text unlesbar.
const NEBEN_LAUF = [
  "Nach den 90 Min vom Samstag reicht das.",
  "Dafür fallen die 8 km am Donnerstag weg.",
  "Die 70 Min am 12.12. stecken noch in den Beinen.",
  "Damit bleiben wir bei 180 Min pro Woche.",
  "Das passt in dein 6-h-Budget.",
  "Heute 45 statt 60 Min.",
  "Der Umfang sinkt um -20 bis -30 %.",
  "Der Umfang sinkt um 20–30 %.",
  "Letzte Woche waren es 10 Min weniger.",
  "Dein längster Lauf ist 14 km.",
  "Dein Median liegt bei 40 Min.",
  "Das entspricht etwa 7 km.",
  "Das sind 7 km.",
  "Höchstens 8 km.",
  "Zuletzt warst du bei 5:58.",
  "Vom 05.11. bis heute lag dein Tempo gleich.",
  "Dein Tempo-Lauf vom 05.11. war schneller.",
  "Am Berg sind +5 bpm in Ordnung.",
  "Mit 5 bpm Toleranz.",
  "Dein Ruhepuls lag heute bei 49.",
  "Notbremse 150.",
  "Deine Load Ratio 1.2 ist gut.",
  "Der Kreislauf braucht rund 10 Min, bis er läuft.",
  "Die Beine dürfen sich nach 3/10 anfühlen.",
  "Das sind rund 75 % der Schwelle.",
  "Deine LTHR von 170 bleibt.",
  "Alles in Zone 2.",
  "Bleib in Z1–Z2.",
  "Der Reiz ist LT1, nicht mehr.",
  "Laktat <2.",
  "Am Berg max. 150.",
  "Langsamer als dein 10-km-Tempo.",
  "Langsamer als dein 5k-Tempo.",
  "Das Renntempo über 10 km kommt später.",
  "Rund 80 Höhenmeter.",
  "Mit 120 Hm im Wald.",
  "Bergab höchstens 200 m am Stück.",
  "Bei 2 °C Handschuhe anziehen.",
  "Das sind etwa 450 kcal.",
  "Nimm 500 ml mit.",
  "3 Gels mitnehmen, das zweite nach 40 Min.",
  "2×250 ml trinken.",
  "Iss innerhalb von 30 Min danach etwas.",
  "2 h vorher etwas Kleines.",
  "Lauf vor 18 Uhr.",
  "Start um 17:30.",
  "Gegen 17:30 Uhr wird es dunkel.",
  "Noch 3 Wochen bis zum Rennen.",
  "Du bist im 3-Wochen-Block.",
  "2 Tage nach dem Rennen.",
  "Woche 3/4.",
  "Danach mindestens 48 h bis zur nächsten harten Einheit.",
  "Bei Kilometer 5 wartet der Anstieg.",
  "Ab Minute 30 wird es zäh.",
  "Nach 20 Min spürst du die Beine.",
  "Alle 20 Min die Haltung prüfen.",
  "Evtl. 10 Min länger.",
  "Lieber 35 Min als gar nicht.",
  "Wenn die Beine schwer sind: 20 Min gehen.",
  "Falls es regnet, 40 Min Rolle.",
  "Plan B: 30 Min Rolle.",
  "Alternativ: 40 Min Rad.",
  "Bei Absage 30 Min Rolle.",
  "Fällt der Lauf aus, 30 Min Rolle.",
  "Such dir eine Runde (z. B. 2 Runden im Park).",
];
const NEBEN_RAD = [
  "Deine FTP 240 bleibt.",
  "Am Berg +10 W.",
  "Nicht schneller als 28 km/h.",
  "Das sind 35 TSS.",
  "Das sind 2.1 W/kg.",
  "Frequenz um 90.",
];
for (const [sport, basis, soll, saetze] of [
  ["running", "45 Min locker, Puls 125–140 bpm.", "45 [125-140 bpm] «Locker»", NEBEN_LAUF],
  ["cycling", "45 Min locker bei 130–150 W.", "45 [130-150 W] «Locker»", NEBEN_RAD],
]) {
  test(`${saetze.length} Nebensätze mit Zahlen ändern nichts an «${basis}»`, () => {
    const anders = saetze.flatMap((satz) => {
      const r = baue(["Locker", `${basis} ${satz}`, sport, 45]);
      const ist = r.ok ? kurzform(r.steps) : `NEIN: ${r.grund}`;
      return ist === soll ? [] : [`${satz} => ${ist}`];
    });
    assert.deepEqual(anders, []);
  });
}

test("der klein geschriebene Text ist gleich lang wie das Original: jede Stelle ist dieselbe Stelle", () => {
  // «İ» wird klein geschrieben zu zwei Zeichen; «ß» bleibt eines.
  for (const text of ["İß Äpfel", "10 Min „Übung“ – 5′ Pause", "1. Hälfte ruhig"]) assert.equal(gleichLang(text).length, text.length);
  assert.equal(gleichLang("Größe ÄÖÜ"), "grose aou");
});
