// Runden im Bewertungs-Prompt (lib/garminActivityDetail.ts renderRunden).
//
// Die Runden werden ausdruecklich fuer den "Soll-Ist-Abgleich einer
// Intervall-Einheit" geholt — erreichten aber bis zum 30.08. keinen einzigen
// Prompt: der Coach bewertete ein Intervalltraining, ohne die Intervalle zu
// sehen. Diese Tests halten fest: (1) die Tempo-Einheit haengt an der
// Sportart (die 55-km/h-Lehre — eine Rad-Runde zeigt km/h, nie min/km);
// (2) eine einzelne Runde traegt nichts; (3) viele Runden werden zusammengefasst
// statt gekappt, und das Ende der Einheit fehlt nie; (4) fehlende Felder werden
// toleriert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderRunden, RUNDEN_AUF_ANFRAGE } from "../lib/garminActivityDetail.ts";

test("Lauf-Intervalle: Distanz, Zeit, Pace in min/km, Puls", () => {
  const detail = {
    runden: [
      { distanzM: 800, sekunden: 168, paceMinProKm: 3.5, puls: 172 },
      { distanzM: 800, sekunden: 170, paceMinProKm: 3.54, puls: 176 },
    ],
  };
  const zeile = renderRunden(detail, "running");
  assert.equal(zeile, "- Runden: 1. 800 m, 2:48, 3:30/km, 172 bpm | 2. 800 m, 2:50, 3:32/km, 176 bpm");
});

test("Rad-Runden zeigen km/h, nie min/km (die 55-km/h-Lehre)", () => {
  const detail = { runden: [{ distanzM: 4812, sekunden: 840, paceMinProKm: 2.91 }, { distanzM: 5000, sekunden: 900, paceMinProKm: 3.0 }] };
  const zeile = renderRunden(detail, "cycling");
  assert.ok(zeile.includes("20.6 km/h"), zeile);
  assert.ok(!zeile.includes("/km,") && !zeile.includes("/km |") && !zeile.endsWith("/km"), `min/km bei einer Radfahrt: ${zeile}`);
  // Kilometerdistanzen als km, nicht als Meterwurst.
  assert.ok(zeile.includes("4.81 km"));
});

test("eine einzelne Runde ist die Gesamtzeit — keine Zeile", () => {
  assert.equal(renderRunden({ runden: [{ distanzM: 10000, sekunden: 3300 }] }, "running"), "");
  assert.equal(renderRunden({ runden: [] }, "running"), "");
  assert.equal(renderRunden(null, "running"), "");
});

test("bis 30 Runden steht jede einzeln da, auch die letzte", () => {
  const runden = Array.from({ length: 30 }, (_, i) => ({ distanzM: 1000, sekunden: 300 + i }));
  const zeile = renderRunden({ runden }, "running");
  assert.ok(zeile.endsWith("| 30. 1.00 km, 5:29"), zeile);
  assert.equal(zeile.split(" | ").length, 30);
});

test("Marathon mit Autolap: kurz, und der Einbruch am Schluss steht da", () => {
  const km = (i) => ({ distanzM: 1000 + (i % 3), sekunden: i < 28 ? 300 : 360, paceMinProKm: i < 28 ? 5 : 6, puls: i < 28 ? 150 : 165 });
  const runden = [...Array.from({ length: 42 }, (_, i) => km(i)), { distanzM: 195, sekunden: 70, paceMinProKm: 5.98, puls: 168 }];
  assert.equal(
    renderRunden({ runden }, "running"),
    "- Runden: 43, gleich lange zusammengefasst: 42x 1.00 km: Ø 5:20/km, 156 bpm (5:00/km bis 6:00/km), " +
      "erstes bis letztes Drittel 5:00/km, 150 bpm → 5:00/km, 150 bpm → 6:00/km, 165 bpm | einzeln: Nr. 43 195 m, 1:10, 5:59/km, 168 bpm",
  );
});

// Der Fall vom 24.12.2026: der Coach sah die ersten acht Belastungen und schrieb "zu schnell angezogen".
const serie = (pace) =>
  Array.from({ length: 26 }, (_, i) =>
    i % 2 ? { distanzM: 40, sekunden: 15, paceMinProKm: 6.25, puls: 180 } : { distanzM: Math.round(500 / pace), sekunden: 30, paceMinProKm: pace, puls: 184 },
  );
const pause = { distanzM: 350, sekunden: 180, paceMinProKm: 8.57, puls: 142 };
const kurzintervalle = [{ distanzM: 1940, sekunden: 720, paceMinProKm: 6.19, puls: 151 }, ...serie(3.7), pause, ...serie(3.75), { sekunden: 1, puls: 178 }, pause, ...serie(4.1)];

test("3x 13x 30/15: alle drei Serien zaehlen, nicht nur die erste", () => {
  const zeile = renderRunden({ runden: kurzintervalle }, "running");
  assert.match(zeile, /^- Runden: 82, gleich lange zusammengefasst: 39x 0:30 \(die schnellen\): Ø 3:51\/km, 184 bpm \(3:42\/km bis 4:06\/km\)/);
  assert.match(zeile, /erstes bis letztes Drittel 3:42\/km, 184 bpm → 3:45\/km, 184 bpm → 4:06\/km, 184 bpm \| 39x 0:15 \(die langsamen dazwischen\): Ø 6:15\/km, 180 bpm,/);
  assert.match(zeile, /einzeln: Nr\. 1 1\.94 km, 12:00, 6:11\/km, 151 bpm; Nr\. 28 350 m, 3:00, 8:34\/km, 142 bpm; Nr\. 56 350 m/);
  assert.ok(!zeile.includes("0:01"), "ein doppelter Druck auf die Rundentaste ist keine Runde");
  assert.ok(zeile.length < 600, `${zeile.length} Zeichen: das liest der Coach bei jeder Nachricht mit`);
});

test("wer ausdruecklich nach den Runden fragt, bekommt jede", () => {
  const zeile = renderRunden({ runden: kurzintervalle }, "running", RUNDEN_AUF_ANFRAGE);
  assert.equal(zeile.split(" | ").length, 82);
  assert.ok(zeile.includes("| 82. 40 m, 0:15, 6:15/km, 180 bpm"));
});

test("ohne Muster: die ersten 30, und der Rest wird genannt", () => {
  const runden = Array.from({ length: 40 }, (_, i) => ({ sekunden: Math.round(60 * 1.06 ** i), puls: 140 }));
  const zeile = renderRunden({ runden }, "strength_training");
  assert.ok(zeile.endsWith("(+10 weitere, hier nicht gezeigt)"), zeile);
  assert.ok(zeile.includes("| 30. ") && !zeile.includes("31. "), zeile);
});

test("Rad: die Leistung steht dabei. Laufwatt ist keine Radleistung", () => {
  const runden = [{ sekunden: 40, watt: 310, puls: 165 }, { sekunden: 20, watt: 120, puls: 160 }];
  assert.equal(renderRunden({ runden }, "indoor_cycling"), "- Runden: 1. 0:40, 310 W, 165 bpm | 2. 0:20, 120 W, 160 bpm");
  assert.equal(renderRunden({ runden }, "running"), "- Runden: 1. 0:40, 165 bpm | 2. 0:20, 160 bpm");
  const viele = Array.from({ length: 48 }, (_, i) => (i % 2 ? { sekunden: 20, watt: 120 } : { sekunden: 40, watt: i < 32 ? 310 : 280 }));
  assert.match(renderRunden({ runden: viele }, "indoor_cycling"), /24x 0:40 \(die schnellen\): Ø 300 W \(280 W bis 310 W\), erstes bis letztes Drittel 310 W → 310 W → 280 W/);
});

test("fehlende Felder werden toleriert, Stundenformat ab 60 Minuten", () => {
  const zeile = renderRunden({ runden: [{ sekunden: 3725 }, { distanzM: 400 }] }, "running");
  assert.equal(zeile, "- Runden: 1. 1:02:05 | 2. 400 m");
});
