// Die vier Fehler des Feldtags vom 19.09.2026.
//
// Ein Athlet lief einen 20-Minuten-Feldtest. Was er danach erlebte:
//
//  1. Als Rueckmeldung kam roher Werkzeug-Text per Telegram.
//  2. Der Coach konnte die Testpace eine Stunde lang nicht nennen — sie lag
//     die ganze Zeit als Runde 9 in der Datenbank, stand aber nicht im
//     Kontext, also fragte er live bei Garmin (500) und bat um einen
//     Screenshot.
//  3. Die daraus abgeleitete Schwellenpace wurde als 4.32 gespeichert und
//     damit als 4:19/km gelesen — 13 s/km zu schnell.
//  4. Der Wetterwert 45 wurde als 45 °C gelesen (real ~7-10 °C) und trieb
//     die Trinkempfehlung auf 3.9-5.5 Liter.
//
// Jeder Test hier prueft die ZUSAGE, nicht eine Formulierung, und fuehrt die
// echte Funktion aus statt den Quelltext zu lesen.
import { test } from "node:test";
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { istModellArtefakt, ohneWerkzeugReste } = await import("../lib/textFormat.ts");
const { paceAusText } = await import("../lib/thresholds.ts");
const { celsius } = await import("../lib/garminActivityDetail.ts");
const { proaktiveWerkzeugRunde } = await import("../lib/proaktivRunde.ts");

// ── 1. DIE MUELL-NACHRICHT ──────────────────────────────────────────────────

// Wortgleich das, was der Athlet am 19.09.2026 um 09:36 per Telegram bekam.
const ECHTE_MUELLNACHRICHT = '</arg_key><arg_value>["activity_details"]</arg_value></tool_call>';

test("die echte Muell-Nachricht wird als Artefakt erkannt", () => {
  assert.equal(istModellArtefakt(ECHTE_MUELLNACHRICHT), true);
});

test("Artefakt-Reste hinter einem brauchbaren Absatz zaehlen auch", () => {
  assert.equal(
    istModellArtefakt("Sauber gelaufen, Erich!\n\n<tool_call>{\"name\":\"log_training\"}"),
    true,
    "eine halbe Nachricht mit XML am Ende ist genauso unbrauchbar",
  );
});

test("normale Coach-Nachrichten sind KEINE Artefakte", () => {
  // Fehlalarm-Fallen: Sonderzeichen und Formatierung, die echt vorkommen.
  const echte = [
    "Sauber gemacht — **9.15 km in 55 Min**, Ø 6:02/km bei 126 bpm.",
    "Heute unter <30 Min bleiben, dann passt es.",
    "Puls <3 Schlaege ueber der Norm, das ist nichts.",
    "Trink heute 2700-3350 ml, verteilt ueber den Tag.",
    "Der Test lief mit 4:23/km — neue Schwelle 4:32/km.",
    "",
  ];
  for (const t of echte) {
    assert.equal(istModellArtefakt(t), false, `faelschlich als Artefakt erkannt: ${t}`);
  }
});

test("eine brauchbare Nachricht mit Rest am Ende wird GERETTET, nicht verworfen", () => {
  // Der echte zweite Fall: Morgennachricht an Noe vom 01.09.2026, 1095
  // Zeichen, mit </arg_value></tool_call> hinten angeklebt. Die zu
  // verwerfen waere der teurere Fehler gewesen.
  const echt =
    "Guten Morgen Noe — schoen, dass du wieder im Rhythmus bist. Deine Nacht: 7.8 h Schlaf, " +
    "Ruhepuls 48, HRV 61. Heute steht die lockere Rad-Grundlage an, 90 Min in Z2. " +
    "Sind die Beine nach dem Wochenende noch schwer, oder bist du wieder frisch?";
  const g = ohneWerkzeugReste(echt + "</arg_value></tool_call>");
  assert.equal(g.verworfen, false, "eine vollstaendige Nachricht darf nicht wegen des Rests sterben");
  assert.equal(g.text, echt, "der Rest muss weg, der Text unveraendert bleiben");
});

test("ein Werkzeugaufruf als Text verwirft die ganze Antwort, sein Ergebnis ist erfunden (15.11.2026)", () => {
  // Morgengruss vom 15.11.2026: der Aufruf stand mit seinem Wetter-JSON vor der Anrede,
  // und das Wetter im Text kam aus diesem erfundenen Ergebnis. Der Morgengruss macht
  // danach seinen zweiten Versuch (lib/briefing.ts), die anderen Wege senden nichts.
  const prosa =
    "Guten Morgen — heute ist es soweit: **Frauenfeld Halbmarathon**, 21.2 km, und der Plan ist bewusst ruhig formuliert. " +
    "Frauenfeld hat 2 °C am Morgen, trocken und bedeckt, gegen Mittag etwa 10 °C.";
  const roh =
    'extern#tool# get_weather {"ort":"Frauenfeld"}#result#{"ort":"Frauenfeld","aktuell":{"temp":2,"bedingung":"bedeckt"},"hoechstwert":10,"niederschlag_wahrscheinlichkeit":15}extern ' +
    prosa;
  assert.equal(istModellArtefakt(roh), true);
  assert.deepEqual(ohneWerkzeugReste(roh), { text: "", verworfen: true });
  assert.equal(ohneWerkzeugReste('extern#tool# get_weather {"ort":"Bern"}#result#{"temp":2}extern').verworfen, true);
  // Pruefer 16.11.2026: ein Aufruf ohne Ergebnis und Prosa bis zu einem zweiten Aufruf —
  // die Regex nahm die Prosa dazwischen mit und schickte nur den Rest.
  const zwei =
    'extern#tool# get_weather {"ort":"Bern"}extern Guten Morgen Ian — heute ist es soweit, 7.4 h Schlaf, Ruhepuls 48. ' +
    'extern#tool# schedule_message {"a":1}#result#{"ok":true}extern Bis später, und viel Glück beim Rennen heute Vormittag in Bern!';
  assert.deepEqual(ohneWerkzeugReste(zwei), { text: "", verworfen: true });
  // Gross oder klein geschrieben, gleich.
  assert.equal(ohneWerkzeugReste(`${prosa} #TOOL# x`).verworfen, true);
});

test("eine lange, entartete Ausgabe mit vielen Aufrufen wird linear geprueft, nicht in Sekunden", () => {
  // Pruefer 16.11.2026: die alte Regex brauchte fuer 13.6k Zeichen 9.6 s, im Event-Loop
  // eines Laufs mit harter Frist.
  const block = 'extern#tool# get_weather {"ort":"Frauenfeld"}#result#{"ort":"Frauenfeld","aktuell":{"temp":2}}';
  const roh = block.repeat(400).slice(0, -7);
  const start = performance.now();
  const r = ohneWerkzeugReste(roh);
  const ms = performance.now() - start;
  assert.equal(r.verworfen, true);
  assert.ok(ms < 200, `${roh.length} Zeichen brauchten ${ms.toFixed(0)} ms`);
});

test("ein Text ohne Reste laeuft unveraendert durch", () => {
  const echt = "Sauber gelaufen — 4:23/km auf 20 Minuten ist ein starker Test.";
  assert.deepEqual(ohneWerkzeugReste(echt), { text: echt, verworfen: false });
});

test("die proaktive Runde verwirft eine Artefakt-Antwort wie eine leere", async () => {
  // Kein Werkzeug-Aufruf, nur Text — genau die Lage vom 19.09.: EIN Aufruf,
  // 297 Output-Tokens, und der Inhalt war Werkzeug-Syntax.
  const ergebnis = await proaktiveWerkzeugRunde({
    userId: randomUUID(),
    label: "test",
    model: "z-ai/glm-5.3-flash",
    maxTokens: 2000,
    system: "s",
    messages: [{ role: "user", content: "was sagst du zum Test?" }],
    aufruf: async () => ({
      content: [{ type: "text", text: ECHTE_MUELLNACHRICHT }],
      stop_reason: "end_turn",
      usage: {},
      model: "z-ai/glm-5.3-flash",
    }),
  });
  assert.equal(ergebnis.text, "", "der Rohtext darf nicht als Nachricht durchgehen");
});

test("die proaktive Runde laesst eine echte Nachricht unveraendert durch", async () => {
  const echt = "Sauber gelaufen — 4:23/km auf 20 Minuten ist ein starker Test.";
  const ergebnis = await proaktiveWerkzeugRunde({
    userId: randomUUID(),
    label: "test",
    model: "z-ai/glm-5.3-flash",
    maxTokens: 2000,
    system: "s",
    messages: [{ role: "user", content: "was sagst du zum Test?" }],
    aufruf: async () => ({
      content: [{ type: "text", text: echt }],
      stop_reason: "end_turn",
      usage: {},
      model: "z-ai/glm-5.3-flash",
    }),
  });
  assert.equal(ergebnis.text, echt);
});

// ── 3. DIE SCHWELLENPACE ────────────────────────────────────────────────────

test('"4:32" wird als 4 Minuten 32 Sekunden gelesen', () => {
  const g = paceAusText("4:32");
  assert.equal(g.ok, true);
  // 4 + 32/60 = 4.5333..., NICHT 4.32
  assert.equal(g.minProKm, 4.533);
});

test("eine blosse Zahl wird abgelehnt statt gedeutet", () => {
  // Das ist der Kern: 4.32 koennte 4:19 oder 4:32 meinen. Beides sind
  // plausible Laufpaces — raten hiesse, in der Haelfte der Faelle eine
  // falsche Trainingsvorgabe zu speichern.
  const g = paceAusText(4.32);
  assert.equal(g.ok, false);
  assert.match(g.grund, /mehrdeutig/);
  assert.match(g.grund, /4:19/, "die Meldung muss zeigen, was die Zahl bedeuten WUERDE");
  assert.match(g.grund, /4:32/, "und wie man es richtig schreibt");
});

test('"4.32" mit zwei Nachkommastellen ist als m.ss gemeint', () => {
  // So tippt ein Mensch die Pace, wenn der Doppelpunkt fehlt.
  assert.deepEqual(paceAusText("4.32"), { ok: true, minProKm: 4.533 });
  assert.deepEqual(paceAusText("4,32"), { ok: true, minProKm: 4.533 });
});

test("Einheit am Ende stoert nicht", () => {
  assert.deepEqual(paceAusText("4:32/km"), { ok: true, minProKm: 4.533 });
  assert.deepEqual(paceAusText("4:32 min/km"), { ok: true, minProKm: 4.533 });
});

test("unbrauchbare Eingaben werden benannt, nicht geraten", () => {
  for (const eingabe of ["272", "4.5", "schnell", "", "4:75"]) {
    const g = paceAusText(eingabe);
    assert.equal(g.ok, false, `haette abgelehnt werden muessen: ${eingabe}`);
    assert.ok(g.grund.length > 10, "die Ablehnung muss sagen, was zu tun ist");
  }
});

test("Sekunden unter 60 an der Grenze", () => {
  assert.deepEqual(paceAusText("4:59"), { ok: true, minProKm: 4.983 });
  assert.deepEqual(paceAusText("4:00"), { ok: true, minProKm: 4 });
});

// ── 4. DIE TEMPERATUR ───────────────────────────────────────────────────────

//
// AM 23.12.2026 UMGEDREHT: hier stand «plausible Celsius-Werte bleiben
// unangetastet» (9 bis 40), mit der Begruendung, 38 der 40 gespeicherten Werte
// laegen zwischen 9 und 31 und koennten im September keine Fahrenheit sein.
// Gespeichert ist aber der Wert NACH celsius(): 48 bis 88 °F lagen ueber der
// Grenze und standen richtig umgerechnet da. Im Dezember lagen die Rohwerte
// darunter, und die Zeilen sagten 26 bis 39 °C bei −3 bis +4 °C. Dieser
// Endpunkt liefert immer Fahrenheit.

test("45 wird als Fahrenheit gelesen — der echte Wert vom 19.09.", () => {
  // Garmin meldete 45 fuer einen Lauf um 8:23 Uhr in Schruns. Der
  // Wetterdienst nannte 9 °C fuer denselben Morgen, 45 °F sind 7 °C.
  assert.equal(celsius(45), 7);
});

test("auch ein kleiner Wert ist Fahrenheit — der Dezember 2026", () => {
  for (const [f, c] of [[26, -3], [32, 0], [39, 4], [40, 4], [14, -10], [0, -18]]) {
    assert.equal(celsius(f), c, `${f} °F sind ${c} °C`);
  }
});

test("die Septemberwerte vom 19.09. kommen gleich heraus wie damals", () => {
  // 9 bis 31 °C standen in der Datenbank. Aus denselben Rohwerten entsteht
  // dasselbe, die Aenderung verschiebt also keinen richtigen Wert.
  for (const [f, c] of [[48, 9], [61, 16], [68, 20], [75, 24], [88, 31]]) {
    assert.equal(celsius(f), c);
  }
});

test("eindeutige Fahrenheit-Werte weiterhin", () => {
  assert.equal(celsius(86), 30);
  assert.equal(celsius(50), 10);
});

test("Unsinn bleibt Unsinn", () => {
  assert.equal(celsius(null), null);
  assert.equal(celsius(-90), null);
  assert.equal(celsius(300), null);
});

// ── 2. DIE RUNDEN IM KONTEXT ────────────────────────────────────────────────
//
// Der Verdrahtungs-Nachweis, gegen die echte lokale Datenbank und ueber
// buildAthleteContext — also denselben Weg wie der Chat. renderRunden gab es
// seit dem 30.08.; sie erreichte nur den Post-Workout-Pfad. Eine Funktion,
// die niemand aufruft, ist von einer fehlenden nicht zu unterscheiden.

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");
const { todayIsoZurich } = await import("../lib/time.ts");

/** Die 11 echten Runden des Feldtests vom 19.09.2026. Runde 9 ist der Test. */
const FELDTEST_RUNDEN = [
  { distanzM: 2585, sekunden: 900, puls: 125, paceMinProKm: 5.8 },
  { distanzM: 74, sekunden: 30, puls: 144, paceMinProKm: 6.78 },
  { distanzM: 109, sekunden: 78, puls: 129, paceMinProKm: 11.42 },
  { distanzM: 125, sekunden: 30, puls: 120, paceMinProKm: 4.02 },
  { distanzM: 110, sekunden: 78, puls: 152, paceMinProKm: 11.35 },
  { distanzM: 38, sekunden: 30, puls: 141, paceMinProKm: 13.18 },
  { distanzM: 188, sekunden: 78, puls: 127, paceMinProKm: 6.65 },
  { distanzM: 202, sekunden: 150, puls: 135, paceMinProKm: 12.37 },
  { distanzM: 4561, sekunden: 1200, puls: 172, paceMinProKm: 4.38 },
  { distanzM: 2319, sekunden: 900, puls: 136, paceMinProKm: 6.47 },
  { distanzM: 1627, sekunden: 570, puls: 129, paceMinProKm: 5.85 },
];

async function kontoMitFeldtest(mitRunden) {
  const [u] = await db
    .insert(users)
    .values({ email: `feldtest-${randomUUID()}@example.invalid`, name: "Feldtest" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await db.insert(activities).values({
    userId: u.id,
    source: "Garmin",
    externalId: `garmin-${randomUUID()}`,
    date: todayIsoZurich(),
    type: "running",
    title: "Schruns - 20-min-Feldtest",
    distanceKm: 11.94,
    durationMin: 67,
    avgHr: 143,
    garminDetail: mitRunden ? { runden: FELDTEST_RUNDEN, maxHr: 185 } : { maxHr: 185 },
  });
  return u.id;
}

async function kontextVon(userId) {
  const profile = await getAthleteProfile(userId);
  const { getActivities } = await import("../lib/repo.ts");
  return buildAthleteContext({
    profile,
    memory: [],
    activities: await getActivities(userId, 50),
    healthDays: [],
    zyklusTage: [],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

test("die Testpace steht im Kontext, ohne dass jemand Garmin fragen muss", async () => {
  const userId = await kontoMitFeldtest(true);
  try {
    const text = await kontextVon(userId);
    assert.match(text, /- Runden \(/, "die Runden-Zeile fehlt im Kontext");
    // Die eine Zahl, um die es an dem Tag ging: 4561 m in 20:00.
    assert.match(text, /4\.56 km, 20:00/, "Runde 9 — die 20 Testminuten — steht nicht da");
    assert.match(text, /172 bpm/, "der Testpuls fehlt");
    assert.match(text, /Schruns - 20-min-Feldtest/, "ohne Titel ordnet der Coach die Runden dem falschen Tag zu");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});

test("ohne Runden steht auch keine Runden-Zeile da", async () => {
  const userId = await kontoMitFeldtest(false);
  try {
    const text = await kontextVon(userId);
    assert.doesNotMatch(text, /- Runden \(/, "eine leere Runden-Zeile waere Rauschen");
  } finally {
    await db.delete(users).where(eq(users.id, userId));
  }
});
