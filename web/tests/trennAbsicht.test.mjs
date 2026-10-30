// Darf der Coach eine Verbindung trennen? (lib/engines/trennAbsicht.ts)
//
// Trennen loescht alle Aktivitaeten und Werte der Quelle. Am 26.09.2026 bat
// Noe nur darum, den Dienstagnachmittag als freien Slot zu vermerken — der
// Coach trennte im selben Zug Strava, und die Daten waren weg.
//
// Erster Teil: die Regel. Zweiter Teil: der echte Werkzeug-Weg
// (dispatchCoachTool) gegen die lokale Datenbank.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const { trennenVerlangt } = await import("../lib/engines/trennAbsicht.ts");

const WARNUNG = "Soll ich Strava wirklich trennen? Das löscht alle Strava-Aktivitäten und Werte — nicht rückgängig zu machen.";
const SLOT = "Klar — den Dienstagnachmittag halte ich ab jetzt frei für Sport.";

test("Noes Fall: keine Warnung vorher — nie trennen, egal was er schreibt", () => {
  assert.equal(trennenVerlangt("strava", "Kannst du den Dienstagnachmittag als freien Slot vermerken?", SLOT), false);
  assert.equal(trennenVerlangt("strava", "Trenn bitte Strava", SLOT), false, "auch auf Wunsch erst warnen");
});

test("nach der Warnung: Zustimmung oder ausdrueckliches Trennen", () => {
  assert.equal(trennenVerlangt("strava", "Ja", WARNUNG), true);
  assert.equal(trennenVerlangt("strava", "ja, mach das", WARNUNG), true);
  assert.equal(trennenVerlangt("strava", "Trenn Strava", WARNUNG), true);
  assert.equal(trennenVerlangt("strava", "👍", WARNUNG), true);
});

test("nach der Warnung: Nein, Zoegern und Fragen trennen nicht", () => {
  assert.equal(trennenVerlangt("strava", "Nein, lass es", WARNUNG), false);
  assert.equal(trennenVerlangt("strava", "ok aber lösch nichts", WARNUNG), false);
  assert.equal(trennenVerlangt("strava", "Warte, ich überleg es mir", WARNUNG), false);
  assert.equal(trennenVerlangt("strava", "Soll ich Strava trennen?", WARNUNG), false);
  assert.equal(trennenVerlangt("strava", "Wie läuft das morgen mit dem Training?", WARNUNG), false);
});

test("die Warnung muss die Quelle UND das Loeschen beim Trennen nennen", () => {
  // Gewarnt wurde vor Strava, getrennt werden soll Garmin.
  assert.equal(trennenVerlangt("garmin", "Ja", WARNUNG), false);
  // "weg" ist keine Warnung vor dem Trennen.
  assert.equal(trennenVerlangt("strava", "ok", "Die Strava-Einheit von gestern ist weg, ich habe sie nicht mehr."), false);
  assert.equal(trennenVerlangt("strava", "ok", "Strava ist verbunden und liefert sauber."), false);
});

test("Zoegern, Vorbehalt und Fragen sind kein Ja (unabhaengige Pruefung, 30.10.)", () => {
  for (const a of [
    "Ok, ich überlege es mir noch",
    "Ja, aber erst nächste Woche",
    "Gerne, wenn dabei keine Daten verloren gehen",
    "Und soll ich Strava trennen?",
    "Was meinst du, soll ich Strava trennen?",
    "🎤 Soll ich Strava trennen?",
  ]) {
    assert.equal(trennenVerlangt("strava", a, WARNUNG), false, a);
  }
  assert.equal(trennenVerlangt("strava", "🎤 Ja, mach das", WARNUNG), true, "das Praefix der Sprachnachricht stoert die Zustimmung nicht");
});

test("keine Warnung: Loeschen in anderem Sinn oder verneint", () => {
  const anderes = "Ich habe die doppelte Strava-Einheit gelöscht. Deine Garmin-Verbindung liefert jetzt alles.";
  assert.equal(trennenVerlangt("strava", "Bitte trag mir den Dienstag als frei ein", anderes), false);
  assert.equal(trennenVerlangt("strava", "ja", anderes), false);
  assert.equal(trennenVerlangt("strava", "ok danke", "Verbinde Strava einfach neu, dabei wird nichts gelöscht."), false);
  assert.equal(trennenVerlangt("strava", "ja", "Strava zu trennen würde nichts löschen."), false);
});

// ── Der echte Werkzeug-Weg ───────────────────────────────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, memoryEntries } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { dispatchCoachTool } = await import("../lib/coachTools.ts");
const { addCoachMessage } = await import("../lib/repo.ts");

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function athletMitStrava() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `trennen-${id}@test.invalid`, name: "Noe" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "strava", externalId: "s-1" });
  return id;
}
const stravaDa = async (id) =>
  (await db.select().from(connections).where(and(eq(connections.userId, id), eq(connections.provider, "strava")))).length === 1;
const trennAufruf = (input) => ({ type: "tool_use", id: "t1", name: "update_athlete_settings", input });

test("dispatchCoachTool: ohne Warnung bleibt Strava verbunden, der Rest des Aufrufs laeuft", async () => {
  const id = await athletMitStrava();
  await addCoachMessage(id, "assistant", SLOT);
  await addCoachMessage(id, "user", "Kannst du den Dienstagnachmittag als freien Slot vermerken?");
  const r = await dispatchCoachTool(id, trennAufruf({ verbindungTrennen: "strava" }), "Kannst du den Dienstagnachmittag als freien Slot vermerken?");
  assert.match(r, /ABGELEHNT/);
  assert.equal(await stravaDa(id), true, "Strava wurde trotzdem getrennt");
});

test("dispatchCoachTool: nach Warnung und Ja wird getrennt", async () => {
  const id = await athletMitStrava();
  await addCoachMessage(id, "assistant", WARNUNG);
  await addCoachMessage(id, "user", "Ja");
  const r = await dispatchCoachTool(id, trennAufruf({ verbindungTrennen: "strava" }), "Ja");
  assert.doesNotMatch(r, /ABGELEHNT/, r);
  assert.equal(await stravaDa(id), false, "Strava ist noch verbunden");
});

test("dispatchCoachTool: die Begruendung eines abgelehnten Trennens landet nicht im Gedaechtnis", async () => {
  const id = await athletMitStrava();
  await addCoachMessage(id, "assistant", SLOT);
  await addCoachMessage(id, "user", "Trenn bitte Strava, das doppelt alles");
  const r = await dispatchCoachTool(
    id,
    trennAufruf({ verbindungTrennen: "strava", reasoning: "Strava-Verbindung wird getrennt (Duplikate mit Garmin)" }),
    "Trenn bitte Strava, das doppelt alles",
  );
  assert.match(r, /ABGELEHNT/);
  assert.equal(await stravaDa(id), true);
  const gedaechtnis = await db.select().from(memoryEntries).where(eq(memoryEntries.userId, id));
  assert.ok(!gedaechtnis.some((g) => /getrennt/i.test(g.content)), JSON.stringify(gedaechtnis.map((g) => g.content)));
});
