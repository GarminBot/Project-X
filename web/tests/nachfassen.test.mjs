// Die Nachfass-Runde der Chat-Schleifen (lib/engines/nachfassen.ts) — als
// reine Funktionen und ueber den echten Messenger-Weg (askCoach) mit einem
// abgefangenen Modell gegen die lokale Datenbank.
//
// Der Anlass, 29.10.2026: Sabrina meldete per WhatsApp, sie habe bis auf die
// Kraft vom Montag alles nachgeholt, "also Plan nicht aendern". Der Coach
// trug den Lauf ein und bestaetigte es. Das Nachfassen hielt die
// Bestaetigung fuer eine erfasste Mahlzeit, sagte dem Modell "Der Athlet hat
// gerade eine Mahlzeit erzaehlt", und die Antwort dieser Runde ersetzte die
// richtige: "Ich habe von dir gerade keine Mahlzeit notiert".
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-nachfassen";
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
const { users, athleteProfiles, activities, rateLimits } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const N = await import("../lib/engines/nachfassen.ts");
const { ESS_NACHFASSEN, ESS_BEHAUPTUNG_NACHFASSEN } = await import("../lib/engines/essAbsicht.ts");
const { PLAN_NACHFASSEN } = await import("../lib/engines/planAbsicht.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { getCoachTurn } = await import("../lib/repo.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");

// ── Die reinen Bausteine ────────────────────────────────────────────────────

test("der Nachsatz sagt nur, was der Code weiss", () => {
  const behauptet = N.nachfassNotiz({ planOffen: false, essGrund: "behauptet" });
  assert.ok(behauptet.includes(ESS_BEHAUPTUNG_NACHFASSEN));
  assert.doesNotMatch(behauptet, /hat gerade eine Mahlzeit erzaehlt/, "bei einer blossen Behauptung weiss niemand, ob gegessen wurde");
  assert.ok(behauptet.includes(N.UNVERAENDERT));

  const erzaehlt = N.nachfassNotiz({ planOffen: false, essGrund: "erzaehlt" });
  assert.ok(erzaehlt.includes(ESS_NACHFASSEN));
  assert.ok(erzaehlt.includes(N.NACHFASS_SCHLUSS));

  const beides = N.nachfassNotiz({ planOffen: true, essGrund: "erzaehlt" });
  assert.ok(beides.includes(PLAN_NACHFASSEN) && beides.includes(ESS_NACHFASSEN));
  assert.equal(beides.split(N.UNVERAENDERT).length - 1, 1, "der Schluss steht genau einmal");

  // Kein Nachsatz darf mehr "antworte normal weiter" sagen: genau das liess
  // das Modell eine neue Antwort auf den Hinweis statt auf den Athleten schreiben.
  for (const t of [PLAN_NACHFASSEN, ESS_NACHFASSEN, ESS_BEHAUPTUNG_NACHFASSEN, N.NACHFASS_SCHLUSS]) {
    assert.doesNotMatch(t, /antworte normal weiter/);
  }
});

test("Den ersten Entwurf hat der Athlet nie gesehen: keine Korrektur, und Falsches geht nicht unveraendert durch", () => {
  const falsch = { art: "umfang", satz: "Die Woche liegt bei 260 Minuten.", hinweis: "Gerechnet sind 220.", ersatz: "" };
  for (const p of [{ planOffen: "behauptet" }, { aussagen: [falsch] }, { fragen: ["Bist du wieder gesund?", "Tut das Knie noch weh?"] }]) {
    const notiz = N.nachfassNotiz(p);
    assert.match(notiz, /hat der Athlet noch nicht bekommen[^]*ohne Korrektur, ohne Entschuldigung/, JSON.stringify(p));
    assert.equal(notiz.includes(N.UNVERAENDERT), p.planOffen != null, JSON.stringify(p));
  }
});

test("nachfassGrund fuer die Diagnose-Spur", () => {
  assert.equal(N.nachfassGrund({ planOffen: true, essGrund: null }), "plan");
  assert.equal(N.nachfassGrund({ planOffen: false, essGrund: "behauptet" }), "essen-behauptet");
  assert.equal(N.nachfassGrund({ planOffen: true, essGrund: "erzaehlt" }), "plan+essen-erzaehlt");
});

// ── Das Wochenskelett als dritter Anlass (30.10.2026) ──────────────────────
//
// Fynn, 29.10.: "Umgesetzt: Di und Do sind aus dem Wochenskelett raus" —
// gespeichert blieben beide, der Aufruf hatte nur den Mittwoch getragen.

const SKELETT_DI_MI_DO = normalisiereSkelett({
  eintraege: [
    { tag: "Di", rolle: "fix", hinweis: "Fussballtraining 19:30" },
    { tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" },
    { tag: "Do", rolle: "fix", hinweis: "Fussballtraining 19:30" },
  ],
  gesetztAm: "2026-10-29T20:33:55.000Z",
  quelle: "chat",
});
const UMGESETZT_2910 =
  "Umgesetzt:\n\n- **Di und Do sind aus dem Wochenskelett raus** — ab 11.11. hast du dort nichts mehr fix.\n" +
  "- **Mi bleibt als fixer Termin** drin: Matchli, 90 Min, freiwillig.";

test("Skelett: der Nachsatz nennt den gespeicherten Stand und den Weg, der Grund steht in der Spur", async () => {
  let gelesen = 0;
  const w = await N.pruefeSkelettBehauptung(UMGESETZT_2910, async () => {
    gelesen++;
    return SKELETT_DI_MI_DO;
  });
  assert.equal(gelesen, 1);
  assert.deepEqual(w.nochDrin.map((x) => x.tag), ["Di", "Do"]);
  const notiz = N.nachfassNotiz({ planOffen: false, essGrund: null, skelett: w });
  assert.match(notiz, /gespeichert ist dort aber weiterhin: Di fix \(Fussballtraining 19:30\), Do fix/);
  assert.match(notiz, /trainingSkeletonEntfernen: \["Di", "Do"\]/);
  assert.equal(notiz.split(N.UNVERAENDERT).length - 1, 1, "der Schluss steht genau einmal");
  assert.equal(N.nachfassGrund({ planOffen: false, essGrund: null, skelett: w }), "skelett");
  assert.equal(N.nachfassGrund({ planOffen: true, essGrund: "erzaehlt", skelett: w }), "plan+essen-erzaehlt+skelett");
});

test("Skelett: ohne das Wort wird nichts gelesen, und ein unlesbarer Stand behauptet nichts", async () => {
  let gelesen = 0;
  const nie = async () => {
    gelesen++;
    return SKELETT_DI_MI_DO;
  };
  assert.equal(await N.pruefeSkelettBehauptung("Di und Do sind raus aus dem Plan dieser Woche.", nie), null);
  assert.equal(gelesen, 0, "die Antwort nennt das Skelett nicht — keine Abfrage");
  assert.equal(
    await N.pruefeSkelettBehauptung(UMGESETZT_2910, async () => {
      throw new Error("Datenbank weg");
    }),
    null,
  );
  // Stimmt die Behauptung (Stand vom 30.10.), ist es kein Widerspruch.
  assert.equal(await N.pruefeSkelettBehauptung(UMGESETZT_2910, async () => normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix" }] })), null);
});

test("antwortNachNachfassen: [unveraendert] heisst die Antwort von vorher, und das Zeichen kommt nie beim Athleten an", () => {
  const vorher = "Danke — das Joggen von gestern ist nachgetragen, der Plan bleibt.";
  assert.deepEqual(N.antwortNachNachfassen(vorher, "[unveraendert]"), { text: vorher, unveraendert: true });
  assert.deepEqual(N.antwortNachNachfassen(vorher, " [Unverändert] "), { text: vorher, unveraendert: true });
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Passt so. [unveraendert]"), { text: vorher, unveraendert: true });
  // Markdown-Escape und das Wort allein zaehlen auch (Pruefer-Befund 29.10.).
  assert.deepEqual(N.antwortNachNachfassen(vorher, "\\[unveraendert\\]"), { text: vorher, unveraendert: true });
  // Mit Text daneben greift die Regel fuer "nur das Wort" nicht — dort muss das
  // Zeichen selbst den Escape kennen.
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Passt so. \\[unveraendert\\]"), { text: vorher, unveraendert: true });
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Unverändert."), { text: vorher, unveraendert: true });
  // Kommt die Runde leer zurueck, bleibt die Antwort von vorher.
  assert.deepEqual(N.antwortNachNachfassen(vorher, ""), { text: vorher, unveraendert: true });
  // Eine echte neue Antwort (das Modell hat korrigiert) gilt.
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Jetzt ist es eingetragen: 700 kcal."), { text: "Jetzt ist es eingetragen: 700 kcal.", unveraendert: false });
  // Ein Satz, in dem das Wort nur vorkommt, ist kein Zeichen.
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Dein Plan bleibt unverändert, viel Spass beim Lauf!"), {
    text: "Dein Plan bleibt unverändert, viel Spass beim Lauf!",
    unveraendert: false,
  });
  // Gab es vorher nichts, bleibt das Zeichen trotzdem draussen.
  assert.deepEqual(N.antwortNachNachfassen("  ", "[unveraendert]"), { text: "", unveraendert: true });
});

test("lief seit dem Hinweis ein Werkzeug, ist die Antwort von vorher veraltet — nur das Zeichen faellt weg (Pruefer-Befund 29.10.)", () => {
  const vorher = "Erfasst! Carbonara 720 kcal, damit stehst du bei rund 2'080 kcal.";
  assert.deepEqual(N.antwortNachNachfassen(vorher, "Jetzt eingetragen, Tagessumme 1'640 kcal. [unveraendert]", 1), {
    text: "Jetzt eingetragen, Tagessumme 1'640 kcal.",
    unveraendert: false,
  });
  assert.deepEqual(N.antwortNachNachfassen(vorher, "[unveraendert]", 1), { text: "", unveraendert: false });
  assert.equal(N.ohneUnveraendert("Unverändert."), "");
  assert.equal(N.ohneUnveraendert("Alles gut, unverändert geht es weiter."), "Alles gut, unverändert geht es weiter.");
});

// ── Der echte Weg: askCoach mit abgefangenem Modell ─────────────────────────

const echtesFetch = globalThis.fetch;
let modellAntworten = [];
let modellAnfragen = [];
/** Ab dieser Anfrage (0-basiert) antwortet der Anbieter nur noch mit 500. */
let kaputtAb = Infinity;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    modellAnfragen.push(body);
    if (modellAnfragen.length > kaputtAb) return new Response("kaputt", { status: 500 });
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
  await db.insert(users).values({ id, email: `nachfassen-${id}@test.invalid`, name: "Sabrina" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "fitness", level: "einsteiger", coachIntroCompleted: true, timezone: "Europe/Zurich" });
  return id;
}

/** Was das Modell in der letzten Anfrage als letzte Nutzer-Nachricht sah. */
function letzteNutzerNachricht(anfrage) {
  const n = [...anfrage.messages].reverse().find((m) => m.role === "user");
  return typeof n.content === "string" ? n.content : JSON.stringify(n.content);
}

const SABRINA = "Bis auf die Krafteinheit am Montag habe ich alles nachholen gemacht. Am Dienstag war ja mein Ruhetag. Also Plan nicht ändern.";

test("29.10. nachgespielt: der Coach traegt den Lauf ein und bestaetigt — die Bestaetigung kommt an, kein Nachfassen", async () => {
  const uid = await athlet();
  const gestern = shiftIsoDate(todayIsoIn("Europe/Zurich"), -1);
  const BESTAETIGUNG =
    "Danke, Sabrina — das Joggen von gestern habe ich nachgetragen. Der Plan bleibt, wie er ist.\n\n" +
    "Heute: 40 Min Gehen am Morgen, abends 30 Min Athletik. Zwischen den Einheiten eine halbe Faust Kohlenhydrat mit etwas Protein.";
  modellAnfragen = [];
  modellAntworten = [
    {
      tool_calls: [
        {
          id: "call_lauf",
          type: "function",
          function: {
            name: "log_training",
            arguments: JSON.stringify({ action: "add", date: gestern, title: "Gehen / lockeres Joggen", type: "Sonstiges", durationMin: 45 }),
          },
        },
      ],
    },
    { content: BESTAETIGUNG },
  ];
  const antwort = await askCoach(uid, SABRINA);

  assert.equal(antwort, BESTAETIGUNG);
  assert.equal(modellAnfragen.length, 2, "Werkzeug-Runde und Antwort — keine dritte Runde");
  const [lauf] = await db.select().from(activities).where(and(eq(activities.userId, uid), eq(activities.date, gestern)));
  assert.ok(lauf, "der Lauf muss eingetragen sein");
  const zug = await getCoachTurn(uid);
  assert.ok(!zug.nachgefasst, JSON.stringify(zug));
});

test("faellt das Nachfassen ins Leere, geht die Antwort von vorher hinaus — nicht eine ueber den Hinweis", async () => {
  const uid = await athlet();
  // Eine Bestaetigung mit Naehrwerten: der Pruefer schlaegt an (ohne
  // log_meal), obwohl es um das Training ging.
  const VORHER = "Lauf eingetragen. Nach dem Lauf passt etwas mit rund 500 kcal und 30 g Protein.";
  modellAnfragen = [];
  modellAntworten = [{ content: VORHER }, { content: "[unveraendert]" }];
  const antwort = await askCoach(uid, "Bin heute 8 km gelaufen, was soll ich danach essen?");

  assert.equal(antwort, VORHER);
  assert.equal(modellAnfragen.length, 2);
  const hinweis = letzteNutzerNachricht(modellAnfragen[1]);
  assert.ok(hinweis.includes(ESS_BEHAUPTUNG_NACHFASSEN), hinweis.slice(0, 400));
  assert.doesNotMatch(hinweis, /hat gerade eine Mahlzeit erzaehlt/);
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachgefasst, true);
  assert.equal(zug.nachfassGrund, "essen-behauptet");
  assert.equal(zug.nachfassUnveraendert, true);
});

test("kommt die Nachfass-Runde leer zurueck, geht die Antwort von vorher hinaus — ohne Abschluss-Aufruf, der den Hinweis saehe", async () => {
  const uid = await athlet();
  const VORHER = "Lauf eingetragen. Nach dem Lauf passt etwas mit rund 500 kcal und 30 g Protein.";
  modellAnfragen = [];
  modellAntworten = [{ content: VORHER }, { content: "" }];
  const antwort = await askCoach(uid, "Bin heute 8 km gelaufen, was soll ich danach essen?");
  assert.equal(antwort, VORHER);
  assert.equal(modellAnfragen.length, 2, "kein dritter Aufruf");
  assert.equal((await getCoachTurn(uid)).closingUsed, false);
});

test("scheitert die Nachfass-Runde ganz, geht die Antwort von vorher hinaus — kein Rueckfall, der den Hinweis saehe", async () => {
  const uid = await athlet();
  const VORHER = "Lauf eingetragen. Nach dem Lauf passt etwas mit rund 500 kcal und 30 g Protein.";
  modellAnfragen = [];
  modellAntworten = [{ content: VORHER }];
  // Ab dem zweiten Aufruf nur noch 500: die Nachfass-Runde scheitert samt
  // Wiederholung und Kreuz-Rueckfall.
  kaputtAb = 1;
  try {
    const antwort = await askCoach(uid, "Bin heute 8 km gelaufen, was soll ich danach essen?");
    assert.equal(antwort, VORHER);
    const zug = await getCoachTurn(uid);
    assert.equal(zug.nachfassUnveraendert, true);
    assert.equal(zug.closingUsed, false);
  } finally {
    kaputtAb = Infinity;
    _sicherungZuruecksetzen();
  }
});

test("lief nach dem Hinweis ein Werkzeug, geht nie die veraltete Antwort hinaus — und das Zeichen auch nicht aus dem Abschluss-Aufruf", async () => {
  const uid = await athlet();
  const heute = todayIsoIn("Europe/Zurich");
  const VERALTET = "Erfasst! Pasta mit Poulet, rund 700 kcal. Damit stehst du bei 1'450 kcal.";
  modellAnfragen = [];
  modellAntworten = [
    { content: VERALTET },
    {
      tool_calls: [
        {
          id: "call_nach_hinweis",
          type: "function",
          function: { name: "log_training", arguments: JSON.stringify({ action: "add", date: heute, title: "Lauf", type: "Lauf", durationMin: 40 }) },
        },
      ],
    },
    { content: "[unveraendert]" },
    // Der Abschluss-Aufruf liest den Hinweis im Verlauf mit.
    { content: "[unveraendert] Eingetragen ist jetzt der Lauf von heute, 40 Minuten." },
  ];
  const antwort = await askCoach(uid, "Pasta mit Poulet, dazu ein Salat");
  assert.equal(antwort, "Eingetragen ist jetzt der Lauf von heute, 40 Minuten.");
  assert.doesNotMatch(antwort, /1'450|unver/i);
  assert.equal(modellAnfragen.length, 4);
  const zug = await getCoachTurn(uid);
  assert.equal(zug.closingUsed, true);
  assert.ok(!zug.nachfassUnveraendert, "nach einem Werkzeug gilt die alte Antwort nicht");
});

test("korrigiert das Modell nach dem Nachfassen, gilt die neue Antwort", async () => {
  const uid = await athlet();
  modellAnfragen = [];
  modellAntworten = [
    { content: "Erfasst! Pasta mit Poulet, rund 700 kcal. Damit stehst du bei 1'450 kcal." },
    { content: "Entschuldige — eingetragen hatte ich noch nichts. Wie gross war die Portion?" },
  ];
  const antwort = await askCoach(uid, "Pasta mit Poulet, dazu ein Salat");
  assert.equal(antwort, "Entschuldige — eingetragen hatte ich noch nichts. Wie gross war die Portion?");
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "essen-behauptet");
  assert.ok(!zug.nachfassUnveraendert);
});

test("29.10., Fynn nachgespielt: 'Di und Do sind raus' bei stehendem Skelett — nachgefasst, entfernt, und erst dann die Antwort", async () => {
  const uid = await athlet();
  await db.update(athleteProfiles).set({ trainingSkeleton: SKELETT_DI_MI_DO }).where(eq(athleteProfiles.userId, uid));
  const RICHTIG = "Jetzt stimmt es: Di und Do sind aus dem Wochenskelett raus, fix bleibt nur das Matchli am Mittwoch.";
  modellAnfragen = [];
  modellAntworten = [
    { content: UMGESETZT_2910 },
    {
      tool_calls: [
        {
          id: "call_skelett",
          type: "function",
          function: {
            name: "update_athlete_settings",
            arguments: JSON.stringify({ reasoning: "Di und Do fallen weg, nur noch das Matchli am Mittwoch.", trainingSkeletonEntfernen: ["Di", "Do"] }),
          },
        },
      ],
    },
    { content: RICHTIG },
  ];
  const antwort = await askCoach(uid, "Nurnoch das mittwochmätchlu");

  assert.equal(antwort, RICHTIG);
  assert.equal(modellAnfragen.length, 3, "Antwort, Nachfass-Runde mit Werkzeug, Antwort nach dem Werkzeug");
  const hinweis = letzteNutzerNachricht(modellAnfragen[1]);
  assert.match(hinweis, /Deine Antwort sagt, Di und Do seien aus dem Wochenskelett raus/);
  assert.match(hinweis, /trainingSkeletonEntfernen/);
  const [p] = await db.select({ s: athleteProfiles.trainingSkeleton }).from(athleteProfiles).where(eq(athleteProfiles.userId, uid));
  assert.deepEqual(p.s.eintraege.map((e) => e.tag), ["Mi"], "Di und Do sind jetzt wirklich raus");
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "skelett");
});

test("stimmt die Skelett-Behauptung, wird nicht nachgefasst", async () => {
  const uid = await athlet();
  await db
    .update(athleteProfiles)
    .set({ trainingSkeleton: normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }], quelle: "chat" }) })
    .where(eq(athleteProfiles.userId, uid));
  modellAnfragen = [];
  modellAntworten = [{ content: UMGESETZT_2910 }];
  const antwort = await askCoach(uid, "Nurnoch das mittwochmätchlu");
  assert.equal(antwort, UMGESETZT_2910);
  assert.equal(modellAnfragen.length, 1);
  assert.ok(!(await getCoachTurn(uid)).nachgefasst);
});
