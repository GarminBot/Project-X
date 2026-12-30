// Die Schrittfolge fuer die Uhr aus dem Text der Planzeile (lib/uhr/bauplan.ts, R-135, 25.12.2026): Ausdauer.
//
// Links steht, was der Coach geschrieben hat, rechts, was auf der Uhr steht (Schreibweise: uhrBauplanHilfe.mjs).
// ALLE EINHEITEN SIND ERFUNDEN. Jede Zeile haelt eine Lesart fest, die der Code einmal falsch hatte oder die ein
// Modell falsch gebaut hat; geprueft ist sie von Hand gegen ihren Text, nicht abgeschrieben aus der Ausgabe.
//
// Rein, ohne Datenbank und ohne Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bauePlan } from "../lib/uhr/bauplan.ts";
import { kurzform } from "./uhrBauplanHilfe.mjs";

const SCHWELLEN = { ftpWatts: 240, lthrRide: 160, lthrRun: 170, strydCpWatts: 300, thresholdPaceMinPerKm: 4.75 };
const baue = ([title, detail, sport, durationMin, mehr = {}]) => bauePlan({ title, detail, sport, durationMin, schwellen: SCHWELLEN, ...mehr });

/** Eine Tabelle: [Titel, Text, Sportart, Minuten, Kurzform, weitere Eingaben?] */
function tabelle(name, zeilen) {
  for (const [title, detail, sport, dauer, soll, mehr] of zeilen) {
    test(`${name}: ${detail.slice(0, 90)}`, () => {
      const r = baue([title, detail, sport, dauer, mehr]);
      assert.equal(r.ok ? kurzform(r.steps) : `NEIN: ${r.grund}`, soll);
    });
  }
}

// ── 1. LOCKER LAUFEN ────────────────────────────────────────────────────────

tabelle("Lauf", [
  ["Lockerer Dauerlauf", "50 Min locker in Z1/Z2, Puls 122–141 bpm, Kadenz 170–180 Schritte/min.", "running", 50, "50 [122-141 bpm] «Locker, 170-180 Schritte/min»"],
  ["Grundlagenlauf", "10 Min einlaufen, dann 30 Min gleichmässig bei 6:10–6:40/km, 5 Min auslaufen.", "running", 45, "auf 10 | 30 [6:10-6:40] «Gleichmässig» | aus 5"],
  // Bloecke IN einer lockeren Einheit: was uebrig bleibt, liegt davor und danach.
  ["Grundlagenlauf mit Kadenz-Blöcken", "10 Min einlaufen, dann 5×4 Min mit kurzen, schnellen Schritten, dazwischen 2 Min frei traben. Rest gleichmässig locker bis zum Ende, 5 Min auslaufen.", "running", 60, "auf 10 | 5x(4 «Kurze, schnelle Schritte», P 2 «Traben») | 15 «Gleichmässig, Locker» | aus 5"],
  ["Lockerer Lauf", "45 Min locker bei 6:10–6:40/km, darin 3×5 Min mit 175–180 Schritten/min.", "running", 45, "9 [6:10-6:40] «Locker» | 3x(5 [6:10-6:40] «175-180 Schritte/min», P 4) | 9 [6:10-6:40] «Locker»"],
  // «alle 5 Min 1 Min …» ist ein Hinweis, kein Block, und seine Kadenz gilt nicht fuer den ganzen Lauf.
  ["Lockerer Lauf", "Kadenz-Spiel: alle 5 Min 1 Min mit 180 Schritten/min, sonst frei. Puls unter 142.", "running", 45, "45 [125-142 bpm] «Locker» {alle 5 Min 1 Min mit 180 Schritten/min}"],
  // Steigerungen, Antritte und Huegelsprints am Ende. Das Modell machte daraus 50 m, 60 m oder 0.1 m.
  ["Lockerer Lauf mit Steigerungen", "40 Min locker, Puls unter 138. Zum Schluss 4×20 s Steigerungen, dazwischen 1 Min gehen.", "running", 46, "40 [121-138 bpm] «Locker» | 4x(20s «Steigerung», P 1 «Gehen»)"],
  ["Lockerer Lauf mit Strides", "45 Min locker und 6 Strides à 15 s mit 1 Min Gehpause.", "running", 53, "45 «Locker» | 6x(15s «Steigerung», P 1 «Gehen»)"],
  ["Lockerer Lauf", "25 Min sehr locker, dazu 3×100 m Steigerungen.", "running", 28, "25 «Locker» | 3x(100m «Steigerung», P 1)"],
  // Gleich viele Steigerungen wie Intervalle: zwei Bloecke. Bis zum 26.12.2026 fielen die Steigerungen weg, und der Hauptteil hiess «Steigerung».
  ["Schwelle", "15 Min einlaufen, 3 Steigerungen, dann 3×12 Min an der Schwelle, 2 Min Trabpause. 10 Min auslaufen.", "running", 70, "auf 15 | 3x(20s «Steigerung», P 1) | 3x(12 «An der Schwelle», P 2 «Traben») | aus 10"],
  ["Wiederholungen", "12 Min einlaufen, 4 Steigerungen, 4×200 m zügig mit 200 m Trabpause. 8 Min auslaufen.", "running", 35, "auf 12 | 4x(20s «Steigerung», P 1) | 4x(200m «Zügig», P 200m «Traben») | aus 8"],
  ["Schwelle Rad", "15 Min einrollen, 3 Antritte, dann 3×10 Min bei 230–240 W, 5 Min locker. 10 Min ausrollen.", "cycling", 75, "auf 15 | 3x(20s «Antritt», P 2) | 3x(10 [230-240 W] «An der Schwelle», P 5 «Locker») | aus 10"],
  // Nennt die zweite Angabe nur das Mass der ersten, bleibt es ein Block.
  ["Lockerer Lauf mit Steigerungen", "40 Min locker, danach 5 Steigerungen, 5×20 s, dazwischen 1 Min gehen.", "running", 46, "40 «Locker» | 5x(20s «Steigerung», P 1 «Gehen»)"],
  ["Lockerer Lauf mit Steigerungen", "40 Min locker, danach 5 Steigerungen, 5×100 m, dazwischen 1 Min gehen.", "running", 46, "40 «Locker» | 5x(100m «Steigerung», P 1 «Gehen»)"],
  ["Lauf mit Sprints", "30 Min locker, danach 6 Hügelsprints: 6×200 m bergauf, dazwischen 3 Min gehen.", "running", 55, "30 «Locker» | 6x(200m «Hügelsprint», P 3 «Gehen»)"],
  ["Lockerer Lauf mit Hügelsprints", "Einlaufen, 25 Min locker bei 6:05–6:35/km. Am Ende 6–8 × 8–10 s steil bergauf als Hügelsprints, je 2 Min Gehpause. Locker auslaufen.", "running", 50, "auf 7 | 25 [6:05-6:35] «Locker» | 6x(8s «Hügelsprint», P 2 «Gehen») | aus 5"],
  // Zwei Haelften, ein schnelleres Ende, ein ruhiger Anfang.
  ["Negative Split", "Negative Split: erste Hälfte bei 6:35–6:50/km, zweite Hälfte bei 6:05–6:20/km.", "running", 60, "30 [6:35-6:50] «Locker, ruhig» | 30 [6:05-6:20] «Locker, etwas zügiger»"],
  ["Langer Lauf", "95 Min locker, Puls 120–140, die letzten 15 Min etwas zügiger im selben Bereich.", "running", 95, "80 [120-140 bpm] «Locker, ruhig» | 15 [120-140 bpm] «Locker, etwas zügiger»"],
  ["Langer Lauf", "1:45 h locker bei 6:10–6:40/km, letzte 15 Min etwas flotter.", "running", 105, "90 [6:10-6:40] «Locker, ruhig» | 15 [6:10-6:40] «Locker, etwas zügiger»"],
  ["Kurzer Lauf", "20 Min locker laufen, die ersten 5 Min bewusst ruhig.", "running", 20, "5 «Locker, ruhig» | 15 «Locker»"],
  ["Fahrtspiel", "Fahrtspiel nach Lust und Laune, Puls höchstens 145.", "running", 40, "40 [128-145 bpm] «Locker, Fahrtspiel»"],
  // Kilometer statt Minuten; Essen, Hoehenmeter und Nebensaetze sind keine Schritte.
  ["Lockerer Lauf", "Locker 8 km bei 5:50–6:10/km.", "running", 48, "8000m [5:50-6:10] «Locker»"],
  ["Langer Traillauf", "2 h 15 locker auf dem Trail, bergauf gehen erlaubt, Puls unter 150. Alle 30 Min etwas essen.", "running", 135, "135 [132-150 bpm] «Locker»"],
  // Laufen und Gehen im Wechsel (Einsteiger, Wiedereinstieg).
  ["Lauf-Geh-Wechsel", "5 Min gehen, dann 8× 2 Min laufen / 1 Min gehen, 5 Min gehen.", "running", 34, "5 «Gehen» | 8x(2 «Laufen», P 1 «Gehen») | 5 «Gehen»"],
  ["Lauf-Geh-Wechsel", "5 Min zügig gehen, 6×(3 Min laufen + 2 Min gehen), 5 Min gehen zum Abschluss.", "running", 40, "5 «Gehen» | 6x(3 «Laufen», P 2 «Gehen») | aus 5"],
]);

// ── 2. LOCKER RAD FAHREN ────────────────────────────────────────────────────

tabelle("Rad", [
  ["Lockere Ausfahrt mit Kadenz-Blöcken", "Kadenz-Blöcke: 4×5 Min mit 95–105 U/min, dazwischen frei weiterrollen. Puls 118–139 bpm.", "cycling", 70, "17 [118-139 bpm] «Locker» | 4x(5 [118-139 bpm] «95-105 U/min», P 4 «Locker rollen») | 17 [118-139 bpm] «Locker»"],
  ["Lockere Ausfahrt mit Antritten", "Locker in Z2 bei 130–160 W. Am Ende 5–6 Antritte à 15–20 s, dazwischen ganz erholen.", "cycling", 60, "49 [130-160 W] «Locker» | 5x(15s «Antritt», P 2)"],
  ["Lockere Ausfahrt mit Sprints", "Locker rollen. Nach 20 Min 6×10 s Sprint im Sitzen, dazwischen 3 Min locker. Danach locker bis zum Schluss.", "cycling", 75, "20 «Locker» | 6x(10s «Sprint», P 3 «Locker») | 36 «Locker»"],
  ["Rolle locker", "60 Min auf der Rolle bei 120–150 W, alle 15 Min 1 Min im Stehen.", "cycling", 60, "60 [120-150 W] «Locker, alle 15 Min 1 Min im Stehen»"],
  // Ein Hinweis mit eigener Kadenz darf nie in die Beschriftung: die Uhr machte daraus ein Ziel fuer die ganze Fahrt.
  ["Rolle locker", "80 Min locker bei 125–150 W, alle 10 Min 1 Min mit 95–105 U/min.", "cycling", 80, "80 [125-150 W] «Locker» {alle 10 Min 1 Min mit 95–105 U/min}"],
  ["Lockere Ausfahrt", "Alle 10 Min 2 Min bei 160–170 W. Sonst 80 Min locker.", "cycling", 80, "80 «Locker, alle 10 Min 2 Min bei 160–170 W»"],
  ["Langer Ride", "2,5 h locker bei 140–170 W. Ab Minute 45 alle 20 Min 20–30 g Kohlenhydrate und regelmässig trinken.", "cycling", 150, "150 [140-170 W] «Locker»"],
]);

// ── 3. GEHEN, SCHWIMMEN, RUDERN ─────────────────────────────────────────────

tabelle("Gehen", [
  ["Zügig gehen", "35 Min zügig gehen, 5–6 km/h, flach.", "walking", 35, "35 «Zügig gehen, 5–6 km/h»"],
  ["Spaziergang", "40 Min locker, kurze, leichte Schritte, 5–5,5 km/h.", "walking", 40, "40 «Locker, kurze, leichte Schritte, 5–5,5 km/h»"],
]);

tabelle("Schwimmen", [
  ["Schwimmen Technik", "200 m einschwimmen, dann 6×50 m Technik mit 30 s Pause an der Wand, danach 4×100 m locker. 100 m ausschwimmen.", "swimming", 35, "auf 200m | 6x(50m «Technik», R 30s «Pause an der Wand») | 4x(100m «Locker», R 2.5) | aus 100m"],
  ["Schwimmen Ausdauer", "300 m einschwimmen, 10×100 m Kraul mit 20 s Pause, 200 m ausschwimmen.", "swimming", 40, "auf 300m | 10x(100m «Kraul», R 20s) | aus 200m"],
]);

tabelle("Rudern", [
  ["Rudern", "10 Min locker rudern, 5×4 Min zügig mit 2 Min leicht dazwischen, 10 Min locker.", "rowing", 50, "10 «Locker» | 5x(4 «Zügig», P 2 «Locker») | 10 «Locker»", { arbeitMin: 20 }],
]);

// ── 4. HARTE EINHEITEN ──────────────────────────────────────────────────────

tabelle("Hart", [
  ["Schwellenlauf", "15 Min einlaufen, 3×20 s Steigerungen. Dann 4×8 Min an der Schwelle bei 4:40–4:50/km, dazwischen 2 Min Trabpause. 10 Min auslaufen.", "running", 70, "auf 15 | 3x(20s «Steigerung», P 1) | 4x(8 [4:40-4:50] «An der Schwelle», P 2 «Traben») | aus 10", { arbeitMin: 32 }],
  // Serien: je Serie ein Block, dazwischen die Serienpause. Nie alles in einem Schritt.
  ["Kurzintervalle", "15 Min einrollen. 3 Serien à 10×(30 s hart bei 270–300 W / 15 s locker), 3 Min Serienpause. 15 Min ausrollen.", "cycling", 60, "auf 15 | 10x(30s [270-300 W] «Hart», P 15s «Locker») | P 3 «Serienpause» | 10x(30s [270-300 W] «Hart», P 15s «Locker») | P 3 «Serienpause» | 10x(30s [270-300 W] «Hart», P 15s «Locker») | aus 15", { arbeitMin: 15 }],
  ["Bahn 400er", "15 Min einlaufen, 3 Serien à 4×400 m in 1:32–1:36, dazwischen 1 Min Trabpause, 3 Min Serienpause. 10 Min auslaufen.", "running", 65, "auf 15 | 4x(400m [3:50-4:00], P 1 «Traben») | P 3 «Serienpause» | 4x(400m [3:50-4:00], P 1 «Traben») | P 3 «Serienpause» | 4x(400m [3:50-4:00], P 1 «Traben») | aus 10", { arbeitMin: 19 }],
  // «in 1:30–1:34», «bei 3:20–3:28 pro 800 m»: das ist die Zeit je Wiederholung, nicht das Tempo.
  ["Bahn 400er", "15 Min einlaufen, 10×400 m in 1:30–1:34, 1:30 Min Trabpause, 10 Min auslaufen.", "running", 60, "auf 15 | 10x(400m [3:45-3:55], P 1.5 «Traben») | aus 10", { arbeitMin: 16 }],
  ["Bahn 800er", "Einlaufen 15 Min. 6×800 m bei 3:20–3:28 pro 800 m, dazwischen 2 Min Trabpause. Auslaufen 10 Min.", "running", 60, "auf 15 | 6x(800m [4:10-4:20], P 2 «Traben») | aus 10", { arbeitMin: 20 }],
  ["Bahn 1000er", "2 km einlaufen, 6×1000 m bei 4:10–4:20/km, 400 m Trabpause, 2 km auslaufen.", "running", 70, "auf 2000m | 6x(1000m [4:10-4:20], P 400m «Traben») | aus 2000m", { arbeitMin: 25 }],
  // Mehrere Teile je Wiederholung.
  ["Over-Unders", "15 Min einrollen. 3×(4 Min bei 210–220 W + 2 Min bei 245–255 W), dazwischen 4 Min locker rollen. 10 Min ausrollen.", "cycling", 60, "auf 15 | 3x(4 [210-220 W] «Over-Under», 2 [245-255 W], P 4 «Locker rollen») | aus 10", { arbeitMin: 18 }],
  ["Wechseltempo", "15 Min einlaufen, dann 6×(3 Min bei 4:45/km + 2 Min bei 5:30/km). 10 Min auslaufen.", "running", 55, "auf 15 | 6x(3 [4:40-4:50], 2 [5:25-5:35]) | aus 10", { arbeitMin: 18 }],
  ["Fahrtspiel 1/1", "10 Min einlaufen, 12× 1 Min schnell / 1 Min locker, 10 Min auslaufen.", "running", 44, "auf 10 | 12x(1 «Schnell», P 1 «Locker») | aus 10", { arbeitMin: 12 }],
  // Surges IM Block, nicht zusaetzlich dazu.
  ["VO2max: Surges", "10 Min einlaufen. 4×5 Min bei RPE 7, darin je 3×30 s Surges bei RPE 9. Dazwischen 3 Min Trabpause. 8 Min auslaufen.", "running", 50, "auf 10 | 4x(1.17 «VO2max, RPE 7», 30s «Surge», 1.17 «VO2max, RPE 7», 30s «Surge», 1.17 «VO2max, RPE 7», 30s «Surge», P 3 «Traben») | aus 8", { arbeitMin: 20 }],
  ["Rad: Tabata", "15 Min einrollen. 2 Serien à 8×20 s maximal / 10 s locker, 5 Min Serienpause. 15 Min ausrollen.", "cycling", 45, "auf 15 | 8x(20s «Maximal», P 10s «Locker») | P 5 «Serienpause» | 8x(20s «Maximal», P 10s «Locker») | aus 15", { arbeitMin: 5 }],
  ["Sweet Spot", "15 Min einrollen, 2×20 Min im Sweet Spot bei 210–222 W, 5 Min locker dazwischen, 10 Min ausrollen.", "cycling", 70, "auf 15 | 2x(20 [210-222 W] «Sweet Spot», P 5 «Locker») | aus 10", { arbeitMin: 40 }],
  // Bergauf: Anstrengung statt Tempo.
  ["VO2max bergauf", "15 Min einlaufen, 10×1 Min bergauf bei RPE 8–9, hinunter traben. 10 Min auslaufen.", "running", 50, "auf 15 | 10x(1 «Bergauf, RPE 8–9», P 1.5) | aus 10", { arbeitMin: 10 }],
  ["Kraftausdauer am Berg", "20 Min einrollen, 4×6 Min im Anstieg mit 55–65 U/min bei 200–215 W, bergab locker zurück rollen. 15 Min ausrollen.", "cycling", 85, "auf 20 | 4x(6 [200-215 W] «Bergauf, 55-65 U/min», P 5) | aus 15", { arbeitMin: 24 }],
  // Eine Spanne bei der Zahl: die geplanten Minuten im Zielbereich entscheiden.
  ["Subschwelle", "15 Min einlaufen. 3–4×10 Min knapp unter der Schwelle, 2–3 Min Trabpause. 10 Min auslaufen.", "running", 75, "auf 15 | 4x(10 «Knapp unter der Schwelle», P 2 «Traben») | aus 10", { arbeitMin: 40 }],
  // Ein Stueck am Ende, ein Stueck in der Mitte, zwei Tempi.
  ["Longrun mit Endbeschleunigung", "100 Min: 80 Min locker bei 6:00–6:30/km, die letzten 20 Min im Halbmarathontempo bei 5:00–5:05/km.", "running", 100, "80 [6:00-6:30] «Locker» | 20 [5:00-5:05] «Halbmarathontempo»", { arbeitMin: 20 }],
  ["Dauerlauf mit zügigem Ende", "50 Min: die ersten 30 Min locker bei 6:00–6:20/km, die letzten 20 Min zügig bei 5:10–5:20/km.", "running", 50, "30 [6:00-6:20] «Locker, ruhig» | 20 [5:10-5:20] «Zügig»", { arbeitMin: 20 }],
  ["Tempolauf", "15 Min einlaufen, 25 Min Tempolauf bei 4:50–5:00/km, 10 Min auslaufen.", "running", 50, "auf 15 | 25 [4:50-5:00] «Tempo» | aus 10", { arbeitMin: 25 }],
  ["Steigerungslauf", "15 Min locker, 10 Min zügig bei 5:00–5:10/km, 5 Min hart bei 4:30–4:40/km, 10 Min auslaufen.", "running", 40, "15 «Locker» | 10 [5:00-5:10] «Zügig» | 5 [4:30-4:40] «Hart» | aus 10", { arbeitMin: 15 }],
  ["Longrun mit Marathontempo", "20 Min locker, dann 3×15 Min im Marathontempo bei 5:00–5:10/km, dazwischen 5 Min locker. 15 Min locker zum Schluss.", "running", 95, "20 «Locker» | 3x(15 [5:00-5:10] «Marathontempo», P 5 «Locker») | 15 «Locker»", { arbeitMin: 45 }],
  ["Langer Ride mit Tempo", "2 h locker bei 130–160 W, dann 3×10 Min bei 185–200 W mit 5 Min locker dazwischen. 15 Min ausrollen.", "cycling", 180, "120 [130-160 W] «Locker» | 3x(10 [185-200 W], P 5 «Locker») | aus 15", { arbeitMin: 30 }],
  // Tests und Zeitfahren: das Wort des Texts bleibt, ein Ziel kommt nicht dazu.
  ["Feldtest Lauf (30 Min)", "15 Min einlaufen, drei Steigerungen. Dann 30 Min gleichmässig so schnell, wie du es bis zum Schluss halten kannst. 10 Min auslaufen. Danach die Werte der letzten 20 Min notieren.", "running", 55, "auf 15 | 3x(20s «Steigerung», P 1) | 30 «Feldtest» | aus 10", { arbeitMin: 30 }],
  ["30-Min-Feldtest", "10 Min einlaufen. 3× 20–30 s Steigerungen, je 1 Min Trab dazwischen. Test: 30 Min durchgehend zügig — gewertet werden nur die letzten 20 Min (Schnitt und Puls). 5 Min auslaufen.", "running", 50, "auf 10 | 3x(20s «Steigerung», P 1 «Traben») | 30 «Feldtest» | aus 5"],
  ["20-Minuten-Test", "15 Min einlaufen, 3 Steigerungen à 20 s. Dann 20 Min Test: gleichmässig, so schnell du das Tempo halten kannst. 10 Min auslaufen.", "running", 50, "auf 15 | 3x(20s «Steigerung», P 1) | 20 «Test» | aus 10", { arbeitMin: 20 }],
  ["5-km-Test", "15 Min einlaufen, 4 Steigerungen, dann 5 km Test auf flacher Strecke, 10 Min auslaufen.", "running", 52, "auf 15 | 4x(20s «Steigerung», P 1) | 5000m «Test» | aus 10", { arbeitMin: 24 }],
  ["FTP-Test 20 Min", "20 Min einrollen, dann 20 Min so viel Leistung, wie du gleichmässig halten kannst. 15 Min ausrollen.", "cycling", 55, "auf 20 | 20 «Test» | aus 15", { arbeitMin: 20 }],
  ["Zeitfahren", "15 Min einlaufen mit 4 Steigerungen, dann 10 km als Zeitfahren bei 4:35–4:45/km, 10 Min auslaufen.", "running", 72, "auf 15 | 4x(20s «Steigerung», P 1) | 10000m [4:35-4:45] «Zeitfahren» | aus 10", { arbeitMin: 47 }],
]);

// ── 5. NIE RATEN ────────────────────────────────────────────────────────────
// Reicht der Text nicht, kommt der Grund zurueck, und das Modell baut die Schritte (lib/watchStepGen.ts).

const NICHT = [
  ["Pyramide", "15 Min einlaufen, dann 2-4-6-4-2 Min an der Schwelle, je 2 Min Trabpause. 10 Min auslaufen.", "running", 55, /^Zahl ohne Erklärung: .*2-4-6-4-2/],
  ["Pyramide 1-2-3-2-1", "15 Min einlaufen. 1 Min, 2 Min, 3 Min, 2 Min, 1 Min zügig, dazwischen je 2 Min traben. 10 Min auslaufen.", "running", 45, /^Summe 35 statt 45 Min$/, { arbeitMin: 9 }],
  ["Rampentest", "10 Min einrollen, dann alle 1 Min 20 W mehr bis zum Abbruch. Ausrollen.", "cycling", 40, /^Test bis zum Abbruch$/],
  ["Lauf + Kraft", "30 Min locker laufen, danach Kniebeuge 3×8 und Plank 3×40 s.", "running", 55, /^gekoppelte Einheit$/],
  ["Lockerer Lauf", "30 Min locker laufen.", "running", 60, /^Summe 30 statt 60 Min$/],
  ["Schwimmen", "200 m einschwimmen, 4×50 m Kraul mit 20 s Pause, 100 m ausschwimmen.", "swimming", 45, /^Summe \d+ statt 45 Min$/],
];
for (const [title, detail, sport, dauer, grund, mehr] of NICHT) {
  test(`Nie raten: ${detail.slice(0, 90)}`, () => {
    const r = baue([title, detail, sport, dauer, mehr]);
    assert.equal(r.ok, false, r.ok ? kurzform(r.steps) : "");
    assert.match(r.grund, grund);
  });
}

// ── 5b. WAS BIS ZUM 29.12.2026 FALSCH ODER GAR NICHT GELESEN WURDE (R-135) ──
// Jede Zeile ist eine Schreibweise des Coachs, an der eine Einheit auf der Uhr falsch war oder nur als ein Block dort lag.

const VO2 = "12 Min einrollen, 2 Serien à 10×40/20 s, zwischen den Serien 4 Min locker, 10 Min ausrollen.";
const VO2_FOLGE = "auf 12 | 10x(40s «VO2max», P 20s) | P 4 «Serienpause» | 10x(40s «VO2max», P 20s) | aus 10";

tabelle("Nochmals genannt", [
  // «die 40 s …»: dasselbe Stueck, kein neues. Vorher: «Sekunden ohne Anzahl», und auf der Uhr stand ein Block.
  ["VO2max Rad", "12 Min einrollen, dann 2 Serien à 10×40/20 s: die 40 s deutlich über der Schwelle, die 20 s ganz locker, zwischen den Serien 4 Min locker. 10 Min ausrollen.", "cycling", 46,
    "auf 12 | 10x(40s «Über der Schwelle», P 20s «Locker») | P 4 «Serienpause» | 10x(40s «Über der Schwelle», P 20s «Locker») | aus 10"],
  ["Schwelle", "15 Min einlaufen, dann 4×6 Min so hart, wie du 50 Min durchhalten kannst, dazwischen 2 Min Trab. 10 Min auslaufen.", "running", 57, "auf 15 | 4x(6 «Hart», P 2 «Traben») | aus 10"],
  ["Bergintervalle", "15 Min einlaufen, dann 5×3 Min bergauf. Wähle die Steigung so, dass sich die 3 Minuten durchhalten lassen. Zurück 2 Min locker traben. 10 Min auslaufen.", "running", 50, "auf 15 | 5x(3 «Bergauf», P 2 «Traben») | aus 10"],
  ["Schwelle", "12 Min einlaufen, 3×8 Min an der Schwelle, 2 Min Trabpause. Die letzten 20 Sek jeder Wiederholung ruhig bleiben. 8 Min auslaufen.", "running", 50, "auf 12 | 3x(8 «An der Schwelle», P 2 «Traben») | aus 8"],
  ["Lauf-Feldtest", "12 Min einlaufen, dann 20 Min gleichmässig maximal, gewertet wird der Puls der 20 Minuten, danach 8 Min auslaufen.", "running", 40, "auf 12 | 20 «Maximal» | aus 8"],
  ["Schwelle", "15 Min einlaufen, 4×5 Min (20 Min) an der Schwelle, 2 Min Trab, 10 Min auslaufen.", "running", 53, "auf 15 | 4x(5 «An der Schwelle», P 2 «Traben») | aus 10"],
  ["Schwimmen", "200 m einschwimmen (ca. 5 Min), 6×100 m zügig (ca. 1:50 Min) mit 20 s Pause, 200 m ausschwimmen (ca. 5 Min).", "swimming", 25, "auf 200m | 6x(100m «Zügig», R 20s) | aus 200m"],
]);

tabelle("Pause woanders genannt", [
  ["VO2max Lauf", "15 Min einlaufen, 5×3 Min hart mit 2 Min Trab, nach der letzten Wiederholung 2 Min gehen. 10 Min auslaufen.", "running", 50, "auf 15 | 5x(3 «Hart», P 2 «Traben») | aus 10"],
  ["VO2max Lauf", "15 Min einlaufen. 6×3 Min hart, das Tempo gleichmässig halten. Zwischen den Wiederholungen 2 Min locker traben. 10 Min auslaufen.", "running", 55, "auf 15 | 6x(3 «Hart», P 2 «Traben») | aus 10"],
  ["Tempoabschnitte", "10 Min einlaufen, dann 6 zügige Abschnitte, je 3 Min, dazwischen 2 Min Trab. 8 Min auslaufen.", "running", 48, "auf 10 | 6x(3 «Zügig», P 2 «Traben») | aus 8"],
  // Eine offene Pause nimmt sich keine Zahl aus dem naechsten Satz: aus «6 Min Joggen» wurden 6 Minuten Pause.
  ["Lockerer Lauf", "8 Min einlaufen, 3×4 Min zügig, dazwischen frei gehen. Als Nächstes 6 Min Joggen. 5 Min auslaufen.", "running", 37, "auf 8 | 3x(4 «Zügig», P 2 «Gehen») | 6 «Locker» | aus 5"],
  // Die Pause steht erst nach dem Auslaufen: sie gehoert trotzdem zu den Wiederholungen, auch bei kurzen Bergsprints.
  ["Tempolauf", "10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. Zwischen den Wiederholungen 2 Min Trab.", "running", 48, "auf 10 | 4x(5 «Zügig», P 2 «Traben») | aus 10"],
  ["Tempolauf", "10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. Zwischen den Wiederholungen jeweils 2 Min Trab.", "running", 48, "auf 10 | 4x(5 «Zügig», P 2 «Traben») | aus 10"],
  ["Berglauf", "12 Min einlaufen, 5×2 Min bergauf, 8 Min auslaufen. Zurück 2 Min locker traben.", "running", 40, "auf 12 | 5x(2 «Bergauf», P 2 «Traben») | aus 8"],
  ["Hügelläufe", "10 Min einlaufen, 6×45 s bergauf hart, danach 5 Min auslaufen. Zurück jeweils 2 Min locker traben.", "running", 32, "auf 10 | 6x(45s «Bergauf, Hart», P 2 «Traben») | aus 5"],
  ["Hügelsprints", "10 Min einlaufen, 6 Hügelsprints à 20 s, 10 Min auslaufen. Zurück jeweils 2 Min gehen.", "running", 34, "auf 10 | 6x(20s «Hügelsprint», P 2 «Gehen») | aus 10"],
  ["Tempolauf", "10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. Trabpause 2 Min.", "running", 48, "auf 10 | 4x(5 «Zügig», P 2 «Traben») | aus 10"],
  ["Tempolauf", "10 Min einlaufen, 4×5 Min zügig, 10 Min auslaufen. Dazwischen jeweils 2 Min Trab.", "running", 48, "auf 10 | 4x(5 «Zügig», P 2 «Traben») | aus 10"],
  // Bergab ist nur dann die Pause, wenn es nicht «danach» heisst.
  ["Berglauf", "10 Min einlaufen, 4×2 Min bergauf, danach 5 Min locker bergab und 5 Min auslaufen.", "running", 34, "auf 10 | 4x(2 «Bergauf», P 2) | 5 «Locker» | aus 5"],
]);

tabelle("Die Summe ist kein Teil", [
  ["VO2max Rad", `${VO2} Ca. 46 Min.`, "cycling", 46, VO2_FOLGE],
  // Der gemeldete Fall: im Text und in der Planzeile steht dieselbe falsche Zahl.
  ["VO2max Rad", `${VO2} Ca. 28 Min.`, "cycling", 28, VO2_FOLGE],
  ["VO2max Rad", `${VO2} Ca. 46 Min.`, "cycling", 28, VO2_FOLGE],
  ["Intervalle", "Ca. 44 Min mit Ein- und Ausrollen, 4×4 Min bei 250–265 W, dazwischen 3 Min locker.", "cycling", 44, "auf 10 | 4x(4 [250-265 W], P 3 «Locker») | aus 6"],
]);

tabelle("Kontrollwert und Kadenz", [
  // «Watt … zur Kontrolle» ohne Einheit las niemand: die Uhr steuerte nach Watt, der Text nach Tempo.
  ["Langer Lauf: Negative Split", "20 Min bei 5:50–6:00/km, dann 20 Min bei 5:35–5:45/km. Watt 260–280 zur Kontrolle. 170–180 Schritte/min.", "running", 40, "20 [5:50-6:00] «Locker, 170-180 Schritte/min» | 20 [5:35-5:45] «Locker, 170-180 Schritte/min»"],
  ["Lockerer Lauf", "45 Min locker bei 5:50–6:10/km, Laufleistung unter 270 zur Kontrolle.", "running", 45, "45 [5:50-6:10] «Locker»"],
  ["Grundlagenlauf mit Kadenz-Blöcken", "5 Min einlaufen, dann 3×4 Min mit 175–180 Schritten/min, dazwischen 2 Min frei, Puls 118–136. 5 Min auslaufen.", "running", 28, "auf 5 | 3x(4 [118-136 bpm] «175-180 Schritte/min», P 2 [118-136 bpm] «Locker») | aus 5"],
]);

tabelle("Steigerungen im Einlaufen", [
  ["Schwelle", "12 Min einlaufen, darin 3 Steigerungen à 20 s, dann 2×12 Min an der Schwelle, 3 Min Trab. 8 Min auslaufen.", "running", 47, "auf 8 | 3x(20s «Steigerung», P 1) | 2x(12 «An der Schwelle», P 3 «Traben») | aus 8"],
  // «mit 4 Steigerungen»: danach, wie es dasteht, ausser die geplante Dauer sagt etwas anderes.
  ["Tempolauf", "20 Min einlaufen mit 4 Steigerungen, dann 30 Min zügig, 10 Min auslaufen.", "running", 66, "auf 20 | 4x(20s «Steigerung», P 1) | 30 «Zügig» | aus 10"],
  ["Tempolauf", "20 Min einlaufen mit 4 Steigerungen, dann 30 Min zügig, 10 Min auslaufen.", "running", 60, "auf 15 | 4x(20s «Steigerung», P 1) | 30 «Zügig» | aus 10"],
  ["Hügelsprints", "10 Min einlaufen, 8×30 s bergauf hart, dazwischen 90 s locker zurück. Danach kurz austraben.", "running", 26, "auf 10 | 8x(30s «Bergauf, Hart», P 1.5 «Locker») | aus 3"],
]);

tabelle("Laenge ohne Anzahl", [
  ["Lockerer Lauf", "40 Min locker, mehrmals 3 Min mit schnellen Schritten.", "running", 40, "40 «Locker, mehrmals 3 Min mit schnellen Schritten»"],
  ["Lauf", "30 Min locker, dazwischen drei kurze und knackige Abschnitte von 30 s.", "running", 30, "NEIN: Anzahl nicht zuzuordnen"],
  ["Lauf", "10 Min einlaufen, 5 Intervalle an der Schwelle, 8 Min auslaufen.", "running", 40, "NEIN: 5 intervalle ohne Länge"],
  ["Lauf", "10 Min locker, 10 Min zügig, dazwischen 2 Min Pause.", "running", 30, "NEIN: Pause ohne Block"],
]);

// ── 6. DER SATZ UEBER DEM AUFBAU ────────────────────────────────────────────
// Er wiederholt keine Zahl aus dem Aufbau und passt zur Haerte: ueber einer harten Einheit steht nie «Locker».

const SAETZE = [
  ["Lockerer Dauerlauf", "50 Min locker, Puls 122–141 bpm.", "running", 50, "Locker: du kannst dich die ganze Zeit unterhalten."],
  ["Wechseltempo", "15 Min einlaufen, dann 6×(3 Min bei 4:45/km + 2 Min bei 5:30/km). 10 Min auslaufen.", "running", 55, "Hart, aber gleichmässig: die letzte Wiederholung so sauber wie die erste.", { arbeitMin: 18 }],
  ["Feldtest", "15 Min einlaufen, dann 30 Min Feldtest. 10 Min auslaufen.", "running", 55, "Ruhig angehen und dann so hart, wie du es gleichmässig bis zum Schluss halten kannst.", { arbeitMin: 30 }],
  ["Sweet Spot", "15 Min einrollen, 2×20 Min im Sweet Spot bei 210–222 W, 5 Min locker dazwischen, 10 Min ausrollen.", "cycling", 70, "Zügig und gleichmässig, nie am Anschlag.", { arbeitMin: 40 }],
  ["Langer Ride mit Tempo", "2 h locker bei 130–160 W, dann 3×10 Min bei 185–200 W mit 5 Min locker dazwischen. 15 Min ausrollen.", "cycling", 180, "Fast alles locker, nur der schnellere Teil darf fordern.", { arbeitMin: 30 }],
];
for (const [title, detail, sport, dauer, satz, mehr] of SAETZE) {
  test(`Satz: ${title}`, () => assert.equal(baue([title, detail, sport, dauer, mehr]).kurz, satz));
}
