// Behauptete Planaenderung ohne Werkzeug (lib/engines/planAbsicht.ts, TEIL 2)
// — als reine Funktion und ueber den echten Messenger-Weg (askCoach) mit einem
// abgefangenen Modell gegen die lokale Datenbank.
//
// Der Anlass, 30.10.2026: Die Nachricht nach Fynns Radrunde stufte den
// Schwellenlauf am 14.11. herunter. Fynn: "Lass doch den schwellenlauf drin?
// Das ist noch so weit entfernt…". Der Coach: "Hast recht … Zurückgesetzt: Sa
// 14.11., Schwellenlauf …" — ein einziger Chat-Aufruf, kein Werkzeug, und in
// planned_workouts stand weiter der lockere Lauf. Die Absicht des Athleten
// erkannte nichts (kein Aenderungswort, kein Tagesbezug).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-planbehauptung";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts, rateLimits } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const P = await import("../lib/engines/planAbsicht.ts");
const N = await import("../lib/engines/nachfassen.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { getCoachTurn } = await import("../lib/repo.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

// Woertlich aus der Produktion (30.10., 11:06 UTC), gekuerzt.
const FYNN_14_11 =
  "Hast recht — die Reduktion gilt für die laufende Woche und die nächste harte Einheit, nicht für etwas, das zwei Wochen weg liegt. " +
  "Am 14.11. ist die Deloadwoche durch, da ist die Dämpfung fehl am Platz. Zurückgesetzt:\n\n" +
  "**Sa 14.11., Schwellenlauf** — 15 Min einlaufen locker, dann **3×8 Min bei 4:05–4:15/km** (HF 178–183) mit 2 Min Trabpause, 8 Min auslaufen.";
// 28.10., 19:55 UTC, anderes Konto: der Lauf "morgen" stand danach nie im Plan.
const UMGESETZT =
  "Ja, sinnvoll — ein 6-Minuten-Lauf ist ein Temporeiz, kein Ausdauerreiz.\n\n" +
  "Umgesetzt: morgen, dann Mittwoch und Donnerstag nächste Woche je ein lockerer Lauf, 30-35 Min. Der Dienstag bleibt die harte Radeinheit.";

test("erkennt die beiden echten Behauptungen ohne Werkzeug", () => {
  assert.equal(P.behauptetPlanAenderung(FYNN_14_11), true, "Zurückgesetzt: steht allein, die Einheit nach der Leerzeile");
  assert.equal(P.behauptetPlanAenderung(UMGESETZT), true);
  assert.equal(P.behauptetPlanAenderung("Ich habe den Longrun auf Sonntag verschoben, 80 Minuten."), true);
  assert.equal(P.behauptetPlanAenderung("Den Lauf, der am 11.11. stand, habe ich auf Sa 14.11. geschoben."), true);
  assert.equal(P.behauptetPlanAenderung("Die Intervalle am Donnerstag sind jetzt raus."), true);
  assert.equal(P.behauptetPlanAenderung("Der Schwellenlauf ist wieder eingetragen, Samstag 55 Min."), true);
});

test("Vorschlaege, Fragen, Beschreibungen und Erfassungen sind keine Behauptung", () => {
  for (const t of [
    "Ich würde den Lauf auf Samstag verschieben — passt dir das?",
    "Soll ich die Intervalle auf Donnerstag verschieben?",
    "Wenn du willst, verschiebe ich den Longrun auf Sonntag.",
    // Alain, 26.10.: beschreibt den Plan, aendert nichts.
    "Ich habe nachgesehen: Für Sonntag war von Anfang an der 6×800 m eingetragen, und genau der ist als ausgefallen festgehalten.",
    // Die lockere Einheit "ist drin" heisst: der Athlet hat sie gemacht.
    "Die lockere Einheit statt Schwellenlauf ist drin: 6.89 km in 43 Min.",
    // Ernaehrungstagebuch, nicht der Plan.
    "Erfasst: 3000 kcal für den Tag. Ich habe dir das Training von heute mit 520 kcal eingetragen.",
    "Morgen steht der Schwellenlauf, 3×8 Min bei 4:05/km.",
  ]) {
    assert.equal(P.behauptetPlanAenderung(t), false, t);
  }
});

test("planNachfassGrund: Plan-Werkzeug deckt alles, die Absicht geht vor, deckende Werkzeuge nur fuer die Behauptung", () => {
  const ohne = { erkannt: false, grund: null };
  const mit = { erkannt: true, grund: "x" };
  assert.equal(P.planNachfassGrund({ absicht: ohne, antwortText: FYNN_14_11, gelaufeneWerkzeuge: [] }), "behauptet");
  assert.equal(P.planNachfassGrund({ absicht: ohne, antwortText: FYNN_14_11, gelaufeneWerkzeuge: ["edit_planned_workouts"] }), null);
  assert.equal(P.planNachfassGrund({ absicht: ohne, antwortText: FYNN_14_11, gelaufeneWerkzeuge: ["update_athlete_settings"] }), null);
  // Ein Lese-Werkzeug deckt keine Behauptung.
  assert.equal(P.planNachfassGrund({ absicht: ohne, antwortText: FYNN_14_11, gelaufeneWerkzeuge: ["get_weather"] }), "behauptet");
  assert.equal(P.planNachfassGrund({ absicht: mit, antwortText: "Gute Idee.", gelaufeneWerkzeuge: [] }), "vereinbart");
  assert.equal(P.planNachfassGrund({ absicht: mit, antwortText: "Gute Idee.", gelaufeneWerkzeuge: ["log_training"] }), "vereinbart");
  assert.equal(P.planNachfassGrund({ absicht: ohne, antwortText: "Gute Idee.", gelaufeneWerkzeuge: [] }), null);
});

test("der Nachsatz bei einer Behauptung sagt nicht, der Athlet habe etwas vereinbart", () => {
  const notiz = N.nachfassNotiz({ planOffen: "behauptet", essGrund: null });
  assert.ok(notiz.includes(P.PLAN_BEHAUPTUNG_NACHFASSEN));
  assert.ok(!notiz.includes(P.PLAN_NACHFASSEN));
  assert.doesNotMatch(notiz, /hat gerade eine Aenderung/);
  assert.ok(notiz.includes(N.UNVERAENDERT));
  assert.ok(N.nachfassNotiz({ planOffen: "vereinbart", essGrund: null }).includes(P.PLAN_NACHFASSEN));
  assert.equal(N.nachfassGrund({ planOffen: "behauptet", essGrund: null }), "plan-behauptet");
  assert.equal(N.nachfassGrund({ planOffen: "vereinbart", essGrund: "behauptet" }), "plan+essen-behauptet");
});

// ── Der echte Weg: askCoach mit abgefangenem Modell ─────────────────────────

const echtesFetch = globalThis.fetch;
let modellAntworten = [];
let modellAnfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    modellAnfragen.push(body);
    const naechste = modellAntworten.shift() ?? { content: "UNERWARTETER AUFRUF" };
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [
        {
          message: { role: "assistant", content: naechste.content ?? null, ...(naechste.tool_calls ? { tool_calls: naechste.tool_calls } : {}) },
          finish_reason: naechste.tool_calls ? "tool_calls" : "stop",
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    await db.delete(users).where(inArray(users.id, konten));
  }
});

async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `planbehauptung-${id}@test.invalid`, name: "Fynn" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  return id;
}

function letzteNutzerNachricht(anfrage) {
  const n = [...anfrage.messages].reverse().find((m) => m.role === "user");
  return typeof n.content === "string" ? n.content : JSON.stringify(n.content);
}

const FYNN = "Lass doch den schwellenlauf drin? Das ist noch so weit entfernt…";

test("30.10. nachgespielt: 'Zurückgesetzt' ohne Werkzeug loest das Nachfassen aus, und erst das Werkzeug aendert den Plan", async () => {
  const uid = await athlet();
  const tag = shiftIsoDate(todayIsoIn("Europe/Zurich"), 10);
  await db.insert(plannedWorkouts).values({
    userId: uid, date: tag, day: "Sa", title: "Lockerer Lauf statt Schwellenlauf", detail: "45 Min locker", sessionTyp: "z1z2", durationMin: 45, herkunft: "coach",
  });
  const SPAETER = "Jetzt steht er wirklich wieder drin: Schwellenlauf, 3×8 Min bei 4:05–4:15/km.";
  modellAnfragen = [];
  modellAntworten = [
    { content: FYNN_14_11 },
    {
      tool_calls: [
        {
          id: "call_schwelle",
          type: "function",
          function: {
            name: "edit_planned_workouts",
            // Seit dem 11.11.2026 traegt eine harte Einheit ihre Arbeitszeit im Zielband
            // (arbeitMin, Pflicht im Werkzeug): 3×8 Min = 24.
            arguments: JSON.stringify({
              operations: [{ action: "set", date: tag, title: "Schwellenlauf", detail: "15 Min einlaufen, 3×8 Min bei 4:05–4:15/km, 8 Min auslaufen", durationMin: 55, arbeitMin: 24, sessionTyp: "schwelle" }],
            }),
          },
        },
      ],
    },
    { content: SPAETER },
  ];
  const antwort = await askCoach(uid, FYNN);

  assert.equal(modellAnfragen.length, 3, "Antwort, Nachfass-Runde mit Werkzeug, Abschluss");
  assert.ok(letzteNutzerNachricht(modellAnfragen[1]).includes(P.PLAN_BEHAUPTUNG_NACHFASSEN), "die zweite Anfrage traegt den Nachsatz");
  assert.equal(antwort, SPAETER, "die Behauptung von vorher geht nicht hinaus");
  const [zeile] = await db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, uid), eq(plannedWorkouts.date, tag)));
  assert.equal(zeile.title, "Schwellenlauf");
  assert.equal(zeile.sessionTyp, "schwelle");
  assert.equal(zeile.arbeitMin, 24);
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "plan-behauptet", JSON.stringify(zug));
});

test("meinte die Behauptung eine fruehere Aenderung, antwortet das Modell [unveraendert] — die Antwort von vorher geht hinaus", async () => {
  const uid = await athlet();
  const VORHER = "Ja — den Longrun habe ich dir gestern schon auf Sonntag verschoben, 80 Minuten. Der Samstag bleibt frei.";
  modellAnfragen = [];
  modellAntworten = [{ content: VORHER }, { content: "[unveraendert]" }];
  const antwort = await askCoach(uid, "Passt das mit dem Wochenende so?");
  assert.equal(modellAnfragen.length, 2);
  assert.equal(antwort, VORHER);
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "plan-behauptet");
  assert.equal(zug.nachfassUnveraendert, true);
});

test("eine gewoehnliche Antwort ohne Behauptung bleibt bei einem Aufruf", async () => {
  const uid = await athlet();
  // Was er sagt, muss im Plan stehen (R-145), sonst fasst die Plan-Pruefung nach. Ohne eigene Zeilen gilt die Vorlage.
  await db.insert(plannedWorkouts).values({
    userId: uid, date: shiftIsoDate(todayIsoIn("Europe/Zurich"), 1), day: "Mo", title: "Schwellenlauf", detail: "3×8 Min bei 4:05/km", sessionTyp: "schwelle", durationMin: 50, herkunft: "coach",
  });
  modellAnfragen = [];
  modellAntworten = [{ content: "Morgen steht der Schwellenlauf, 3×8 Min bei 4:05/km. Gut schlafen heute." }];
  const antwort = await askCoach(uid, "Was steht morgen an?");
  assert.equal(modellAnfragen.length, 1);
  assert.match(antwort, /Schwellenlauf/);
  const zug = await getCoachTurn(uid);
  assert.ok(!zug.nachgefasst, JSON.stringify(zug));
});

test("die Probe mit dem echten Modell vom 30.10.: 'Wieder drin:' ohne Werkzeug ist eine Behauptung", () => {
  // Woertlich aus der Probe (DeepSeek V4.1 Flash, Fynns Kontext, Runde 1 ohne Werkzeug).
  const PROBE =
    "Hast recht — ich habe zu weit vorgegriffen. Die Entlastungsmassnahme gilt für diese Woche bis 05.11., der 14.11. liegt 15 Tage danach. Den fasse ich nicht an.\n\n" +
    "Wieder drin: **Sa 14.11. Schwellenlauf**, ca. 50 Min mit 4×6 Min bei 4:05–4:12/km und 2 Min Trab dazwischen.";
  assert.equal(P.behauptetPlanAenderung(PROBE), true);
  assert.equal(P.behauptetPlanAenderung("**Wieder drin:** Sa 14.11. Schwellenlauf"), true);
  assert.equal(P.behauptetPlanAenderung("Der Schwellenlauf steht wieder am Samstag, 55 Min."), true);
  assert.equal(P.behauptetPlanAenderung("Morgen steht im Plan der Schwellenlauf."), false, "beschreibt den Plan");
});

test("beide Chat-Wege fragen planNachfassGrund (der Web-Chat hat keinen eigenen Durchlauf-Test)", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(quelle, /const planOffen = planNachfassGrund\(\{ absicht, antwortText: rundenText, gelaufeneWerkzeuge: turnLog\.tools \}\)/, datei);
  }
});
