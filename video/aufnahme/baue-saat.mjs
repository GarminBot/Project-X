// Erzeugt saat-lea.mjs aus der Saat der Website-Bildserie (seed-demo.mjs):
// dieselbe, in sich stimmige Geschichte, aber als eigenes Testkonto
// "Lea Brunner" fuer das Launch-Video. Exakte Ersetzungen; fehlt eine, bricht
// das Skript laut ab, statt eine halbe Saat zu schreiben.
import { readFileSync, writeFileSync } from "node:fs";
const quelle = new URL("../../site/werkzeug/bilder/seed-demo.mjs", import.meta.url);
let s = readFileSync(quelle, "utf8");
const R = (alt, neu, alle = false) => {
  if (!s.includes(alt)) throw new Error("nicht gefunden: " + alt);
  s = alle ? s.split(alt).join(neu) : s.replace(alt, neu);
};
R('import { SITE, WEB } from "./pfade.mjs";', 'import { fileURLToPath } from "node:url";\nconst WEB = fileURLToPath(new URL("../../web", import.meta.url));');
R('const U = "b43e90d9-17be-4f98-9ada-660250b03c84";', 'const U = "7e5a1ea0-b7a1-4c0d-9a1e-5e11c0ac4001";');
R('const HEUTE = "2026-09-15";', 'const HEUTE = "2026-09-29";');
R('const AUSFALL_MONTAG = "2026-08-31";', 'const AUSFALL_MONTAG = "2026-09-14";');
R('const woche0 = "2026-05-25";', 'const woche0 = "2026-06-08";');
R('"Mara Wensch"', '"Lea Brunner"', true);
R("Guten Morgen Mara.", "Guten Morgen Lea.", true);
R('"Baden",', '"Winterthur",');
R('"Morgenlauf Limmatufer"', '"Morgenlauf Töss"');
R('"Lauftreff Baden"', '"Lauftreff Winterthur"');
R('"Rennrad Reusstal"', '"Rennrad Thurtal"');
R('"Longrun Lägern" : "Longrun Reusstal"', '"Longrun Eschenberg" : "Longrun Tösstal"');
R("Lauftreff Baden, Tempo nach Gruppe.", "Lauftreff Winterthur, Tempo nach Gruppe.", true);
R('"Lauftreff Baden."', '"Lauftreff Winterthur."');
R('["Rheinufer-Halbmarathon", "2026-11-22"', '["Seeufer-Halbmarathon", "2026-11-22"');
R('["Vereinslauf Reusstal 10 km", "2026-10-04"', '["Vereinslauf Tösstal 10 km", "2026-10-18"');
R('["Trainingslager Tessin", "2026-10-12", "C", "laufsport", "trainingslager", "2026-10-18"', '["Trainingslager Tessin", "2026-10-26", "C", "laufsport", "trainingslager", "2026-11-01"');
R('username: "mara_w"', 'username: "lea_b"');
R('[HEUTE, "14:00", HEUTE, "15:30", false, "Teamsitzung", "Baden"]', '[HEUTE, "14:00", HEUTE, "15:30", false, "Teamsitzung", "Winterthur"]');
// Die Website-Zahlen gehoeren der Website-Saat — diese Saat schreibt nichts ausserhalb der Datenbank.
const a = s.indexOf("    writeFileSync(\n      SITE + \"/lib/demoZahlen.ts\",");
const b = s.indexOf("    await c.query(\"commit\");");
if (a < 0 || b < 0) throw new Error("demoZahlen-Block nicht gefunden");
s = s.slice(0, a) + s.slice(b);
// Das Konto anlegen, bevor die Saat es fuellt (die Website-Saat setzt es voraus).
R('    // ---- Konto und Profil ------------------------------------------------',
`    // ---- Konto anlegen (nur beim ersten Lauf) -----------------------------
    await c.query("insert into users (id, email, name) values ($1, 'lea.video@test.local', 'Lea Brunner') on conflict (id) do nothing", [U]);
    await c.query(\`insert into athlete_profiles (user_id, einwilligung_am) values ($1, \${JETZT()}) on conflict (user_id) do nothing\`, [U]);
    const garminDa = (await c.query("select 1 from connections where user_id=$1 and provider='garmin'", [U])).rowCount;
    if (!garminDa) {
      await c.query(
        \`insert into connections (id, user_id, provider, access_token_enc, refresh_token_enc, expires_at, external_id, meta, connected_at, last_synced_at)
         values ($1,$2,'garmin','demo','demo', \${JETZT()} + interval '30 days', 'demo-garmin', '{}', '2026-08-01 08:00:00', \${JETZT()})\`,
        [randomUUID(), U],
      );
    }

    // ---- Konto und Profil ------------------------------------------------`);
R('import { readFileSync, writeFileSync } from "node:fs";', 'import { readFileSync } from "node:fs";');
s = "// ERZEUGT von video/aufnahme/baue-saat.mjs aus site/werkzeug/bilder/seed-demo.mjs.\n// Testkonto \"Lea Brunner\" fuer das Launch-Video, nur lokale Datenbank.\n" + s;
writeFileSync(new URL("./saat-lea.mjs", import.meta.url), s);
console.log("saat-lea.mjs geschrieben");
