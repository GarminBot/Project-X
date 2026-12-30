// Der Tagesbedarf gegen die lokale Datenbank — der ECHTE Weg: getActivities,
// ladePlanSicht, der Garmin-Schnappschuss, lib/bedarfTraining.ts, berechneTdee
// und am Ende das Speichern des Tageswerts. Das Modell ist abgefangen und
// nennt absichtlich eine zu hohe Zahl.
//
// Nachgestellt ist Fynns Longrun-Tag (28.09.2026) als heutiger Tag: derselbe
// Lauf von Garmin und Strava, 12'969 Schritte auf der Uhr, am Abend noch
// Fussballtraining im Plan. Bis zum 29.09. rechnete tdeeFuerHeute daraus den
// Lauf doppelt, die Laufschritte als Alltag und das Abendtraining gar nicht.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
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
const { users, athleteProfiles, activities, garminMetrics, healthMetrics, plannedWorkouts } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { todayIsoZurich } = await import("../lib/time.ts");
const { tdeeFuerHeute, describeTrainingToday, refreshDailyNutritionTarget, getNutritionSummary } = await import("../lib/nutritionStore.ts");

// ── Netz: nur OpenRouter, und das nennt 5'200 kcal ─────────────────────────
const echtesFetch = globalThis.fetch;
const anfragen = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(body);
    const inhalt = JSON.stringify({ calories: 5200, carbs: 700, protein: 120, fat: 90, rationale: "Langer Tag mit Longrun und Training." });
    return new Response(
      JSON.stringify({
        model: body.model,
        provider: "TestProvider",
        choices: [{ message: { content: inhalt }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 50 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return echtesFetch(url, init);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const heute = todayIsoZurich();

async function konto(extra = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `kalorien-${id}@test.invalid`, name: "Kai Kalorie" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    heightCm: 183,
    birthYear: 2005,
    sex: "m",
    timezone: "Europe/Zurich",
    sourcePriority: ["Garmin", "Strava"],
    // Basiswerte muessen stehen, sonst bricht refreshDailyNutritionTarget ab.
    nutritionTargets: { calories: 2350, carbs: 349, protein: 113, fat: 56, rationale: "Test" },
    ...extra,
  });
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Manuell", weightKg: 70.3 });
  await db.insert(garminMetrics).values({ userId: id, date: heute, payload: { date: heute, steps: 12_969 } });
  const lauf = {
    userId: id,
    date: heute,
    title: "Künten - Longrun Zone 1-2",
    type: "running",
    distanceKm: 10.88,
    durationMin: 74,
    avgHr: 161,
    calories: 869,
  };
  await db.insert(activities).values([
    { ...lauf, source: "Garmin", externalId: `g-${id}`, startedAt: `${heute} 10:38:28`, garminDetail: { kalorien: 869, startZeit: `${heute}T10:38:28.0` } },
    { ...lauf, source: "Polar", externalId: `p-${id}`, title: "Morning Run", type: "Lauf", avgHr: null, startedAt: `${heute}T10:38:28Z` },
  ]);
  await db.insert(plannedWorkouts).values([
    { userId: id, date: heute, day: "X", slot: "am", title: "Longrun Z1-2", detail: "75 Min locker", sessionTyp: "z1z2", durationMin: 75 },
    { userId: id, date: heute, day: "X", slot: "pm", title: "Fussballtraining", detail: "90 Min mit dem Team", sessionTyp: "fix", durationMin: 90 },
  ]);
  return id;
}

test("Longrun von Garmin und Polar, Abendtraining im Plan: der Bedarf zaehlt jede Einheit genau einmal", async (t) => {
  const id = await konto();

  await t.test("tdeeFuerHeute: Lauf einmal gemessen, Training geplant, Alltag ohne Laufschritte", async () => {
    const r = await tdeeFuerHeute(id);
    assert.notEqual(r.kcal, null, r.hinweis);
    // 779 (Lauf: 869 laut Uhr minus 90 Grundumsatz) + 738 (90 Min Fussball, 8 MET).
    assert.equal(r.training, 1517, r.herleitung);
    assert.equal(r.palFaktor, 1.25, `12'969 minus 12'210 Laufschritte ist sitzend: ${r.palLabel}`);
    assert.equal(r.kcal, 4034, r.herleitung);
    assert.equal((r.herleitung.match(/laut Uhr/g) ?? []).length, 1, "der Lauf steht einmal in der Herleitung");
    assert.match(r.herleitung, /Fussballtraining 90 Min/);
  });

  await t.test("der Text ans Modell nennt den Lauf einmal und das Training als offen", async () => {
    const { text } = await describeTrainingToday(id);
    assert.equal((text.match(/Longrun Zone 1-2|Morning Run/g) ?? []).length, 1, text);
    assert.match(text, /Laut Plan heute noch offen: Fussballtraining — 90 Min mit dem Team\./);
    assert.doesNotMatch(text, /Longrun Z1-2/, "der erledigte Longrun steht nicht noch einmal als geplant da");
    // Dieselbe Zeile steht auf /ernaehrung: die Sportart als Wort, nicht «running».
    assert.match(text, /\((?:Lauf|Traillauf), [\d.]+ km, /, text);
    const drinnen = await describeTrainingToday(id, { heute, profile: {}, plan: [], training: { erledigt: [{ id: "x", title: "Abendrunde", type: "virtual_ride", distanceKm: 38.9, durationMin: 75, avgHr: 98 }], offen: [] } });
    assert.match(drinnen.text, /^Heute bereits absolviert: Abendrunde \(Rad drinnen, 38\.9 km, 75 Min, Ø Puls 98\)\./);
  });

  await t.test("das Modell nennt 5'200 kcal — gespeichert und angezeigt wird der gerechnete Bedarf", async () => {
    const tdee = await tdeeFuerHeute(id);
    anfragen.length = 0;
    const tag = await refreshDailyNutritionTarget(id);
    assert.ok(tag, "der Tageswert wurde gespeichert");
    assert.equal(anfragen.length, 1, "genau ein Modellaufruf");
    assert.match(JSON.stringify(anfragen[0].messages), /Nimm 4034 kcal als Zielwert/);
    assert.equal(tag.calories, tdee.kcal, "die genannte Zahl ersetzt nicht die gerechnete");
    const summe = tag.carbs * 4 + tag.protein * 4 + tag.fat * 9;
    assert.ok(Math.abs(summe - tag.calories) <= 4, `die Makros ergeben die Zahl (${summe} gegen ${tag.calories})`);
    assert.equal(tag.protein, 120, "die Verteilung bleibt beim Modell");
    assert.match(tag.rationale, /Genannt waren 5200 kcal, gerechnet sind 4034 kcal/);

    const seite = await getNutritionSummary(id);
    assert.equal(seite.todayTarget?.calories, 4034, "die Seite zeigt den frischen Wert (derselbe Fingerabdruck)");
    assert.equal(seite.todayTargetStale, false);
  });

  await t.test("kommt die Strava-Kopie spaeter, aendert sich nichts und es gibt keinen zweiten Aufruf", async () => {
    const vorher = (await describeTrainingToday(id)).key;
    // Eine dritte Quelle derselben Einheit, wie sie spaeter nachkommen kann.
    await db.insert(activities).values({
      userId: id,
      date: heute,
      title: "Lauf",
      type: "Lauf",
      distanceKm: 10.88,
      durationMin: 74,
      source: "Apple Health",
      externalId: `a-${id}`,
      calories: 780,
      startedAt: `${heute}T10:38:30`,
    });
    assert.equal((await describeTrainingToday(id)).key, vorher, "dieselbe Einheit, derselbe Fingerabdruck");
    anfragen.length = 0;
    await refreshDailyNutritionTarget(id);
    assert.equal(anfragen.length, 0, "kein neuer Modellaufruf fuer eine Kopie");
    assert.equal((await tdeeFuerHeute(id)).kcal, 4034);
  });
});

test("ab 45 (R-83 Punkt 4): das erzeugte Tagesziel traegt Protein am oberen Ende, die Kalorien bleiben", async () => {
  // Pruefer-Befund 11.11.2026: das Modell kennt nur "mindestens 1.6 g/kg", und ein
  // gespeichertes Ziel geht der Masters-Regel in Essplan und Hinweisen vor.
  const id = await konto({ birthYear: 1970 });
  const tag = await refreshDailyNutritionTarget(id);
  assert.ok(tag, "der Tageswert wurde gespeichert");
  assert.equal(tag.protein, Math.round(2.0 * 70.3), "2.0 g/kg bei 70.3 kg statt der 120 g des Modells");
  const summe = tag.carbs * 4 + tag.protein * 4 + tag.fat * 9;
  assert.ok(Math.abs(summe - tag.calories) <= 4, `die Kohlenhydrate tragen den Rest (${summe} gegen ${tag.calories})`);
  assert.match(tag.rationale, /Ab 45 gilt für Protein das obere Ende \(2\.0 g\/kg\), verteilt auf 3–4 Mahlzeiten/);
  assert.doesNotMatch(tag.rationale, /R-\d/, "keine Regelnummer im Text fuer den Athleten");
});

test("mitMastersProtein: nur ab 45, nur mit Gewicht, nie nach unten — die Kohlenhydrate tragen die Differenz", async () => {
  const { mitMastersProtein } = await import("../lib/nutritionStore.ts");
  const w = { calories: 3000, carbs: 400, protein: 110, fat: 80 };
  assert.deepEqual(mitMastersProtein(w, 70, false), { werte: w, zusatz: "" }, "unter 45 bleibt alles");
  assert.deepEqual(mitMastersProtein(w, null, true), { werte: w, zusatz: "" }, "ohne Gewicht kein g/kg");
  assert.deepEqual(mitMastersProtein({ ...w, protein: 150 }, 70, true).werte.protein, 150, "ein hoeheres Ziel bleibt");
  const m = mitMastersProtein(w, 70, true);
  assert.deepEqual([m.werte.protein, m.werte.carbs, m.werte.calories, m.werte.fat], [140, 370, 3000, 80]);
  assert.deepEqual(mitMastersProtein(w, 70, true, true), { werte: w, zusatz: "" }, "im Chat gesetzt: es gilt");
});

test("ab 45 mit im Chat gesetztem Protein: der Tageswert hebt es nicht an", async () => {
  const id = await konto({
    birthYear: 1970,
    nutritionTargets: { calories: 2350, carbs: 349, protein: 113, fat: 56, rationale: "Test", proteinGesetzt: true },
  });
  const tag = await refreshDailyNutritionTarget(id);
  assert.ok(tag);
  assert.equal(tag.protein, 120, "die Verteilung des Modells bleibt");
  assert.doesNotMatch(tag.rationale, /Ab 45 gilt/);
});

test("das Werkzeug merkt sich ein gesetztes Protein — eine Neuberechnung nimmt den Vermerk weg", () => {
  const werkzeug = readFileSync(new URL("../lib/nutritionTool.ts", import.meta.url), "utf8");
  assert.match(werkzeug, /input\.protein != null \? \{ protein: input\.protein, proteinGesetzt: true \}/);
  const store = readFileSync(new URL("../lib/nutritionStore.ts", import.meta.url), "utf8");
  assert.match(store, /mitMastersProtein\(parsed, tdee\.kcal != null \? tdee\.gewichtKg : null, istMastersProfil\(profile\), base\.proteinGesetzt === true\)/);
  // deriveNutritionTargets baut die Ziele neu, ohne den Vermerk.
  const derive = store.slice(store.indexOf("export async function deriveNutritionTargets"), store.indexOf("export async function refreshDailyNutritionTarget"));
  assert.doesNotMatch(derive, /proteinGesetzt/);
});

// ── Grundumsatz aus dem Koerperfett: Tagesbedarf und Wochen-Essplan ────────
// Dieselbe Messung muss an beiden Stellen denselben Grundumsatz ergeben —
// sonst stuende auf /ernaehrung eine andere Zahl als im Essplan daneben.
test("Koerperfett aus Apple Health: Tagesbedarf und Wochen-Essplan rechnen beide nach Cunningham", async (t) => {
  const { shiftIsoDate } = await import("../lib/time.ts");
  const { planZeitraum } = await import("../lib/essplan.ts");
  const { ladeEssplanGrundlage } = await import("../lib/essplanGrundlage.ts");
  const { getAthleteProfile } = await import("../lib/repo.ts");

  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `kalorien-${id}@test.invalid`, name: "Kai Koerperfett" });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    heightCm: 183,
    birthYear: 2005,
    sex: "m",
    timezone: "Europe/Zurich",
  });
  // Die Hume-Waage schreibt Gewicht und Koerperfett zusammen nach Apple Health.
  await db.insert(healthMetrics).values({ userId: id, date: shiftIsoDate(heute, -7), source: "Apple Health", weightKg: 70.3, bodyFatPct: 12.2 });
  // Eine Woche Ruhetage: dann ist der Bedarf Grundumsatz x 1.34 x 1.09, und
  // die Formel ist an der Zahl ablesbar.
  const woche = planZeitraum(heute);
  await db.insert(plannedWorkouts).values(woche.map((date) => ({ userId: id, date, day: "X", title: "Ruhetag", sessionTyp: "ruhe", durationMin: 0 })));
  const cunningham = 500 + 22 * 70.3 * (1 - 0.122);
  const ruhetag = Math.round(cunningham * 1.34 * 1.09);

  await t.test("tdeeFuerHeute", async () => {
    const r = await tdeeFuerHeute(id);
    assert.equal(r.grundumsatzFormel, "cunningham", r.herleitung);
    assert.equal(r.grundumsatz, Math.round(cunningham));
    assert.equal(r.kcal, ruhetag, r.herleitung);
  });

  await t.test("ladeEssplanGrundlage: jeder Tag mit demselben Grundumsatz", async () => {
    const g = await ladeEssplanGrundlage(id, await getAthleteProfile(id), heute);
    assert.equal(g.tage.length, 7);
    for (const tag of g.tage) assert.equal(tag.kcal, ruhetag, `${tag.datum}: ${tag.kcal} statt ${ruhetag}`);
  });

  await t.test("eine Messung aelter als 30 Tage: Mifflin, und die Herleitung sagt warum", async () => {
    await db.update(healthMetrics).set({ date: shiftIsoDate(heute, -40) }).where(eq(healthMetrics.userId, id));
    const r = await tdeeFuerHeute(id);
    assert.equal(r.grundumsatzFormel, "mifflin");
    assert.equal(r.grundumsatz, 1747);
    assert.ok(
      r.annahmen.some((a) => a.includes(`Körperfett zuletzt am ${shiftIsoDate(heute, -40)} gemessen — älter als 30 Tage`)),
      r.annahmen.join(" | "),
    );
  });
});
