// Reicht dem Morgengruss die Zeit im Athleten-Takt?
//
// Gemessen vom 25. bis 30.10.2026 (DeepSeek V4.1 Flash, Denken "high"):
// Morgengruss im Schnitt 17 s, oberes Zehntel ueber 24 s. Mit maxDuration 60
// bekam der erste Aufruf nach Sync und Reserve rund 21-25 s (fristMs teilt den
// Rest), und 19 von 65 Aufrufen brachen ab. Der Test rechnet mit der ECHTEN
// fristMs und der maxDuration aus der Route.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { mitSpur, fristMs } = await import("../lib/llm/kontext.ts");

const code = readFileSync(new URL("../app/api/internal/athlete-tick/route.ts", import.meta.url), "utf8");
const maxDuration = Number(/export const maxDuration = (\d+)/.exec(code)?.[1]);

/** Was vor dem Gruss im Takt laeuft: Garmin-Sync ueber sieben Tage, gemessen bis rund 20 s. */
const SYNC_MS = 20_000;
/** Oberes Zehntel der gemessenen Morgengruss-Aufrufe plus Spielraum fuer den Ausreisser. */
const NOETIG_MS = 35_000;

test("der erste Morgengruss-Aufruf im Takt bekommt mehr als die gemessene Dauer", async () => {
  assert.ok(maxDuration > 0, "maxDuration der Route nicht lesbar");
  const frist = await mitSpur({ quelle: "hintergrund", userId: "takt", budgetMs: maxDuration * 1000 - SYNC_MS }, async () => fristMs(120_000));
  assert.ok(frist >= NOETIG_MS, `nur ${Math.round(frist / 1000)} s fuer den Morgengruss (maxDuration ${maxDuration}) — gebraucht werden ${NOETIG_MS / 1000} s`);
});

test("und auch der Ausweich auf das Gegenmodell hat danach noch Zeit", async () => {
  // Der erste Aufruf bricht nach seiner Frist ab; die zweite Haelfte bleibt
  // fuer den Kreuz-Rueckfall (GLM, gemessen bis 12.7 s).
  const zweite = await mitSpur({ quelle: "hintergrund", userId: "takt", budgetMs: maxDuration * 1000 - SYNC_MS }, async () => {
    const erste = fristMs(120_000);
    await new Promise((r) => setTimeout(r, 0));
    // So viel Rest, wie nach einem vollen ersten Versuch bliebe:
    return maxDuration * 1000 - SYNC_MS - erste - 8_000;
  });
  assert.ok(zweite >= 15_000, `fuer den Ausweich blieben nur ${Math.round(zweite / 1000)} s`);
});
