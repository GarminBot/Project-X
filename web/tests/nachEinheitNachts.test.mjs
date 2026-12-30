// Die Rueckmeldung nach dem Training kommt auch nachts (seit 20.12.2026).
//
// Fynn, 20.12.2026, nach einer Einheit am spaeten Abend ohne Antwort des
// Coachs: "Rückmeldung zum Training soll eigentlich immer durch, aber nur das,
// der rest ist super so wie jetzt." Bis dahin ruhte sie von 22 bis 6 Uhr
// (lib/sync.ts); im Log stand um 23:10 ein Strava-Webhook mit "0 Aufruf(e)".
//
// Die Nachtruhe hatte einen inhaltlichen Grund: ein Morgenlauf, der erst um
// 23:40 ankam, bekam "stark gelaufen gerade — trink jetzt was". Darum prueft
// diese Datei beides: dass die Nachricht nachts kommt, UND dass eine alte
// Einheit nicht als "gerade" gilt und ohne Essen/Trinken "jetzt" bleibt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:nachts";
try {
  const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  for (const zeile of ENV.split(String.fromCharCode(10))) {
    if (zeile.startsWith("DATABASE_URL=")) {
      process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
    }
  }
} catch {
  // Ohne .env.local laufen nur die reinen Tests.
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { zeitpunktNachEinheit, NACH_EINHEIT_FRISCH_MIN } = await import("../lib/nachEinheitZeitpunkt.ts");
const { ernaehrungNachEinheit } = await import("../lib/essensvorschlag.ts");

const ZONE = "Europe/Zurich";
/** Ein Zeitpunkt in Zuerich (Winterzeit, UTC+1). */
const zuerich = (iso) => new Date(`${iso}+01:00`);

// Vor dem ersten Test: ein `after` der obersten Ebene laeuft sonst schon, waehrend die Datei noch auf einen
// Import wartet — dann ist der Netz-Ersatz weg und der Aufruf geht ins echte Netz.
const konten = [];
let db, users, athleteProfiles, activities, connections, coachMessages, eq, and;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities, connections, coachMessages } = await import("../db/schema.ts"));
  ({ eq, and } = await import("drizzle-orm"));
}

const echtesFetch = globalThis.fetch;
const modellAnfragen = [];
let modellText = "";
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (u.includes("openrouter.ai")) {
    modellAnfragen.push(String(init?.body ?? ""));
    const body = JSON.parse(init?.body ?? "{}");
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { content: modellText }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};
after(async () => {
  globalThis.fetch = echtesFetch;
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

// ── WIE LANGE IST DIE EINHEIT HER? (rein, feste Zeiten) ────────────────────

test("der Fall vom 20.12.: Einheit am spaeten Abend, Sync um 23:10 — gerade vorbei, kein Satz", () => {
  const z = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: "2026-12-20 22:00:00", durationMin: 50 }, zuerich("2026-12-20T23:10"), ZONE);
  assert.equal(z.frisch, true);
  assert.equal(z.minutenSeitEnde, 20);
  assert.equal(z.satz, null);
});

test("der Fehler, fuer den es die Nachtruhe gab: Morgenlauf, der um 23:40 ankommt, ist NICHT gerade vorbei", () => {
  const z = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: "2026-12-20 07:00:00", durationMin: 45 }, zuerich("2026-12-20T23:40"), ZONE);
  assert.equal(z.frisch, false);
  assert.equal(z.minutenSeitEnde, 23 * 60 + 40 - (7 * 60 + 45));
  assert.match(z.satz, /endete heute um 07:45 Uhr, vor rund 16 Std/);
  assert.match(z.satz, /NICHT gerade vorbei/);
  assert.match(z.satz, /Essen oder Trinken jetzt/);
});

test("Einheit vom Vorabend, am Morgen angekommen: 'gestern' mit Uhrzeit", () => {
  const z = zeitpunktNachEinheit({ date: "2026-12-19", startedAt: "2026-12-19 21:00:00", durationMin: 60 }, zuerich("2026-12-20T06:30"), ZONE);
  assert.equal(z.frisch, false);
  assert.equal(z.minutenSeitEnde, 8 * 60 + 30);
  assert.match(z.satz, /endete gestern um 22:00 Uhr/);
});

test("ueber Mitternacht: endet am Tag danach, 20 Min spaeter gerade vorbei, um 4 Uhr nicht mehr", () => {
  const a = { date: "2026-12-19", startedAt: "2026-12-19 23:30:00", durationMin: 70 };
  const frueh = zeitpunktNachEinheit(a, zuerich("2026-12-20T01:00"), ZONE);
  assert.equal(frueh.frisch, true);
  assert.equal(frueh.minutenSeitEnde, 20);
  const spaet = zeitpunktNachEinheit(a, zuerich("2026-12-20T04:00"), ZONE);
  assert.equal(spaet.frisch, false);
  assert.match(spaet.satz, /endete heute um 00:40 Uhr/, "das Ende liegt am 20., nicht am 19.");
});

test("Strava-Stempel mit falschem Z: die Ziffern sind die Ortszeit, nicht UTC", () => {
  // 07:00 Ortszeit, 45 Min -> Ende 07:45. Um 09:50 sind das 125 Min.
  // Ueber new Date() gelesen waere es 08:00 Ortszeit und nur 65 Min her.
  const z = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: "2026-12-20T07:00:00Z", durationMin: 45 }, zuerich("2026-12-20T09:50"), ZONE);
  assert.equal(z.minutenSeitEnde, 125);
  assert.equal(z.frisch, false);
});

test(`Grenze: bis ${NACH_EINHEIT_FRISCH_MIN} Min gerade vorbei, eine Minute mehr nicht`, () => {
  const a = { date: "2026-12-20", startedAt: "2026-12-20 18:00:00", durationMin: 60 };
  assert.equal(zeitpunktNachEinheit(a, zuerich("2026-12-20T21:00"), ZONE).frisch, true);
  assert.equal(zeitpunktNachEinheit(a, zuerich("2026-12-20T21:01"), ZONE).frisch, false);
});

test("ohne Startzeit: heute wie bisher gerade vorbei, von gestern nicht", () => {
  const heute = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: null, durationMin: 40 }, zuerich("2026-12-20T23:30"), ZONE);
  assert.deepEqual(heute, { frisch: true, minutenSeitEnde: null, satz: null });
  const gestern = zeitpunktNachEinheit({ date: "2026-12-19", startedAt: null, durationMin: 40 }, zuerich("2026-12-20T07:00"), ZONE);
  assert.equal(gestern.frisch, false);
  assert.match(gestern.satz, /war gestern, nicht heute/);
});

test("Ende in der Zukunft (Stempel aus einer anderen Zone): nichts behaupten", () => {
  const z = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: "2026-12-20 22:30:00", durationMin: 60 }, zuerich("2026-12-20T21:00"), ZONE);
  assert.equal(z.frisch, true);
  assert.equal(z.satz, null);
});

test("die Ortszeit des Athleten zaehlt, nicht die des Servers", () => {
  // 13:00 UTC ist in New York 08:00. Lauf dort von 06:00 bis 07:00: 60 Min her.
  const z = zeitpunktNachEinheit({ date: "2026-12-20", startedAt: "2026-12-20 06:00:00", durationMin: 60 }, new Date("2026-12-20T13:00:00Z"), "America/New_York");
  assert.equal(z.minutenSeitEnde, 60);
  assert.equal(z.frisch, true);
});

// ── ESSEN UND TRINKEN "JETZT" (lib/essensvorschlag.ts) ─────────────────────

test("eine lange Einheit bekommt den Essens-Hinweis nur, solange sie gerade vorbei ist", () => {
  const lang = { dauerMin: 150, heute: [] };
  assert.equal(ernaehrungNachEinheit(lang).ja, true, "ohne Zeitpunkt wie vor dem 20.12.");
  assert.equal(ernaehrungNachEinheit({ ...lang, zeitpunkt: { frisch: true, minutenSeitEnde: 15 } }).ja, true);
  const alt = ernaehrungNachEinheit({ ...lang, zeitpunkt: { frisch: false, minutenSeitEnde: 14 * 60 } });
  assert.equal(alt.ja, false);
  assert.match(alt.grund, /schon 14 Std vorbei/);
  const ohneStart = ernaehrungNachEinheit({ ...lang, zeitpunkt: { frisch: false, minutenSeitEnde: null } });
  assert.match(ohneStart.grund, /mehr als einen Tag/);
});

test("die Einstellung 'aus' bleibt der genannte Grund, auch bei einer alten Einheit", () => {
  const r = ernaehrungNachEinheit({ dauerMin: 150, heute: [], stufe: "aus", zeitpunkt: { frisch: false, minutenSeitEnde: 600 } });
  assert.equal(r.ja, false);
  assert.match(r.grund, /Einstellung/);
});

// ── DER GANZE WEG GEGEN DIE LOKALE DATENBANK ───────────────────────────────

function ortszeit(d, zone) {
  const teile = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t) => teile.find((p) => p.type === t)?.value;
  return { datum: `${g("year")}-${g("month")}-${g("day")}`, stunde: Number(g("hour")) % 24, minute: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Eine Zeitzone, in der es JETZT zwischen 23 und 24 Uhr ist — mitten in der
 * frueheren Nachtruhe. Die festen Etc/GMT-Zonen decken jede Stunde ab, ohne
 * Sommerzeit (das Vorzeichen ist dort umgekehrt: Etc/GMT-5 ist UTC+5).
 */
function zoneUm23() {
  for (let n = -14; n <= 12; n++) {
    const zone = n === 0 ? "Etc/GMT" : `Etc/GMT${n > 0 ? "+" : ""}${n}`;
    if (ortszeit(new Date(), zone).stunde === 23) return zone;
  }
  throw new Error("keine Zone mit 23 Uhr gefunden");
}

async function kontoMitTelegram(zone, chatId) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `nachts-${id}@test.invalid`, name: "Nachts" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufen", level: "amateur", coachIntroCompleted: true, timezone: zone });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: chatId });
  return id;
}

async function einheit(userId, datum, startMinute, dauer) {
  await db.insert(activities).values({
    userId,
    source: "Garmin",
    externalId: `nachts-${randomUUID()}`,
    type: "running",
    title: "Lauf",
    date: datum,
    startedAt: `${datum} ${hhmm(startMinute)}:00`,
    distanceKm: Math.round((dauer / 6) * 10) / 10,
    durationMin: dauer,
    avgHr: 142,
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    garminDetailAt: new Date(),
  });
}

test("um 23 Uhr: die Rueckmeldung zur Einheit von eben kommt, als gerade vorbei", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
  const zone = zoneUm23();
  const uid = await kontoMitTelegram(zone, "990401");
  const jetzt = ortszeit(new Date(), zone);
  // 60 Min, Ende vor 10 Min — am selben Ortstag, denn es ist nach 23 Uhr.
  await einheit(uid, jetzt.datum, jetzt.minute - 70, 60);

  modellAnfragen.length = 0;
  modellText = "Sauber gelaufen, 60 Minuten ruhig im Puls. Jetzt ab ins Bett. Wie hat es sich angefühlt?";
  await sendPostWorkoutFeedback(uid);

  assert.ok(modellAnfragen.length >= 1, "nachts kam kein Modellaufruf — die Nachtruhe greift noch");
  const anfrage = modellAnfragen.join("\n");
  assert.match(anfrage, /Er hat gerade trainiert/);
  assert.doesNotMatch(anfrage, /ZEITPUNKT:/);
  const chat = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.equal(chat.length, 1, "die Rueckmeldung steht im Verlauf");
});

test("um 23 Uhr: der Morgenlauf, der erst jetzt ankommt, ist nicht 'gerade' — und Trinken 'jetzt' faellt weg", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
  const zone = zoneUm23();
  const uid = await kontoMitTelegram(zone, "990402");
  const jetzt = ortszeit(new Date(), zone);
  // 07:00 bis 09:30, 150 Min: lang genug, dass er frisch den Essens-Hinweis bekaeme.
  await einheit(uid, jetzt.datum, 7 * 60, 150);

  modellAnfragen.length = 0;
  modellText = "Starker langer Lauf heute Morgen, 150 Minuten gleichmässig. Trink jetzt noch einen halben Liter. Wie hat es sich angefühlt?";
  await sendPostWorkoutFeedback(uid);

  assert.ok(modellAnfragen.length >= 1, "nachts kam kein Modellaufruf");
  const anfrage = modellAnfragen.join("\n");
  assert.match(anfrage, /ZEITPUNKT: Die Einheit endete heute um 09:30 Uhr/);
  assert.match(anfrage, /Start 07:00 Uhr/);
  assert.doesNotMatch(anfrage, /Er hat gerade trainiert/);
  assert.doesNotMatch(anfrage, /hat gerade folgendes Training/);
  assert.match(anfrage, /Essen\/Trinken jetzt: weglassen \(die Einheit ist schon \d+ Std vorbei/);
  const [nachricht] = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.ok(nachricht, "die Rueckmeldung steht im Verlauf");
  assert.doesNotMatch(nachricht.content, /Trink/, "der Code streicht den Satz, die Anweisung allein haelt es nicht");
  assert.match(nachricht.content, /Wie hat es sich angefühlt\?/);
});
