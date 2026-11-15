// Ohne Garmin-Verbindung gibt es keinen Garmin-Push — und keine Einheit, die
// "Garmin-Sitzung abgelaufen" traegt. Mit einer abgelaufenen Sitzung dagegen
// schon: dort stimmt die Meldung.
//
// Am 29.10.2026 gefunden: Sabrina hat nur Apple Health verbunden. Der
// Sammel-Push lief trotzdem (nach einem Neuaufbau mit forcePush), fand kein
// Token und schrieb an sieben Einheiten "Garmin-Sitzung abgelaufen — bitte auf
// /verbindungen neu mit Benutzername/Passwort verbinden". /plan zeigte das rot
// mit "Erneut versuchen", ihr Tippen darauf kostete zwei Modellaufrufe fuer
// die Uhr-Schritte, und der Morgengruss bat sie, eine Verbindung neu
// anzumelden, die es nie gab.
//
// Die Garmin-Sitzung ist eine Attrappe (globalThis.__garminSitzung, siehe
// tests/hook.mjs), die hier mitzaehlt: ohne Verbindung darf sie nie gefragt werden.
import { test, after } from "node:test";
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
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq, inArray } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const gw = await import("../lib/garminWorkouts.ts");
const { hatGarminVerbindung } = await import("../lib/repo.ts");

const echtesFetch = globalThis.fetch;
let netz = [];
globalThis.fetch = async (url) => {
  netz.push(String(url));
  throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
};
let sitzungen = 0;
globalThis.__garminSitzung = async () => {
  sitzungen++;
  return { error: "Garmin-Sitzung abgelaufen — bitte auf /verbindungen neu mit Benutzername/Passwort verbinden." };
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  delete globalThis.__garminSitzung;
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
});

const heute = todayIsoZurich();
// Der Sammel-Push schreibt nur den genauen Teil des Plans auf die Uhr, und der endet am
// Sonntag (lib/planFenster.ts): "morgen" lag sonntags ausserhalb, und der Test mit der
// abgelaufenen Sitzung war rot. Der Anker sagt, die naechste Woche sei geplant — der
// Zustand jedes Kontos ab Sonntagabend —, dann liegt morgen an jedem Wochentag im Fenster.
const { sonntagDerWoche, wochenplanungAb } = await import("../lib/planFenster.ts");
const NAECHSTE_WOCHE_GEPLANT = wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1));
const ABGELAUFEN = "Garmin-Sitzung abgelaufen — bitte auf /verbindungen neu mit Benutzername/Passwort verbinden.";

async function konto({ garmin = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `ohnegarmin-${id}@example.invalid`, name: "Sabrina" });
  await db.insert(athleteProfiles).values({ userId: id, timezone: "Europe/Zurich", planLastRegeneratedAt: NAECHSTE_WOCHE_GEPLANT });
  await db.insert(connections).values({ userId: id, provider: "apple_health" });
  if (garmin === "zugang") await db.insert(connections).values({ userId: id, provider: "garmin", accessTokenEnc: "test-zugang" });
  // So legt setGarminAutoPush eine Zeile an, wenn es noch keine gibt: ohne Token.
  if (garmin === "ohne-token") await db.insert(connections).values({ userId: id, provider: "garmin", meta: { autoPushWorkouts: true } });
  return id;
}

async function zeile(userId, werte) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({
      userId,
      date: heute,
      day: "Do",
      title: "Gehen (morgens)",
      detail: "40 Minuten zuegig gehen.",
      watchEligible: true,
      watchStatus: "pending_approval",
      ...werte,
    })
    .returning();
  return r;
}
const lies = async (id) => (await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)))[0];

test("verbunden heisst: es gibt eine Garmin-Zeile — auch ohne Token (abgelaufene Sitzung)", async () => {
  assert.equal(await hatGarminVerbindung(await konto()), false);
  // Das SDK loescht beim Abmelden nach einem 401 das Token, die Zeile bleibt.
  assert.equal(await hatGarminVerbindung(await konto({ garmin: "ohne-token" })), true);
  assert.equal(await hatGarminVerbindung(await konto({ garmin: "zugang" })), true);
});

test("Sammel-Push ohne Garmin: keine Sitzung, kein Fehlschlag — alte Fehlschlaege zurueck auf 'bereit'", async () => {
  sitzungen = 0;
  netz = [];
  const uid = await konto();
  const bereit = await zeile(uid, {});
  const falsch = await zeile(uid, { date: shiftIsoDate(heute, 1), watchStatus: "push_failed", watchPushError: ABGELAUFEN, watchPushAttempts: 1 });

  await gw.pushEligibleWorkoutsToWatch(uid);

  assert.equal(sitzungen, 0, "Garmin darf nicht gefragt werden");
  assert.deepEqual(netz, []);
  const b = await lies(bereit.id);
  assert.equal(b.watchStatus, "pending_approval");
  assert.equal(b.watchPushAttempts, 0);
  const f = await lies(falsch.id);
  assert.equal(f.watchStatus, "pending_approval", "der Fehlschlag muss weg");
  assert.equal(f.watchPushError, null);
  assert.equal(f.watchPushAttempts, 0, "verbindet sie spaeter Garmin, zaehlen die Versuche von vorn");
});

test("abgelaufene Sitzung (Zeile ohne Token): der Push wird versucht, und die Meldung bleibt stehen — sie stimmt dort", async () => {
  sitzungen = 0;
  const uid = await konto({ garmin: "ohne-token" });
  const alt = await zeile(uid, { date: shiftIsoDate(heute, 1), watchStatus: "push_failed", watchPushError: ABGELAUFEN, watchPushAttempts: 1 });
  // Das Aufraeumen des proaktiven Laufs laesst sie in Ruhe ...
  assert.equal(await gw.ohneGarminVerbindung(uid), false);
  assert.equal((await lies(alt.id)).watchStatus, "push_failed");
  // ... und der Sammel-Push versucht es weiter, bis die Versuche aufgebraucht sind.
  await gw.pushEligibleWorkoutsToWatch(uid);
  assert.equal(sitzungen, 1, "mit Verbindung wird Garmin gefragt");
  const n = await lies(alt.id);
  assert.equal(n.watchStatus, "push_failed");
  assert.equal(n.watchPushError, ABGELAUFEN);
  assert.equal(n.watchPushAttempts, 2, "der Zaehler laeuft weiter, damit das Aufhol-Netz zur Ruhe kommt");
});

test("Einzel-Push ohne Garmin: ehrliche Absage, die Zeile bleibt, kein Modellaufruf fuer Uhr-Schritte", async () => {
  sitzungen = 0;
  netz = [];
  const uid = await konto();
  const z = await zeile(uid, {});
  const r = await gw.pushWorkoutToWatch(uid, { ...z, watchPlan: null });
  assert.deepEqual(r, { ok: false, error: gw.OHNE_GARMIN });
  assert.equal(sitzungen, 0);
  assert.deepEqual(netz, [], "ohne Garmin keine Uhr-Schritte vom Modell");
  const n = await lies(z.id);
  assert.equal(n.watchStatus, "pending_approval", "kein Fehlschlag an der Zeile");
  assert.equal(n.watchPushError, null);
  assert.doesNotMatch(gw.OHNE_GARMIN, /abgelaufen|neu .*verbinden/);
});

test("mit Garmin-Verbindung bleibt alles wie bisher: eine tote Sitzung steht an der Zeile", async () => {
  sitzungen = 0;
  const uid = await konto({ garmin: "zugang" });
  const z = await zeile(uid, {});
  await gw.pushEligibleWorkoutsToWatch(uid);
  assert.equal(sitzungen, 1);
  const n = await lies(z.id);
  assert.equal(n.watchStatus, "push_failed");
  assert.equal(n.watchPushError, ABGELAUFEN);
});

test("der proaktive Lauf raeumt auf, BEVOR er Nachrichten schreibt", () => {
  const quelle = readFileSync(new URL("../lib/proactive.ts", import.meta.url), "utf8");
  const aufraeumen = quelle.indexOf("ohneGarmin = await ohneGarminVerbindung(userId)");
  assert.ok(aufraeumen > 0, "proactive.ts ruft ohneGarminVerbindung nicht auf");
  // Ohne Garmin wird auch kein Garmin-Abgleich angestossen.
  // \s* statt eines Leerzeichens: seit dem 07.11.2026 steht der Ausdruck auf
  // mehreren Zeilen (dazu kam die Nachbesserung falscher Uhr-Strukturen).
  assert.match(quelle, /const garminFaellig =\s*!ohneGarmin &&/);
  const nachrichten = quelle.indexOf("── Einrichtung laeuft: keine einzige Nachricht");
  assert.ok(nachrichten > 0, "Abschnittsmarke im proaktiven Lauf nicht gefunden");
  assert.ok(aufraeumen < nachrichten, "das Aufraeumen muss vor dem Morgengruss stehen");
});
