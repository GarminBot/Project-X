// Der Weg Datenbank -> getAthleteProfile -> Typ fuer die drei Stil-Spalten
// (Phase 0 des Charakter-Auftrags).
//
// Der wichtigste Fall hier ist der SELBSTHEILUNGS-INSERT: getAthleteProfile
// legt ein fehlendes Profil per `insert(...).values({ userId })` selbst an —
// nur mit der userId, ohne jede weitere Spalte. Haetten die drei neuen Spalten
// NOT NULL OHNE Default, wuerde dieser Insert werfen, und er laeuft auf
// praktisch jeder angemeldeten Seite: das waere kein Anzeigefehler, sondern
// die ganze App am Boden.
//
// Der zweite Fall ist die Defensive beim LESEN. NOT NULL schuetzt gegen NULL,
// nicht gegen einen falschen Wert — `coach_style = 'kumpel'` kann durch eine
// Korrektur von Hand oder Altbestand entstehen. Der Unit-Test prueft die
// Aufloesung isoliert; hier wird belegt, dass sie auch im echten Lesepfad
// greift.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
// In diesem Projekt hat ein Test schon einmal in die PRODUKTIONS-Datenbank
// geschrieben, weil ein Werkzeug im Hintergrund .env.production.local gelesen
// hat. In web/ liegen beide Dateien nebeneinander.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

// Env VOR dem Import: ein statischer Import wuerde ueber lib -> db/index.ts
// den Pool bauen, BEVOR DATABASE_URL steht — und der faellt dann mit SSL
// gegen localhost auf die Nase.
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");

/** Legt einen Wegwerf-Nutzer an. Kein fester Name: Node faehrt die Tests parallel. */
async function neuerNutzer() {
  const [u] = await db
    .insert(users)
    .values({ email: `coachstil-${randomUUID()}@test.local`, passwordHash: "x", name: "Stiltest" })
    .returning();
  return u.id;
}

test("Selbstheilungs-Insert: ein Nutzer OHNE Profil bekommt die Standardwerte", async () => {
  const userId = await neuerNutzer();
  try {
    // Bewusst KEIN Profil anlegen — genau der Fall, den getAthleteProfile
    // selbst heilt, und genau der, der ohne DB-Default werfen wuerde.
    const vorher = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.equal(vorher.length, 0, "Vorbedingung: es darf noch kein Profil geben");

    const profil = await getAthleteProfile(userId);
    assert.equal(profil.coachStyle, "partner");
    assert.equal(profil.replyLength, "mittel");
    assert.equal(profil.trainingApproach, "balanced");

    // Und die Zeile steht jetzt wirklich in der Datenbank, nicht nur im Objekt.
    const nachher = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    assert.equal(nachher.length, 1);
    assert.equal(nachher[0].coachStyle, "partner");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("schreiben und wieder lesen: der Wert kommt durch", async () => {
  const userId = await neuerNutzer();
  try {
    await getAthleteProfile(userId); // legt das Profil an
    await updateAthleteProfile(userId, {
      coachStyle: "director",
      replyLength: "lang",
      trainingApproach: "aggressiv",
    });

    const profil = await getAthleteProfile(userId);
    assert.equal(profil.coachStyle, "director");
    assert.equal(profil.replyLength, "lang");
    assert.equal(profil.trainingApproach, "aggressiv");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("ein von Hand eingetragener Fremdwert wirft NICHT, sondern faellt auf den Standard", async () => {
  const userId = await neuerNutzer();
  const echt = console.warn;
  const warnungen = [];
  console.warn = (...a) => warnungen.push(a.join(" "));
  try {
    await getAthleteProfile(userId);
    // Am ORM vorbei, so wie es eine Korrektur von Hand auch taete.
    await db.execute(
      sql`update athlete_profiles set coach_style = 'kumpel', reply_length = 'short' where user_id = ${userId}`,
    );

    const profil = await getAthleteProfile(userId);
    assert.equal(profil.coachStyle, "partner", "unbekannter Stil muss auf den Standard fallen");
    assert.equal(profil.replyLength, "mittel", "unbekannte Laenge muss auf den Standard fallen");
    assert.equal(profil.trainingApproach, "balanced", "der unberuehrte Wert bleibt");
    assert.ok(
      warnungen.some((w) => w.includes("kumpel")),
      "der Fremdwert gehoert ins Log — sonst merkt ihn niemand",
    );
  } finally {
    console.warn = echt;
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("Bestandskonten: die Migration hat allen Zeilen die Standardwerte gegeben", async () => {
  // Kein Testkonto noetig — geprueft wird der Bestand. Faende sich hier eine
  // Zeile mit NULL oder einem unbekannten Wert, waere die Migration
  // unvollstaendig durchgelaufen.
  const rows = await db
    .select({
      style: athleteProfiles.coachStyle,
      length: athleteProfiles.replyLength,
      approach: athleteProfiles.trainingApproach,
    })
    .from(athleteProfiles);
  const { istCoachStyle, istReplyLength, istTrainingApproach } = await import("../lib/coachStil.ts");
  for (const r of rows) {
    assert.ok(istCoachStyle(r.style), `ungueltiger coach_style in der Datenbank: ${JSON.stringify(r.style)}`);
    assert.ok(istReplyLength(r.length), `ungueltige reply_length: ${JSON.stringify(r.length)}`);
    assert.ok(istTrainingApproach(r.approach), `ungueltiger training_approach: ${JSON.stringify(r.approach)}`);
  }
});
