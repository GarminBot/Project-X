// Der gerenderte Kontext urteilt jetzt ueber die Zufuhr — Ende zu Ende.
//
// Die Modul-Tests (tests/redsZufuhr.test.mjs) belegen die Rechnung. Dieser
// Test belegt, dass sie im TATSAECHLICH ans Modell gehenden Text ankommt:
// gegen die echte lokale Datenbank, ueber ladeMahlzeitenFenster und
// buildAthleteContext, also denselben Weg wie der Chat.
//
// Ohne ihn waere "das Screening kann jetzt urteilen" eine Behauptung ueber
// eine Funktion, die niemand aufruft — genau der Zustand, den dieser Schritt
// beendet (lib/kontextBausteine.ts ist so entstanden und wird bis heute von
// keinem Aufrufer benutzt).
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
const { users, athleteProfiles, meals } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { ladeMahlzeitenFenster } = await import("../lib/mahlzeitenFenster.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { lastDaysZurich } = await import("../lib/time.ts");

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `zufuhr-${randomUUID()}@example.invalid`, passwordHash: "x", name: "Zufuhr" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  // Ohne Koerperdaten kann berechneTdee nichts — dann bleibt der Bedarf null
  // und das Signal waere aus dem falschen Grund nicht beurteilbar.
  await updateAthleteProfile(u.id, { birthYear: 1996, heightCm: 178, sex: "m" });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

/** Mittags an einem Tag des Fensters — eindeutiger Tagesschluessel. */
function mittagsAn(tage, indexVonHeute) {
  const iso = tage[tage.length - 1 - indexVonHeute];
  return new Date(`${iso}T10:00:00.000Z`);
}

function kontextFuer(profile, mahlzeitenFenster) {
  return buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: [{ date: lastDaysZurich(1).days[0], source: "Manuell", weightKg: 70, sleepHours: 7.5 }],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster,
  });
}

test("ohne Fenster bleibt die Zufuhr unbeurteilt, mit Fenster urteilt sie", async () => {
  const userId = await konto();
  try {
    const tage = lastDaysZurich(15).days;
    // Sieben ABGESCHLOSSENE Tage deutlich unter Bedarf (heute zaehlt nicht).
    for (let i = 1; i <= 7; i++) {
      await db.insert(meals).values({
        userId,
        createdAt: mittagsAn(tage, i),
        source: "Foto",
        dish: "Wenig",
        calories: 1100,
        protein: 60,
        carbs: 120,
        fat: 30,
        verdict: "x",
        tip: "x",
      });
    }
    const profile = await getAthleteProfile(userId);
    const { fenster } = await ladeMahlzeitenFenster(userId);
    assert.equal(fenster.length, 7, "die Abfrage muss alle sieben Tage sehen");

    const ohne = kontextFuer(profile, undefined);
    const mit = kontextFuer(profile, fenster);

    // Der Block existiert in beiden Faellen — der Unterschied ist das Urteil.
    assert.ok(ohne.includes("Energieverfuegbarkeit"), "der Block fehlt ganz");
    assert.notEqual(ohne, mit, "der Kontext muss sich unterscheiden");

    const abschnitt = (t) => {
      const i = t.indexOf("## Energieverfuegbarkeit");
      return t.slice(i, t.indexOf("\n## ", i + 5));
    };
    const a = abschnitt(ohne);
    const b = abschnitt(mit);
    // Vorher: nichts zur Zufuhr beurteilbar. Nachher: ein aktives Signal.
    assert.doesNotMatch(a, /1[01]\d\d/, "ohne Fenster darf keine Zufuhrzahl im Block stehen");
    assert.match(b, /[Zz]ufuhr/, "mit Fenster muss die Zufuhr vorkommen");
    assert.ok(b.length > a.length, "der Block muss mehr aussagen als vorher");
  } finally {
    await weg(userId);
  }
});

test("ausreichende Zufuhr erzeugt kein Signal", async () => {
  const userId = await konto();
  try {
    const tage = lastDaysZurich(15).days;
    for (let i = 1; i <= 7; i++) {
      await db.insert(meals).values({
        userId,
        createdAt: mittagsAn(tage, i),
        source: "Foto",
        dish: "Reichlich",
        calories: 3200,
        protein: 150,
        carbs: 400,
        fat: 90,
        verdict: "x",
        tip: "x",
      });
    }
    const profile = await getAthleteProfile(userId);
    const { fenster } = await ladeMahlzeitenFenster(userId);
    const text = kontextFuer(profile, fenster);
    const i = text.indexOf("## Energieverfuegbarkeit");
    const block = text.slice(i, text.indexOf("\n## ", i + 5));
    // Kein Defizit-Befund — der Athlet isst genug.
    assert.doesNotMatch(block, /unter (deinem |dem )?Bedarf/i, block);
  } finally {
    await weg(userId);
  }
});

test("heute erfasste Mahlzeiten landen weiterhin im Ernaehrungsblock", async () => {
  // Regression: mealsToday wird jetzt aus dem Fenster abgeleitet statt
  // separat geholt. Beide muessen dieselbe Menge sehen.
  const userId = await konto();
  try {
    await db.insert(meals).values({
      userId,
      source: "Foto",
      dish: "Haferbrei",
      calories: 520,
      protein: 20,
      carbs: 80,
      fat: 12,
      verdict: "x",
        tip: "x",
    });
    const { fenster, heute } = await ladeMahlzeitenFenster(userId);
    assert.equal(fenster.length, 1);
    assert.equal(heute.length, 1, "der heutige Tag muss aus dem Fenster kommen");
    assert.equal(heute[0].dish, "Haferbrei");
  } finally {
    await weg(userId);
  }
});
