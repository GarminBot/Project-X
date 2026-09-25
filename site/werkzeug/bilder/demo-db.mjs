// Kleine Eingriffe am Demo-Konto rund um die Bildserie (nur lokale DB).
//   node demo-db.mjs kalender      Kalender-Fehlspur loeschen, Abruf als frisch markieren
//   node demo-db.mjs einrichten-an Einrichtung "offen" stellen (fuer /einrichten-Bilder)
//   node demo-db.mjs einrichten-aus zurueck auf abgeschlossen (wie die Saat)
//   node demo-db.mjs stand          Kurzstand ausgeben
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

import { WEB } from "./pfade.mjs";
const U = "b43e90d9-17be-4f98-9ada-660250b03c84";

// Zeitstempel aus JavaScript, nicht mit now() der Datenbank: mit zeitreise.cjs
// laeuft die JS-Uhr auf dem Demo-Tag, Postgres bliebe beim echten Datum — und
// "vor 6 Minuten" hiesse dann "in 10 Tagen". Ohne Zeitreise dasselbe wie now().
const JETZT = () => `'${new Date().toISOString()}'::timestamptz`;
const require = createRequire(WEB + "/package.json");
const { Pool } = require("pg");
const env = Object.fromEntries(
  readFileSync(WEB + "/.env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
  }),
);
if (!/localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) throw new Error("nur lokal");
const pool = new Pool({ connectionString: env.DATABASE_URL });
const was = process.argv[2];
try {
  if (was === "kalender") {
    const a = await pool.query(`update calendars set last_error=null, last_synced_at=${JETZT()} where user_id=$1`, [U]);
    const b = await pool.query(`update connections set last_synced_at=${JETZT()}, meta='{}' where user_id=$1 and provider='ics_feed'`, [U]);
    console.log("Kalender zurueckgesetzt:", a.rowCount, "Kalender,", b.rowCount, "Verbindung");
  } else if (was === "einrichten-an") {
    await pool.query("update athlete_profiles set coach_intro_completed=false, setup_schritt='plan' where user_id=$1", [U]);
    console.log("Einrichtung offen (Schritt plan erledigt)");
  } else if (was === "einrichten-aus") {
    await pool.query("update athlete_profiles set coach_intro_completed=true, setup_schritt=null where user_id=$1", [U]);
    console.log("Einrichtung abgeschlossen");
  } else if (was === "stand") {
    const p = (await pool.query("select coach_intro_completed, setup_schritt, sex, cycle_consent_at, nutrition_targets->'day'->>'calories' as tag from athlete_profiles where user_id=$1", [U])).rows[0];
    const k = (await pool.query("select name, last_error, last_synced_at from calendars where user_id=$1", [U])).rows;
    const v = (await pool.query("select provider, external_id, last_synced_at from connections where user_id=$1 order by provider", [U])).rows;
    console.log(p, k, v);
  } else {
    throw new Error("unbekannter Auftrag");
  }
} finally {
  await pool.end();
}
