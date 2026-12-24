// R-143 (23.12.2026): der spaeteste Zeitpunkt der Morgennachricht ist je Athlet einstellbar, im Gespraech
// und auf /coach. Wann der Bericht dann wirklich geht, prueft morgenberichtNacht.test.mjs.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const lies = (datei) => readFileSync(new URL(`../${datei}`, import.meta.url), "utf8");
process.env.DATABASE_URL = /^DATABASE_URL=(.+)$/m.exec(lies(".env.local"))[1].trim().replace(/^["']|["']$/g, "");
assert.match(process.env.DATABASE_URL, /localhost|127\.0\.0\.1/, "nur gegen die lokale Datenbank");
process.env.DB_DATENSCHUTZ_PRUEFUNG = "aus";

const { db } = await import("../db/index.ts");
const { athleteProfiles, users } = await import("../db/schema.ts");
const { inArray } = await import("drizzle-orm");
const { executeSettingsTool, SETTINGS_TOOL } = await import("../lib/settingsTool.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");

const konten = [];
after(() => db.delete(users).where(inArray(users.id, konten)));
async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `spaetestens-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const steht = async (id) => (await getAthleteProfile(id)).morningBriefingLatest;

test("im Gespräch: gesetzt, geändert, zurück auf die Vorgabe", async () => {
  const id = await athlet();
  assert.equal(await steht(id), null, "ohne Angabe gilt die Vorgabe");
  assert.match(await executeSettingsTool(id, { morningBriefingLatest: "9:30" }), /spätestens → 9:30/);
  assert.equal(await steht(id), "09:30");
  // Eine andere Einstellung lässt sie stehen.
  await executeSettingsTool(id, { morningBriefingTime: "06:30" });
  assert.equal(await steht(id), "09:30");
  assert.match(await executeSettingsTool(id, { morningBriefingLatest: "" }), new RegExp(`Vorgabe \\(${STARTWERTE.morgenbericht.spaetestens}\\)`));
  assert.equal(await steht(id), null);
});

test("im Gespräch: was keine Uhrzeit ist, wird abgelehnt und sagt es", async () => {
  const id = await athlet();
  await executeSettingsTool(id, { morningBriefingLatest: "10:00" });
  for (const falsch of ["halb zehn", "25:00", "10"]) {
    assert.match(await executeSettingsTool(id, { morningBriefingLatest: falsch }), /NICHT gespeichert/, falsch);
    assert.equal(await steht(id), "10:00", falsch);
  }
});

test("der Coach findet das Feld, und /coach schickt es mit", () => {
  assert.match(JSON.stringify(SETTINGS_TOOL.input_schema), /morningBriefingLatest/);
  const schalter = lies("components/profil/Schalter.tsx");
  assert.match(schalter, /spaetestens um|spätestens um/);
  // Zeigt eine Seite das Feld nicht (Einrichtung), schickt sie es auch nicht: sonst löschte sie den Wert.
  assert.match(schalter, /if \(spaetestens != null\) fd\.set\("morningBriefingLatest", neuBis\);/);
  assert.match(lies("lib/actions.ts"), /spaetestens != null && \(spaetestens === "" \|\| istUhrzeit\(spaetestens\)\)/);
});
