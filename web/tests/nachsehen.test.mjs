// "Die Kadenz liefert mir deine Uhr nicht mit", ohne nachgesehen zu haben
// (lib/engines/nachsehen.ts): die Muster, und der echte Weg ueber askCoach mit
// einem abgefangenen Modell gegen die lokale Datenbank.
//
// Fynn, 24.12.2026: "der coach soll es holen koennen wenn ich nachfrage oder
// wenn der coach selber denkt er muss nachsehen."
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-nachsehen";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { nachsehenHinweis, nichtNachgesehen, verneintMesswert } = await import("../lib/engines/nachsehen.ts");
const { NACHFASS_SCHLUSS, nachfassGrund, nachfassNotiz } = await import("../lib/engines/nachfassen.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, connections, rateLimits } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const { askCoach } = await import("../lib/chatbot.ts");
const { getCoachTurn } = await import("../lib/repo.ts");
const { encrypt } = await import("../lib/vault.ts");
const { todayIsoIn } = await import("../lib/time.ts");

// ── Die Muster ──────────────────────────────────────────────────────────────

test("ein Messwert, den es angeblich nicht gibt, wird erkannt", () => {
  for (const satz of [
    "Die Kadenz liefert mir deine Uhr in den Einheiten nicht mit — ich sehe Distanz, Zeit und Puls.",
    "Deine Schrittfrequenz sehe ich leider nicht.",
    "Ich sehe Puls und Tempo, aber die Bodenkontaktzeit habe ich nicht.",
    "**Schrittlänge** und **Bodenkontakt** liegen mir nicht vor.",
    "Zur Trittfrequenz habe ich keine Werte.",
    "Ich habe für den Lauf keine Schritte pro Minute.",
    "Nur die Watt kann ich nicht gegenprüfen.",
    "Für diese Fahrt sind keine Zonen hinterlegt.",
    "An die Laufdynamik komme ich nicht ran.",
    "Mir fehlen die Rundenzeiten vom Dienstag.",
    "Ich sehe weder Kadenz noch Schrittlänge.",
    "Eine exakte Zonenauswertung über acht Wochen gibt die Uhr nicht her.",
  ]) {
    assert.ok(verneintMesswert(satz), satz);
  }
  assert.equal(verneintMesswert("Guter Lauf. Deine Schrittfrequenz sehe ich nicht. Morgen locker."), "Deine Schrittfrequenz sehe ich nicht.");
});

test("kein Alarm, wenn der Satz etwas anderes sagt", () => {
  for (const satz of [
    "Deine Schrittfrequenz lag bei 171, das passt.",
    "Von gestern sehe ich keine Aufzeichnung — hast du die Kraft gemacht?",
    "Von deiner Nacht habe ich heute keine Werte, aber der Pulsverlauf der letzten Tage passt.",
    "Schlaf und HRV sind noch nicht da.",
    "Heute 60 Min locker, Kadenz 85–95, keine Antritte.",
    "Ich habe keine Bedenken, die Watt stimmen.",
    "Ich sehe keinen Grund, an der Schrittfrequenz zu drehen.",
    "Halt dich an die Watt, nicht an den Puls.",
    "Für die Feinplanung fehlt mir die Datei — wenn du sie hochlädst, rechnen wir Splits.",
    "Die Runden 2 und 3 waren zu schnell, das sehe ich nicht als Problem.",
    "Willst du es genauer? [[antworten: Schrittfrequenz sehe ich nicht | Nein]]",
  ]) {
    assert.equal(verneintMesswert(satz), null, satz);
  }
});

test("hat er danach gefragt, reicht «das sehe ich nicht»", () => {
  assert.ok(verneintMesswert("Nein, das sehe ich nicht.", "kannst du meine schrittfrequenz sehen?"));
  assert.ok(verneintMesswert("Die Werte liegen mir nicht vor.", "Wie viele Watt hatte ich am Sonntag?"));
  assert.equal(verneintMesswert("Nein, das sehe ich nicht.", "Kommt mein Schlaf noch?"), null);
  assert.equal(verneintMesswert("Das sehe ich nicht so eng.", "Meine Kadenz war tief, schlimm?"), null);
});

test("nur, wenn er haette nachsehen koennen und es nicht getan hat", () => {
  const zug = { athletenText: "Wie war meine Schrittfrequenz?", antwortText: "Die sehe ich leider nicht.", werkzeuge: [{ name: "get_live_garmin_data" }], gelaufeneWerkzeuge: [] };
  const offen = nichtNachgesehen(zug);
  assert.deepEqual(offen, { satz: "Die sehe ich leider nicht." });
  assert.equal(nichtNachgesehen({ ...zug, gelaufeneWerkzeuge: ["get_live_garmin_data"] }), null, "er hat nachgesehen");
  assert.ok(nichtNachgesehen({ ...zug, gelaufeneWerkzeuge: ["get_weather"] }), "das Wetter ist nicht die Uhr");
  assert.equal(nichtNachgesehen({ ...zug, werkzeuge: [{ name: "get_weather" }] }), null, "ohne Garmin gibt es nichts nachzusehen");

  const notiz = nachfassNotiz({ planOffen: null, essGrund: null, nachsehen: offen });
  assert.ok(notiz.startsWith(nachsehenHinweis(offen)) && notiz.endsWith(NACHFASS_SCHLUSS), notiz);
  assert.match(notiz, /"Die sehe ich leider nicht\."/);
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, nachsehen: offen }), "nachsehen");
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, nachsehen: null }), "");
});

// ── Der echte Weg ───────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let modellAntworten = [];
let modellAnfragen = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("openrouter.ai")) throw new Error(`Netz ist in diesem Test gesperrt: ${url}`);
  const body = JSON.parse(init?.body ?? "{}");
  modellAnfragen.push(body);
  const m = modellAntworten.shift() ?? { content: "UNERWARTETER AUFRUF" };
  return new Response(
    JSON.stringify({
      model: body.model,
      provider: "TestProvider",
      choices: [{ message: { role: "assistant", content: m.content ?? null, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) }, finish_reason: m.tool_calls ? "tool_calls" : "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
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
  await db.insert(users).values({ id, email: `nachsehen-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  await db.insert(connections).values({ userId: id, provider: "garmin", accessTokenEnc: encrypt("zugang"), externalId: `n-${id}`, meta: { weg: "offiziell" }, expiresAt: new Date(Date.now() + 86_400_000) });
  await db.insert(activities).values({
    userId: id, date: todayIsoIn("Europe/Zurich"), title: "Morgenlauf", type: "running", source: "Garmin", externalId: "garmin-8001", distanceKm: 10, durationMin: 50, avgHr: 150,
    garminDetailAt: new Date(), garminDetail: { trittfrequenz: 171, bodenkontaktMs: 238, schrittlaengeM: 1.17 },
  });
  return id;
}

const VERNEINT = "Deine Bodenkontaktzeit sehe ich leider nicht, die Uhr schickt mir nur Puls und Tempo.";
const FRAGE = "Wie lange war mein Fuss heute bei jedem Schritt am Boden?";

test("sagt er «sehe ich nicht», muss er nachsehen — und antwortet mit dem echten Wert", async () => {
  const uid = await athlet();
  modellAnfragen = [];
  modellAntworten = [
    { content: VERNEINT },
    { tool_calls: [{ id: "c1", type: "function", function: { name: "get_live_garmin_data", arguments: JSON.stringify({ category: "activity_extra" }) } }] },
    { content: "Im Schnitt 238 Millisekunden je Schritt." },
  ];
  // Dahinter steht die Quellenzeile, die jede Zahl von der Uhr bekommt.
  assert.match(await askCoach(uid, FRAGE), /^Im Schnitt 238 Millisekunden je Schritt\.\n\n\[\[quelle: Garmin/);
  assert.equal(modellAnfragen.length, 3);
  const text = (a) => JSON.stringify(a.messages);
  assert.ok(!text(modellAnfragen[0]).includes("Nachgesehen hast du"));
  assert.ok(text(modellAnfragen[1]).includes("Nachgesehen hast du in diesem Zug nicht"), "der Hinweis fehlt");
  assert.match(text(modellAnfragen[2]), /Laufdynamik \(Ø der ganzen Einheit\): Bodenkontakt 238 ms, Schrittlänge 1\.17 m/, "das Werkzeug lieferte den Wert nicht");
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "nachsehen");
  assert.deepEqual(zug.tools, ["get_live_garmin_data"]);
});

test("ohne verbundene Garmin wird nicht nachgefasst", async () => {
  const uid = await athlet();
  await db.delete(connections).where(eq(connections.userId, uid));
  modellAnfragen = [];
  modellAntworten = [{ content: VERNEINT }];
  assert.ok((await askCoach(uid, FRAGE)).startsWith(VERNEINT));
  assert.equal(modellAnfragen.length, 1);
});

test("der Web-Chat prueft dasselbe wie der Messenger (Waechter)", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const code = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(code, /nichtNachgesehen\(\{ athletenText: [^}]+ antwortText: rundenText, werkzeuge: coachTools\(verbundeneApps\), gelaufeneWerkzeuge: turnLog\.tools \}\)/, datei);
    assert.match(code, /if \(!nachgefasst && \([^)]*\bnachsehen\b/, datei);
    assert.match(code, /nachfassNotiz\(\{ angebot, nachsehen,/, datei);
    assert.match(code, /nachfassGrund\(\{ angebot, nachsehen,/, datei);
  }
});
