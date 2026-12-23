// Essens-Foto-Analyse — geteilte Logik zwischen dem Web-Upload (/ernaehrung,
// app/api/meal/route.ts) und dem Telegram-Foto-Handler (lib/telegram.ts).
// War bisher nur inline in der Route, jetzt extrahiert, damit Telegram
// dieselbe Analyse (inkl. Speicherung in der meals-Tabelle) ohne Duplikation
// nutzen kann.
//
// Referenzmass fürs Abschätzen der Portionsgrössen: der optionale
// calibrationCm-Parameter (Länge des Zeigefingers des Athleten in cm) — wird
// hier nur in den Prompt eingespeist, NICHT selbst abgefragt. Das
// Kalibrierungsgespräch (erstes Foto: ganze Hand + Nachfrage nach der Länge)
// führt lib/telegram.ts, das athleteProfiles.indexFingerCm einmalig setzt.

import type { GarminSnapshot } from "./garminMetrics";
import { routeFuerAthlet } from "./llm/modellWahl";
import { schluesselVorhanden } from "./llm/aufruf";
import { leseBudget } from "./budget";
import { buildAthleteContext, HEALTH_CONTEXT_DAYS, merkeTokenSpur } from "./coach";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { strukturierterAufruf } from "./llm/strukturiert";
import { leseVerbrauch } from "./pricing";
import { berechneNaehrwerte, ZUTATEN_SCHEMA, type Zutat } from "./foodDb";
import { nutritionSections } from "./frameworkDoc";
import { INTERNE_GRUNDLAGEN_KURZ } from "./internesWissen";
import { ladePlanSicht } from "./plan";
import { ladeEngineSettings } from "./engines/settings";
import { addMeal, getActivities, getAthleteProfile, getHealthMetrics, getMealsForDay, getMemoryEntries, getRaces, getRennserien,
  getLatestGarminSnapshot,
  getZyklusTage,
} from "./repo";
import { todayRangeZurich } from "./time";
import { LAST_ZEILEN } from "./trainingLoad";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";

export type MealAnalysis = {
  dish: string;
  /** Woher die Werte kommen — eine Zeile pro Zutat, fuer die ehrliche Anzeige. */
  herkunft?: string[];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  verdict: string;
  tip: string;
  isMock?: boolean;
};

const MEAL_SCHEMA = {
  type: "object",
  properties: {
    dish: { type: "string", description: "Kurzer Name des Gerichts auf Deutsch" },
    // Die Nährwerte werden aus DIESER Liste gerechnet (lib/foodDb.ts), nicht
    // aus den calories/protein/... unten — die bleiben als Rückfallebene, wenn
    // kein USDA-Key gesetzt ist oder die Datenbank nicht antwortet.
    zutaten: ZUTATEN_SCHEMA,
    calories: { type: "integer", description: "Geschätzte Gesamtkalorien (kcal) — Rückfallebene, falls die Nährwertdatenbank nicht erreichbar ist." },
    protein: { type: "integer", description: "Protein in Gramm (Rückfallebene)" },
    carbs: { type: "integer", description: "Kohlenhydrate in Gramm (Rückfallebene)" },
    fat: { type: "integer", description: "Fett in Gramm (Rückfallebene)" },
    verdict: {
      type: "string",
      description: "1-2 Sätze: Wie gut passt das Essen zum heutigen Training des Athleten?",
    },
    tip: {
      type: "string",
      description: "Ein konkreter Tipp: was ergänzen oder weglassen, bezogen auf den Trainingsbedarf",
    },
  },
  required: ["dish", "zutaten", "calories", "protein", "carbs", "fat", "verdict", "tip"],
  additionalProperties: false,
} as const;

export const MOCK_MEAL_ANALYSIS: MealAnalysis = {
  dish: "Pasta mit Tomatensauce (Demo)",
  calories: 650,
  protein: 18,
  carbs: 95,
  fat: 16,
  verdict: "Gute Kohlenhydratbasis — aber es fehlt Protein für die Regeneration.",
  tip: "Ergänze ~150 g Hüttenkäse oder ein paar Eier, dann bist du bei den ~30 g Protein, die deine Muskeln jetzt brauchen. (Beispielwerte — die Foto-Analyse ist beim Betreiber gerade nicht eingerichtet.)",
  isMock: true,
};

export async function analyzeMealPhoto(
  userId: string,
  image: string,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
  opts: { calibrationCm?: number } = {},
): Promise<MealAnalysis> {
  // Der Demo-Modus-Guard steht NICHT mehr hier oben: welcher Schluessel
  // gebraucht wird, haengt am gewaehlten Modell, und das steht erst nach dem
  // Routing fest (schluesselVorhanden, unten). Mit dem alten pauschalen
  // ANTHROPIC_API_KEY-Check waere eine GLM-Wahl trotz vorhandenem
  // OPENROUTER_API_KEY im Demo-Modus gelandet.

  const [profile, activities, healthDays, races, memory, garminRow, zyklusTage, rennserien, krankheitsVorher] = await Promise.all([
    getAthleteProfile(userId),
    // 200/14 statt Default 20/7 — dieselbe Grösse wie bei den anderen
    // planungsnahen Coach-Aufrufern (siehe lib/sync.ts sendPostWorkoutFeedback),
    // damit die Trainings-Einordnung nicht nur die letzte Woche kennt.
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
    getZyklusTage(userId),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
  ]);
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  // ── DIESELBE SICHT WIE ALLE ANDEREN KANAELE ──────────────────────────────
  //
  // Hier stand als einzige Stelle getActivePlan (7 Tage), waehrend Chat,
  // Telegram, Morgengruss und Naehrstoff-Check 14 sehen. An allen vier echten
  // Konten gemessen: 7 gegen 14 bis 16 Tage. Fuer die Beurteilung eines Essens
  // zaehlt vor allem der morgige Tag — der lag noch im Fenster —, aber es gab
  // keinen Grund fuer den Unterschied ausser dem, dass ihn niemand bemerkt hat.
  const { plan, roughPlan, isCustom, source, currentPhase, customCoverageUntil } = await ladePlanSicht(
    userId,
    profile,
  );
  // Ohne mealsToday behauptet der Kontext-Block "Heute noch nichts erfasst",
  // obwohl schon Mahlzeiten vorliegen — ausgerechnet bei der Foto-Analyse,
  // die das nächste Essen des Tages beurteilen soll.
  const { fenster: mahlzeitenFenster, heute: mealsToday } = await ladeMahlzeitenFenster(userId);

  const scaleHint = opts.calibrationCm
    ? ` Auf dem Foto ist zur Grössenabschätzung der Zeigefinger des Athleten zu sehen (${opts.calibrationCm} cm lang, von der Spitze bis zum untersten Fingerknick) — nutze das als Referenzmass für die Portionsgrössen.`
    : "";

  // Modellwahl nach Budgetstand — aber OHNE Sperre. Das Foto hat der Athlet
  // gerade selbst hochgeladen; ihn mit einer Budgetmeldung abzuweisen waere
  // die schlechteste Variante. Die Analyse kommt in jedem Fall.
  //
  // fremdErlaubt (Phase 3 des GLM-Umbaus): der Aufruf laeuft ueber
  // strukturierterAufruf, das Bilder seit Phase 3 auch an OpenRouter
  // uebersetzt (image_url-Data-URL). Die Bild-Sperre in modelRouting greift
  // weiterhin — ein Modell ohne Bildverstaendnis kaeme gar nicht durch.
  const routing = await routeFuerAthlet(userId, "vision", await leseBudget(userId).catch(() => undefined), {
    fremdErlaubt: true,
  });
  if (!schluesselVorhanden(routing.model)) return MOCK_MEAL_ANALYSIS;
  // Die vier Gedaechtnis-Regler von /admin. Ohne Durchreichen greifen die
  // Funktionsvorgaben aus lib/engines/memory.ts, und der Betreiber verstellt
  // eine Einstellung, die dieser Pfad gar nicht liest.
  const cfg = await ladeEngineSettings();

  // UNTERGRENZE FUER max_tokens — heute nur noch ein Netz.
  //
  // Der vision-Zweig gab ab 80 % Budget 1500 Tokens zurueck; seit Phase 3
  // liefert er durchgehend COACH_MAX_TOKENS (das Literal ist dort begruendet
  // entfernt). Die Untergrenze bleibt trotzdem: die Antwort ist ein
  // JSON-Schema-Objekt mit Zutatenliste — abgeschnitten laesst es JSON.parse
  // werfen, und der Athlet bekaeme auf sein Foto gar nichts.
  //
  // Bis zum Fix war die Lage schaerfer: der vision-Zweig wurde ab 80 %
  // uebersprungen, die Anfrage landete im Chat-Zweig mit 400 Tokens. Diese
  // Untergrenze hat den Foto-Upload damals allein am Leben gehalten.
  const maxTokens = Math.max(routing.maxTokens, 3000);

  const response = await strukturierterAufruf({
    userId,
    label: "meal",
    model: routing.model,
    maxTokens,
    thinking: routing.thinking,
    // Der geroutete Effort — ohne die Zeile liefe GLM auf dem Grundgeruest-Default.
    ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
    // Als Array statt Plain-String, damit dieser (über alle Nutzer und
    // Foto-Uploads hinweg identische) System-Prompt cachebar ist — die
    // Bild-Bytes im User-Content selbst können nicht sinnvoll gecacht
    // werden (jedes Foto ist anders und steht vor dem Kontext-Text, ein
    // Cache-Treffer bräuchte einen identischen Präfix).
    system: [
      {
        type: "text",
        text:
          "Du bist Sporternährungsberater. Analysiere Essensfotos und beurteile das Essen im Kontext von Trainingszyklus, Wettkampfnähe und Peri-Workout-Timing des Athleten. Deutsch, per Du, konkret statt belehrend.\n\n" +
          // Die eigentliche Rechenarbeit macht die USDA-Naehrwertdatenbank
          // (lib/foodDb.ts) — das Modell liefert dafuer nur, was es am besten
          // kann: erkennen, WAS auf dem Teller liegt und WIE VIEL davon.
          "WICHTIG — deine Hauptaufgabe ist das ERKENNEN, nicht das Rechnen: Zerlege die Mahlzeit in ihre Bestandteile und schaetze pro Bestandteil die Menge in Gramm. Gib zu jedem einen praezisen ENGLISCHEN Suchbegriff fuer die USDA-Naehrwertdatenbank an (generisch, kein Markenname) sowie deine eigene Naehrwertschaetzung pro 100 g. Aus dieser Liste werden die tatsaechlichen Werte berechnet; deine Schaetzung dient als Plausibilitaetspruefung und als Rueckfallebene.\n\n" +
          // Die Referenz-Abschnitte im VOLLTEXT statt eines Verweises auf sie:
          // vorher stand hier "siehe Framework-Kontext: Abschnitte 12-14" —
          // die dort aber gar nicht enthalten waren (buildAthleteContext
          // bettet nur Abschnitt 5 ein). Die Fueling-Zahlen kamen damit aus
          // allgemeinem Modellwissen, genau das soll dieses Projekt vermeiden.
          `Verbindliche Grundlage:\n${nutritionSections()}\n\n${INTERNE_GRUNDLAGEN_KURZ}`,
        cache_control: { type: "ephemeral" },
      },
    ],
    schema: MEAL_SCHEMA,
    inhalt: [
      { art: "bild", mediaType, base64: image },
      {
        art: "text",
        text:
          `Analysiere dieses Essen für den Athleten.${scaleHint}\n\n<athlete_context>\n${buildAthleteContext({ rennserien, profile, memory, garmin, eigenePrognose: null /* bewusst weggelassen: Essensanalyse, Wettkampfzeiten spielen keine Rolle */, activities, healthDays, krankheitsVorher, zyklusTage, races, plan, roughPlan, planIsCustom: isCustom, planSource: source, planCoverageUntil: customCoverageUntil, currentPhase, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", engineSettings: cfg, mealsToday, mahlzeitenFenster })}\n</athlete_context>`,
      },
    ],
  });

  // Kosten protokollieren, BEVOR irgendein Zweig zurueckspringt: der Aufruf
  // ist bezahlt, sobald die Antwort da ist. Fehlte das (bis hierher der Fall),
  // tauchte die Foto-Analyse in der Kostenuebersicht auf /admin gar nicht auf
  // und das Monatsbudget lag in Wahrheit hoeher als angezeigt.
  merkeTokenSpur(userId, "meal", leseVerbrauch(response.usage));

  if (response.stopReason === "refusal") {
    throw new Error("Die Analyse wurde abgelehnt.");
  }

  const text = response.text || "{}";
  const roh = JSON.parse(text) as MealAnalysis & { zutaten?: Zutat[] };

  // Nährwerte aus der Datenbank rechnen statt schätzen lassen. Scheitert das
  // (kein Key, Datenbank nicht erreichbar, Lebensmittel unauffindbar), bleiben
  // die vom Modell geschätzten Werte stehen — pro Zutat einzeln, siehe
  // lib/foodDb.ts.
  const analysis: MealAnalysis = { ...roh };
  if (roh.zutaten && roh.zutaten.length > 0) {
    try {
      const berechnet = await berechneNaehrwerte(roh.zutaten);
      // Nur übernehmen, wenn wenigstens eine Zutat aus der Datenbank kam —
      // sonst wäre es dieselbe Schätzung, nur umgerechnet und dadurch
      // fälschlich als "berechnet" ausgewiesen.
      if (berechnet.ausDatenbank > 0) {
        analysis.calories = berechnet.calories;
        analysis.protein = berechnet.protein;
        analysis.carbs = berechnet.carbs;
        analysis.fat = berechnet.fat;
      }
      analysis.herkunft = berechnet.herkunft;
    } catch (err) {
      console.error("Nährwertberechnung fehlgeschlagen, nutze Schätzung:", err);
    }
  }

  await addMeal(userId, analysis);
  return analysis;
}
