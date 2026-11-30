// Der Plan-Anstoss ist ueber Vercel-Instanzen hinweg auf einen je 90 Sekunden
// begrenzt — in der Datenbank, nicht nur im Prozessspeicher.
//
// Der Befund (Skeptiker-Runde 05.09.2026): der 90-Sekunden-Abstand in
// lib/plan.ts lebte in einer Map je Instanz. Sechs Athleten-Wege (Knopf auf
// /plan, Wettkampf anlegen/loeschen/absagen, Skelett aufheben, Anweisungen
// aendern, Wettkampfkalender) konnten ihn Ruecken an Ruecken oder auf
// verschiedenen Instanzen treffen; die bestehende DB-Reservierung verhinderte
// nur PARALLELE Laeufe und wurde im finally sofort freigegeben. Jeder Lauf
// kostet ~55'000 Input-Tokens und bei forcePush eine Garmin-Push-Invocation.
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
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const { beanspruchePlanAnstoss } = await import("../lib/repo.ts");

test("nur der erste Anstoss in 90 s gewinnt — auch von zwei Instanzen gleichzeitig", async () => {
  const id = randomUUID();
  await db.insert(users).values({ id, name: "Anstoss-Test", email: `anstoss-${id}@test.local` });
  await db.insert(athleteProfiles).values({ userId: id });
  try {
    // Fuenf "Instanzen" gleichzeitig: genau eine darf gewinnen.
    const gleichzeitig = await Promise.all(Array.from({ length: 5 }, () => beanspruchePlanAnstoss(id, 90_000)));
    assert.equal(gleichzeitig.filter(Boolean).length, 1, "genau ein Gewinner");

    // Ruecken an Ruecken danach: keiner.
    assert.equal(await beanspruchePlanAnstoss(id, 90_000), false);

    // Der Zeitstempel ist gesetzt und der letzte Fehler geloescht — wie es
    // deferPlanRegeneration vorher selbst tat.
    const [zeile] = await db
      .select({ at: athleteProfiles.planLastAttemptAt, err: athleteProfiles.planLastRegenerationError })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, id));
    assert.ok(zeile.at && Date.now() - zeile.at.getTime() < 10_000, "planLastAttemptAt ist frisch");
    assert.equal(zeile.err, null);

    // Ist der letzte Versuch aelter als der Abstand, geht es wieder.
    await db.execute(sql`update athlete_profiles set plan_last_attempt_at = now() - interval '2 minutes', plan_last_regeneration_error = 'alt' where user_id = ${id}`);
    assert.equal(await beanspruchePlanAnstoss(id, 90_000), true);
    const [danach] = await db
      .select({ err: athleteProfiles.planLastRegenerationError })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, id));
    assert.equal(danach.err, null, "der alte Fehler ist mit dem neuen Anstoss geloescht");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Waechter: deferPlanRegeneration reserviert in der Datenbank, bevor es anstoesst", () => {
  const src = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  // Seit dem 30.11.2026 (lib/planAnstoss.ts): die bedingte Reservierung gilt nur noch fuer den
  // Anstoss aus einem FREMDEN Konto (Trainingspartner). Der eigene wird nie verworfen, nur
  // vermerkt — der Nachlauf in der Route wartet auf einen laufenden Neuaufbau und plant danach.
  // Vorher verwarf die 90-Sekunden-Sperre jeden Klick, waehrend der laufende Neuaufbau seine
  // Eingaben schon gelesen hatte (Konto 9bb8c1ed: ein reiner Velo-, dann ein reiner Laufplan).
  const start = src.indexOf("export function deferPlanRegeneration(");
  const claim = src.indexOf("beanspruchePlanAnstoss(userId, mindestabstandMs)", start);
  const vermerk = src.indexOf("vermerkePlanAnstoss(userId)", start);
  const dispatch = src.indexOf("await dispatchInternal(userId, {", start);
  assert.ok(start >= 0 && claim > start, "die Reservierung des fremden Anstosses fehlt in deferPlanRegeneration");
  assert.ok(vermerk > start, "der eigene Anstoss vermerkt den Versuch");
  assert.ok(dispatch > claim && dispatch > vermerk, "der Anstoss muss NACH Reservierung und Vermerk stehen");
  assert.ok(src.indexOf("mindestabstandMs = 0,", start) > start, "ohne Abstand ist der Anstoss ein eigener");
});
