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

const maxDurationVon = (pfad) => Number(/export const maxDuration = (\d+)/.exec(readFileSync(new URL(pfad, import.meta.url), "utf8"))?.[1]);
const maxDuration = maxDurationVon("../app/api/internal/athlete-tick/route.ts");

/** Was vor dem Gruss im Takt laeuft: Garmin-Sync ueber sieben Tage, gemessen bis rund 20 s. */
const SYNC_MS = 20_000;
// Oberes Zehntel der gemessenen Morgengruss-Aufrufe plus Spielraum — derselbe
// Wert, an dem lib/proactive.ts entscheidet, ob ein Gruss ueberhaupt anfaengt.
const { MORGENGRUSS_FRIST_NOETIG_MS: NOETIG_MS } = await import("../lib/cronBudget.ts");

test("der erste Morgengruss-Aufruf im Takt bekommt mehr als die gemessene Dauer", async () => {
  assert.ok(maxDuration > 0, "maxDuration der Route nicht lesbar");
  const frist = await mitSpur({ quelle: "hintergrund", userId: "takt", budgetMs: maxDuration * 1000 - SYNC_MS }, async () => fristMs(120_000));
  assert.ok(frist >= NOETIG_MS, `nur ${Math.round(frist / 1000)} s fuer den Morgengruss (maxDuration ${maxDuration}) — gebraucht werden ${NOETIG_MS / 1000} s`);
});

test("die zweite Morgengruss-Route (Cron um 06, 09, 10 UTC) hat dieselbe Frist", async () => {
  // Die unabhaengige Pruefung vom 30.10. fand sie noch bei 60 s: dort waeren
  // dieselben Abbrueche geblieben. Sie startet ohne Sync davor.
  const cron = maxDurationVon("../app/api/cron/morning-briefing/route.ts");
  const frist = await mitSpur({ quelle: "hintergrund", userId: "cron", budgetMs: cron * 1000 }, async () => fristMs(120_000));
  assert.ok(frist >= NOETIG_MS, `nur ${Math.round(frist / 1000)} s fuer den Morgengruss in der Cron-Route (maxDuration ${cron})`);
});
