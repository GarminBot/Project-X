// Runden im Bewertungs-Prompt (lib/garminActivityDetail.ts renderRunden).
//
// Die Runden werden ausdruecklich fuer den "Soll-Ist-Abgleich einer
// Intervall-Einheit" geholt — erreichten aber bis zum 30.08. keinen einzigen
// Prompt: der Coach bewertete ein Intervalltraining, ohne die Intervalle zu
// sehen. Diese Tests halten fest: (1) die Tempo-Einheit haengt an der
// Sportart (die 55-km/h-Lehre — eine Rad-Runde zeigt km/h, nie min/km);
// (2) eine einzelne Runde traegt nichts; (3) ein Marathon mit Autolap wird
// gekappt statt geflutet; (4) fehlende Felder werden toleriert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderRunden } from "../lib/garminActivityDetail.ts";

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

test("Marathon mit Autolap: bei 16 gekappt, Rest beziffert", () => {
  const runden = Array.from({ length: 42 }, (_, i) => ({ distanzM: 1000, sekunden: 300 + i, paceMinProKm: 5 + i * 0.01 }));
  const zeile = renderRunden({ runden }, "running");
  assert.ok(zeile.includes("16."), "die 16. Runde fehlt");
  assert.ok(!zeile.includes("17."), "mehr als 16 Runden im Prompt");
  assert.ok(zeile.includes("(+26 weitere)"));
});

test("fehlende Felder werden toleriert, Stundenformat ab 60 Minuten", () => {
  const zeile = renderRunden({ runden: [{ sekunden: 3725 }, { distanzM: 400 }] }, "running");
  assert.equal(zeile, "- Runden: 1. 1:02:05 | 2. 400 m");
});
