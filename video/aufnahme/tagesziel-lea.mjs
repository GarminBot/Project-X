// Schreibt dem Demo-Konto ein gueltiges Tagesziel in nutrition_targets.day.
// Der Fingerabdruck (trainingKey) kommt aus der ECHTEN describeTrainingToday,
// damit /ernaehrung ihn als aktuell erkennt und kein Modell ruft.
//   cd web && node --import ./tests/register.mjs ../../../../AppData/.../tageskey.mjs
// Nur gegen die lokale Datenbank (Guard unten).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { fileURLToPath } from "node:url";
const WEB = fileURLToPath(new URL("../../web", import.meta.url));
const U = "7e5a1ea0-b7a1-4c0d-9a1e-5e11c0ac4001";
const HEUTE = "2026-09-29";

const env = Object.fromEntries(
  readFileSync(WEB + "/.env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
if (!/localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) throw new Error("nur lokal");
for (const [k, v] of Object.entries(env)) if (!process.env[k]) process.env[k] = v;

// Erst NACH dem Env-Setup importieren, sonst haengt der Pool ohne DATABASE_URL.
const { describeTrainingToday } = await import(pathToFileURL(WEB + "/lib/nutritionStore.ts").href);
const training = await describeTrainingToday(U);
console.log("Fingerabdruck:", training.key);
console.log("Text:", training.text);

const require = createRequire(WEB + "/package.json");
const { Pool } = require("pg");
const pool = new Pool({ connectionString: env.DATABASE_URL });
try {
  const alt = (await pool.query("select nutrition_targets from athlete_profiles where user_id=$1", [U])).rows[0].nutrition_targets ?? {};
  const day = {
    date: HEUTE,
    calories: 2650,
    carbs: 340,
    protein: 115,
    fat: 78,
    trainingSummary: training.text,
    rationale:
      "Ruhiger Tag 2'100 kcal, dazu der lockere Dauerlauf am Morgen und der Lauftreff am Abend: rund 550 kcal mehr, vor allem als Kohlenhydrate. Protein bleibt bei 1.6 g/kg.",
    trainingKey: training.key,
  };
  await pool.query("update athlete_profiles set nutrition_targets=$2 where user_id=$1", [U, JSON.stringify({ ...alt, day })]);
  console.log("Tagesziel gesetzt:", day.calories, "kcal");
} finally {
  await pool.end();
  process.exit(0);
}
