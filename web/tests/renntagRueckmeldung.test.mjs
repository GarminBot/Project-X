// Am Renntag wartet der Coach auf das Rennen (R-155): der Ablauf gegen die lokale Datenbank, mit einem Ersatz
// fuer das Modell. Welche Aufzeichnung das Rennen ist, prueft renntagAufzeichnung.test.mjs.
//
// Die Uhr steht: jeder Test sagt selbst, wie spaet es am Renntag ist. Sonst waere er nachts rot.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:renntag";
for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, connections, plannedWorkouts, races, users } = await import("../db/schema.ts");
const { wartetEineEinheit } = await import("../lib/auswertungReifAblauf.ts");
const { sendPostWorkoutFeedback, syncAllProviders } = await import("../lib/sync.ts");
const { shiftIsoDate, todayIsoZurich, zonenTeile } = await import("../lib/time.ts");
const { DETAIL_ZEILEN, getActivities } = await import("../lib/repo.ts");
const { gelaufeneRennen } = await import("../lib/renntagAufzeichnung.ts");

const HEUTE = todayIsoZurich();
/** Dieser Moment von heute in der Schweiz, im Sommer wie im Winter. */
function um(uhr) {
  const utc = new Date(`${HEUTE}T${uhr}:00Z`);
  const [h, m] = uhr.split(":").map(Number);
  return new Date(utc.getTime() - ((zonenTeile(utc, "Europe/Zurich").minuten - h * 60 - m + 1440) % 1440) * 60_000);
}
const esIst = (uhr) => mock.timers.setTime(um(uhr).getTime());

const echtesFetch = globalThis.fetch;
const anfragen = [];
let antwort = "";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const konten = [];
before(() => {
  mock.timers.enable({ apis: ["Date"], now: um("11:00") });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("openrouter.ai")) {
      const body = JSON.parse(init?.body ?? "{}");
      anfragen.push(JSON.stringify(body.messages));
      return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: antwort }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
    }
    if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
    return json({ error: "im Test gesperrt" }, 503);
  };
});
after(async () => {
  mock.timers.reset();
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

/** Ein Konto mit dem Stauseelauf von heute, Start 11:20. */
async function konto(rennen = {}, zeile = {}) {
  const id = randomUUID();
  konten.push(id);
  anfragen.length = 0;
  await db.insert(users).values({ id, email: `rennen-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values([
    { userId: id, provider: "telegram", externalId: "990502" },
    { userId: id, provider: "apple_health", externalId: `x-${id}` },
  ]);
  await db.insert(races).values({
    userId: id, name: "Gippingen Stauseelauf", date: HEUTE, priority: "A", sport: "laufsport", note: "Ziel Athlet: Durchschnitt 4:00/km",
    wettkampfDaten: { renntag: { startzeit: "11:20", gesetztAm: HEUTE } }, ...rennen,
  });
  await db.insert(plannedWorkouts).values({
    userId: id, date: HEUTE, day: "X", status: "geplant", title: "Gippingen Stauseelauf 7.53 km", sessionTyp: "wettkampf", durationMin: 50,
    detail: "12 Min locker einlaufen, dann 3 Steigerungen. Danach das Rennen.", ...zeile,
  });
  return id;
}
async function auf(userId, title, start, distanceKm, durationMin, mehr = {}) {
  const [z] = await db
    .insert(activities)
    .values({
      userId, source: "Apple Health", type: "running", title, date: HEUTE, startedAt: `${HEUTE} ${start}:00`, distanceKm, durationMin, avgHr: 150,
      externalId: `r-${randomUUID()}`, createdAt: new Date(um(start).getTime() + (durationMin + 2) * 60_000), ...mehr,
    })
    .returning({ id: activities.id });
  return z.id;
}
const einlaufen = (uid, mehr) => auf(uid, "Einlaufen: Gippingen Stauseelauf", "10:50", 2.4, 14, mehr);
const nachrichten = async (uid) => (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")))).map((m) => m.content);
const notiz = async (aid) => (await db.select({ n: activities.coachNote }).from(activities).where(eq(activities.id, aid)))[0].n;
const VERMERK = "Gehört zum Rennen «Gippingen Stauseelauf».";
const ZEIT = "Deine Zeit laut Uhr: 30:20, 13 Sekunden über deinem Ziel von 30:07. Es zählt die offizielle Zeit.";

test("nach dem Einlaufen schweigt der Coach, zum Rennen kommt EINE Nachricht, das Auslaufen bekommt keine", async () => {
  const uid = await konto();
  const ein = await einlaufen(uid);
  esIst("11:10");
  await sendPostWorkoutFeedback(uid);
  assert.equal(anfragen.length, 0, "er schreibt, waehrend der Athlet an der Startlinie steht");
  assert.equal(await notiz(ein), null);

  const rennen = await auf(uid, "Leuggern Laufen", "11:20", 7.58, 30, { avgHr: 172, garminDetail: { runden: [{ sekunden: 900 }, { sekunden: 920 }] } });
  esIst("12:00");
  antwort = "Stark gelaufen. Wie hat es sich angefühlt?";
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1);
  assert.equal(await notiz(rennen), `Stark gelaufen. ${ZEIT} Wie hat es sich angefühlt?`);
  assert.equal(await notiz(ein), VERMERK);
  assert.match(anfragen[0], /- Das war das Rennen «Gippingen Stauseelauf» \(7\.53 km\)\./);
  assert.match(anfragen[0], /eigenen Aufzeichnung \(2\.4 km in 14 Min\)/);
  assert.match(anfragen[0], /Zeit laut Uhr: 30:20\. Ziel: 30:07\. Das sind 13 Sekunden über dem Ziel\. Nenn ihm im ersten Absatz diese Zeit/);
  assert.match(anfragen[0], /Essen\/Trinken jetzt: weglassen \(kurze Einheit \(30 Min\), heute nichts mehr geplant\)/, "das Rennen ist vorbei, es steht keines mehr an");
  assert.doesNotMatch(anfragen[0], /keiner geplanten Einheit zugeordnet/, "das Einlaufen gehoert zum Rennen");

  const aus = await auf(uid, "Leuggern Laufen", "12:10", 1.9, 12);
  esIst("12:30");
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1, "zum Auslaufen kam eine zweite Nachricht");
  assert.equal(await notiz(aus), VERMERK);
  assert.equal(anfragen.length, 1, "Ein- und Auslaufen kosten keinen Modellaufruf");
});

test("schreibt er trotz verfehlter Zeit «Ziel erreicht», schreibt er einmal neu, sonst faellt der Satz weg", async () => {
  const uid = await konto();
  const rennen = await auf(uid, "Leuggern Laufen", "11:20", 7.58, 30, { garminDetail: { gesamtSek: 1820 } });
  esIst("12:00");
  antwort = "Stark gelaufen. Damit hast du dein Ziel erreicht! Morgen locker.";
  await sendPostWorkoutFeedback(uid);
  assert.equal(anfragen.length, 2, "genau eine zweite Fassung");
  assert.match(anfragen[1], /aber die Rechnung sagt: Zeit laut Uhr: 30:20\. Ziel: 30:07\. Das sind 13 Sekunden über dem Ziel/);
  assert.equal(await notiz(rennen), `Stark gelaufen. Morgen locker. ${ZEIT}`);
});

test("die Zeit bleibt im Gespraech auf die Sekunde dieselbe, wenn danach viele Einheiten dazukommen", async () => {
  // Aeltere Einheiten liefert die Datenbank ohne ihre Runden (lib/repo.ts GARMIN_SKALAR): die Zeit hiess dann «rund 30 Minuten».
  const id = await konto();
  const am = shiftIsoDate(HEUTE, -5);
  const runden = [240, 236, 238, 241, 239, 240, 238, 144].map((sekunden, i) => ({ nr: i + 1, sekunden }));
  const zeit = async (garminDetail, danach) => {
    await db.delete(activities).where(eq(activities.userId, id));
    const zeile = (date, i, detail) => ({ userId: id, source: "Garmin", type: "running", title: "Laufen", date, distanceKm: 7.6, durationMin: 30, externalId: `${id}-${date}-${i}`, garminDetail: detail });
    await db.insert(activities).values([zeile(am, 0, garminDetail), ...Array.from({ length: danach }, (_, i) => zeile(shiftIsoDate(HEUTE, -1), i + 1, null))]);
    const rennen = [{ name: "Gippingen Stauseelauf", date: am, sport: "laufsport", priority: "A", note: "7.5 km, Ziel 30:00" }];
    return gelaufeneRennen({ heute: HEUTE, rennen, einheiten: await getActivities(id, 100), athlet: { sport: "laufsport", level: "amateur" } })[0].zeit;
  };
  // Die Runden sind einzeln gerundet und geben zusammen 1816, die Uhr selbst sagt 1815.
  for (const [detail, sek] of [[{ runden }, 1816], [{ runden, gesamtSek: 1815 }, 1815]]) {
    const gleich = await zeit(detail, 0);
    assert.deepEqual([gleich.sek, gleich.genau], [sek, true]);
    assert.deepEqual(await zeit(detail, DETAIL_ZEILEN), gleich);
  }
});

test("fehlt das Rennen Stunden spaeter noch, fragt er einmal danach, ohne Skala fuer das Einlaufen", async () => {
  const uid = await konto();
  const ein = await einlaufen(uid);
  antwort = "Vom Rennen sehe ich noch keine Aufzeichnung. Wie ist es gelaufen?";
  esIst("17:15");
  // Kein Anbieter wird abgerufen: ohne den laengeren Nachlauf am Renntag bliebe die Frage aus.
  await syncAllProviders(uid);
  assert.equal(anfragen.length, 0, "Start 11:20, 2 Stunden Rennen, 4 Stunden Geduld");
  esIst("17:21");
  await syncAllProviders(uid);
  assert.deepEqual(await nachrichten(uid), [antwort], "nur die Frage, keine Skala 1–10 darunter");
  assert.match(anfragen[0], /Das war NICHT das Rennen «Gippingen Stauseelauf»/);
  assert.match(anfragen[0], /HIER GILT STATT \(1\) BIS \(3\)/);
  assert.doesNotMatch(anfragen[0], /Kerndaten dieser Einheit/, "die Zahlen des Einlaufens sind nicht der Hauptteil");
  assert.match(anfragen[0], /noch keine Aufzeichnung davon, erst vom Aufwärmen: Einlaufen: Gippingen Stauseelauf 2\.4 km, 14 Min/);
  assert.equal(await notiz(ein), antwort);

  // Kommt es doch noch, bekommt es seine eigene Rueckmeldung.
  const rennen = await auf(uid, "Leuggern Laufen", "11:20", 7.58, 30, { createdAt: um("18:00") });
  antwort = "Stark gelaufen. Wie hat es sich angefühlt?";
  esIst("18:05");
  await sendPostWorkoutFeedback(uid);
  // Ohne Runden kennt die Aufzeichnung nur ganze Minuten.
  assert.match(await notiz(rennen), /^Stark gelaufen\. Deine Zeit laut Uhr: rund 30 Minuten\. .* Wie hat es sich angefühlt\?$/);
  assert.equal((await nachrichten(uid)).length, 2);
});

test("hat er im Chat schon davon erzaehlt, fragt er nicht mehr", async () => {
  const uid = await konto();
  const ein = await einlaufen(uid);
  await db.insert(coachMessages).values([
    { userId: uid, role: "user", content: "Ziel in 29:48!", createdAt: um("12:05") },
    { userId: uid, role: "assistant", content: "Unter 30, stark!", createdAt: um("12:06") },
  ]);
  esIst("17:30");
  await syncAllProviders(uid);
  assert.equal(anfragen.length, 0);
  assert.equal((await nachrichten(uid)).length, 1);
  assert.equal(await notiz(ein), VERMERK);
});

test("ein von Hand eingetragenes Rennen beendet das Warten", async () => {
  const uid = await konto();
  const ein = await einlaufen(uid);
  await auf(uid, "Stauseelauf", "11:20", 0, 30, { source: "Manuell", startedAt: null, avgHr: null, coachNote: "notiert" });
  esIst("12:30");
  await sendPostWorkoutFeedback(uid);
  assert.equal(await notiz(ein), VERMERK);
  assert.equal(anfragen.length, 0);
});

test("die Planzeile gehoert dem Rennen, auch wenn ihre Uhrzeit zum Einlaufen passt", async () => {
  const uid = await konto({ wettkampfDaten: null }, { startTime: "10:45" });
  await einlaufen(uid);
  await auf(uid, "Leuggern Laufen", "11:20", 7.58, 30);
  esIst("12:00");
  antwort = "Stark gelaufen. Wie hat es sich angefühlt?";
  await sendPostWorkoutFeedback(uid);
  assert.equal(anfragen.length, 1);
  assert.match(anfragen[0], /harte Einheit \(wettkampf\)/);
});

test("ohne Rennen an diesem Tag bleibt alles beim Alten", async () => {
  for (const rennen of [{ date: "2020-01-01" }, { cancelledAt: new Date(um("09:00")) }]) {
    const uid = await konto(rennen);
    const ein = await einlaufen(uid);
    antwort = "Locker gelaufen. Wie hat es sich angefühlt?";
    esIst("11:10");
    await sendPostWorkoutFeedback(uid);
    assert.equal(await notiz(ein), antwort, JSON.stringify(rennen));
  }
});

test("der Hintergrundlauf bleibt am Renntag laenger dran als sonst", async () => {
  const uid = await konto();
  await einlaufen(uid);
  assert.equal(await wartetEineEinheit(uid, um("12:00")), true);
  assert.equal(await wartetEineEinheit(uid, um("16:00")), true, "fuenf Stunden nach dem Einlaufen");
  const ohne = await konto({ date: "2020-01-01" });
  await einlaufen(ohne);
  assert.equal(await wartetEineEinheit(ohne, um("12:00")), true);
  assert.equal(await wartetEineEinheit(ohne, um("16:00")), false);
});
