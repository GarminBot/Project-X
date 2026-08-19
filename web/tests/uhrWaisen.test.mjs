// Ein Uhr-Eintrag konnte spurlos verschwinden — und blieb dann fuer immer auf
// der Uhr des Athleten liegen.
//
// Eine "Waise" ist ein Trainingseintrag, dessen Loeschung Garmin nicht
// bestaetigt hat. Die Liste in athlete_profiles.watch_orphans ist die
// Warteschlange dafuer.
//
// Beide Zugriffe darauf waren lesen-aendern-schreiben:
//
//   merkeWatchWaisen  — haengt an einer Planaenderung
//   raeumeWatchWaisen — laeuft in JEDEM proaktiven Lauf
//
// Die beiden treffen sich also regelmaessig, und das Aufraeumen dauert lange
// (Garmin-Sitzungsaufbau plus mehrere Netzwerkaufrufe). Kam waehrenddessen ein
// Eintrag dazu, schrieb das Aufraeumen seine eigene Restliste darueber — der
// neue Eintrag war weg, das Training blieb auf der Uhr, und niemand wusste mehr
// davon.
//
// Geprueft wird gegen die ECHTE lokale Datenbank: die Zusage ist eine
// Eigenschaft der SQL-Anweisung, nicht des JavaScript-Codes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Lokale Datenbank, und zwar nachweislich — siehe tests/batchFreigabe.test.mjs.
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

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users } = await import("../db/schema.ts");
const { entferneWatchWaisen, ergaenzeWatchWaisen } = await import("../lib/repo.ts");

const w = (id) => ({ workoutId: `w${id}`, scheduleId: `s${id}` });

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `waisen-${Date.now()}@example.invalid`, passwordHash: "x", name: "Waisentest" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}

test("Uhr-Waisen", async (t) => {
  const userId = await testkonto();
  const lies = async () => {
    const [row] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId));
    return row.watchOrphans ?? [];
  };
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("anhaengen funktioniert auf einer leeren Liste", async () => {
    await ergaenzeWatchWaisen(userId, [w(1)]);
    assert.deepEqual(await lies(), [w(1)]);
  });

  await t.test("und haengt an, statt zu ersetzen", async () => {
    await ergaenzeWatchWaisen(userId, [w(2), w(3)]);
    assert.deepEqual(await lies(), [w(1), w(2), w(3)]);
  });

  await t.test("ZWEI gleichzeitige Anhaenger verlieren nichts", async () => {
    // Der Fall, den lesen-aendern-schreiben verloren hat.
    await ergaenzeWatchWaisen(userId, []);
    await Promise.all([ergaenzeWatchWaisen(userId, [w(4)]), ergaenzeWatchWaisen(userId, [w(5)])]);
    const liste = await lies();
    assert.equal(liste.length, 5, `${liste.length} statt 5 Eintraege — einer ist verlorengegangen`);
    assert.ok(liste.some((e) => e.workoutId === "w4"), "w4 fehlt");
    assert.ok(liste.some((e) => e.workoutId === "w5"), "w5 fehlt");
  });

  await t.test("entfernen nimmt genau die abgearbeiteten heraus", async () => {
    await entferneWatchWaisen(userId, [w(1), w(3)]);
    const liste = await lies();
    assert.deepEqual(
      liste.map((e) => e.workoutId).sort(),
      ["w2", "w4", "w5"],
      "es wurde etwas anderes entfernt als angegeben",
    );
  });

  await t.test("DER KERNFALL: ein waehrenddessen dazugekommener Eintrag ueberlebt", async () => {
    // Nachgestellt wird die echte Reihenfolge: das Aufraeumen liest die Liste,
    // arbeitet lange (Sitzungsaufbau, Netzwerk), und ERST DANN schreibt es.
    // Genau in diesem Fenster kommt der neue Eintrag.
    const vorher = await lies();
    const abgearbeitet = vorher.slice(); // was das Aufraeumen gesehen hat

    await ergaenzeWatchWaisen(userId, [w(99)]); // kommt waehrenddessen dazu
    await entferneWatchWaisen(userId, abgearbeitet); // schreibt erst jetzt

    const liste = await lies();
    assert.deepEqual(
      liste,
      [w(99)],
      "der waehrend des Aufraeumens dazugekommene Eintrag wurde ueberschrieben",
    );
  });

  await t.test("eine leere Erledigt-Liste aendert nichts (Regression)", async () => {
    await entferneWatchWaisen(userId, []);
    assert.deepEqual(await lies(), [w(99)]);
  });

  await t.test("was nicht in der Liste steht, wird nicht entfernt", async () => {
    await entferneWatchWaisen(userId, [w(1234)]);
    assert.deepEqual(await lies(), [w(99)]);
  });

  await t.test("das Entfernen des letzten ergibt eine leere Liste, nicht null", async () => {
    // raeumeWatchWaisen liest sie beim naechsten Mal wieder — eine leere Liste
    // ist genauso gut wie null und spart einen Sonderfall.
    await entferneWatchWaisen(userId, [w(99)]);
    assert.deepEqual(await lies(), []);
  });
});

test("kein Lesen-Aendern-Schreiben mehr im Code", async (t) => {
  const code = readFileSync(new URL("../lib/garminWorkouts.ts", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//"))
    .join("\n");

  await t.test("merkeWatchWaisen haengt atomar an", () => {
    const ab = code.indexOf("export async function merkeWatchWaisen");
    const bis = code.indexOf("export async function raeumeWatchWaisen");
    const abschnitt = code.slice(ab, bis);
    assert.ok(ab >= 0 && bis > ab, "eine der beiden Funktionen fehlt");
    assert.ok(abschnitt.includes("ergaenzeWatchWaisen"), "es wird nicht mehr atomar angehaengt");
    assert.ok(!abschnitt.includes("getAthleteProfile"), "die Liste wird wieder gelesen, bevor sie geschrieben wird");
    assert.ok(!abschnitt.includes("watchOrphans:"), "die Liste wird wieder komplett zurueckgeschrieben");
  });

  await t.test("raeumeWatchWaisen entfernt Erledigte, statt Offene zurueckzuschreiben", () => {
    const abschnitt = code.slice(code.indexOf("export async function raeumeWatchWaisen"));
    assert.ok(abschnitt.includes("entferneWatchWaisen(userId, erledigt)"), "es wird nicht gezielt entfernt");
    assert.ok(
      !/watchOrphans: offen/.test(abschnitt),
      "die Restliste wird wieder komplett zurueckgeschrieben — dann geht ein neuer Eintrag verloren",
    );
  });
});
