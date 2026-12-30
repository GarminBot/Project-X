// Wann eine Quelle ZULETZT wirklich etwas geliefert hat.
//
// ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
//
// Bis hierher schrieb lib/sync.ts fuer jeden Anbieter ohne eigene Spur einen
// pauschalen Erfolgs-Eintrag — unabhaengig davon, ob eine einzige Zeile ankam.
// "Erfolgreich" hiess also nur "hat nicht geworfen". Und `letzterSync` wird
// bei JEDEM Lauf ueberschrieben, beantwortet also nur "wie lief der letzte
// Versuch", nie "seit wann kommt nichts mehr".
//
// Belegt am eigenen Betrieb: der Apple-Kalender "Privat" schrieb vom 13.08.
// bis 25.08.2026 keinen Termin mehr (Unique-Key-Verstoss), zwoelf Tage lang.
// Die Spur existierte da schon — sie sah jeden Tag frisch aus.
//
// Diese Pruefung haelt die Unterscheidung fest, an der das haengt: ein Lauf
// OHNE Daten darf den Lieferzeitstempel NICHT auffrischen. Sonst zeigt er
// dasselbe wie lastSyncedAt, naemlich den Versuch, und ist wertlos.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── NUR GEGEN DIE LOKALE DATENBANK ─────────────────────────────────────────
// In diesem Projekt hat ein Test schon einmal in die PRODUKTIONS-Datenbank
// geschrieben. Diese Pruefung legt Konten an und wieder ab.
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
after(() => db.$client.end?.());
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { merkeSyncSpur, leseSyncSpur, leseLieferung, getConnection, upsertConnection } =
  await import("../lib/repo.ts");

async function konto() {
  const email = `lieferung-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Lieferung" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

async function weg(userId) {
  await db.delete(users).where(eq(users.id, userId));
}

test("ein Lauf MIT Daten setzt die Lieferung, ein Lauf OHNE laesst sie stehen", async () => {
  const userId = await konto();
  try {
    await upsertConnection(userId, "strava", { externalId: "1" });

    // 1) Erster Lauf liefert etwas.
    await merkeSyncSpur(userId, "strava", [{ name: "Abruf", ergebnis: "3 Datensätze" }], 3);
    let conn = await getConnection(userId, "strava");
    const erste = leseLieferung(conn.meta);
    assert.ok(erste, "nach einem Lauf mit Daten muss eine Lieferung stehen");
    assert.equal(erste.anzahl, 3);

    // 2) Zweiter Lauf liefert NICHTS. Der Lieferzeitstempel darf sich nicht
    //    bewegen — genau das ist der Unterschied zu lastSyncedAt.
    await new Promise((f) => setTimeout(f, 20));
    await merkeSyncSpur(userId, "strava", [{ name: "Abruf", ergebnis: "keine neuen Daten" }], 0);
    conn = await getConnection(userId, "strava");
    const zweite = leseLieferung(conn.meta);
    assert.equal(zweite.at, erste.at, "ein leerer Lauf darf die Lieferung NICHT auffrischen");
    assert.equal(zweite.anzahl, 3, "und auch die Anzahl nicht überschreiben");

    // Die SPUR dagegen muss sich sehr wohl bewegt haben.
    const spur = leseSyncSpur(conn.meta);
    assert.equal(spur.teile[0].ergebnis, "keine neuen Daten");
    assert.notEqual(spur.at, erste.at, "die Spur zeigt immer den jüngsten Lauf");

    // 3) Dritter Lauf liefert wieder — jetzt darf sie sich bewegen.
    await new Promise((f) => setTimeout(f, 20));
    await merkeSyncSpur(userId, "strava", [{ name: "Abruf", ergebnis: "1 Datensätze" }], 1);
    conn = await getConnection(userId, "strava");
    const dritte = leseLieferung(conn.meta);
    assert.notEqual(dritte.at, erste.at, "ein Lauf mit Daten frischt sie auf");
    assert.equal(dritte.anzahl, 1);
  } finally {
    await weg(userId);
  }
});

test("ohne Angabe verhaelt sich merkeSyncSpur exakt wie vorher", async () => {
  // REGRESSION: der vierte Parameter ist optional. Alle Bestandsaufrufer
  // (Kalender-Fruehausstiege, Fehlerpfade) rufen ohne ihn auf und duerfen
  // dadurch keine Lieferung erfinden.
  const userId = await konto();
  try {
    await upsertConnection(userId, "oura", { externalId: "1" });
    await merkeSyncSpur(userId, "oura", [{ name: "Abruf", ergebnis: "durchgelaufen" }]);
    const conn = await getConnection(userId, "oura");
    assert.equal(leseLieferung(conn.meta), null, "ohne Angabe darf keine Lieferung entstehen");
    assert.ok(leseSyncSpur(conn.meta), "die Spur selbst bleibt unveraendert");
  } finally {
    await weg(userId);
  }
});

test("die Lieferung ueberschreibt keine fremden meta-Schluessel", async () => {
  // Read-Merge-Write, dieselbe Falle wie bei chatId (Telegram) und
  // autoPushWorkouts (Garmin): ein vollstaendiges Ersetzen loescht sie still.
  const userId = await konto();
  try {
    await upsertConnection(userId, "garmin", { meta: { autoPushWorkouts: true, fremd: "bleibt" } });
    await merkeSyncSpur(userId, "garmin", [{ name: "Abruf", ergebnis: "9 Datensätze" }], 9);
    const conn = await getConnection(userId, "garmin");
    assert.equal(conn.meta.autoPushWorkouts, true);
    assert.equal(conn.meta.fremd, "bleibt");
    assert.equal(leseLieferung(conn.meta).anzahl, 9);
  } finally {
    await weg(userId);
  }
});

test("ein Fehlerlauf hinterlaesst eine Spur, aber keine Lieferung", async () => {
  const userId = await konto();
  try {
    await upsertConnection(userId, "polar", { externalId: "1" });
    await merkeSyncSpur(userId, "polar", [{ name: "Trainings", ergebnis: "401 abgelaufen", fehler: true }], 0);
    const conn = await getConnection(userId, "polar");
    assert.equal(leseLieferung(conn.meta), null);
    assert.equal(leseSyncSpur(conn.meta).teile[0].fehler, true);
  } finally {
    await weg(userId);
  }
});

// ── DER GRUND, WARUM DIE SIGNATUREN GEAENDERT WURDEN ───────────────────────
//
// Ohne Rueckgabewert der Syncer haette syncAllProviders die Zahl nicht. Ein
// Waechter darauf, damit sie niemand versehentlich wieder auf void setzt —
// dann waere die Anzeige still wieder blind, ohne dass ein Test rot wird.
test("alle Syncer melden zurueck, wieviel sie gespeichert haben", () => {
  const quelle = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
  for (const name of [
    "syncStravaForUser",
    "syncWhoopForUser",
    "syncOuraForUser",
    "syncPolarForUser",
    "syncSuuntoForUser",
  ]) {
    assert.match(
      quelle,
      new RegExp(`export async function ${name}\\(userId: string\\): Promise<number>`),
      `${name} muss die Zahl der gespeicherten Datensätze zurückgeben`,
    );
  }
  assert.match(
    quelle,
    /const SYNCERS: Partial<Record<ConnectionProvider, \(userId: string\) => Promise<number>>>/,
    "die SYNCERS-Tabelle muss Zahlen führen, sonst ist die Anzeige wieder blind",
  );

  const garmin = readFileSync(new URL("../lib/garminOffiziell.ts", import.meta.url), "utf8");
  assert.match(garmin, /export async function syncGarminOffiziell\(userId: string\): Promise<number>/);
  const kalender = readFileSync(new URL("../lib/calendar/sync.ts", import.meta.url), "utf8");
  assert.match(kalender, /export async function syncCalendarForUser\([^)]*\): Promise<number>/);
});

// Der pauschale Erfolgs-Eintrag darf nicht zurueckkommen. Geprueft wird auf
// die AUSFUEHRBARE Zeile, nicht auf den blossen Text: die Begruendung im
// Kommentar zitiert den alten Eintrag woertlich, und ein reiner Textvergleich
// wuerde daran haengenbleiben (bei der ersten Fassung dieses Tests genau so
// passiert — die Diagnose mass das Falsche).
test("kein Anbieter meldet mehr pauschal Erfolg", () => {
  for (const datei of ["../lib/sync.ts", "../lib/actions.ts"]) {
    const zeilen = readFileSync(new URL(datei, import.meta.url), "utf8").split(/\r?\n/);
    const treffer = zeilen.filter(
      (z) => !z.trimStart().startsWith("//") && /ergebnis:\s*"erfolgreich"/.test(z),
    );
    assert.deepEqual(
      treffer,
      [],
      `${datei}: "erfolgreich" ohne Bezug zur gelieferten Menge war die Ursache des stillen Ausfalls`,
    );
  }
});
