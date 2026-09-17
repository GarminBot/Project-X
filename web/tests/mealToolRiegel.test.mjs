// Der Loesch-Riegel in lib/mealTool.ts, gegen die ECHTE lokale Datenbank ueber
// den tatsaechlichen Werkzeug-Pfad.
//
// Die Zusage des Betreibers (17.09.2026): eine erfasste Mahlzeit verschwindet
// nur, wenn der Athlet es sagt. Genau das wird hier gemessen — nicht, ob eine
// Regel im Quelltext steht.
import { test, before, after } from "node:test";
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
  throw new Error("Dieser Test legt Daten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { executeMealTool } = await import("../lib/mealTool.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, meals } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

let userId;

before(async () => {
  userId = randomUUID();
  await db.insert(users).values({ id: userId, email: `riegel-${userId}@test.local`, name: "Riegel Test" });
  await db.insert(athleteProfiles).values({ userId, sport: "laufsport", level: "amateur" });
});

after(async () => {
  await db.delete(users).where(eq(users.id, userId));
});

/** Legt eine Mahlzeit direkt an — mit steuerbarem Alter. */
async function seed(dish, kcal, minutenAlt) {
  const [row] = await db
    .insert(meals)
    .values({
      userId,
      dish,
      calories: kcal,
      carbs: 0,
      protein: 0,
      fat: 0,
      source: "Chat",
      verdict: "Testdaten.",
      tip: "Testdaten.",
      createdAt: new Date(Date.now() - minutenAlt * 60_000),
    })
    .returning({ id: meals.id });
  return row.id;
}

async function anzahl() {
  return (await db.select({ id: meals.id }).from(meals).where(eq(meals.userId, userId))).length;
}

async function gerichte() {
  return (await db.select({ dish: meals.dish }).from(meals).where(eq(meals.userId, userId))).map((m) => m.dish);
}

test("DER VORFALL: eine Stunde alte Mahlzeit wird beim Eintragen einer neuen NICHT geloescht", async () => {
  const alt = await seed("Cordon bleu mit Kartoffeln", 815, 60);
  const text = "Und jetzt noch ein Stück Marmorkuchen";

  const ergebnis = await executeMealTool(
    userId,
    {
      operations: [
        { action: "delete", id: alt },
        { action: "add", dish: "Marmorkuchen", calories: 430, carbs: 47, protein: 6, fat: 24 },
      ],
    },
    text,
  );

  // Das Loeschen wurde abgelehnt, das Anlegen ist durchgelaufen.
  assert.match(ergebnis, /NICHT angetastet/);
  assert.match(ergebnis, /Marmorkuchen/);
  const alle = await gerichte();
  assert.ok(alle.includes("Cordon bleu mit Kartoffeln"), "die alte Mahlzeit muss stehen bleiben");
  assert.ok(alle.includes("Marmorkuchen"), "die neue Mahlzeit muss angelegt sein");
  assert.equal(await anzahl(), 2);

  await db.delete(meals).where(eq(meals.userId, userId));
});

test("mit ausdruecklicher Bitte wird geloescht", async () => {
  const alt = await seed("Pizza", 1330, 60);
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "delete", id: alt }] },
    "Lösch mir die Pizza bitte wieder raus, die habe ich doch nicht gegessen",
  );
  assert.match(ergebnis, /gelöscht/);
  assert.equal(await anzahl(), 0);
});

test("eine gerade erst angelegte Mahlzeit darf der Coach selbst aufraeumen (Duplikat vom 11.09.)", async () => {
  const frisch = await seed("Morgenessen", 640, 2);
  await seed("Morgenessen (vollstaendig)", 1030, 1);
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "delete", id: frisch }] },
    "Super mache ich", // KEIN Loeschwunsch — die Frische allein traegt das hier
  );
  assert.match(ergebnis, /gelöscht/);
  assert.equal(await anzahl(), 1);
  assert.deepEqual(await gerichte(), ["Morgenessen (vollstaendig)"]);
  await db.delete(meals).where(eq(meals.userId, userId));
});

test("ein update, das das Gericht austauscht, ist ohne Bitte gesperrt", async () => {
  const alt = await seed("Cordon bleu", 815, 60);
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "update", id: alt, dish: "Marmorkuchen", calories: 430 }] },
    "Dazu gab es noch Marmorkuchen",
  );
  assert.match(ergebnis, /NICHT angetastet/);
  assert.deepEqual(await gerichte(), ["Cordon bleu"]);
  await db.delete(meals).where(eq(meals.userId, userId));
});

test("eine reine Wertkorrektur bleibt frei (Regression: Portion war kleiner)", async () => {
  const alt = await seed("Spaghetti Carbonara, 2 Teller", 1250, 60);
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "update", id: alt, calories: 900 }] },
    "Es waren kleinere Teller",
  );
  assert.match(ergebnis, /korrigiert/);
  const [row] = await db.select({ calories: meals.calories }).from(meals).where(eq(meals.userId, userId));
  assert.equal(row.calories, 900);
  await db.delete(meals).where(eq(meals.userId, userId));
});

test("Regression: ein gewoehnliches add verhaelt sich unveraendert", async () => {
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "add", dish: "Zopf, 2 Stück", calories: 460, carbs: 78, protein: 13, fat: 11 }] },
    "Ich hatte zum Morgenessen zwei Stück Zopf",
  );
  assert.match(ergebnis, /erfasst/);
  assert.match(ergebnis, /Stand heute nach dieser Änderung: 460 kcal/);
  assert.equal(await anzahl(), 1);
  await db.delete(meals).where(eq(meals.userId, userId));
});

test("ohne Athleten-Nachricht (proaktiver Pfad) bleibt eine alte Mahlzeit geschuetzt", async () => {
  const alt = await seed("Abendessen", 800, 120);
  const ergebnis = await executeMealTool(userId, { operations: [{ action: "delete", id: alt }] });
  assert.match(ergebnis, /NICHT angetastet/);
  assert.equal(await anzahl(), 1);
  await db.delete(meals).where(eq(meals.userId, userId));
});

test("eine unbekannte id meldet das ehrlich, statt still nichts zu tun", async () => {
  const ergebnis = await executeMealTool(
    userId,
    { operations: [{ action: "delete", id: randomUUID() }] },
    "lösch das bitte",
  );
  assert.match(ergebnis, /nicht gefunden/);
});

test("eine fremde Mahlzeit ist unerreichbar", async () => {
  const fremdId = randomUUID();
  await db.insert(users).values({ id: fremdId, email: `fremd-${fremdId}@test.local`, name: "Fremd" });
  await db.insert(athleteProfiles).values({ userId: fremdId, sport: "laufsport", level: "amateur" });
  const [row] = await db
    .insert(meals)
    .values({ userId: fremdId, dish: "Fremdes Essen", calories: 500, carbs: 0, protein: 0, fat: 0, source: "Chat", verdict: "Testdaten.", tip: "Testdaten." })
    .returning({ id: meals.id });

  const ergebnis = await executeMealTool(userId, { operations: [{ action: "delete", id: row.id }] }, "lösch das bitte");
  assert.match(ergebnis, /nicht gefunden/);
  const [noch] = await db.select({ id: meals.id }).from(meals).where(eq(meals.id, row.id));
  assert.ok(noch, "die fremde Mahlzeit muss unberuehrt bleiben");
  await db.delete(users).where(eq(users.id, fremdId));
});
