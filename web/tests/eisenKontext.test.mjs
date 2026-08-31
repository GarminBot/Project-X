// Der Eisen-Hinweis (RF-11) kommt im TATSAECHLICH ans Modell gehenden Text an.
//
// Die Modul-Tests (tests/eisen.test.mjs) belegen die Regel. Dieser Test belegt
// die Verdrahtung: gegen die echte lokale Datenbank, ueber buildAthleteContext,
// also denselben Weg wie der Chat.
//
// Ohne ihn waere "der Coach schlaegt jetzt den Eisen-Check vor" eine Aussage
// ueber eine Funktion, die niemand aufruft — genau der Zustand, in dem
// lib/kontextBausteine.ts seit Monaten steht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { lastDaysZurich } = await import("../lib/time.ts");

const TAGE = lastDaysZurich(30).days;
const HEUTE = TAGE[TAGE.length - 1];

async function konto(sex) {
  const [u] = await db
    .insert(users)
    .values({ email: `eisen-${randomUUID()}@example.invalid`, name: "Eisen" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await updateAthleteProfile(u.id, { birthYear: 1996, heightCm: 168, sex });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

/**
 * Gesundheitszeilen mit Blutungseintraegen. Direkt gebaut statt ueber den
 * Ingest: geprueft wird hier die Kontext-Ausgabe, nicht das Einwilligungstor
 * (das haben tests/zyklusMerge und tests/art9Felder).
 */
function healthDays(starkeTage) {
  return TAGE.slice(-10).map((date, i) => ({
    date,
    source: "Manuell",
    sleepHours: 7.5,
    menstrualFlow: i < starkeTage ? "stark" : null,
  }));
}

async function kontext(userId, tage) {
  const profile = await getAthleteProfile(userId);
  return buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: tage,
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

test("zwei starke Blutungstage bringen den Eisen-Block in den Kontext", async () => {
  const userId = await konto("w");
  try {
    const text = await kontext(userId, healthDays(2));
    assert.ok(text.includes("## Eisen"), "der Block fehlt im Kontext");
    assert.match(text, /Ferritin/);
    assert.match(text, /GRENZE/, "die Dosierungs-Grenze muss mitgehen");
  } finally {
    await weg(userId);
  }
});

test("ohne Anlass steht nichts davon im Kontext", async () => {
  const userId = await konto("w");
  try {
    const text = await kontext(userId, healthDays(0));
    assert.ok(!text.includes("## Eisen"), "ein Hinweis ohne Anlass waere eine Unterstellung");
  } finally {
    await weg(userId);
  }
});

test("Regression: fuer einen Mann aendert dieselbe Datenlage nichts", async () => {
  const userId = await konto("m");
  try {
    const text = await kontext(userId, healthDays(2));
    assert.ok(!text.includes("## Eisen"));
  } finally {
    await weg(userId);
  }
});

test("die Dosierungs-Grenze steht im System-Prompt praeziser da als vorher", async () => {
  const { SUPPLEMENT_GRENZE } = await import("../lib/nutritionRules.ts");
  // Die alte Fassung verbot jede Eisen-AUSSAGE und haette RF-11 im selben
  // Prompt wieder aufgehoben. Die Trennlinie des Dokuments (Zeile 234) ist
  // eine andere: Messung ja, Dosierung nein.
  assert.match(SUPPLEMENT_GRENZE, /KEIN Praeparat und KEINE Dosis/);
  assert.match(SUPPLEMENT_GRENZE, /MESSUNG/);
  assert.match(SUPPLEMENT_GRENZE, /RF-11/);
});
