// Eine eingeplante Nachfrage zu einer Einheit entfaellt, sobald die Einheit da
// ist und schon nach dem Empfinden gefragt wurde (lib/einheitNachfrage.ts).
//
// Der Vorfall, 29.10.2026: Garmin-Einheit um 21:05, Rueckmeldung mit Skala,
// Fynn antwortet "rpe 3" — um 21:20 kommt trotzdem die am Vortag eingeplante
// Nachfrage "Wie war das Fussballtraining? RPE 1-10 …". Seine Antwort: "Hab
// dir ja sogar eine einheit hochgeladen diesmal vom fussballtraining."
//
// Die Texte unten sind die echten geplanten Nachrichten der Produktion
// (15.09.–30.10.2026), nicht ausgedacht.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:nachfrage";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { istEinheitNachfrage, nachfrageGehoertZu, nachfrageErledigt, nachfrageErsetztHinweis, NACHFRAGE_FENSTER_MIN, fragtNachGesundheit, nachfrageErsetzbar } = await import(
  "../lib/einheitNachfrage.ts"
);

const ZONE = "Europe/Zurich";

// ── WAS IST EINE NACHFRAGE ZU EINER EINHEIT? ───────────────────────────────

const NACHFRAGEN = [
  ["RPE nach Fussballtraining", "Wie war das Fussballtraining? RPE 1-10 und wie sich die Beine anfühlen — zwei Zeilen reichen."],
  ["RPE nach Fussballtraining", "Hallo Fynn, wie war das Training? Kurz mit RPE 1-10 und wie sich die Beine anfühlen — wie immer nach Fussball. Danach ruhig KH + Protein."],
  ["RPE-Check nach Match", "Hi Fynn, wie war das Match gegen Mutschellen? Kurzes Fazit: RPE 1-10 und wie fühlen sich die Beine an?"],
  ["RPE nach Heimspiel", "Wie war das Heimspiel gegen Birr — RPE 1-10 und wie sich die Beine angefühlt haben?"],
  [null, "Wie war das Match heute? RPE 1-10 und wie fühlen sich deine Beine an?"],
  ["Rad-Einheit Check-in", "Wie fühlst du dich nach dem Rad? Kurz melden — damit ist der Sonntag komplett und morgen früh steht der Lauf."],
  ["Kraft-Erinnerung heute", "Hallo Christof — kurze Nachfrage: Hast du die Maximalkraft-Einheit von heute noch geschafft (auch 40 Minuten reichen)?"],
  ["Nachfrage Schwelle heute", "Oscar, hast du die Schwelle gemacht? Wie fühlten sich die Beine an — und war der Puls im Band 168–175?"],
  ["Backyard-Check-in", "Hey Oscar, wie ist der Backyard gestern gelaufen? Wie viele Runden, und wie fühlen sich die Beine heute an?"],
  ["Nachfrage Vereinstraining", "Robin, wie war das Vereinstraining? Sag mir kurz RPE (1-10) und wie sich die Wade angefühlt hat."],
];

const ANDERE = [
  ["Ruhepuls-Trend nachfragen", "Hi Fynn — bin kurz neugierig: Ruhepuls ist heute Nacht wieder leicht oben gewesen (52, +4). Wie fühlst du dich heute?"],
  ["Geburtstagsgratulation", "Happy Birthday, Fynn! 🎉 21 heute — feier's. Am Training ändert der Tag nichts, ausser du sagst mir, dass du frei willst."],
  ["Rampentest Erinnerung Samstag", "Guten Morgen Christof — kurzer Check vor dem Rampentest: Was hat dein Finger-Ruhepuls heute früh gesagt?"],
  ["Wochenplan-Check", "Erich, kurzer Check: Wie hat sich die Woche angefühlt nach dem Nachziehen des Plans?"],
  ["Rückflug und Erholung heute Abend", "Erich, wie war der Rückflug — gut gelandet? Und dran denken: heute Abend noch genug trinken und die Beine hochlegen."],
  ["Erinnerung Hume-Messung", "Guten Morgen Erich — an die Hume-Messung gedacht? Schick mir gern die Fotos (Gewicht, Körperfett, Muskelmasse)."],
  ["Erinnerung Mittagessen", "Gleich 12:00 — Zeit für dein Mittagessen. Protein auf den Teller, in Ruhe essen, danach ist bis 19:00 Pause."],
  ["Wade-Check vor Test", "Guten Morgen Robin 🙂 Wie ist die Wade heute beim Gehen? Zieht sie, starte den Feldtest nicht — schreib mir zuerst."],
  ["Wade-Check Abend", "Kurzer Wade-Check für heute Abend: Wie fühlt sie sich jetzt an — ruhig beim Gehen oder zieht es noch?"],
  ["Wochenendcheck MX", "Wochenendcheck: Willst du Sa und So Motocross fahren? Sag mir kurz Bescheid, dann schaue ich mir die Woche an."],
];

test("jede echte Nachfrage zu einer Einheit wird erkannt", () => {
  for (const [anlass, text] of NACHFRAGEN) assert.equal(istEinheitNachfrage({ anlass, text }), true, text);
});

test("Erinnerungen, Wade-Checks und Fragen zur Woche sind keine Nachfrage zu einer Einheit", () => {
  for (const [anlass, text] of ANDERE) assert.equal(istEinheitNachfrage({ anlass, text }), false, text);
});

// Drei der echten Nachfragen fragen neben der Einheit nach dem Koerper. Die
// Rueckmeldung nach dem Training fragt nach dem Empfinden, nicht nach der
// Wade oder nach Brustdruck — diese Nachfragen duerfen nie von selbst entfallen.
const MIT_GESUNDHEIT = [
  ["Wade nach Lauf abfragen", "Hi Robin — wie lief der Locker-Lauf mit Fynn? Und wie ist die Wade: schmerzfrei geblieben, keine wiederkommende Schwellung? Kurz melden, dann weiss ich, wie's Freitag weitergeht."],
  ["Ruhepuls-Trend nachfragen", "Hi Fynn — bin kurz neugierig: Ruhepuls ist heute Nacht wieder leicht oben gewesen (52, +4). Wie fühlst du dich nach dem Lauf mit Robin — fit, oder spürst du irgendwas (Husten, Brustdruck, ungewöhnliche Müdigkeit)?"],
  ["Rueckfrage nach Heimspiel", "Robin, wie war das Heimspiel? Sag mir kurz RPE, wie viele Minuten du gespielt hast, und ob die Wade über die volle Distanz ruhig geblieben ist — auch in den Antritten."],
];

test("eine Nachfrage, die auch nach Wade oder Husten fragt, ist nie ersetzbar — eine reine RPE-Nachfrage schon", () => {
  for (const [anlass, text] of MIT_GESUNDHEIT) {
    assert.equal(istEinheitNachfrage({ anlass, text }), true, `${anlass}: ist eine Nachfrage zur Einheit`);
    assert.equal(fragtNachGesundheit({ anlass, text }), true, anlass);
    assert.equal(nachfrageErsetzbar({ anlass, text }), false, anlass);
  }
  for (const [anlass, text] of NACHFRAGEN.filter(([a]) => !/Vereinstraining/.test(a ?? ""))) {
    assert.equal(fragtNachGesundheit({ anlass, text }), false, text);
    assert.equal(nachfrageErsetzbar({ anlass, text }), true, text);
  }
  assert.equal(fragtNachGesundheit({ anlass: null, text: "Wie lief die Kraft mit den Kniebeugen? RPE 1-10?" }), false, "Kniebeuge ist keine Verletzung");
});

test("beim Senden entfaellt eine Gesundheits-Nachfrage nie, auch wenn die Einheit ein Empfinden traegt", () => {
  const [anlass, text] = MIT_GESUNDHEIT[2];
  const robin = { ...NACHFRAGE_2910, anlass, text };
  assert.equal(nachfrageGehoertZu(robin, GARMIN_2910, ZONE), true, "sie gehoert zur Einheit");
  assert.equal(nachfrageErledigt(robin, [{ ...GARMIN_2910, rpe: 6, besprochen: true }], ZONE), false, "und kommt trotzdem");
});

// ── GEHOERT SIE ZU DIESER EINHEIT? (die echten Zeilen vom 29.10.) ──────────

const NACHFRAGE_2910 = {
  sendAt: new Date("2026-10-29T20:15:00.000Z"), // 21:15 in Zuerich (Winterzeit)
  createdAt: new Date("2026-10-28T17:06:06.145Z"),
  anlass: "RPE nach Fussballtraining",
  text: "Wie war das Fussballtraining? RPE 1-10 und wie sich die Beine anfühlen — zwei Zeilen reichen.",
};
const GARMIN_2910 = {
  date: "2026-10-29",
  startedAt: "2026-10-29 19:31:21",
  durationMin: 86,
  type: "soccer",
  title: "Tägerig Fußball",
  createdAt: "2026-10-29T20:05:18.060Z",
};
const STRAVA_2910 = {
  date: "2026-10-29",
  // Stravas Ortszeit mit falschem "Z" — die Ziffern zaehlen, nicht die Zone.
  startedAt: "2026-10-29T19:31:21Z",
  durationMin: 71,
  type: "Sonstiges",
  title: "Evening Football (Soccer)",
  createdAt: "2026-10-29T20:05:16.716Z",
};

test("29.10.: die Fussball-Einheit (Garmin und die Strava-Kopie) gehoert zur Nachfrage von 21:15", () => {
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, GARMIN_2910, ZONE), true);
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, STRAVA_2910, ZONE), true);
});

test("ein anderer Tag, der Morgenlauf und eine spaetere Einheit gehoeren nicht dazu", () => {
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, { ...GARMIN_2910, date: "2026-10-28", startedAt: "2026-10-28 19:31:21" }, ZONE), false, "Vortag");
  // Morgenlauf: endet um 07:45, 13.5 Stunden vor der Nachfrage.
  assert.equal(
    nachfrageGehoertZu(NACHFRAGE_2910, { ...GARMIN_2910, startedAt: "2026-10-29 07:00:00", durationMin: 45, type: "running", title: "Morgenlauf" }, ZONE),
    false,
    "Morgenlauf",
  );
  // Dieselbe Sportart am Morgen: hier unterscheidet NUR das Zeitfenster —
  // beim Morgenlauf oben haelt schon die Sportart ihn auf (Gegenprobe 30.10.).
  assert.equal(
    nachfrageGehoertZu(NACHFRAGE_2910, { ...GARMIN_2910, startedAt: "2026-10-29 07:00:00", durationMin: 90 }, ZONE),
    false,
    "Fussball am Morgen, 12 Stunden vor der Nachfrage",
  );
  // Begonnen erst nach dem Versand: zu dem Zeitpunkt war nichts da.
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, { ...GARMIN_2910, startedAt: "2026-10-29 21:30:00" }, ZONE), false, "nach dem Versand begonnen");
});

test("an einem Doppeltag haelt der Lauf am Abend die Fussball-Nachfrage nicht auf — die Sportart entscheidet, nicht nur die Zeit", () => {
  const lauf = { ...GARMIN_2910, startedAt: "2026-10-29 18:00:00", durationMin: 60, type: "running", title: "Lockerer Lauf" };
  // Belegt, dass das ZEITFENSTER allein den Lauf durchliesse (endet 135 Min
  // vor der Nachfrage) — sonst pruefte dieser Test nur das Fenster.
  const endeVorNachfrage = 21 * 60 + 15 - (18 * 60 + 60);
  assert.ok(endeVorNachfrage <= NACHFRAGE_FENSTER_MIN, "liegt im Fenster");
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, lauf, ZONE), false, "Lauf ist kein Fussballtraining");
  // Ohne Sportart im Text ("Wie war das Heimspiel …") passt jede Einheit.
  const offen = { ...NACHFRAGE_2910, anlass: null, text: "Wie war es heute? RPE 1-10?" };
  assert.equal(nachfrageGehoertZu(offen, lauf, ZONE), true, "ohne Sportart im Text");
});

test("eine Einheit, die schon da war, als der Coach die Nachfrage plante, macht sie nicht hinfaellig", () => {
  // Er hat sie in Kenntnis der Einheit eingeplant ("frag heute Abend, wie die
  // Beine sind") — das ist Absicht, kein Rueckfall.
  const frueher = { ...GARMIN_2910, createdAt: "2026-10-28T10:00:00.000Z" };
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, frueher, ZONE), false);
});

test("ohne Uhrzeit zaehlt die Ankunft: am Abend eingetragen gehoert dazu, am Morgen eingetragen nicht", () => {
  // Kam um 21:05 an — wie die Einheit vom 29.10.
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, { ...GARMIN_2910, startedAt: null, type: "Fussball", title: "Fussballtraining" }, ZONE), true);
  // Morgenlauf ohne Uhrzeit, um 08:30 eingetragen: frueher genuegte der Tag,
  // und er hielt die Nachfrage zum Abendtraining auf (Pruefer-Befund 30.10.).
  const morgens = { ...GARMIN_2910, startedAt: null, type: "Fussball", title: "Fussballtraining", createdAt: "2026-10-29T07:30:00.000Z" };
  assert.equal(nachfrageGehoertZu(NACHFRAGE_2910, morgens, ZONE), false);
});

test("nur eine Frage ist eine Nachfrage, und 'Ablauf' ist kein Lauf", () => {
  assert.equal(istEinheitNachfrage({ anlass: "Erinnerung Intervalle", text: "Heute Abend 5x4 Min Intervalle, bei RPE 8 aufhören." }), false, "Erinnerung vor der Einheit");
  assert.equal(istEinheitNachfrage({ anlass: null, text: "Wie war der Ablauf beim Arzt heute?" }), false, "Ablauf");
  assert.equal(istEinheitNachfrage({ anlass: null, text: "Wie war der Lauf heute? RPE 1-10?" }), true);
  assert.equal(fragtNachGesundheit({ anlass: null, text: "Wie fühlst du dich nach der Impfung?" }), true, "Impfung ist Gesundheit");
});

test("erledigt ist die Nachfrage erst mit Empfinden UND einer Nachricht des Coachs danach", () => {
  assert.equal(nachfrageErledigt(NACHFRAGE_2910, [{ ...GARMIN_2910, rpe: 3, besprochen: true }], ZONE), true, "rpe 3 wie am 29.10.");
  assert.equal(nachfrageErledigt(NACHFRAGE_2910, [{ ...GARMIN_2910, rpe: null, besprochen: true }], ZONE), false, "ohne Empfinden fragt sie");
  // Empfinden von der Uhr, aber keine Rueckmeldung (Nachtruhe, Budget,
  // unauffaellige Einheit): dann ist sie das Einzige, was er hoert.
  assert.equal(nachfrageErledigt(NACHFRAGE_2910, [{ ...GARMIN_2910, rpe: 3, besprochen: false }], ZONE), false, "nichts besprochen");
  const wade = { ...NACHFRAGE_2910, anlass: "Wade-Check Abend", text: "Kurzer Wade-Check für heute Abend: Wie fühlt sie sich jetzt an?" };
  assert.equal(nachfrageErledigt(wade, [{ ...GARMIN_2910, rpe: 3, besprochen: true }], ZONE), false, "der Wade-Check ist keine Nachfrage zur Einheit");
});

test("der Satz fuer die Rueckmeldung nennt Uhrzeit und Text der Nachfrage, die sie ersetzt", () => {
  const satz = nachfrageErsetztHinweis([NACHFRAGE_2910], ZONE);
  assert.match(satz, /um 21:15/);
  assert.match(satz, /Wie war das Fussballtraining\?/);
  assert.match(satz, /Kuendige sie nicht an/);
  assert.equal(nachfrageErsetztHinweis([], ZONE), "");
});

// ── DIE ZWEI ABLAEUFE GEGEN DIE LOKALE DATENBANK ───────────────────────────

const konten = [];
let db, users, athleteProfiles, activities, scheduledMessages, connections, coachMessages, eq, and;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities, scheduledMessages, connections, coachMessages } = await import("../db/schema.ts"));
  ({ eq, and } = await import("drizzle-orm"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

function ortszeit(d, zone) {
  const teile = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const g = (t) => teile.find((p) => p.type === t)?.value;
  return { datum: `${g("year")}-${g("month")}-${g("day")}`, minute: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

async function konto(zone) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `nachfrage-${id}@test.invalid`, name: "Nachfrage" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "fussball", level: "amateur", coachIntroCompleted: true, timezone: zone });
  return id;
}

/** Eine Einheit, die kurz vor `bezug` endete — am selben Ortstag, als echte Zeile. */
async function einheitVor(userId, bezug, zone, teil = {}) {
  const o = ortszeit(bezug, zone);
  const start = Math.max(0, o.minute - 100);
  const dauer = Math.max(0, o.minute - start - 14);
  await db.insert(activities).values({
    userId,
    source: "Garmin",
    externalId: `nachfrage-${randomUUID()}`,
    type: "soccer",
    title: "Tägerig Fußball",
    date: o.datum,
    startedAt: `${o.datum} ${hhmm(start)}:00`,
    distanceKm: 5.3,
    durationMin: dauer,
    avgHr: 136,
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    garminDetailAt: new Date(),
    ...teil,
  });
}

test("beim Senden: entfaellt nur mit Empfinden UND einer Coach-Nachricht nach der Einheit", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const faellig = new Date(Date.now() - 60_000);
  const gestern = new Date(Date.now() - 24 * 3600_000);
  const nachfrage = (userId) =>
    db
      .insert(scheduledMessages)
      .values({ userId, sendAt: faellig, createdAt: gestern, anlass: NACHFRAGE_2910.anlass, text: NACHFRAGE_2910.text })
      .returning({ id: scheduledMessages.id });
  const stand = async (id) => (await db.select().from(scheduledMessages).where(eq(scheduledMessages.id, id)))[0];

  // Wie am 29.10.: eingeplant am Vortag, Einheit da, Rueckmeldung, "rpe 3".
  const mitRpe = await konto(ZONE);
  const [n1] = await nachfrage(mitRpe);
  await einheitVor(mitRpe, faellig, ZONE, { rpe: 3 });
  await db.insert(coachMessages).values({ userId: mitRpe, role: "assistant", content: "86 Minuten auf dem Platz. Wie hat es sich angefühlt?" });
  const r1 = await sendeGeplanteNachrichten(mitRpe);
  assert.deepEqual(r1, { gesendet: 0, entfallen: 1 });
  const z1 = await stand(n1.id);
  assert.ok(z1.canceledAt, "zurueckgenommen");
  assert.equal(z1.sentAt, null, "nicht gesendet");
  const chat1 = await db.select().from(coachMessages).where(eq(coachMessages.userId, mitRpe));
  assert.ok(!chat1.some((m) => m.content === NACHFRAGE_2910.text), "die Nachfrage steht nicht im Verlauf");

  // Gegenprobe 1: dieselbe Einheit ohne Empfinden — niemand hat es erfahren.
  const ohneRpe = await konto(ZONE);
  const [n2] = await nachfrage(ohneRpe);
  await einheitVor(ohneRpe, faellig, ZONE, { rpe: null });
  await db.insert(coachMessages).values({ userId: ohneRpe, role: "assistant", content: "86 Minuten auf dem Platz." });
  assert.equal((await sendeGeplanteNachrichten(ohneRpe)).entfallen, 0);
  assert.equal((await stand(n2.id)).canceledAt, null, "bleibt eine offene Nachfrage");

  // Gegenprobe 2: Empfinden von der Uhr, aber keine Nachricht des Coachs danach.
  const nurUhr = await konto(ZONE);
  const [n3] = await nachfrage(nurUhr);
  await einheitVor(nurUhr, faellig, ZONE, { rpe: 6 });
  assert.equal((await sendeGeplanteNachrichten(nurUhr)).entfallen, 0);
  assert.equal((await stand(n3.id)).canceledAt, null, "ohne Rueckmeldung ist sie das Einzige, was er hoert");
});

// ── DIE RUECKMELDUNG NACH DEM TRAINING NIMMT DIE NACHFRAGE MIT ─────────────

const MODELL_TEXT = "86 Minuten auf dem Platz, sauber im Puls. Trink jetzt noch etwas. Wie hat es sich angefühlt?";
const echtesFetch = globalThis.fetch;
const modellAnfragen = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (u.includes("openrouter.ai")) {
    modellAnfragen.push(String(init?.body ?? ""));
    const body = JSON.parse(init?.body ?? "{}");
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { content: MODELL_TEXT }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};
after(() => {
  globalThis.fetch = echtesFetch;
});

/**
 * Eine Zeitzone, in der es gerade Tag ist: Einheit und Nachfrage liegen dann
 * sicher am selben Ortstag. (Bis zum 20.12.2026 ruhte die Rueckmeldung
 * ausserdem von 22 bis 6 Uhr; das gilt nicht mehr, tests/nachEinheitNachts.test.mjs.)
 */
function zoneAmTag() {
  const kandidaten = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"];
  const z = kandidaten.find((k) => {
    const m = ortszeit(new Date(), k).minute;
    return m >= 9 * 60 && m <= 20 * 60;
  });
  if (!z) throw new Error("keine Zeitzone mit Tag gefunden");
  return z;
}

test("Rueckmeldung nach dem Training: sie ersetzt die Nachfrage, sagt es dem Modell und nimmt sie nach der Zustellung zurueck", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
  const zone = zoneAmTag();
  const uid = await konto(zone);
  await db.insert(connections).values({ userId: uid, provider: "telegram", externalId: "990301" });
  const gestern = new Date(Date.now() - 24 * 3600_000);
  const inHalbStunde = new Date(Date.now() + 30 * 60_000);
  const [nachfrage] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: inHalbStunde, createdAt: gestern, anlass: NACHFRAGE_2910.anlass, text: NACHFRAGE_2910.text })
    .returning({ id: scheduledMessages.id });
  // Am selben Abend, aber keine Nachfrage zur Einheit: bleibt stehen.
  const [wade] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: new Date(Date.now() + 40 * 60_000), createdAt: gestern, anlass: "Wade-Check Abend", text: "Kurzer Wade-Check für heute Abend: Wie fühlt sie sich jetzt an?" })
    .returning({ id: scheduledMessages.id });
  // Eine Nachfrage ZUR Einheit, die auch nach der Wade fragt (wie Robins
  // "Rueckfrage nach Heimspiel"): gehoert dazu, bleibt aber stehen.
  const [mitWade] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: new Date(Date.now() + 45 * 60_000), createdAt: gestern, anlass: "Rueckfrage nach Heimspiel", text: MIT_GESUNDHEIT[2][1] })
    .returning({ id: scheduledMessages.id });
  await einheitVor(uid, new Date(), zone);

  modellAnfragen.length = 0;
  await sendPostWorkoutFeedback(uid);

  assert.ok(modellAnfragen.length >= 1, "die Rueckmeldung kam vom Modell");
  assert.match(modellAnfragen.join("\n"), /Sie entfaellt — diese Nachricht ersetzt sie/, "das Modell weiss, dass es die Nachfrage ersetzt");
  const chat = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.equal(chat.length, 1, "die Rueckmeldung steht im Verlauf");
  const [n] = await db.select().from(scheduledMessages).where(eq(scheduledMessages.id, nachfrage.id));
  assert.ok(n.canceledAt, "die Nachfrage ist zurueckgenommen");
  const [w] = await db.select().from(scheduledMessages).where(eq(scheduledMessages.id, wade.id));
  assert.equal(w.canceledAt, null, "der Wade-Check bleibt");
  const [mw] = await db.select().from(scheduledMessages).where(eq(scheduledMessages.id, mitWade.id));
  assert.equal(mw.canceledAt, null, "die Nachfrage mit Wade-Frage bleibt");
  // Der Satz ueber die ersetzte Nachfrage nennt nur die reine RPE-Nachfrage.
  const ersetzt = /Fuer heute war eine Nachfrage zu dieser Einheit eingeplant: (.*?) Sie entfaellt/.exec(modellAnfragen.join("\n"))?.[1] ?? "";
  assert.match(ersetzt, /Wie war das Fussballtraining\?/);
  assert.doesNotMatch(ersetzt, /Heimspiel|Wade/, "die Nachfrage mit Wade-Frage wird dem Modell nicht als ersetzt gemeldet");
});

test("SERIE: die Rueckmeldung ersetzt nur den heutigen Termin einer wiederkehrenden Nachfrage — die Serie laeuft weiter", async (t) => {
  // "Jeden Di und Do um 21:15: Wie war das Training? RPE 1-10" ist seit dem
  // 31.10.2026 eine Serie (lib/wiederholung.ts). Ersetzt die Rueckmeldung den
  // heutigen Termin, darf das nicht die ganze Serie beenden.
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
  const zone = zoneAmTag();
  const uid = await konto(zone);
  await db.insert(connections).values({ userId: uid, provider: "telegram", externalId: "990302" });
  const kette = randomUUID();
  const [nachfrage] = await db
    .insert(scheduledMessages)
    .values({
      userId: uid,
      sendAt: new Date(Date.now() + 30 * 60_000),
      createdAt: new Date(Date.now() - 24 * 3600_000),
      anlass: NACHFRAGE_2910.anlass,
      text: NACHFRAGE_2910.text,
      wiederholung: { tage: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], kette },
    })
    .returning({ id: scheduledMessages.id });
  await einheitVor(uid, new Date(), zone);

  await sendPostWorkoutFeedback(uid);

  const zeilen = await db.select().from(scheduledMessages).where(eq(scheduledMessages.userId, uid));
  const heute = zeilen.find((z) => z.id === nachfrage.id);
  assert.ok(heute.canceledAt, "der heutige Termin ist nicht zurueckgenommen");
  assert.notEqual(heute.wiederholung.beendet, true, "die Rueckmeldung hat die Serie beendet");
  const offen = zeilen.filter((z) => !z.sentAt && !z.canceledAt);
  assert.equal(offen.length, 1, "die Serie hat keinen naechsten Termin");
  assert.equal(offen[0].wiederholung.kette, kette);
});
