// Limiter-Profil und Limiter-Gespraech (lib/limiter.ts, Fynns Delta vom 14.11.2026, Teil H): nach
// einem Test eine Hypothese aus den Daten, dann die Einschaetzung des Athleten, ein Fokus.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FOKUS_PRAEFIX,
  fokusZeile,
  limiterGespraechBlock,
  limiterGespraechFaellig,
  limiterHypothese,
  vereinbarterFokus,
  vVo2maxMProMin,
} from "../lib/limiter.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Die Geschwindigkeit an der VO2max nach Daniels", () => {
  // VDOT 50: vVO2max rund 261 m/min (3:50/km).
  assert.ok(Math.abs(vVo2maxMProMin(50) - 261) < 1);
  assert.equal(vVo2maxMProMin(10), null);
});

test("Die Hypothese: nah an der Decke, deutlich darunter, ausgeglichen, oder ein Wert fehlt", () => {
  // VO2max 50 → vVO2max ~261 m/min. Schwelle 4:00/km = 250 m/min → 96 %: Decke.
  assert.equal(limiterHypothese({ disziplin: "lauf", schwellePaceMinPerKm: 4.0, vo2maxLauf: 50 }).art, "decke");
  // Schwelle 4:50/km = 207 m/min → 79 %: Schwelle.
  assert.equal(limiterHypothese({ disziplin: "lauf", schwellePaceMinPerKm: 4 + 50 / 60, vo2maxLauf: 50 }).art, "schwelle");
  // Schwelle 4:20/km = 231 m/min → 88 %: ausgeglichen (die Decke beginnt bei 90 %).
  const mitte = limiterHypothese({ disziplin: "lauf", schwellePaceMinPerKm: 4 + 20 / 60, vo2maxLauf: 50 });
  assert.equal(mitte.art, "ausgeglichen");
  assert.match(mitte.text, /^Die Schwelle liegt bei 88 % der Geschwindigkeit an der VO2max/);
  assert.equal(limiterHypothese({ disziplin: "lauf", schwellePaceMinPerKm: 4.2, vo2maxLauf: null }).art, "fehlt");
  assert.match(limiterHypothese({ disziplin: "rad" }).text, /5–6 Min so hart wie gleichmässig möglich/);
  assert.equal(limiterHypothese({ disziplin: null }), null);
});

test("Der Fokus im Gedaechtnis: der neueste mit dem festen Anfang", () => {
  const f = vereinbarterFokus([
    { content: "Fokus dieses Blocks: Schwelle, weil sie weit unter der VO2max liegt", createdAt: "2026-10-01T10:00:00Z" },
    { content: `${FOKUS_PRAEFIX} VO2max-Block, weil die Schwelle nah an der Decke ist`, createdAt: "2026-11-27T10:00:00Z" },
    { content: "Der Athlet will mehr Fokus auf Kraft", createdAt: "2026-11-28T10:00:00Z" },
  ]);
  assert.deepEqual(f, { text: "VO2max-Block, weil die Schwelle nah an der Decke ist", am: "2026-11-27" });
  assert.match(fokusZeile(f), /^Fokus dieses Blocks \(vereinbart am 27\.11\.\): VO2max-Block, weil die Schwelle nah an der Decke ist Stärken bleiben auf Erhalt\.$/);
  assert.equal(fokusZeile(null), "");
});

test("Faellig: ein Test in den letzten sieben Tagen, und seither kein Fokus", () => {
  const tests = [{ datum: "2026-11-24", feld: "thresholdPaceMinPerKm", wert: 4.2, protokoll: "30min_lauf" }];
  assert.equal(limiterGespraechFaellig({ testVerlauf: tests, heute: "2026-11-26", fokus: null }).datum, "2026-11-24");
  assert.equal(limiterGespraechFaellig({ testVerlauf: tests, heute: "2026-12-02", fokus: null }), null, "acht Tage danach nicht mehr");
  assert.equal(limiterGespraechFaellig({ testVerlauf: tests, heute: "2026-11-26", fokus: { am: "2026-11-25" } }), null, "seither festgehalten");
  assert.ok(limiterGespraechFaellig({ testVerlauf: tests, heute: "2026-11-26", fokus: { am: "2026-10-01" } }), "ein alter Fokus zaehlt nicht");
  assert.equal(limiterGespraechFaellig({ testVerlauf: [], heute: "2026-11-26", fokus: null }), null);
});

test("Der Block: Hypothese, Selbsteinschaetzung zuerst, ein Fokus, fest festgehalten", () => {
  const t = { datum: "2026-11-24", feld: "thresholdPaceMinPerKm", wert: 4.2, protokoll: "30min_lauf" };
  const b = limiterGespraechBlock(t, limiterHypothese({ disziplin: "lauf", schwellePaceMinPerKm: 4.0, vo2maxLauf: 50 }));
  assert.match(b, /^## Limiter-Gespräch \(nach dem Test vom 24\.11\.\)\nDaten, als Hypothese und keine Diagnose: /);
  assert.match(b, /Frag ihn zuerst selbst: wo verliert er im Wettkampf oder Training Zeit/);
  assert.match(b, /schlag EINEN Fokus für den nächsten Block vor/);
  assert.match(b, /halte ihn mit manage_memory fest, genau so beginnend: «Fokus dieses Blocks: <was>, weil <warum>»/);
  assert.equal(limiterGespraechBlock(null, null), "");
});

test("Verdrahtung: Fokus fuer Chat und Planung, das Gespraech nur im Chat", () => {
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /const fokus = vereinbarterFokus\(memory\);/);
  assert.match(coach, /if \(params\.vo2maxVerlauf !== undefined\) \{\n\s*const test = limiterGespraechFaellig\(\{ testVerlauf: profile\.performanceSettings\?\.testVerlauf, heute: today, fokus \}\);/);
});
