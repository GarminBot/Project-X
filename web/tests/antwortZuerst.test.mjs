// Antwort zuerst (R-140, F-06): hat der Athlet eben geschrieben und die Antwort steht aus, warten
// automatische Nachrichten, hoechstens zwei Minuten. Danach gehen sie hinaus, verloren geht keine.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
delete process.env.TELEGRAM_BOT_TOKEN;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
assert.match(process.env.DATABASE_URL ?? "", /@(localhost|127\.0\.0\.1)/, "nur gegen die lokale Datenbank");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, coachMessages, scheduledMessages, rateLimits } = await import("../db/schema.ts");
const { asc, eq, inArray } = await import("drizzle-orm");
const { antwortStehtAusMs, antwortZuerst } = await import("../lib/antwortZuerst.ts");
const { mitSpur } = await import("../lib/llm/kontext.ts");
const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { todayIsoZurich } = await import("../lib/time.ts");

let anfragen = 0;
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  if (String(url).includes("openrouter.ai")) {
    anfragen++;
    return new Response(
      JSON.stringify({ id: "t", model: "test", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Sauber gelaufen, schön ruhig." } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return new Response("{}", { status: 503 });
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
  await db.delete(users).where(inArray(users.id, konten));
});

async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `zuerst-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const vor = (sekunden) => new Date(Date.now() - sekunden * 1000);
const schreibt = (userId, role, content, sekunden = 0) => db.insert(coachMessages).values({ userId, role, content, createdAt: vor(sekunden) });
const verlauf = async (id) => (await db.select({ r: coachMessages.role, c: coachMessages.content }).from(coachMessages).where(eq(coachMessages.userId, id)).orderBy(asc(coachMessages.createdAt))).map((z) => z.c);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ein Lauf im Hintergrund, der noch `sekunden` Zeit hat. */
const imHintergrund = (userId, sekunden, fn) => mitSpur({ quelle: "hintergrund", userId, budgetMs: sekunden * 1000 }, fn);

test("F-06: Frage des Athleten, in derselben Minute ist eine geplante Nachricht fällig → zuerst die Antwort, dann die geplante", async () => {
  const id = await athlet();
  await schreibt(id, "user", "Wie weit soll ich morgen laufen?");
  await db.insert(scheduledMessages).values({ userId: id, text: "Denk an die Trinkflasche für morgen.", sendAt: vor(5) });

  const lauf = imHintergrund(id, 60, () => sendeGeplanteNachrichten(id));
  await warte(1_500);
  assert.deepEqual(await verlauf(id), ["Wie weit soll ich morgen laufen?"], "die geplante wartet");
  await schreibt(id, "assistant", "Acht Kilometer, ganz locker.");

  assert.deepEqual(await lauf, { gesendet: 1, entfallen: 0 });
  assert.deepEqual(await verlauf(id), ["Wie weit soll ich morgen laufen?", "Acht Kilometer, ganz locker.", "Denk an die Trinkflasche für morgen."]);
});

test("gewartet wird höchstens zwei Minuten ab seiner Nachricht, nie länger als die Function Zeit hat, und im Chat selbst gar nicht", async () => {
  const kurz = { pauseMs: 200, nachlaufMs: 0 };
  const dauer = async (sekundenHer, fn) => {
    const id = await athlet();
    if (sekundenHer != null) await schreibt(id, "user", "Und morgen?", sekundenHer);
    return fn(id);
  };
  const [abgelaufen, gleichAbgelaufen, ohneNachricht, knapp, ohneUhr, imChat, imMessenger] = await Promise.all([
    dauer(125, (id) => imHintergrund(id, 60, () => antwortZuerst(id, kurz))),
    dauer(117, (id) => imHintergrund(id, 60, () => antwortZuerst(id, kurz))),
    dauer(null, (id) => imHintergrund(id, 60, () => antwortZuerst(id, kurz))),
    dauer(1, (id) => imHintergrund(id, 14, () => antwortZuerst(id, kurz))),
    dauer(1, (id) => antwortZuerst(id, kurz)),
    dauer(1, (id) => mitSpur({ quelle: "web", userId: id, budgetMs: 60_000 }, () => antwortZuerst(id, kurz))),
    dauer(1, (id) => mitSpur({ quelle: "messenger", userId: id, budgetMs: 60_000 }, () => antwortZuerst(id, kurz))),
  ]);
  assert.ok(abgelaufen < 1_000, `nach zwei Minuten kein Warten (${abgelaufen} ms)`);
  assert.ok(gleichAbgelaufen >= 1_500 && gleichAbgelaufen < 7_000, `nur bis zum Ende der zwei Minuten (${gleichAbgelaufen} ms)`);
  assert.ok(ohneNachricht < 1_000);
  assert.ok(knapp >= 1_000 && knapp < 6_000, `14 s Zeit, 12 s Reserve fürs Speichern und Zustellen (${knapp} ms)`);
  assert.ok(ohneUhr >= 9_000 && ohneUhr < 16_000, `ohne bekannte Uhr rund zehn Sekunden (${ohneUhr} ms)`);
  assert.equal(imChat, 0, "die Antwort im Web-Chat wartet nicht auf sich selbst");
  assert.equal(imMessenger, 0);
});

test("sein Zug läuft schon, die Nachricht ist aber noch nicht gespeichert: auch dann geht die Antwort vor", async () => {
  const id = await athlet();
  await schreibt(id, "assistant", "Guten Morgen.", 3_600);
  assert.equal(await antwortStehtAusMs(id), 0);
  await db.insert(rateLimits).values({ bucket: "chat-zug", schluessel: id, treffer: 1, fensterStart: new Date(), gesperrtBis: new Date(Date.now() + 300_000) });
  assert.ok((await antwortStehtAusMs(id)) > 100_000);
  await db.update(rateLimits).set({ fensterStart: vor(130) }).where(eq(rateLimits.schluessel, id));
  assert.equal(await antwortStehtAusMs(id), 0, "ein hängender Zug hält nichts länger als zwei Minuten auf");
});

test("Auswertung nach dem Training: solange seine Frage offen ist, bleibt die Einheit für den nächsten Takt, dann kommt sie", async () => {
  const id = await athlet();
  await schreibt(id, "user", "Bin zurück, war gut!");
  // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
  const [a] = await db
    .insert(activities)
    .values({ userId: id, source: "Garmin", externalId: `z-${randomUUID()}`, type: "Lauf", title: "Dauerlauf", date: todayIsoZurich(), distanceKm: 8, durationMin: 45, avgHr: 140, garminDetail: { maxHr: 155 }, garminDetailAt: new Date() })
    .returning({ id: activities.id });
  const notiz = async () => (await db.select({ n: activities.coachNote }).from(activities).where(eq(activities.id, a.id)))[0].n;

  anfragen = 0;
  await sendPostWorkoutFeedback(id);
  assert.equal(anfragen, 0, "kein bezahlter Aufruf, solange er auf die Antwort wartet");
  assert.equal(await notiz(), null, "die Einheit bleibt offen");

  await schreibt(id, "assistant", "Stark. Beine hoch, gleich schaue ich mir die Daten an.");
  await sendPostWorkoutFeedback(id);
  assert.equal(anfragen, 1);
  assert.match(await notiz(), /Sauber gelaufen/);
});

// ── WER ALLES VON SICH AUS SCHREIBT ────────────────────────────────────────

/** Schreibt nicht von sich aus, sondern antwortet dem Athleten — oder schreibt gar nicht ihm. */
const AUSNAHMEN = {
  "app/api/coach/route.ts": "der Web-Chat selbst",
  "lib/chatbot.ts": "der Messenger-Chat selbst",
  "lib/bewertungAntwort.ts": "Antwort auf seinen Tipp",
  "lib/essplanFrageAntwort.ts": "Antwort auf seinen Tipp",
  "lib/fahrtagAntwort.ts": "Antwort auf seinen Tipp",
  "lib/radAntwort.ts": "Antwort auf seinen Tipp",
  "lib/telegram.ts": "der Kanal; die Rückfrage nach seinem Tipp auf der Skala",
  "lib/whatsapp.ts": "der Kanal; die Rückfrage nach seinem Tipp auf der Skala",
  "lib/whatsappVersand.ts": "der Kanal",
  "lib/deliver.ts": "der Zustellweg; gewartet wird bei jedem Aufrufer",
  "lib/whatsappAdminActions.ts": "Testnachricht des Betreibers",
  "lib/fundamentPflege.ts": "nur der Rückfall, nachdem meldeAthleten schon gewartet hat",
  "lib/opsAlarm.ts": "Meldung an den Betreiber",
  "app/api/telegram/webhook/route.ts": "die Entschuldigung, wenn seine Nachricht nicht verarbeitet werden konnte",
};
const SENDET = /addCoachMessage\(\s*[^,()]+,\s*"assistant"|\bzustellen\(|\bsend(?:Telegram|WhatsApp)?Message\(|sendeWhatsAppVonSichAus\(/g;
const dateien = (ordner) =>
  readdirSync(new URL(`../${ordner}/`, import.meta.url), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => `${e.parentPath}/${e.name}`.replaceAll("\\", "/").replace(/\/+/g, "/").split("/web/").pop());
const ohneKommentare = (q) => q.replace(/\/\*[\s\S]*?\*\//g, (k) => k.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

test("jeder automatische Schreiber wartet unmittelbar vor dem ersten Speichern oder Senden", () => {
  const wurzel = new URL("../", import.meta.url);
  const gefunden = [];
  const fehlt = [];
  for (const d of [...dateien("lib"), ...dateien("app")]) {
    const q = ohneKommentare(readFileSync(new URL(d, wurzel), "utf8"));
    if (d in AUSNAHMEN) continue;
    let gedeckt = -1;
    const stellen = [...q.matchAll(SENDET)].flatMap((m) => {
      const davor = q.slice(Math.max(0, m.index - 80), m.index);
      if (/(?:function|const)\s+$/.test(davor)) return [];
      // «const inDenChat = () => addCoachMessage(…)» schreibt erst, wo es gerufen wird.
      const name = davor.match(/const (\w+) = \(\) => $/)?.[1];
      return name ? [...q.matchAll(new RegExp(`\\b${name}\\(\\)`, "g"))].map((r) => ({ index: r.index, was: `${name}()` })) : [{ index: m.index, was: m[0] }];
    });
    for (const s of stellen.sort((a, b) => a.index - b.index)) {
      gefunden.push(d);
      const warten = q.lastIndexOf("antwortZuerst(", s.index);
      // Eine Nachricht ist ein Paar (Verlauf und Messenger): das Warten davor deckt, was bis zum
      // naechsten Warten dicht dahinter folgt, aber nie ueber das Ende einer Funktion hinweg.
      const davor = warten >= 0 ? q.slice(warten, s.index) : null;
      const ok = davor != null && !/\n\}\n/.test(davor) && (davor.length < 1_400 || gedeckt === warten);
      if (ok) gedeckt = warten;
      else fehlt.push(`${d}:${q.slice(0, s.index).split("\n").length} ${s.was}`);
    }
  }
  assert.deepEqual(fehlt, []);
  assert.ok(new Set(gefunden).size >= 12, `nur ${new Set(gefunden).size} Dateien gefunden, das Muster greift nicht mehr`);
});

test("die Ausnahmen gibt es noch, und jede schreibt wirklich", () => {
  for (const d of Object.keys(AUSNAHMEN)) {
    const q = readFileSync(new URL(`../${d}`, import.meta.url), "utf8");
    assert.match(q, new RegExp(SENDET.source), `${d} schreibt nichts mehr: aus der Liste nehmen`);
  }
});
