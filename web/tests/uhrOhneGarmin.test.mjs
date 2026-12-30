// Ohne Garmin-Verbindung gibt es keinen Garmin-Push — und keine Einheit, an der
// steht, der Zugang sei weg. Hat der Athlet den Zugang bei Garmin beendet, stimmt
// die Meldung dagegen und bleibt.
//
// Am 29.10.2026 gefunden: Sabrina hat nur Apple Health verbunden. Der
// Sammel-Push lief trotzdem (nach einem Neuaufbau mit forcePush), fand kein
// Token und schrieb an sieben Einheiten "Garmin-Sitzung abgelaufen — bitte neu
// verbinden". /plan zeigte das rot mit "Erneut versuchen", ihr Tippen darauf
// kostete zwei Modellaufrufe fuer die Uhr-Schritte, und der Morgengruss bat sie,
// eine Verbindung neu anzumelden, die es nie gab.
//
// Eine Zeile aus der Zeit des Passwort-Logins gilt ebenso als "nicht verbunden"
// (lib/garminWeg.ts). Dass der Athlet neu verbinden muss, sagt ihm die
// Ausfallmeldung einmal, nicht jede Einheit der Woche.
//
// Das Netz ist gesperrt und wird mitgezaehlt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { alteGarminVerbindung, garminVerbindung, testUmgebung } from "./garminServer.mjs";

testUmgebung();
const { and, eq, inArray } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, plannedWorkouts, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { GARMIN_NEU_VERBINDEN } = await import("../lib/garminWeg.ts");
const gw = await import("../lib/garminWorkouts.ts");
const { hatGarminVerbindung } = await import("../lib/repo.ts");

const echtesFetch = globalThis.fetch;
let netz = [];
globalThis.fetch = async (url) => {
  netz.push(String(url));
  throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
  await db.$client.end?.();
});

const heute = todayIsoZurich();
// Der Sammel-Push schreibt nur den genauen Teil des Plans auf die Uhr, und der endet am
// Sonntag (lib/planFenster.ts): "morgen" lag sonntags ausserhalb. Der Anker sagt, die
// naechste Woche sei geplant — der Zustand jedes Kontos ab Sonntagabend —, dann liegt
// morgen an jedem Wochentag im Fenster.
const { sonntagDerWoche, wochenplanungAb } = await import("../lib/planFenster.ts");
const NAECHSTE_WOCHE_GEPLANT = wochenplanungAb(shiftIsoDate(sonntagDerWoche(heute), 1));
const BEENDET = "Garmin hat den Zugang beendet — bitte unter Verbindungen neu mit Garmin verbinden.";

async function konto({ garmin = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `ohnegarmin-${id}@example.invalid`, name: "Sabrina" });
  await db.insert(athleteProfiles).values({ userId: id, timezone: "Europe/Zurich", planLastRegeneratedAt: NAECHSTE_WOCHE_GEPLANT });
  await db.insert(connections).values({ userId: id, provider: "apple_health" });
  if (garmin === "verbunden") await db.insert(connections).values(await garminVerbindung(id));
  if (garmin === "beendet") await db.insert(connections).values(await garminVerbindung(id, { meta: { garminBeendetAm: "2026-12-20T08:00:00.000Z" } }));
  if (garmin === "passwort") await db.insert(connections).values(await alteGarminVerbindung(id));
  // So legte der Schalter fuer die Uhr frueher eine Zeile an, wenn es noch keine gab: ohne Token.
  if (garmin === "nur-schalter") await db.insert(connections).values({ userId: id, provider: "garmin", meta: { autoPushWorkouts: true } });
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

test("verbunden heisst: ueber Garmin freigegeben — auch wenn Garmin den Zugang beendet hat", async () => {
  for (const [garmin, soll] of [[null, false], ["nur-schalter", false], ["passwort", false], ["verbunden", true], ["beendet", true]]) {
    assert.equal(await hatGarminVerbindung(await konto({ garmin })), soll, String(garmin));
  }
});

test("Sammel-Push ohne Garmin: keine Anfrage, kein Fehlschlag — alte Fehlschlaege zurueck auf 'bereit'", async () => {
  for (const garmin of [null, "nur-schalter", "passwort"]) {
    netz = [];
    const uid = await konto({ garmin });
    const bereit = await zeile(uid, {});
    const falsch = await zeile(uid, { date: shiftIsoDate(heute, 1), watchStatus: "push_failed", watchPushError: BEENDET, watchPushAttempts: 1 });

    await gw.pushEligibleWorkoutsToWatch(uid);

    assert.deepEqual(netz, [], "Garmin darf nicht gefragt werden");
    const b = await lies(bereit.id);
    assert.deepEqual([b.watchStatus, b.watchPushAttempts], ["pending_approval", 0], String(garmin));
    const f = await lies(falsch.id);
    assert.deepEqual([f.watchStatus, f.watchPushError], ["pending_approval", null], "der Fehlschlag muss weg");
    assert.equal(f.watchPushAttempts, 0, "verbindet der Athlet spaeter Garmin, zaehlen die Versuche von vorn");
  }
});

test("Zugang bei Garmin beendet: der Push wird versucht, und die Meldung bleibt stehen — sie stimmt dort", async () => {
  const uid = await konto({ garmin: "beendet" });
  const neu = await zeile(uid, {});
  const alt = await zeile(uid, { date: shiftIsoDate(heute, 1), watchStatus: "push_failed", watchPushError: BEENDET, watchPushAttempts: 1 });
  // Das Aufraeumen des proaktiven Laufs laesst sie in Ruhe ...
  assert.equal(await gw.ohneGarminVerbindung(uid), false);
  assert.equal((await lies(alt.id)).watchStatus, "push_failed");
  // ... und der Sammel-Push versucht es weiter, bis die Versuche aufgebraucht sind.
  await gw.pushEligibleWorkoutsToWatch(uid);
  for (const [id, versuche] of [[neu.id, 1], [alt.id, 2]]) {
    const n = await lies(id);
    assert.deepEqual([n.watchStatus, n.watchPushError, n.watchPushAttempts], ["push_failed", BEENDET, versuche], "der Zaehler laeuft weiter, damit das Aufhol-Netz zur Ruhe kommt");
  }
});

test("Einzel-Push ohne Garmin: ehrliche Absage, die Zeile bleibt, kein Modellaufruf fuer Uhr-Schritte", async () => {
  for (const [garmin, absage] of [[null, gw.OHNE_GARMIN], ["nur-schalter", gw.OHNE_GARMIN], ["passwort", GARMIN_NEU_VERBINDEN]]) {
    netz = [];
    const uid = await konto({ garmin });
    const z = await zeile(uid, {});
    const r = await gw.pushWorkoutToWatch(uid, { ...z, watchPlan: null });
    assert.deepEqual(r, { ok: false, error: absage }, String(garmin));
    assert.deepEqual(netz, [], "ohne Garmin keine Uhr-Schritte vom Modell");
    const n = await lies(z.id);
    assert.deepEqual([n.watchStatus, n.watchPushError], ["pending_approval", null], "kein Fehlschlag an der Zeile");
  }
  assert.doesNotMatch(gw.OHNE_GARMIN, /beendet|neu .*verbinden/);
});

test("Schalter fuer die Uhr: nur mit Garmin — sonst sagt es der Coach, und es entsteht keine Zeile", async () => {
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const garminZeile = async (uid) => (await db.select().from(connections).where(and(eq(connections.userId, uid), eq(connections.provider, "garmin"))))[0];
  for (const garmin of [null, "passwort", "verbunden"]) {
    const uid = await konto({ garmin });
    const vorher = await garminZeile(uid);
    const antwort = await executeSettingsTool(uid, { garminAutoPush: true });
    const nachher = await garminZeile(uid);
    if (garmin === "verbunden") {
      assert.match(antwort, /Watch-Auto-Push → an/);
      assert.deepEqual(nachher.meta, { ...vorher.meta, autoPushWorkouts: true });
    } else {
      assert.match(antwort, /ABGELEHNT: Watch-Auto-Push: Garmin ist nicht verbunden/, String(garmin));
      assert.doesNotMatch(antwort, /→ an/);
      assert.deepEqual(nachher, vorher, "eine leere Zeile saehe aus wie eine verlorene Verbindung");
    }
  }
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
