// Tote Datenquelle → Meldung an den Athleten (lib/quellenAusfall.ts).
//
// Erst die Regel rein (Uhr gestellt, keine Datenbank), dann der Stempel
// `fehlerSeit`, den merkeSyncSpur fuehrt (gegen die lokale Datenbank), dann
// der ganze Weg: Sync-Spur → Tick → Chat, einmal je Ausfall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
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
delete process.env.RESEND_API_KEY;
delete process.env.TELEGRAM_BOT_TOKEN;

const { quellenAusfall, ausfallText, pruefeQuellenAusfall, AUSFALL_STUNDEN, SYNC_APP_STILL_STUNDEN } = await import("../lib/quellenAusfall.ts");

const H = 3_600_000;
const T0 = Date.parse("2026-09-21T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();

// ── Die Regel ───────────────────────────────────────────────────────────────

test("Abruf-Quelle: gemeldet erst, wenn der Ausfall AUSFALL_STUNDEN alt ist — mit dem letzten Fehlertext", () => {
  const meta = (seitStunden) => ({
    fehlerSeit: iso(T0 - seitStunden * H),
    letzterSync: { at: iso(T0 - 5 * 60_000), teile: [{ name: "Abruf", ergebnis: "Garmin-Sitzung abgelaufen — bitte neu verbinden.", fehler: true }] },
  });
  assert.equal(quellenAusfall("garmin", meta(AUSFALL_STUNDEN - 1), T0), null, "ein Ausfall von 23 Stunden ist noch keine Nachricht");
  const a = quellenAusfall("garmin", meta(AUSFALL_STUNDEN), T0);
  assert.ok(a, "nach 24 Stunden fehlt die Meldung");
  assert.equal(a.art, "abruf");
  assert.equal(a.name, "Garmin");
  assert.equal(a.seit, iso(T0 - AUSFALL_STUNDEN * H), "der Schluessel ist der Beginn des Ausfalls");
  assert.equal(a.seitText, "gestern");
  assert.match(a.fehler, /Sitzung abgelaufen/);
  assert.equal(quellenAusfall("garmin", meta(3 * 24), T0).seitText, "seit 3 Tagen");
});

test("ohne fehlerSeit keine Meldung — auch wenn die Spur einen Fehler zeigt (ein Teil hat geliefert)", () => {
  const meta = { letzterSync: { at: iso(T0), teile: [{ name: "Trainings", ergebnis: "2 Einheiten" }, { name: "Schlaf", ergebnis: "401", fehler: true }] } };
  assert.equal(quellenAusfall("polar", meta, T0), null);
  assert.equal(quellenAusfall("polar", null, T0), null);
});

test("Kalender und Messenger sind keine Datenquellen: kein Ausfall, egal was in der Spur steht", () => {
  const meta = { fehlerSeit: iso(T0 - 10 * 24 * H), letzterSync: { at: iso(T0), teile: [{ name: "Abruf", ergebnis: "kaputt", fehler: true }] } };
  for (const p of ["google_calendar", "apple_calendar", "ics", "telegram", "intervals"]) {
    assert.equal(quellenAusfall(p, meta, T0), null, p);
  }
});

test("Apple Health: die Stille der Sync-App zaehlt, ab SYNC_APP_STILL_STUNDEN; nie ein Paket = kein Ausfall", () => {
  const meta = (stunden) => ({ syncApp: { letzterLauf: { at: iso(T0 - stunden * H), samples: 12, app: "1.0 (7)" } } });
  assert.equal(quellenAusfall("apple_health", meta(SYNC_APP_STILL_STUNDEN - 1), T0), null);
  const a = quellenAusfall("apple_health", meta(SYNC_APP_STILL_STUNDEN), T0);
  assert.ok(a);
  assert.equal(a.art, "sync-app");
  assert.equal(a.fehler, null);
  assert.equal(a.seit, iso(T0 - SYNC_APP_STILL_STUNDEN * H));
  assert.equal(quellenAusfall("apple_health", { syncApp: {} }, T0), null, "Einrichtung laeuft — das ist kein Ausfall");
});

test("der Text nennt Quelle, Dauer, Grund und den Weg — und sagt, dass der Coach derweil blind plant", () => {
  const a = quellenAusfall(
    "strava",
    { fehlerSeit: iso(T0 - 2 * 24 * H), letzterSync: { at: iso(T0), teile: [{ name: "Abruf", ergebnis: "401 Unauthorized", fehler: true }] } },
    T0,
  );
  const t = ausfallText(a, "https://sniixx.com/verbindungen");
  assert.match(t, /^⚠️ Seit 2 Tagen kommt von \*\*Strava\*\* nichts mehr an/);
  assert.match(t, /401 Unauthorized/);
  assert.match(t, /ohne deine neuen Trainings/);
  assert.match(t, /https:\/\/sniixx\.com\/verbindungen/);
  const apple = ausfallText(quellenAusfall("apple_health", { syncApp: { letzterLauf: { at: iso(T0 - 3 * 24 * H) } } }, T0), "https://x/verbindungen");
  assert.match(apple, /Sync-App/);
  // „Beta-Build“ bis zum 29.10.2026: Apple Health ist kein Beta (Fynn), der
  // Weg ist TestFlight — und dessen Versionen laufen nach 90 Tagen ab.
  assert.match(apple, /TestFlight-Version abgelaufen/);
});

// ── Der Stempel, gegen die Datenbank ────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, coachMessages, sentNotifications } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { merkeSyncSpur, leseFehlerSeit, getConnectionOhneToken } = await import("../lib/repo.ts");

async function konto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `ausfall-${id}@test.invalid`, name: "Ada Ausfall" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const meta = async (id, provider) => (await getConnectionOhneToken(id, provider))?.meta ?? null;

test("fehlerSeit: gesetzt beim ersten Lauf ohne jeden Erfolg, gehalten beim zweiten, geloescht vom ersten gelungenen Teil", async () => {
  const id = await konto();
  try {
    await db.insert(connections).values({ userId: id, provider: "garmin", externalId: "g1" });

    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "3 Datensätze" }], 3);
    assert.equal(leseFehlerSeit(await meta(id, "garmin")), null, "ein gelungener Lauf setzt keinen Stempel");

    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Sitzung abgelaufen", fehler: true }]);
    const erster = leseFehlerSeit(await meta(id, "garmin"));
    assert.ok(erster, "der erste Fehl-Lauf setzt den Stempel");

    await new Promise((r) => setTimeout(r, 20));
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Sitzung abgelaufen", fehler: true }]);
    assert.equal(leseFehlerSeit(await meta(id, "garmin")), erster, "der zweite Fehl-Lauf darf den Beginn nicht verschieben");

    // Teilerfolg: ein Teil liefert, einer scheitert — das ist kein Ausfall.
    await merkeSyncSpur(id, "garmin", [{ name: "Trainings", ergebnis: "1 Einheit" }, { name: "Schlaf", ergebnis: "kaputt", fehler: true }], 1);
    assert.equal(leseFehlerSeit(await meta(id, "garmin")), null, "ein gelungener Teil beendet den Ausfall");
    // Die uebrigen Schluessel bleiben erhalten (flacher Merge).
    assert.ok((await meta(id, "garmin")).letzteLieferung, "letzteLieferung ging beim Loeschen des Stempels verloren");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

// ── Der ganze Weg ───────────────────────────────────────────────────────────

test("Tick: eine seit gestern tote Garmin-Verbindung landet EINMAL im Chat — nicht nachts, nicht waehrend der Einrichtung", async () => {
  const id = await konto();
  try {
    await db.insert(connections).values({ userId: id, provider: "garmin", externalId: "g1" });
    await db.insert(connections).values({ userId: id, provider: "strava", externalId: "s1" });
    // Garmin tot, Strava gesund — die Regel muss sie auseinanderhalten.
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Garmin-Sitzung abgelaufen — bitte neu verbinden.", fehler: true }]);
    await merkeSyncSpur(id, "strava", [{ name: "Abruf", ergebnis: "keine neuen Daten" }]);
    const seit = leseFehlerSeit(await meta(id, "garmin"));
    const spaeter = Date.parse(seit) + (AUSFALL_STUNDEN + 1) * H;

    const nachts = await pruefeQuellenAusfall({ userId: id, stunde: 3, einrichtungFertig: true, jetzt: spaeter });
    assert.deepEqual(nachts, [], "um drei Uhr nachts darf nichts rausgehen");
    const einrichtung = await pruefeQuellenAusfall({ userId: id, stunde: 10, einrichtungFertig: false, jetzt: spaeter });
    assert.deepEqual(einrichtung, [], "waehrend der Einrichtung nichts");
    const zuFrueh = await pruefeQuellenAusfall({ userId: id, stunde: 10, einrichtungFertig: true, jetzt: Date.parse(seit) + 2 * H });
    assert.deepEqual(zuFrueh, [], "nach zwei Stunden ist es kein Ausfall");

    const r = await pruefeQuellenAusfall({ userId: id, stunde: 10, einrichtungFertig: true, jetzt: spaeter });
    assert.equal(r.length, 1, JSON.stringify(r));
    assert.equal(r[0].provider, "garmin");
    assert.equal(r[0].status, "nur-chat");
    const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
    assert.equal(chat.length, 1);
    assert.match(chat[0].content, /Seit gestern kommt von \*\*Garmin\*\* nichts mehr an/);
    assert.match(chat[0].content, /Sitzung abgelaufen/);
    assert.match(chat[0].content, /sniixx\.com\/verbindungen/);

    // Zweiter Tick, gleicher Ausfall: nichts Neues.
    const zwei = await pruefeQuellenAusfall({ userId: id, stunde: 11, einrichtungFertig: true, jetzt: spaeter + H });
    assert.deepEqual(zwei, []);
    assert.equal((await db.select().from(coachMessages).where(eq(coachMessages.userId, id))).length, 1);
    const [n] = await db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, "quelle-ausfall")));
    assert.equal(n.dedupKey, `garmin:${seit}`);
    assert.ok(n.confirmedAt);

    // Neu verbunden, wieder tot: neuer Stempel, neue Meldung.
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "5 Datensätze" }], 5);
    await new Promise((r) => setTimeout(r, 20));
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Sitzung abgelaufen", fehler: true }]);
    const seit2 = leseFehlerSeit(await meta(id, "garmin"));
    assert.notEqual(seit2, seit);
    const drei = await pruefeQuellenAusfall({ userId: id, stunde: 12, einrichtungFertig: true, jetzt: Date.parse(seit2) + (AUSFALL_STUNDEN + 1) * H });
    assert.equal(drei.length, 1, "ein neuer Ausfall verdient eine neue Meldung");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
