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
  assert.match(t, /https:\/\/sniixx\.com\/verbindungen/);
  // Strava liefert dem Coach nichts (lib/stravaGrenze.ts): er plant also nicht «ohne» etwas.
  assert.doesNotMatch(t, /plane/);
  const garmin = ausfallText(
    quellenAusfall("garmin", { fehlerSeit: iso(T0 - 2 * 24 * H), letzterSync: { at: iso(T0), teile: [{ name: "Abruf", ergebnis: "401", fehler: true }] } }, T0),
    "https://sniixx.com/verbindungen",
  );
  assert.match(garmin, /plane derweil ohne deine neuen Trainings/);
  const apple = ausfallText(quellenAusfall("apple_health", { syncApp: { letzterLauf: { at: iso(T0 - 3 * 24 * H) } } }, T0), "https://x/verbindungen");
  assert.match(apple, /Sync-App/);
  // „Beta-Build“ bis zum 29.10.2026: Apple Health ist kein Beta (Fynn), der
  // Weg ist TestFlight — und dessen Versionen laufen nach 90 Tagen ab.
  assert.match(apple, /TestFlight-Version abgelaufen/);
});

// Entscheid 17.11.2026 (ueber die Koordination): nach dem Ende der Probezeit plant der Coach
// nicht mehr, «ich plane derweil» waere falsch. Ruht auch der Sync, holt niemand etwas ab.
const PROBEZEIT_AN = { COACH_PROBEZEIT_AKTIV: "1" };
const ANKER = { setupCompletedAt: "2026-11-06T10:00:00Z", registriertAm: "2026-11-06T09:00:00Z", timezone: "Europe/Zurich" };

test("nach der Probezeit: ohne «ich plane derweil», solange der Sync laeuft; ruht er auch, keine Meldung", async () => {
  const { probezeitLage, syncRuht, modellRuht } = await import("../lib/probezeit.ts");
  const { ausfallMeldungFuer } = await import("../lib/quellenAusfall.ts");
  const art = (lage, env = PROBEZEIT_AN) => ausfallMeldungFuer(lage, { syncRuht: syncRuht(lage, env), modellRuht: modellRuht(lage, env) });
  // 14 Tage ab dem 06.11. (Tag 14 ist der 19.11.), der Sync laeuft 14 Tage weiter (bis 03.12.).
  assert.equal(art(probezeitLage({ ...ANKER, heute: "2026-11-10" })), "voll", "in der Probezeit wie bisher");
  assert.equal(art(probezeitLage({ ...ANKER, heute: "2026-11-25" })), "ohne-planung");
  assert.equal(art(probezeitLage({ ...ANKER, heute: "2026-12-10" })), "keine");
  assert.equal(art(probezeitLage({ ...ANKER, heute: "2026-12-10" }), {}), "voll", "ohne den Schalter ruht nichts");
  assert.equal(ausfallMeldungFuer(null, { syncRuht: false, modellRuht: false }), "voll", "Anker nicht lesbar: wie bisher");

  const garmin = quellenAusfall("garmin", { fehlerSeit: iso(T0 - 2 * 24 * H), letzterSync: { at: iso(T0), teile: [{ name: "Abruf", ergebnis: "401", fehler: true }] } }, T0);
  const apple = quellenAusfall("apple_health", { syncApp: { letzterLauf: { at: iso(T0 - 3 * 24 * H) } } }, T0);
  const hc = quellenAusfall("health_connect", { syncApp: { letzterLauf: { at: iso(T0 - 3 * 24 * H) } } }, T0);
  for (const a of [garmin, apple, hc]) {
    const mit = ausfallText(a, "https://x/verbindungen");
    const ohne = ausfallText(a, "https://x/verbindungen", { coachPlant: false });
    assert.match(mit, /plane derweil/, a.provider);
    assert.doesNotMatch(ohne, /plane/i, a.provider);
    assert.match(ohne, /https:\/\/x\/verbindungen/, a.provider);
    assert.equal(ohne.split("\n\n").length, mit.split("\n\n").length, `${a.provider}: nur der Satz faellt weg, kein Absatz`);
  }
});

// 26.12.2026: «Ich plane derweil ohne deine neuen Trainings, deinen Schlaf und deinen Ruhepuls» ging an einen
// Athleten, dessen Uhr alles weiter lieferte. Und auf «Öffne die App einmal» oeffnete er Apple Health.
test("stumme Sync-App: der Satz zum Plan nennt nur, was wirklich fehlt, und die App steht mit Namen da", () => {
  const apple = quellenAusfall("apple_health", { syncApp: { letzterLauf: { at: iso(T0 - 3 * 24 * H) } } }, T0);
  const text = (weiterhin, opts = {}) => ausfallText(apple, "https://x/verbindungen", { weiterhin, ...opts });
  const alles = text({ trainings: true, schlaf: true, ruhepuls: true, von: ["Garmin"] });
  assert.match(alles, /mehr geschickt\. Am Plan ändert das nichts: Trainings, Schlaf und Ruhepuls kommen weiter von Garmin\.\n/);
  assert.doesNotMatch(alles, /plane derweil/);
  assert.match(text({ trainings: true, schlaf: true, ruhepuls: true, von: ["Garmin", "Oura"] }), /kommen weiter von Garmin und Oura\./);
  assert.match(text({ trainings: false, schlaf: true, ruhepuls: true, von: ["Oura"] }), /geschickt\. Ich plane derweil ohne deine neuen Trainings\.\n/);
  assert.match(text({ trainings: true, schlaf: false, ruhepuls: false, von: ["Wahoo"] }), /Ich plane derweil ohne deinen Schlaf und deinen Ruhepuls\.\n/);
  for (const nichts of [null, undefined, { trainings: false, schlaf: false, ruhepuls: false, von: [] }])
    assert.match(text(nichts), /Ich plane derweil ohne deine neuen Trainings, deinen Schlaf und deinen Ruhepuls\.\n/);
  assert.doesNotMatch(text({ trainings: true, schlaf: true, ruhepuls: true, von: ["Garmin"] }, { coachPlant: false }), /Plan ändert|plane/);
  assert.match(alles, /Öffne die App Sniixx Sync einmal, nicht Apple Health/);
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

test("Tick: schweigt nur die Sync-App, sagt die Meldung, was die Uhr weiter liefert — Handeingaben und eine kaputte Uhr zaehlen nicht", async () => {
  const { healthMetrics, activities } = await import("../db/schema.ts");
  const jetzt = Date.now();
  const tag = (n) => iso(jetzt - n * 24 * H).slice(0, 10);
  const lauf = async ({ garminMeta = {}, werte = [], trainings = [] }) => {
    const id = await konto();
    try {
      await db.insert(connections).values([
        { userId: id, provider: "apple_health", externalId: `a-${id}`, meta: { syncApp: { letzterLauf: { at: iso(jetzt - 3 * 24 * H), samples: 5, app: "1.0 (7)" } } } },
        { userId: id, provider: "garmin", externalId: `g-${id}`, meta: garminMeta },
      ]);
      if (werte.length) await db.insert(healthMetrics).values(werte.map((w) => ({ userId: id, ...w })));
      if (trainings.length) await db.insert(activities).values(trainings.map((t) => ({ userId: id, title: "Lauf", type: "Lauf", distanceKm: 8, durationMin: 45, externalId: `t-${randomUUID()}`, ...t })));
      const r = await pruefeQuellenAusfall({ userId: id, stunde: 10, einrichtungFertig: true, jetzt });
      assert.deepEqual(r.map((x) => x.provider), ["apple_health"], JSON.stringify(r));
      const [m] = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
      return m.content;
    } finally {
      await db.delete(users).where(eq(users.id, id));
    }
  };
  const uhr = { source: "Garmin", date: tag(1), sleepHours: 7.2, restingHr: 50 };
  const gelaufen = { source: "Garmin", date: tag(12) };
  const OHNE_ALLES = /plane derweil ohne deine neuen Trainings, deinen Schlaf und deinen Ruhepuls\./;

  assert.match(await lauf({ werte: [uhr], trainings: [gelaufen] }), /Am Plan ändert das nichts: Trainings, Schlaf und Ruhepuls kommen weiter von Garmin\./);
  // Der Tag des letzten Pakets zaehlt nicht: seither muss etwas gekommen sein.
  assert.match(await lauf({ werte: [{ ...uhr, date: tag(3) }], trainings: [gelaufen] }), /plane derweil ohne deinen Schlaf und deinen Ruhepuls\./);
  assert.match(await lauf({ werte: [uhr], trainings: [{ ...gelaufen, date: tag(40) }] }), /plane derweil ohne deine neuen Trainings\./);
  assert.match(await lauf({ werte: [{ ...uhr, source: "Manuell" }, { ...uhr, source: "Apple Health", date: tag(2) }], trainings: [{ ...gelaufen, source: "Manuell" }, { ...gelaufen, source: "Strava" }] }), OHNE_ALLES);
  assert.match(await lauf({ garminMeta: { fehlerSeit: iso(jetzt - 2 * H) }, werte: [uhr], trainings: [gelaufen] }), OHNE_ALLES);
});

test("Tick nach der Probezeit: die Meldung ohne «ich plane derweil», bei ruhendem Sync keine", async () => {
  const { probezeitLage } = await import("../lib/probezeit.ts");
  const id = await konto();
  try {
    await db.insert(connections).values({ userId: id, provider: "garmin", externalId: "g1" });
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Garmin-Sitzung abgelaufen — bitte neu verbinden.", fehler: true }]);
    const spaeter = Date.parse(leseFehlerSeit(await meta(id, "garmin"))) + (AUSFALL_STUNDEN + 1) * H;
    const lauf = (heute) =>
      pruefeQuellenAusfall({
        userId: id,
        stunde: 10,
        einrichtungFertig: true,
        jetzt: spaeter,
        probezeit: { lage: probezeitLage({ ...ANKER, heute }), env: PROBEZEIT_AN },
      });
    const chat = () => db.select().from(coachMessages).where(eq(coachMessages.userId, id));

    assert.deepEqual(await lauf("2026-12-10"), [], "ruht der Sync, entfaellt die Meldung");
    assert.equal((await chat()).length, 0);

    const r = await lauf("2026-11-25");
    assert.equal(r.length, 1, JSON.stringify(r));
    const [nachricht] = await chat();
    assert.match(nachricht.content, /Seit gestern kommt von \*\*Garmin\*\* nichts mehr an/);
    assert.doesNotMatch(nachricht.content, /plane/i);
    assert.match(nachricht.content, /verbinde Garmin neu/);
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Tick nach der Probezeit mit Sniixx in KI-Apps: der Sync laeuft weiter, also kommt die Meldung, ohne «ich plane derweil»", async () => {
  const { probezeitLage } = await import("../lib/probezeit.ts");
  const { mcpKonten } = await import("../db/schema.ts");
  // Die Coach-Probezeit ist auch in der Datenbank vorbei, sonst zaehlte der
  // Zugang als «im Coach inbegriffen» und hielte den Sync nicht wach.
  const vor60 = new Date(Date.now() - 60 * 24 * H);
  const id = randomUUID();
  await db.insert(users).values({ id, email: `ausfall-ki-${id}@test.invalid`, name: "Kim KI", createdAt: new Date("2026-10-01T08:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", setupCompletedAt: vor60 });
  try {
    await db.insert(connections).values({ userId: id, provider: "garmin", externalId: "g1" });
    await merkeSyncSpur(id, "garmin", [{ name: "Abruf", ergebnis: "Garmin-Sitzung abgelaufen — bitte neu verbinden.", fehler: true }]);
    const spaeter = Date.parse(leseFehlerSeit(await meta(id, "garmin"))) + (AUSFALL_STUNDEN + 1) * H;
    const lauf = () =>
      pruefeQuellenAusfall({
        userId: id,
        stunde: 10,
        einrichtungFertig: true,
        jetzt: spaeter,
        // Am 10.12. ruht der Sync ohne KI-Apps (der Test darueber).
        probezeit: { lage: probezeitLage({ ...ANKER, heute: "2026-12-10" }), env: PROBEZEIT_AN },
      });

    assert.deepEqual(await lauf(), [], "ohne Zugang fuer KI-Apps ruht der Sync, keine Meldung");

    // Die Probezeit fuer KI-Apps seit zwei Tagen haelt den Sync wach (lib/mcp/zugang.ts mcpHaeltSyncWach).
    await db.insert(mcpKonten).values({ userId: id, probeAb: new Date(Date.now() - 2 * 24 * H) });
    const r = await lauf();
    assert.equal(r.length, 1, `der Sync laeuft fuer die KI-App, also braucht der Athlet die Meldung: ${JSON.stringify(r)}`);
    const [nachricht] = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
    assert.match(nachricht.content, /verbinde Garmin neu/);
    assert.doesNotMatch(nachricht.content, /plane/i, "der Coach pausiert, er plant nichts");
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});
