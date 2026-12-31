// Essen und Trinken von sich aus: "Nur wenn ich frage", "Nur am Morgen",
// "Wenn es zählt" (01.11.2026).
//
// Fynn: "dies soll anschaltbar und abschaltbar sein auf der /coach seite.
// oder auch nur teils (nur in der morgennachricht) oder einmal am mittag etc.
// aber man soll sie abschalten können". Aus drei Entwuerfen gewaehlt: EINE
// Wahl mit drei Stufen, kein Mittag, und auch eingeschaltet nur an Tagen, an
// denen es zaehlt.
//
// Geprueft: die reinen Regeln (lib/essensvorschlag.ts), die Erkennung an
// Saetzen aus der Produktion, und die echten Wege mit abgefangenem Modell
// gegen die lokale Datenbank — Morgengruss, Rueckmeldung nach dem Training,
// Abend-Hinweis (proaktiver Lauf und die Funktion selbst), das Werkzeug, der
// Kontext. Dazu der Fall, der zeigte, dass die Anweisung allein nicht haelt:
// Fynns Morgengruss vom 31.10. ("iss und trink ordentlich" an einem Ruhetag).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-essen-hinweise";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
process.env.TELEGRAM_BOT_TOKEN = "123:essenhinweise";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const E = await import("../lib/essensvorschlag.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts, activities, rateLimits, connections, coachMessages, healthMetrics, meals } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { ohneCodeMarker } = await import("../lib/chatMarker.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { checkNutritionSufficiency } = await import("../lib/nutrition.ts");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { executeSettingsTool, SETTINGS_TOOL } = await import("../lib/settingsTool.ts");
const { todayIsoIn, shiftIsoDate, currentTimeIn } = await import("../lib/time.ts");

// ── Die reinen Regeln ───────────────────────────────────────────────────────

const e = (title, sessionTyp, durationMin) => ({ title, sessionTyp, durationMin, detail: "" });
const HART = [e("Schwellenlauf", "schwelle", 55)];
const RUHE = [e("Ruhetag nach dem Heimspiel", "ruhe", 0)];

test("drei Stufen, der Standard ist das Verhalten vom 30.10. — und die Spalte hat denselben Default", () => {
  assert.deepEqual([...E.ESSEN_HINWEISE], ["aus", "morgens", "zaehlt"]);
  assert.equal(E.ESSEN_HINWEISE_STANDARD, "zaehlt");
  const schema = lies("db/schema.ts").match(/essenHinweise: text\("essen_hinweise"\)\.notNull\(\)\.default\("([a-z]+)"\)/);
  assert.ok(schema, "die Spalte fehlt in db/schema.ts oder ist nicht NOT NULL mit Default");
  assert.equal(schema[1], E.ESSEN_HINWEISE_STANDARD);
  assert.match(lies("db/migrations/0117_essen_hinweise.sql"), /ADD COLUMN IF NOT EXISTS "essen_hinweise" text DEFAULT 'zaehlt' NOT NULL/);
  assert.deepEqual(E.ESSEN_HINWEISE_ANZEIGE.map((s) => s.id), [...E.ESSEN_HINWEISE], "die Auswahl zeigt jede Stufe genau einmal, in dieser Folge");
  assert.deepEqual(E.ESSEN_HINWEISE_ANZEIGE.map((s) => s.name), ["Nur wenn ich frage", "Nur am Morgen", "Wenn es zählt"]);
  assert.equal(E.loeseEssenHinweise("nie"), "zaehlt", "ein falscher Wert faellt auf den Standard");
  assert.equal(E.loeseEssenHinweise(null), "zaehlt");
  assert.equal(E.loeseEssenHinweise("aus"), "aus");
});

test("Morgengruss: 'Nur wenn ich frage' heisst nie, auch am Spieltag — 'Nur am Morgen' entscheidet wie bisher", () => {
  const aus = E.essensvorschlagHeute(HART, false, "aus");
  assert.equal(aus.ja, false);
  assert.match(aus.grund, /Einstellung/);
  assert.equal(E.essensvorschlagHeute(HART, true, "aus").ja, false, "auch das Spiel aus races macht keinen Vorschlag");
  assert.equal(E.essensvorschlagHeute(HART, false, "morgens").ja, true);
  assert.equal(E.essensvorschlagHeute(HART, false, "zaehlt").ja, true);
  assert.equal(E.essensvorschlagHeute(HART).ja, true, "ohne Stufe der Standard");
  assert.equal(E.essensvorschlagHeute(RUHE, false, "morgens").ja, false, "nur an Tagen, an denen es zaehlt");
});

test("Nach dem Training: nur 'Wenn es zählt' spricht Essen an, auch nach 90 Minuten", () => {
  const heute = [e("Longrun", "z1z2", 90)];
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 90, heute, stufe: "zaehlt" }).ja, true);
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 90, heute }).ja, true, "ohne Stufe der Standard");
  const morgens = E.ernaehrungNachEinheit({ dauerMin: 90, heute, stufe: "morgens" });
  assert.equal(morgens.ja, false);
  assert.match(morgens.grund, /nur in der Morgennachricht/);
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 120, heute, wettkampfHeute: true, stufe: "aus" }).ja, false);
});

test("Abend-Hinweis: nur bei 'Wenn es zählt'", () => {
  assert.equal(E.abendHinweisErlaubt("zaehlt"), true);
  assert.equal(E.abendHinweisErlaubt(undefined), true, "ohne Stufe der Standard");
  assert.equal(E.abendHinweisErlaubt("morgens"), false);
  assert.equal(E.abendHinweisErlaubt("aus"), false);
});

// ── Die Erkennung, an Saetzen aus der Produktion ────────────────────────────

test("Erkennung: was Essen oder Trinken meint, und was nur so klingt", () => {
  const ja = [
    // Fynn 31.10., an einem Ruhetag ohne Vorschlag
    "Ein Hinweis, der heute zählt: iss und trink ordentlich, damit die Speicher für den 42-Minuten-Lauf morgen stehen.",
    "Zum Essen: morgens eine Faust Kohlenhydrate (Haferflocken oder Brot) mit einer Handvoll Protein, mittags eine Faust Reis.",
    "Weil heute zwei Einheiten anstehen, ist das Essen dazwischen der wichtigste Teil des Tages: nach der ersten Fahrt eine Banane und ein Becher Joghurt.",
    "Zwei Dinge zaehlen heute: Natrium und Fluessigkeit mitnehmen.",
    "Abend dasselbe Muster mit Brot und einem Daumen Olivenöl oder ein paar Nüssen.",
    "Bewusst KH-lastig, nicht zu fett am Abend.",
    "Trink in der nächsten Stunde 500 ml.",
    "Nimm zwei Gels mit.",
    "Hast du heute schon gegessen?",
    "Ein Becher Naturjoghurt.",
    "Abends Rindfleisch mit Kartoffeln.",
    "Mittags Hüttenkäse.",
    "Eine Zwischenmahlzeit reicht.",
    "Ein Sportgetränk statt Wasser.",
    "Vollkornbrot zum Morgenessen.",
  ];
  const nein = [
    "Guten Morgen, Fynn. 6.8 h Schlaf, Score 81, Ruhepuls 44 und HRV 84 — alles praktisch auf deiner Norm.",
    "Bei Regen steht Wasser auf der Strasse, lauf im Gelände vorsichtig.",
    "Die Reise am Donnerstag: hast du die Laufschuhe dabei?",
    "Das ist der Preis für drei Fussball-Einheiten in sechs Tagen.",
    "Mach die Runde auf eigene Faust, ohne Uhr.",
    "Spar dir die Energie für den Schwellenlauf am Samstag.",
    "Der Flaschenhals ist gerade der Schlaf, nicht das Training.",
    "Sonnenmilch nicht vergessen.",
    "Hast du die Kontaktlinsen dabei?",
    "Training mit Herrn Fischer.",
    "Drück die Daumen fürs Spiel.",
    "Wie fühlen sich die Gelenke an?",
    "Nach der Feier früh ins Bett.",
  ];
  for (const s of ja) assert.equal(E.istEssensSatz(s), true, `nicht erkannt: ${s}`);
  for (const s of nein) assert.equal(E.istEssensSatz(s), false, `Fehlalarm: ${s}`);
});

const FYNN_3110 = `Guten Morgen, Fynn. 6.8 h Schlaf, Score 81, Ruhepuls 44 und HRV 84 — alles praktisch auf deiner Norm, nur der Schlaf liegt gut eine Stunde darunter. Nach dem Spiel gestern völlig okay.

Heute steht der **Ruhetag** aus dem Plan, und der bleibt so: keine Läufe, kein Alibi-Programm. Drei Fussball-Einheiten in sechs Tagen sind Last genug, und morgen wird wieder gelaufen.

Ein Hinweis, der heute zählt: iss und trink ordentlich, damit die Speicher für den 42-Minuten-Lauf morgen stehen. Nicht übertreiben, aber auch nicht den Tag über vergessen.

Die Entlastungswoche läuft ab Montag, da geht das Volumen runter. Bis dahin bleibt es ruhig.`;

test("ohneEssen: Fynns Morgengruss vom 31.10. ohne den Absatz zum Essen — alles andere unveraendert", () => {
  assert.deepEqual(E.essenImText(FYNN_3110), [
    "Ein Hinweis, der heute zählt: iss und trink ordentlich, damit die Speicher für den 42-Minuten-Lauf morgen stehen.",
  ]);
  const absaetze = FYNN_3110.split("\n\n");
  assert.equal(E.ohneEssen(FYNN_3110), [absaetze[0], absaetze[1], absaetze[3]].join("\n\n"), "der verwaiste Nachsatz faellt mit dem Absatz weg");
  // Ein Satz unter mehreren: nur er faellt weg.
  assert.equal(
    E.ohneEssen("Starke Einheit, 12 km in 5:10 im Schnitt. Trink jetzt einen halben Liter. Morgen ist locker, das passt zum Plan. Wie hat es sich angefühlt?"),
    "Starke Einheit, 12 km in 5:10 im Schnitt. Morgen ist locker, das passt zum Plan. Wie hat es sich angefühlt?",
  );
  // Ohne Leerzeichen nach dem Punkt (Noe 22.10.): der Satz davor bleibt.
  assert.deepEqual(E.essenImText("Morgen ist der volle Ruhetag, damit die Schwelle mit Qualität läuft.Jetzt an den Abend denken: KH + Protein."), [
    "Jetzt an den Abend denken: KH + Protein.",
  ]);
  const ohne = "Guten Morgen. Heute 55 Minuten Schwellenlauf, 3×8 Min.\n\nWie fühlen sich die Beine an?";
  assert.equal(E.ohneEssen(ohne), ohne, "ein Text ohne Essen bleibt Zeichen fuer Zeichen");
});

// ── Die echten Wege ─────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let anfragen = [];
/** Antworten der Reihe nach; ist die Liste leer, kommt ANTWORT. */
let antworten = [];
const ANTWORT = "Passt so.";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(body);
    const text = antworten.length > 0 ? antworten.shift() : ANTWORT;
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    await db.delete(users).where(inArray(users.id, konten));
  }
});

/** Eine Zeitzone, in der es gerade Tag ist — die Rueckmeldung ruht nachts. */
function zoneAmTag() {
  const kandidaten = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"];
  const z = kandidaten.find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  if (!z) throw new Error("keine Zeitzone mit Tag gefunden");
  return z;
}

/** Eine Zone, in der es JETZT `stunde`:xx Uhr ist. Etc/GMT-N heisst UTC+N. */
function zoneUm(stunde) {
  let versatz = (((stunde - new Date().getUTCHours()) % 24) + 24) % 24;
  if (versatz > 14) versatz -= 24;
  return versatz === 0 ? "Etc/GMT" : `Etc/GMT${versatz > 0 ? "-" : "+"}${Math.abs(versatz)}`;
}

let chatNr = 993300;
async function athlet(teil = {}, { telegram = false } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `essen-hinweise-${id}@test.invalid`, name: "Fynn" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", ...teil });
  if (telegram) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatNr++) });
  return id;
}

/** Was das Modell als Text der letzten Nutzer-Nachricht las — alle Bloecke. */
function letzteNutzerTexte(anfrage) {
  const n = [...anfrage.messages].reverse().find((m) => m.role === "user");
  if (typeof n.content === "string") return [n.content];
  return n.content.filter((b) => b.type === "text").map((b) => b.text);
}

/** Was der Coach geschrieben hat. Skala und Quelle haengt der Code darunter, sie sagen hier nichts. */
const gesendet = async (uid) =>
  (await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")))).map((m) => ohneCodeMarker(m.content));

const HEUTE = todayIsoIn("Europe/Zurich");
const ZIEL_HEUTE = { day: { date: HEUTE, calories: 2900, carbs: 400, protein: 140, fat: 80, trainingSummary: "", rationale: "" } };

async function morgengruss(uid, planZeilen) {
  for (const z of planZeilen) {
    await db.insert(plannedWorkouts).values({ userId: uid, date: HEUTE, day: "Fr", herkunft: "coach", detail: "", ...z });
  }
  anfragen = [];
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(anfragen.length >= 1);
  return letzteNutzerTexte(anfragen[0]).join("\n");
}

test("Morgengruss bei 'Nur wenn ich frage' an einem harten Tag: keine Zeile 'Ernaehrung heute', die kuerzere Spanne", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, essenHinweise: "aus" }, { telegram: true });
  const p = await morgengruss(uid, [{ title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 }]);
  assert.doesNotMatch(p, /- Ernaehrung heute/);
  assert.match(p, /heute ohne Essensvorschlag, also knapp/);
});

test("Morgengruss bei 'Nur am Morgen' an einem harten Tag: der Vorschlag wie bisher", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, essenHinweise: "morgens" }, { telegram: true });
  const p = await morgengrussMitAntwort(uid, [{ title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 }], ["Guten Morgen. Heute Schwellenlauf. Mittags eine Faust Reis mit Gemüse."]);
  assert.match(p, /- Ernaehrung heute \(harte Einheit heute\)/);
  assert.equal(anfragen.length, 1, "mit Vorschlag prueft niemand auf Essen");
  assert.ok((await gesendet(uid))[0].startsWith("Guten Morgen. Heute Schwellenlauf. Mittags eine Faust Reis mit Gemüse."));
});

async function morgengrussMitAntwort(uid, planZeilen, liste) {
  antworten = [...liste];
  const p = await morgengruss(uid, planZeilen);
  antworten = [];
  return p;
}

test("Morgengruss ohne Vorschlag, der trotzdem Essen schreibt (Fynn, 31.10.): EIN zweiter Versuch, der saubere geht hinaus", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE }, { telegram: true });
  const SAUBER = "Guten Morgen, Fynn. Heute steht der Ruhetag aus dem Plan, und der bleibt so.";
  await morgengrussMitAntwort(uid, [{ title: "Ruhetag nach dem Heimspiel", sessionTyp: "ruhe", durationMin: 0 }], [FYNN_3110, SAUBER]);
  assert.equal(anfragen.length, 2, "genau ein zweiter Versuch");
  const zweiter = letzteNutzerTexte(anfragen[1]).join("\n");
  assert.match(zweiter, /WICHTIG: Heute kein Wort zu Essen und Trinken/);
  assert.match(zweiter, /iss und trink ordentlich/, "der Hinweis nennt den Satz");
  assert.equal(anfragen[1].tools, undefined, "der zweite Versuch ohne Werkzeuge");
  const [text] = await gesendet(uid);
  assert.ok(text.startsWith(SAUBER), text);
});

test("… schreibt auch der zweite Entwurf Essen, fallen die Saetze weg — der Rest geht hinaus", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE }, { telegram: true });
  await morgengrussMitAntwort(uid, [{ title: "Ruhetag nach dem Heimspiel", sessionTyp: "ruhe", durationMin: 0 }], [FYNN_3110, FYNN_3110]);
  assert.equal(anfragen.length, 2);
  const [text] = await gesendet(uid);
  assert.equal(E.essenImText(text).length, 0, text);
  assert.match(text, /Heute steht der \*\*Ruhetag\*\* aus dem Plan/);
  assert.match(text, /Die Entlastungswoche läuft ab Montag/);
});

test("… und scheitert der zweite Aufruf, geht der erste ohne die Saetze hinaus — nie gar keiner", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE }, { telegram: true });
  // Leere zweite Antwort: proaktiveWerkzeugRunde liefert "" — das gilt wie ein Ausfall.
  await morgengrussMitAntwort(uid, [{ title: "Ruhetag nach dem Heimspiel", sessionTyp: "ruhe", durationMin: 0 }], [FYNN_3110, ""]);
  const [text] = await gesendet(uid);
  assert.ok(text, "ein Morgengruss ging hinaus");
  assert.equal(E.essenImText(text).length, 0, text);
  assert.match(text, /Guten Morgen, Fynn\./);
});

test("Morgengruss mit einer Warnung bei zu wenig Energie: der Text bleibt, wie er ist", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, essenHinweise: "aus" }, { telegram: true });
  // Drei kurze Naechte gegen eine Norm von 8 h: das Schlaf-Signal der
  // Energieverfuegbarkeit (lib/reds.ts) und damit eine MASSNAHME.
  for (let i = 0; i < 20; i++) {
    await db.insert(healthMetrics).values({ userId: uid, date: shiftIsoDate(HEUTE, -i), source: "Garmin", sleepHours: i < 3 ? 5.2 : 8.1 });
  }
  const WARNUNG = "Guten Morgen, Fynn. Drei kurze Nächte in Folge — iss heute bewusst genug, das ist gerade wichtiger als jede Einheit.";
  const p = await morgengrussMitAntwort(uid, [{ title: "Ruhetag", sessionTyp: "ruhe", durationMin: 0 }], [WARNUNG]);
  assert.match(p, /## Energieverfuegbarkeit[\s\S]*MASSNAHME:/, "der Aufbau des Tests traegt keine Warnung");
  assert.equal(anfragen.length, 1, "kein zweiter Versuch");
  const [text] = await gesendet(uid);
  assert.ok(text.startsWith(WARNUNG), text);
});

async function nachTraining(teil, durationMin, antwort) {
  const uid = await athlet({ timezone: zoneAmTag(), ...teil }, { telegram: true });
  await db.insert(activities).values({
    userId: uid, source: "Garmin", externalId: `essen-hinweise-${randomUUID()}`, type: "Lauf", title: "Longrun",
    date: new Date().toISOString().slice(0, 10), distanceKm: durationMin / 6, durationMin, avgHr: 142, rpe: 3,
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    garminDetailAt: new Date(),
  });
  anfragen = [];
  antworten = [antwort];
  await sendPostWorkoutFeedback(uid);
  antworten = [];
  assert.ok(anfragen.length >= 1, "die Rueckmeldung kommt vom Modell");
  const [notiz] = await db.select({ n: activities.coachNote }).from(activities).where(eq(activities.userId, uid));
  return { uid, prompt: letzteNutzerTexte(anfragen[0]).join("\n"), notiz: notiz.n, text: (await gesendet(uid))[0] };
}

// Nicht «Wie hat es sich angefühlt?»: die Einheit unten traegt schon ein RPE, und danach fragt der Coach
// seit R-151 nicht mehr (lib/engines/frageTor.ts).
const NACH_90 = "Starke 90 Minuten, sauber im Grundlagenbereich. Trink jetzt einen halben Liter mit etwas Salz. Wie war die Strecke?";

test("Nach 90 Minuten bei 'Nur am Morgen': 'weglassen', keine Trinkmenge — und der Essens-Satz des Modells faellt weg", async () => {
  const r = await nachTraining({ essenHinweise: "morgens" }, 90, NACH_90);
  assert.match(r.prompt, /Essen\/Trinken jetzt: weglassen \(er will Essen nur in der Morgennachricht \(Einstellung\)\)/);
  assert.doesNotMatch(r.prompt, /Rehydration fuer diese Einheit/);
  assert.equal(r.text, "Starke 90 Minuten, sauber im Grundlagenbereich. Wie war die Strecke?");
  assert.equal(r.notiz, r.text, "dieselbe Fassung steht an der Einheit");
});

test("Nach 90 Minuten bei 'Wenn es zählt': ansprechen, und der Satz bleibt", async () => {
  const r = await nachTraining({}, 90, NACH_90);
  assert.match(r.prompt, /Essen\/Trinken jetzt: ansprechen \(lange Einheit \(90 Min\)\)/);
  assert.equal(r.text, NACH_90);
});

test("Nach dem Training mit einer Warnung bei zu wenig Energie: der Satz bleibt auch bei 'Nur wenn ich frage'", async () => {
  const zone = zoneAmTag();
  const heute = todayIsoIn(zone);
  const uid = await athlet({ timezone: zone, essenHinweise: "aus" }, { telegram: true });
  for (let i = 0; i < 20; i++) {
    await db.insert(healthMetrics).values({ userId: uid, date: shiftIsoDate(heute, -i), source: "Garmin", sleepHours: i < 3 ? 5.2 : 8.1 });
  }
  await db.insert(activities).values({
    userId: uid, source: "Garmin", externalId: `essen-hinweise-${randomUUID()}`, type: "Lauf", title: "Longrun",
    date: new Date().toISOString().slice(0, 10), distanceKm: 15, durationMin: 90, avgHr: 142, rpe: 3,
    garminDetailAt: new Date(),
  });
  anfragen = [];
  antworten = [NACH_90];
  await sendPostWorkoutFeedback(uid);
  antworten = [];
  assert.match(letzteNutzerTexte(anfragen[0]).join("\n"), /## Energieverfuegbarkeit[\s\S]*MASSNAHME:/, "der Aufbau des Tests traegt keine Warnung");
  assert.equal((await gesendet(uid))[0], NACH_90);
});

test("Abend-Hinweis: die Funktion selbst ruft bei 'Nur wenn ich frage' kein Modell", async () => {
  const mahlzeit = { dish: "Pasta", calories: 600, protein: 25, carbs: 90, fat: 15, verdict: "ok", tip: "", source: "Chat" };
  const aus = await athlet({ essenHinweise: "aus" }, { telegram: true });
  await db.insert(meals).values({ userId: aus, ...mahlzeit });
  anfragen = [];
  const r = await checkNutritionSufficiency(aus);
  assert.equal(r.gesendet, false);
  assert.equal(r.bezahlt, false);
  assert.match(r.grund, /^Ausgeschaltet/);
  assert.equal(anfragen.length, 0);
  // Gegenprobe: bei "Wenn es zaehlt" kommt die Pruefung an der Stelle vorbei.
  const zaehlt = await athlet({}, { telegram: true });
  await db.insert(meals).values({ userId: zaehlt, ...mahlzeit });
  antworten = ['{"sufficient": true, "message": ""}'];
  const r2 = await checkNutritionSufficiency(zaehlt);
  antworten = [];
  assert.doesNotMatch(r2.grund, /Ausgeschaltet/);
});

test("Abend-Hinweis im proaktiven Lauf: um 19 Uhr bei 'Nur am Morgen' ausgeschaltet, bei 'Wenn es zählt' geprueft", async () => {
  const basis = { timezone: zoneUm(19), morningBriefingEnabled: false, lastBackgroundCheckAt: new Date() };
  const morgens = await athlet({ ...basis, essenHinweise: "morgens" });
  const out = await runDueProactiveWork(morgens);
  assert.equal(out.ernaehrung, "nicht-faellig");
  assert.match(out.ernaehrungGrund ?? "", /^Ausgeschaltet — Essen von sich aus: nur in der Morgennachricht/);
  const zaehlt = await athlet(basis);
  const out2 = await runDueProactiveWork(zaehlt);
  assert.doesNotMatch(out2.ernaehrungGrund ?? "", /Ausgeschaltet/);
  assert.match(out2.ernaehrungGrund ?? "", /keine Mahlzeit/, "die Pruefung lief (ohne Mahlzeit, also ohne Modell)");
});

test("Abend-Hinweis auf /admin: ausgeschaltet steht auch vor 18 Uhr da, nicht 'Erst ab 18 Uhr'", async () => {
  const uid = await athlet({ timezone: zoneUm(10), morningBriefingEnabled: false, lastBackgroundCheckAt: new Date(), essenHinweise: "aus" });
  const out = await runDueProactiveWork(uid);
  assert.match(out.ernaehrungGrund ?? "", /^Ausgeschaltet — Essen von sich aus: nur, wenn er fragt/);
});

test("Werkzeug: update_athlete_settings schreibt die Stufe und lehnt Unfug ab", async () => {
  assert.deepEqual(SETTINGS_TOOL.input_schema.properties.essenHinweise.enum, [...E.ESSEN_HINWEISE]);
  const uid = await athlet();
  const r = await executeSettingsTool(uid, { reasoning: "Er will keine Essenstipps mehr, nur wenn er fragt.", essenHinweise: "aus" });
  assert.match(r, /Essen und Trinken von dir aus → nur, wenn er fragt/);
  assert.equal((await repo.getAthleteProfile(uid)).essenHinweise, "aus");
  const r2 = await executeSettingsTool(uid, { reasoning: "Test", essenHinweise: "nie" });
  assert.match(r2, /"nie" kenne ich nicht — NICHT gespeichert\. Moeglich: aus, morgens, zaehlt/);
  assert.equal((await repo.getAthleteProfile(uid)).essenHinweise, "aus", "der Unfug-Wert hat den Bestand nicht gekippt");
});

test("Profil: ein falscher Wert in der Spalte kommt als Standard an", async () => {
  const uid = await athlet({ essenHinweise: "quatsch" });
  assert.equal((await repo.getAthleteProfile(uid)).essenHinweise, "zaehlt");
  await repo.updateAthleteProfile(uid, { essenHinweise: "morgens" });
  assert.equal((await repo.getAthleteProfile(uid)).essenHinweise, "morgens");
});

test("Kontext: die Zeile steht nur, wenn er umgestellt hat", async () => {
  const kontext = async (teil) => {
    const profile = await repo.getAthleteProfile(await athlet(teil));
    return buildAthleteContext({ profile, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [] });
  };
  assert.match(await kontext({ essenHinweise: "aus" }), /Essen und Trinken von dir aus: nur, wenn er fragt — von sich aus kein Wort zu Essen und Trinken \(seine Einstellung auf \/coach\)\./);
  assert.match(await kontext({ essenHinweise: "morgens" }), /Essen und Trinken von dir aus: nur in der Morgennachricht/);
  assert.doesNotMatch(await kontext({}), /Essen und Trinken von dir aus/);
});

test("/coach: die Auswahl steht im Panel, speichert ueber patchProfil und nimmt nur die drei Stufen", () => {
  const panel = lies("components/coach/CoachEinstellungen.tsx");
  const seite = lies("app/coach/page.tsx");
  const actions = lies("lib/actions.ts");
  assert.match(panel, /id="coach-essen"/);
  assert.match(panel, /feld="essenHinweise"/);
  assert.match(panel, /ESSEN_HINWEISE_ANZEIGE\.map/, "die Optionen kommen aus lib/essensvorschlag.ts, nicht von Hand");
  assert.match(seite, /essenHinweise=\{profile\.essenHinweise\}/);
  assert.match(actions, /\| "essenHinweise"/, "patchProfil laesst das Feld nicht zu");
  const fall = actions.slice(actions.indexOf('case "essenHinweise"'), actions.indexOf("break;", actions.indexOf('case "essenHinweise"')));
  assert.match(fall, /if \(!istEssenHinweise\(text\)\) return \{ ok: false/, "ein falscher Wert muss abgelehnt werden, nicht still auf den Standard fallen");
  assert.match(fall, /updateAthleteProfile\(user\.sub, \{ essenHinweise: text \}\)/);
});
