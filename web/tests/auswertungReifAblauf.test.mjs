// Die Rueckmeldung nach dem Training wartet auf die zweite Quelle (R-132,
// 23.12.2026) — der Ablauf gegen die lokale Datenbank, mit einem Ersatz fuer das
// Modell. Die Regeln selbst: auswertungReif.test.mjs.
//
// Die eigentliche Gefahr ist nicht das Warten, sondern das VERGESSEN: nichts darf
// liegen bleiben, weil in diesem Takt gerade kein Abruf lief.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import assert from "node:assert/strict";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:reif";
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
const { users, athleteProfiles, activities, coachMessages, connections, plannedWorkouts } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { describeCompletedWorkout, sendPostWorkoutFeedback, syncAllProviders } = await import("../lib/sync.ts");
const { deleteActivitiesBySource } = await import("../lib/repo.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");

const { ruheMin } = STARTWERTE.auswertung;

const echtesFetch = globalThis.fetch;
const modellAnfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    modellAnfragen.push(String(init?.body ?? ""));
    const body = JSON.parse(init?.body ?? "{}");
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "Sauber durchgezogen. Wie hat es sich angefühlt?" }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const HEUTE = todayIsoZurich();
const vorMin = (min) => new Date(Date.now() - min * 60_000);

async function konto(anbieter) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `reif-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  await db.insert(connections).values([
    { userId: id, provider: "telegram", externalId: "990501" },
    ...anbieter.map((provider) => ({ userId: id, provider, externalId: `x-${id}` })),
  ]);
  return id;
}

async function lauf(userId, source, mehr = {}) {
  const [z] = await db
    .insert(activities)
    .values({
      userId, source, type: "running", title: "Lauf", date: HEUTE, startedAt: `${HEUTE} 07:00:00`,
      distanceKm: 10.2, durationMin: 58, avgHr: 144, externalId: `r-${randomUUID()}`, ...mehr,
    })
    .returning({ id: activities.id });
  return z.id;
}

/** Vier fruehere Laeufe, jeder aus beiden Quellen und laengst kommentiert. */
async function verlaufAus(userId, quellen, mehr = {}) {
  for (let i = 1; i <= 4; i++) {
    const tag = shiftIsoDate(HEUTE, -5 * i);
    for (const source of quellen) {
      await lauf(userId, source, { date: tag, startedAt: `${tag} 07:00:00`, coachNote: "gut", createdAt: new Date(Date.now() - 5 * i * 86_400_000), ...mehr });
    }
  }
}

const nachrichten = async (uid) =>
  db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
const notiz = async (aid) => (await db.select({ n: activities.coachNote }).from(activities).where(eq(activities.id, aid)))[0].n;

test("S-20 (Auswertung): fehlt die zweite Quelle, wartet die Auswertung; ist sie da, kommt EINE Nachricht", async () => {
  const uid = await konto(["apple_health", "health_connect"]);
  await verlaufAus(uid, ["Apple Health", "Health Connect"]);
  const erste = await lauf(uid, "Apple Health");
  modellAnfragen.length = 0;
  await sendPostWorkoutFeedback(uid);
  assert.equal(modellAnfragen.length, 0, "die Auswertung hat nicht gewartet");
  assert.equal(await notiz(erste), null);

  const zweite = await lauf(uid, "Health Connect");
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1);
  assert.ok(await notiz(erste));
  assert.equal(await notiz(zweite), await notiz(erste));
});

test("kommt die zweite Quelle nie, geht die Nachricht nach der Ruhe raus — auch in einem Takt ohne Abruf", async () => {
  const uid = await konto(["apple_health", "health_connect"]);
  await verlaufAus(uid, ["Apple Health", "Health Connect"]);
  const einheit = await lauf(uid, "Apple Health", { createdAt: vorMin(ruheMin - 3) });
  await syncAllProviders(uid);
  assert.equal((await nachrichten(uid)).length, 0, "zu frueh");

  await db.update(activities).set({ createdAt: vorMin(ruheMin + 1) }).where(eq(activities.id, einheit));
  // Beide Anbieter werden nicht abgerufen: ohne den Nachlauf bliebe sie liegen.
  const r = await syncAllProviders(uid);
  assert.deepEqual(r.synced, []);
  assert.equal((await nachrichten(uid)).length, 1, "die wartende Einheit wurde vergessen");

  // Eine Stunde spaeter kommt die Kopie doch noch: die Notiz wird vererbt, keine zweite Nachricht.
  const kopie = await lauf(uid, "Health Connect");
  await syncAllProviders(uid);
  assert.equal((await nachrichten(uid)).length, 1);
  assert.equal(await notiz(kopie), await notiz(einheit));
});

test("mit einer einzigen Quelle gibt es keine Verzoegerung, mit einer stummen zweiten auch nicht", async () => {
  for (const anbieter of [["apple_health"], ["apple_health", "whoop"]]) {
    const uid = await konto(anbieter);
    await verlaufAus(uid, ["Apple Health"]);
    await lauf(uid, "Apple Health");
    await sendPostWorkoutFeedback(uid);
    assert.equal((await nachrichten(uid)).length, 1, anbieter.join("+"));
  }
});

test("eine wartende Einheit haelt die andere des Tages nicht auf", async () => {
  const uid = await konto(["apple_health", "health_connect"]);
  await verlaufAus(uid, ["Apple Health", "Health Connect"]);
  const morgens = [await lauf(uid, "Apple Health"), await lauf(uid, "Health Connect")];
  const abends = await lauf(uid, "Apple Health", { startedAt: `${HEUTE} 18:00:00`, distanceKm: 5, durationMin: 31 });
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1);
  assert.ok(await notiz(morgens[0]));
  assert.equal(await notiz(abends), null);
});

test("am Doppeltag erfaehrt das Modell, welche der beiden Einheiten es war", async () => {
  const uid = await konto(["apple_health"]);
  const zeile = { userId: uid, date: HEUTE, day: "X", status: "geplant", detail: "Ruhig.", durationMin: 45 };
  await db.insert(plannedWorkouts).values([
    { ...zeile, title: "Schwellenlauf", slot: "am", sessionTyp: "schwelle" },
    { ...zeile, title: "Lockerer Lauf", slot: "pm", sessionTyp: "z1z2" },
  ]);
  await lauf(uid, "Apple Health", { startedAt: `${HEUTE} 18:00:00` });
  modellAnfragen.length = 0;
  await sendPostWorkoutFeedback(uid);
  const anfrage = modellAnfragen.join("\n");
  assert.match(anfrage, /ist das hier «Lockerer Lauf» \(abends\)/);
  assert.match(anfrage, /Noch ohne Aufzeichnung: «Schwellenlauf» \(morgens\)/);
  assert.doesNotMatch(anfrage, /harte Einheit \(schwelle\)/, "der Typ kommt noch von der ersten Einheit des Tages");
});

test("mit Runden verweist der Faktenblock auf die Runden, ohne nicht", () => {
  const einheit = { title: "6x1000", date: HEUTE, type: "running", distanceKm: 12, durationMin: 60, avgHr: 150, avgPaceMinPerKm: 5 };
  const runden = [{ distanzM: 1000, sekunden: 230 }, { distanzM: 400, sekunden: 150 }];
  assert.match(describeCompletedWorkout({ ...einheit, garminDetail: { runden } }, ["Garmin"], [], []), /Runden der Belastung pruefen, nicht am Ø der ganzen Einheit/);
  assert.doesNotMatch(describeCompletedWorkout(einheit, ["Garmin"], [], []), /Soll-Ist/);
});

test("der Coach sieht nach dem Training alles, was gemessen wurde (Fynn, 24.12.2026)", async () => {
  const uid = await konto(["garmin", "apple_health"]);
  // Vier fruehere Laeufe aus je zwei Quellen: im Vergleich zaehlt jeder einmal.
  await verlaufAus(uid, ["Garmin", "Apple Health"], { garminDetail: { trittfrequenz: 166, bodenkontaktMs: 251 } });
  // Garmin fuehrt, seine Aufzeichnung ist da und gibt nichts her: die Werte liegen nur bei der zweiten Quelle.
  await lauf(uid, "Garmin", { garminDetailAt: new Date() });
  await lauf(uid, "Apple Health", {
    avgWatts: 281,
    garminDetail: { trittfrequenz: 171, frequenzMax: 184, bodenkontaktMs: 240, schrittlaengeM: 1.03, atmungAvg: 34, bewegtSek: 3480, gesamtSek: 3720 },
    workoutSeries: { schrittSek: 60, startAt: new Date().toISOString(), reihen: { heartRate: Array.from({ length: 60 }, (_, i) => 130 + Math.floor(i / 6) * 3), cadence: new Array(60).fill(171) } },
  });
  modellAnfragen.length = 0;
  await sendPostWorkoutFeedback(uid);
  const anfrage = JSON.stringify(JSON.parse(modellAnfragen[0]).messages);
  for (const muster of [
    /Zeit: 58:00 in Bewegung, mit Stopps 1:02:00/,
    /Schrittfrequenz: Ø 171 Schritte\/min, höchste 184/,
    /Laufdynamik \(Ø der ganzen Einheit\): Bodenkontakt 240 ms, Schrittlänge 1\.03 m/,
    /Laufleistung [^:]*: Ø 281 W/,
    /Atmung: Ø 34\/min/,
    /Seine letzten 4 ähnlich schnellen Einheiten im Schnitt: 5:41\/km, Ø Puls 144, 166 Schritte\/min, Bodenkontakt 251 ms/,
    /gibt es kein Soll/,
    // Ohne Runden zeigt der Verlauf, was hinten hinaus geschah.
    /- Verlauf in 10 Abschnitten zu 6:00, je ein Mittelwert \([^)]*\): 0-10%: 130 bpm, 171 Schritte\/min \| .*90-100%: 157 bpm/,
  ]) {
    assert.match(anfrage, muster);
  }
  assert.match((await nachrichten(uid))[0].content, /Sauber durchgezogen/);
});

// ── R-153: nichts drin, oder schon ausgewertet ──────────────────────────────

test("F-23: eine leere Aufzeichnung loest keine Nachricht aus, die volle danach schon", async () => {
  for (const leer of [
    { distanceKm: 0, durationMin: 0, avgHr: null },
    { distanceKm: 0.1, durationMin: 1, avgHr: 90 },
    { distanceKm: 0, durationMin: 40, avgHr: null },
  ]) {
    const uid = await konto(["apple_health"]);
    const stummel = await lauf(uid, "Apple Health", leer);
    modellAnfragen.length = 0;
    await sendPostWorkoutFeedback(uid);
    assert.equal(modellAnfragen.length, 0, JSON.stringify(leer));
    assert.equal((await nachrichten(uid)).length, 0);
    assert.equal(await notiz(stummel), null, "eine Notiz am Stummel wuerde die volle Aufzeichnung stumm machen");

    const voll = await lauf(uid, "Apple Health");
    await sendPostWorkoutFeedback(uid);
    assert.equal((await nachrichten(uid)).length, 1, "die volle Aufzeichnung blieb ohne Rueckmeldung");
    assert.ok(await notiz(voll));
  }
});

test("Quelle getrennt und neu verbunden: dieselbe Einheit wird nicht noch einmal ausgewertet, eine neue schon", async () => {
  // Mit Startzeit und ohne (manche Anbieter liefern keine).
  for (const start of [`${HEUTE} 07:00:00`, null]) {
    const uid = await konto(["apple_health"]);
    await lauf(uid, "Apple Health", { startedAt: start });
    await sendPostWorkoutFeedback(uid);
    assert.equal((await nachrichten(uid)).length, 1);

    // Trennen loescht die Einheiten der Quelle, der neue Import bringt sie ohne Notiz und mit neuer Kennung zurueck.
    await deleteActivitiesBySource(uid, "Apple Health");
    await lauf(uid, "Apple Health", { startedAt: start });
    modellAnfragen.length = 0;
    await sendPostWorkoutFeedback(uid);
    assert.equal(modellAnfragen.length, 0, `zweite Auswertung (Start ${start})`);
    assert.equal((await nachrichten(uid)).length, 1);

    await lauf(uid, "Apple Health", { startedAt: start && `${HEUTE} 18:00:00`, distanceKm: 6.4, durationMin: 37 });
    await sendPostWorkoutFeedback(uid);
    assert.equal((await nachrichten(uid)).length, 2, "die zweite Einheit des Tages blieb stumm");
  }
});

test("Fehlstart nach zwei Minuten beendet und neu gestartet: die richtige Einheit bekommt ihre Rueckmeldung", async () => {
  const uid = await konto(["apple_health"]);
  await lauf(uid, "Apple Health", { startedAt: `${HEUTE} 07:00:00`, distanceKm: 0.4, durationMin: 2, avgHr: 118 });
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1, "Vorbedingung: der Fehlstart hat eine Nachricht");
  const richtig = await lauf(uid, "Apple Health", { startedAt: `${HEUTE} 07:02:40` });
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 2, "die neu gestartete Einheit blieb stumm");
  assert.ok(await notiz(richtig));
});

test("von Hand eingetragene Kraft ohne Weg und Puls ist die geplante Kraft, nicht «ohne Aufzeichnung»", async () => {
  const uid = await konto(["apple_health"]);
  const zeile = { userId: uid, date: HEUTE, day: "X", status: "geplant", detail: "Ruhig.", durationMin: 45 };
  await db.insert(plannedWorkouts).values([
    { ...zeile, title: "Krafttraining", slot: "am", sessionTyp: "kraft" },
    { ...zeile, title: "Lockerer Lauf", slot: "pm", sessionTyp: "z1z2" },
  ]);
  await lauf(uid, "Manuell", { type: "Kraft", title: "Krafttraining", startedAt: null, distanceKm: 0, durationMin: 45, avgHr: null, coachNote: "notiert" });
  await lauf(uid, "Apple Health", { startedAt: `${HEUTE} 18:00:00` });
  modellAnfragen.length = 0;
  await sendPostWorkoutFeedback(uid);
  const anfrage = modellAnfragen.join("\n");
  assert.match(anfrage, /ist das hier «Lockerer Lauf»/);
  assert.doesNotMatch(anfrage, /Noch ohne Aufzeichnung: «Krafttraining»/);
});

test("dieselbe Einheit unter neuer Kennung, alte Zeile noch da: eine Nachricht", async () => {
  const uid = await konto(["whoop"]);
  await lauf(uid, "Whoop", { startedAt: null, distanceKm: 0 });
  await sendPostWorkoutFeedback(uid);
  await lauf(uid, "Whoop", { startedAt: null, distanceKm: 0 });
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1);
});

test("Strava: keine Auswertung, kein Warten, kein Anstoss (lib/stravaGrenze.ts)", async () => {
  const { wartetEineEinheit } = await import("../lib/auswertungReifAblauf.ts");
  const { getEinheitenFuerReife } = await import("../lib/repo.ts");
  const uid = await konto(["garmin", "strava"]);
  // Der Verlauf kennt beide Quellen: vor der Trennung haette der Lauf auf Strava gewartet.
  await verlaufAus(uid, ["Garmin", "Strava"]);
  const nurStrava = await lauf(uid, "Strava", { title: "Streng geheime Stravarunde" });
  modellAnfragen.length = 0;
  assert.equal(await wartetEineEinheit(uid), false, "eine Strava-Einheit stoesst die Pruefung an");
  await sendPostWorkoutFeedback(uid);
  assert.equal(modellAnfragen.length, 0, "eine Strava-Einheit wurde ausgewertet");
  assert.equal(await notiz(nurStrava), null);
  assert.ok((await getEinheitenFuerReife(uid, shiftIsoDate(HEUTE, -60))).every((z) => z.source !== "Strava"));

  // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
  const garmin = await lauf(uid, "Garmin", { garminDetailAt: new Date() });
  assert.equal(await wartetEineEinheit(uid), true);
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1, "die Garmin-Einheit wartet auf Strava");
  assert.ok(await notiz(garmin));
  assert.ok(modellAnfragen.every((a) => !a.includes("Streng geheime")), "der Strava-Titel steht im Prompt");
});

test("Garmin schickt Einheit und Aufzeichnung einzeln: die Rueckmeldung wartet auf sie, hoechstens 15 Minuten", async () => {
  const uid = await konto(["garmin"]);
  const id = await lauf(uid, "Garmin");
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 0, "ohne Runden, Zonen und Anstrengung geschrieben");
  assert.equal(await notiz(id), null);
  await db.update(activities).set({ garminDetailAt: new Date() }).where(eq(activities.id, id));
  await sendPostWorkoutFeedback(uid);
  assert.equal((await nachrichten(uid)).length, 1, "mit der Aufzeichnung kam nichts");
  assert.ok(await notiz(id));

  // Von Hand in Garmin Connect eingetragen: dazu kommt nie eine Aufzeichnung.
  const ohne = await konto(["garmin"]);
  await lauf(ohne, "Garmin", { createdAt: new Date(Date.now() - 16 * 60_000) });
  await sendPostWorkoutFeedback(ohne);
  assert.equal((await nachrichten(ohne)).length, 1, "nach 15 Minuten wartet er noch");
});
