// Die EINE Aufloesung "welche Mahlzeiten-Eintraege eines Tages zaehlen"
// (lib/mahlzeitenBilanz.ts) — gebaut nach dem Vorfall vom 29.08.2026: eine
// Cronometer-Teilbilanz (594 kcal, nur die Tortelloni) verdraengte ~2'900 real
// geloggte kcal, /ernaehrung zeigte 594, der Athlet hielt das Loggen fuer
// kaputt, der Coach trug Mahlzeiten mehrfach neu ein, und der Naehrstoff-Check
// schrieb "iss mehr" an jemanden, der laengst genug gegessen hatte.
//
// Der Kern, den diese Tests festhalten: die Bilanz ersetzt die Einzeleintraege
// NUR, wenn sie plausibel der ganze Tag sein kann — und der Normalfall
// (vollstaendige Bilanz gewinnt) bleibt byte-genau erhalten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wirksameTagesMahlzeiten, bilanzHinweis, BILANZ_TOLERANZ } from "../lib/mahlzeitenBilanz.ts";

const foto = (kcal, dish = "Essen") => ({ source: "Foto", calories: kcal, dish });
const chat = (kcal) => ({ source: "Chat", calories: kcal, dish: "Chat-Eintrag" });
const cronometer = (kcal) => ({ source: "Cronometer", calories: kcal, dish: "Tagesbilanz aus Cronometer" });

test("ohne externe Bilanz zaehlt alles (Regression: der haeufigste Fall)", () => {
  const a = wirksameTagesMahlzeiten([foto(450), chat(1025)]);
  assert.equal(a.wirksam.length, 2);
  assert.equal(a.bilanzGilt, false);
  assert.equal(a.bilanzKcal, null);
  assert.equal(bilanzHinweis(a), null);
});

test("vollstaendige Bilanz ersetzt die Einzeleintraege (Regression: die Doppelzaehl-Regel bleibt)", () => {
  // Cronometer hat den ganzen Tag (2800), fotografiert wurde eine Teilmenge.
  const a = wirksameTagesMahlzeiten([foto(450), foto(1025), cronometer(2800)]);
  assert.equal(a.wirksam.length, 1);
  assert.equal(a.wirksam[0].source, "Cronometer");
  assert.equal(a.bilanzGilt, true);
  assert.equal(bilanzHinweis(a), null);
});

test("DER VORFALL: Teilbilanz (594) neben 2905 einzeln erfassten kcal -> Einzeleintraege gelten", () => {
  const a = wirksameTagesMahlzeiten([foto(450), foto(1025), chat(1150), foto(280), cronometer(594)]);
  assert.equal(a.bilanzGilt, false);
  assert.equal(a.wirksam.length, 4);
  assert.ok(a.wirksam.every((m) => m.source !== "Cronometer"));
  assert.equal(a.verworfeneBilanzKcal, 594);
  const hinweis = bilanzHinweis(a);
  assert.ok(hinweis && hinweis.includes("594 kcal") && hinweis.includes("2905 kcal"), hinweis);
  assert.ok(hinweis.includes("unvollstaendig"));
  // Und der ehrliche Nachsatz: was NUR in Cronometer steht, fehlt dann.
  assert.ok(hinweis.includes("NUR in Cronometer"));
});

test("innerhalb der Toleranz gewinnt weiterhin die Bilanz (Schaetzrauschen ist kein Beweis)", () => {
  // Fotos schaetzen 2300, die gemessene Bilanz sagt 2000 — +15 %, unter der
  // 20-%-Grenze: die Bilanz ist plausibel vollstaendig und praeziser.
  const a = wirksameTagesMahlzeiten([foto(1200), foto(1100), cronometer(2000)]);
  assert.equal(a.bilanzGilt, true);
  assert.equal(a.wirksam[0].source, "Cronometer");
  assert.equal(bilanzHinweis(a), null);
});

test("die Grenze sitzt bei Faktor BILANZ_TOLERANZ, knapp darueber kippt es", () => {
  const bilanz = 1000;
  const knappDrunter = wirksameTagesMahlzeiten([foto(bilanz * BILANZ_TOLERANZ), cronometer(bilanz)]);
  assert.equal(knappDrunter.bilanzGilt, true, "exakt an der Grenze gilt noch die Bilanz");
  const drueber = wirksameTagesMahlzeiten([foto(bilanz * BILANZ_TOLERANZ + 1), cronometer(bilanz)]);
  assert.equal(drueber.bilanzGilt, false, "knapp darueber gelten die Einzeleintraege");
});

test("nur Bilanz, keine Einzeleintraege -> Bilanz gilt (Cronometer-only-Athlet)", () => {
  const a = wirksameTagesMahlzeiten([cronometer(1980)]);
  assert.equal(a.bilanzGilt, true);
  assert.equal(a.wirksam.length, 1);
  assert.equal(a.einzelKcal, 0);
});

test("zwei Apps melden denselben Tag: die vollstaendigere zaehlt, nie die Summe", () => {
  // Garmin Connect liest MyFitnessPal mit. Beides zusammengezaehlt waere jedes Essen doppelt.
  const garmin = { source: "Garmin", calories: 2140, dish: "Tagesbilanz aus Garmin" };
  for (const meals of [[cronometer(2050), garmin], [garmin, cronometer(2050)]]) {
    const a = wirksameTagesMahlzeiten(meals);
    assert.deepEqual(a.wirksam.map((m) => m.source), ["Garmin"]);
    assert.equal(a.bilanzKcal, 2140);
  }
  const b = wirksameTagesMahlzeiten([foto(1500), foto(1400), garmin, cronometer(300)]);
  assert.equal(b.bilanzGilt, false);
  assert.deepEqual(b.wirksam.map((m) => m.source), ["Foto", "Foto"], "auch die zweite Bilanz zaehlt dann nicht mit");
  assert.equal(b.verworfeneBilanzKcal, 2140);
});

test("leere Liste stuerzt nicht ab", () => {
  const a = wirksameTagesMahlzeiten([]);
  assert.deepEqual(a.wirksam, []);
  assert.equal(a.bilanzGilt, false);
});

test("im ECHTEN Coach-Kontext: Einzeleintraege sichtbar, Teilbilanz benannt statt herrschend", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const profil = {
    userId: "test", sport: "laufsport", level: "amateur", goal: null, city: null,
    weeklyGoalHours: null, constraints: null, preferences: null, methodologyPreference: null,
    memberSince: new Date("2026-01-05T00:00:00Z"), coachIntroCompleted: true,
    performanceSettings: null, nutritionTargets: null, planPhaseLabel: null, planPhaseFocus: null,
    planMacroOutlook: null, timezone: "Europe/Zurich", sourcePriority: null, trainingSkeleton: null,
    secondarySports: [], birthYear: null, heightCm: null, sex: null, trainingAgeYears: null, indexFingerCm: null,
  };
  const mahl = (dish, kcal, source) => ({ id: "m-" + dish, dish, calories: kcal, carbs: 50, protein: 20, fat: 10, source, createdAt: new Date() });
  const text = buildAthleteContext({
    profile: profil, memory: [], activities: [], healthDays: [], races: [], plan: [],
    compact: true,
    mealsToday: [
      mahl("Zopf mit Honig", 450, "Foto"),
      mahl("Hackfleisch mit Hoernli", 1025, "Foto"),
      mahl("Smashburger", 1150, "Chat"),
      mahl("Tagesbilanz aus Cronometer", 594, "Cronometer"),
    ],
  });
  // Die real geloggten Mahlzeiten stehen im Kontext — vorher verdraengte die
  // 594er-Bilanz alle drei, und der Coach konnte die Frage "warum steht in
  // der App nur 594?" nur frei erfinden.
  assert.ok(text.includes("Zopf mit Honig"), "Einzeleintrag fehlt im Kontext");
  assert.ok(text.includes("Smashburger"));
  assert.ok(text.includes("Die Cronometer-Tagesbilanz (594 kcal) liegt deutlich unter dem einzeln Erfassten (2625 kcal)"), "der Hinweis-Satz fehlt");
  // Und die Gegenrichtung: eine VOLLSTAENDIGE Bilanz ersetzt weiterhin.
  const text2 = buildAthleteContext({
    profile: profil, memory: [], activities: [], healthDays: [], races: [], plan: [],
    compact: true,
    mealsToday: [mahl("Zopf", 450, "Foto"), mahl("Tagesbilanz aus Cronometer", 2800, "Cronometer")],
  });
  assert.ok(!text2.includes("Zopf:"), "bei vollstaendiger Bilanz darf der Einzeleintrag nicht zaehlen");
  assert.ok(text2.includes("Tagesbilanz aus Cronometer"));
});

test("fehlende/nullige source zaehlt als Einzeleintrag, kaputte calories als 0", () => {
  const a = wirksameTagesMahlzeiten([
    { source: null, calories: 500 },
    { source: undefined, calories: NaN },
    cronometer(400),
  ]);
  // 500 einzel > 400 * 1.2 -> Einzeleintraege gelten, NaN wird als 0 gezaehlt.
  assert.equal(a.bilanzGilt, false);
  assert.equal(a.einzelKcal, 500);
  assert.equal(a.wirksam.length, 2);
});

test("eine Tagesbilanz einer UNBEKANNTEN Ernaehrungs-App zaehlt trotzdem als Bilanz — am Praefix erkannt", async () => {
  const { istTagesbilanz, TAGESBILANZ_PRAEFIX } = await import("../lib/mahlzeitenBilanz.ts");
  // Die Sync-App liefert jede App, die nach Apple Health schreibt; Lifesum
  // steht in keiner Liste. upsertDailyNutrition schreibt aber IMMER dieselbe
  // dish-Zeile — daran erkennt man die Summe, egal wie die App heisst.
  const lifesum = { source: "Lifesum", calories: 2100, dish: `${TAGESBILANZ_PRAEFIX}Lifesum` };
  assert.equal(istTagesbilanz(lifesum), true);
  assert.equal(istTagesbilanz(foto(300)), false);
  const a = wirksameTagesMahlzeiten([foto(450), lifesum]);
  assert.equal(a.bilanzGilt, true);
  assert.equal(a.wirksam[0].source, "Lifesum");
  // Und im Hinweis steht die echte App, nicht pauschal Cronometer.
  const b = wirksameTagesMahlzeiten([foto(1500), foto(1400), { source: "Lifesum", calories: 500, dish: `${TAGESBILANZ_PRAEFIX}Lifesum` }]);
  const hinweis = bilanzHinweis(b);
  assert.ok(hinweis.startsWith("Die Lifesum-Tagesbilanz"), hinweis);
  assert.ok(hinweis.includes("NUR in Lifesum"));
});
