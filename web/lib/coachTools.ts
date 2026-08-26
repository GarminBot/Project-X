// Zentrale Tool-Liste + Dispatch für den Coach-Chat — von app/api/coach/route.ts
// (Web, streaming) und lib/chatbot.ts (Telegram/WhatsApp, non-streaming)
// gemeinsam genutzt, damit beide dieselben Tools gleich behandeln und
// niemand vergisst, ein neues Tool nur an einer Stelle einzutragen.
//
// WICHTIG: Claude kann in einer Antwort MEHRERE tool_use-Blöcke auf einmal
// zurückgeben (z.B. Plan UND Leistungsschwellen in derselben Nachricht
// anpassen) — jeder MUSS ein eigenes tool_result bekommen, sonst lehnt die
// API den nächsten Request ab ("each tool_use must have a tool_result").
// Deshalb hier bewusst über ALLE tool_use-Blöcke iterieren, nicht nur den
// ersten (das war vor dieser Änderung ein Bug-in-Wartestellung, der erst mit
// einem zweiten Tool sichtbar geworden wäre).

import type Anthropic from "@anthropic-ai/sdk";
import { leseVerbrauch } from "./pricing";
import { PLAN_TOOL, executePlanTool } from "./planTool";
import { PLAN_EDIT_TOOL, executePlanEditTool, type PlanEditToolInput } from "./planEditTool";
import { PERFORMANCE_TOOL, executePerformanceTool, type PerformanceToolInput } from "./performanceTool";
import { WATCH_PUSH_TOOL, executeWatchPushTool, type WatchPushToolInput } from "./watchPushTool";
import { SETTINGS_TOOL, executeSettingsTool, type SettingsToolInput } from "./settingsTool";
import { SCHEDULE_TOOL, executeScheduleTool, type ScheduleToolInput } from "./scheduleTool";
import { LIVE_GARMIN_TOOL, executeLiveGarminTool, type LiveGarminToolInput } from "./liveGarminTool";
import { MEAL_LOG_TOOL, executeMealTool, type MealToolInput } from "./mealTool";
import { FRAMEWORK_TOOL, executeFrameworkTool, type FrameworkToolInput } from "./frameworkTool";
import { RACE_TOOL, executeRaceTool, type RaceToolInput } from "./raceTool";
import { TRAINING_LOG_TOOL, executeTrainingLogTool, type TrainingLogToolInput } from "./trainingLogTool";
import { MEMORY_TOOL, executeMemoryTool, type MemoryToolInput } from "./memoryTool";
import { HEALTH_LOG_TOOL, executeHealthLogTool, type HealthLogToolInput } from "./healthLogTool";
import { NUTRITION_TOOL, executeNutritionTool, type NutritionToolInput } from "./nutritionTool";
import { CALENDAR_TOOL, executeCalendarTool, type CalendarToolInput } from "./calendarTool";
import { LIVE_TOOLS, LIVE_SUCHBEGRIFFE, fuehreLiveWerkzeugAus } from "./live";

// ── Werkzeug-Kosten: die grösste Einzelposition pro Nachricht ───────────────
//
// Gemessen an einem echten Konto: die 13 Werkzeug-Definitionen zusammen sind
// ~7'800 Tokens und damit 55 % von allem, was bei JEDER Chat-Nachricht
// mitgeht — mehr als System-Prompt und Athletenkontext zusammen. Sie kommen
// mit, ob der Coach ein Werkzeug braucht oder nicht.
//
// Deshalb sind nur die drei täglich gebrauchten immer geladen. Der Rest ist
// `defer_loading`: dem Modell bekannt, aber erst im Kontext, wenn es sie über
// das Such-Werkzeug tatsächlich anfordert (Anthropic Tool Search).
//
// WARUM NUR DIESES EINE: Plan-Änderungen sind das, was der Athlet am
// häufigsten auslöst UND was am zuverlässigsten funktionieren muss (die
// Sessions 25-29 drehten sich genau darum). Alles andere — Mahlzeit
// erfassen, Training nachtragen, Einstellungen, Wettkämpfe, Schwellen,
// Gedächtnis, Uhr — verträgt einen zusätzlichen Suchschritt.
//
// RISIKO, offen benannt: greift das Modell nicht zur Suche, bleiben die zehn
// ungenutzt. Genau diese Klasse Problem hat dieses Projekt mehrfach
// beschäftigt. Deshalb ist es über /admin abschaltbar
// (`werkzeugeNachladen`) — dann gehen wieder alle Definitionen mit.
const IMMER_GELADEN = new Set(["edit_planned_workouts"]);

// ── Wie viele Werkzeuge? Bewusst begrenzt, jederzeit erhöhbar ───────────────
//
// Stand: 15 Werkzeuge. Vorgesehener Ausbau: bis zu 15-20 zusätzliche
// LIVE-Werkzeuge für die verbundenen Apps (Strava, Whoop, Oura, Polar,
// Suunto, Kalender) — siehe AUFTRAG-DATENBANK-ALS-ZENTRUM.md, Phase 10.
//
// DIE GRENZE IST NICHT MEHR DER PREIS. Die Notiz oben stammt aus der Zeit vor
// Tool Search: damals ging jede Definition bei jeder Nachricht mit (~430
// Tokens pro Werkzeug). Mit `defer_loading` schliesst die API zurückgehaltene
// Werkzeuge aus dem Prompt-Prefix AUS — gemessen 5'586 -> 613 Tokens. Ein
// Werkzeug, das niemand anfordert, kostet im Ruhezustand nichts.
//
// Was die Zahl trotzdem begrenzt:
//   1. Anthropic nennt als Faustregel, dass die Treffsicherheit bei der
//      Werkzeug-Auswahl ab 30-50 Werkzeugen leidet. Mit Suche entschärft,
//      nicht aufgehoben.
//   2. Jedes Schema muss gepflegt werden — und geratene Feldnamen sind in
//      diesem Projekt schon mehrfach still danebengegangen.
//   3. Rate-Limits. Garmin ist eine inoffizielle Schnittstelle und hat nach
//      zwei Versuchen dichtgemacht. Mehr Werkzeuge = mehr Abrufe pro Zug.
//
// WORAN MAN MERKT, DASS ES ZU WENIGE SIND — nicht am Gefühl, sondern an
// `athlete_profiles.coach_last_turn` (sichtbar auf /admin):
//   - `suchen` > 0, aber `tools` leer: das Modell hat gesucht und nichts
//     Passendes gefunden. Häuft sich das, fehlt ein Werkzeug.
//   - Der Athlet fragt nach etwas, das eine verbundene App hergäbe, und der
//     Coach kann es weder aus dem Kontext noch über ein Werkzeug beantworten.
//
// ERHÖHEN geht jederzeit und ohne Umbau: Werkzeug-Modul anlegen (Muster:
// lib/liveGarminTool.ts), in ALLE_WERKZEUGE eintragen, im Dispatch weiter
// unten ergänzen — und die Suchbegriffe in die BESCHREIBUNG schreiben, mit
// denen ein Athlet danach fragen würde. Zurückgehaltene Werkzeuge findet das
// Modell nur über Name und Beschreibung; in Session 43 waren 12 von 24
// Kategorien unauffindbar, weil dort nur der Singular stand.

const LIVE_NAMEN = new Set(LIVE_TOOLS.map((t) => t.name));

const ALLE_WERKZEUGE: Anthropic.Tool[] = [
  PLAN_EDIT_TOOL,
  PLAN_TOOL,
  PERFORMANCE_TOOL,
  WATCH_PUSH_TOOL,
  SETTINGS_TOOL,
  SCHEDULE_TOOL,
  LIVE_GARMIN_TOOL,
  MEAL_LOG_TOOL,
  FRAMEWORK_TOOL,
  RACE_TOOL,
  TRAINING_LOG_TOOL,
  MEMORY_TOOL,
  HEALTH_LOG_TOOL,
  NUTRITION_TOOL,
  CALENDAR_TOOL,
  // Phase 10: Live-Abrufe bei den verbundenen Apps. Definition, Suchbegriffe
  // und Ausfuehrung liegen je Werkzeug beieinander (lib/live/).
  ...LIVE_TOOLS,
];

/** Alle Definitionen, ungekürzt — für die Kostenmessung und als Rückfallebene. */
export const COACH_TOOLS: Anthropic.Tool[] = ALLE_WERKZEUGE;

// Das Such-Werkzeug selbst darf NIE deferred sein, und mindestens ein
// normales Werkzeug muss geladen bleiben — sonst lehnt die API die Anfrage
// mit 400 ab ("All tools have defer_loading set").
const TOOL_SEARCH: Anthropic.ToolUnion = {
  type: "tool_search_tool_regex_20251119",
  name: "tool_search_tool_regex",
} as Anthropic.ToolUnion;

/**
 * Suchbegriffe je zurückgehaltenem Werkzeug.
 *
 * ── WARUM DAS NÖTIG IST ─────────────────────────────────────────────────────
 * Mit `defer_loading` sieht das Modell die 13 Werkzeuge nicht — es muss sie
 * über eine REGEX-SUCHE über Name und Beschreibung finden. Die Suche formuliert
 * es aus dem, was der Athlet geschrieben hat.
 *
 * Gemessen an den echten Beschreibungen war das reihenweise unmöglich:
 *   "Wettkämpfe"  -> 0 Treffer (drin steht nur der Singular "Wettkampf")
 *   "gedächtnis"  -> 0 Treffer (drin steht "Gedaechtnis", transliteriert)
 *   "weight"      -> 0 Treffer
 *   "sleep"       -> 0 Treffer
 *   "reminder"    -> 0 Treffer
 * Ein Werkzeug, das die Suche nicht findet, ist für den Athleten dasselbe wie
 * ein Werkzeug, das es nicht gibt — genau das Gefühl "der Bot hat zu wenig
 * Funktionen".
 *
 * ── WARUM DAS NICHTS KOSTET ────────────────────────────────────────────────
 * Zurückgehaltene Werkzeuge werden aus dem Prompt-Prefix AUSGESCHLOSSEN. Ihre
 * Beschreibungen zählen erst dann als Input-Tokens, wenn die Suche sie
 * tatsächlich expandiert. Die Kürzung dieser Beschreibungen sparte also nichts
 * und verschlechterte nur die Trefferquote — hier ist Ausführlichkeit gratis.
 *
 * Aufgenommen wird jeweils: Umlaut- UND transliterierte Schreibweise, Singular
 * und Plural, der englische Begriff, plus die Formulierungen, mit denen ein
 * Athlet sein Anliegen tatsächlich äussert.
 */
const SUCHBEGRIFFE: Record<string, string> = {
  // Die Live-Werkzeuge bringen ihre Begriffe selbst mit (lib/live/) — dort
  // stehen sie neben der Definition und werden beim Ergaenzen nicht vergessen.
  ...LIVE_SUCHBEGRIFFE,
  update_training_plan:
    "Trainingsplan komplett neu erstellen, Plan neu generieren, umplanen, Wochenplan, Trainingsplanung, training plan, replan, regenerate",
  update_performance_settings:
    "Schwellenwerte, Schwelle, FTP, LTHR, Laktatschwelle, Schwellenpace, Zonen, Trainingszonen, Watt, Leistung, Leistungsdiagnostik, threshold, power, zones, pace",
  push_workout_to_watch:
    "Uhr, Garmin-Uhr, Watch, auf die Uhr laden, pushen, hochladen, Training auf die Uhr, Uhr aufräumen, aufraeumen, Doppel löschen, loeschen, watch, upload, sync to watch",
  update_athlete_settings:
    "Einstellungen, Profil, Wohnort, Stadt, Zeitzone, Sportart, Level, Ziel, Saisonziel, Wochenstunden, Wochenbudget, Trainingsalter, Grösse, Groesse, Gewicht angeben, Geburtsjahr, Morgennachricht, Morgengruss, Anweisungen an den Coach, settings, profile, city, timezone, goal",
  schedule_message:
    "Erinnerung, erinnere mich, Erinnerungen, erinner, melde dich, sag mir später, spaeter, Nachricht planen, Wecker, Hinweis vorher, reminder, remind me, notification, schedule",
  get_live_garmin_data:
    "Garmin, live, aktuell abfragen, gerade eben, Uhr auslesen, Schlafphasen, Tiefschlaf, REM, HRV, Body Battery, Trainingsstatus, VO2max, Race Predictor, Wettkampfprognose, Erholung, Readiness, Stress, Schritte, Intervalle nachschauen, Runden, Splits, Zonen der Einheit, garmin, live data, sleep stages",
  log_meal:
    "Mahlzeit, Essen, gegessen, gefrühstückt, gefruehstueckt, Frühstück, Fruehstueck, Mittagessen, Abendessen, Znacht, Zmittag, Snack, Kalorien gegessen, Nährwerte, Naehrwerte, Ernährung erfassen, Ernaehrung, meal, food, ate, calories, nutrition log",
  consult_framework:
    "Trainingswissenschaft, Trainingsdokument, Wissenschaftsdokument, Framework, Referenzdokument, Regelwerk, Theorie, warum, Begründung, Begruendung, nachschlagen, Periodisierung, Tapering, RED-S, Übertraining, Uebertraining, science, document, reference",
  manage_races:
    "Wettkampf, Wettkämpfe, Wettkaempfe, Rennen, Wettkampfkalender, Saisonkalender, Startnummer, Marathon, Halbmarathon, Lauf am, Termin eintragen, Trainingslager, Lager, Höhentraining, Hoehentraining, race, races, competition, event, training camp",
  log_training:
    "Training nachtragen, Einheit erfassen, Aktivität, Aktivitaet, gestern trainiert, Fussball gespielt, war laufen, RPE, Anstrengung, Empfinden, Belastungsempfinden, wie es sich anfühlte, anfuehlte, Training löschen, loeschen, workout, activity, session, effort, perceived exertion",
  manage_memory:
    "Gedächtnis, Gedaechtnis, merken, merk dir, merke, gemerkt, vergessen, vergiss, erinnern an Fakten, notieren, Notiz, Vorliebe, Abneigung, Unverträglichkeit, Unvertraeglichkeit, memory, remember, forget, note, preference, " +
    "Chatverlauf, Verlauf, Chat löschen, loeschen, Nachricht löschen, Nachrichten, Unterhaltung, Gespräch, Gespraech, Wortwechsel, letzte Nachrichten, chat history, delete messages, conversation",
  log_health_metric:
    "Schlaf, geschlafen, Schlafdauer, Ruhepuls, RHR, HRV, Herzfrequenzvariabilität, Herzfrequenzvariabilitaet, Gewicht, Körpergewicht, Koerpergewicht, kg, gewogen, Stress, Stresslevel, Gesundheitswert nachtragen, sleep, resting heart rate, weight, stress",
  manage_calendar:
    "Kalender, Kalendertermin, Termin eintragen, Termin anlegen, Termin loeschen, Termin verschieben, Kalendereintrag, Verabredung, Arzttermin, Physiotermin, Sitzung, Meeting, blocken, absagen, calendar, appointment, event",
  manage_nutrition_targets:
    "Ernährungsziel, Ernaehrungsziel, Ernährungsziele, Kalorienbedarf, Kalorienziel, Kalorien, kcal, Makros, Kohlenhydrate, Protein, Eiweiss, Fett, Tagesbedarf, wie viel soll ich essen, nutrition targets, calories, macros, daily needs",
};

/**
 * Die Werkzeugliste für einen Chat-Aufruf.
 * `nachladen: false` schickt alles mit (Verhalten wie vorher).
 */
export function coachTools(nachladen = true): Anthropic.ToolUnion[] {
  // ── OHNE NACHLADEN: NUR DIE KERNWERKZEUGE ────────────────────────────────
  //
  // Dieser Zweig ist der Notausgang, falls das Modell die Suche nicht nutzt —
  // dann gehen ALLE Definitionen bei JEDER Nachricht mit. Mit den 13
  // Live-Werkzeugen aus Phase 10 waeren das gemessen 32449 statt 27792
  // Zeichen, also fast doppelt so teuer wie vorher.
  //
  // Deshalb bleiben die Live-Werkzeuge hier draussen: sie sind die Zugabe,
  // nicht das Notwendige. Der Notausgang stellt damit genau den Zustand vor
  // Phase 10 her — und behaelt die Bedeutung, die er hatte.
  if (!nachladen) return ALLE_WERKZEUGE.filter((t) => !LIVE_NAMEN.has(t.name));
  return [
    TOOL_SEARCH,
    ...ALLE_WERKZEUGE.map((t) => {
      if (IMMER_GELADEN.has(t.name)) return t;
      const begriffe = SUCHBEGRIFFE[t.name];
      return {
        ...t,
        // Die Suchbegriffe hinten an die Beschreibung, damit die eigentliche
        // Anleitung vorn steht: expandiert die Suche das Werkzeug, liest das
        // Modell zuerst, WAS es tut, und erst danach die Stichwortliste.
        description: begriffe ? `${t.description ?? ""}\nSuchbegriffe: ${begriffe}` : t.description,
        defer_loading: true,
      } as Anthropic.ToolUnion;
    }),
  ];
}

// Bittet um die Schlussantwort, NACHDEM Werkzeuge gelaufen sind.
//
// Wichtig: die letzte Nachricht im Verlauf ist dann eine user-Nachricht mit
// den tool_results. Einfach eine weitere user-Nachricht anzuhängen, würde die
// API ablehnen (Rollen müssen sich abwechseln) — die Bitte muss deshalb als
// zusätzlicher Textblock IN diese Nachricht.
export function appendUserNote(messages: Anthropic.MessageParam[], note: string): Anthropic.MessageParam[] {
  const last = messages[messages.length - 1];
  if (last?.role === "user" && Array.isArray(last.content)) {
    return [...messages.slice(0, -1), { role: "user", content: [...last.content, { type: "text" as const, text: note }] }];
  }
  if (last?.role === "user") {
    return [...messages.slice(0, -1), { role: "user", content: `${String(last.content)}\n\n${note}` }];
  }
  return [...messages, { role: "user", content: note }];
}

/**
 * Jeden tatsaechlichen Anthropic-Aufruf einer Athletennachricht mitzaehlen.
 *
 * WARUM: Das Protokoll meldete bisher nur die Zahl der Schleifen-RUNDEN. Der
 * Athlet sah in der Anthropic-Console drei Aufrufe fuer eine Frage, waehrend
 * das Protokoll zwei Runden auswies — und die Differenz liess sich nicht
 * zuordnen (Abschluss-Aufruf? Rueckfall? ein Hintergrund-Job, der zufaellig
 * gleichzeitig lief?). Ein Zaehler an JEDER Aufrufstelle beantwortet das beim
 * naechsten Vorkommen, statt es erneut zu erschliessen.
 *
 * cacheRead/cacheWrite kommen gratis mit und belegen, ob das Prompt-Caching
 * in Produktion greift — ein gelesener Cache kostet 10% des Normalpreises,
 * ein geschriebener 125%. Ohne diese Zahlen wirken drei Aufrufe mit je 14'000
 * Tokens dreimal so teuer, wie sie tatsaechlich sind.
 */
export function zaehleAufruf(log: { calls?: number }): void {
  // Zaehlt den VERSUCH, nicht den Erfolg: eine fehlgeschlagene Anfrage taucht
  // in der Anthropic-Console genauso auf und ist Teil dessen, was der Athlet
  // dort sieht.
  log.calls = (log.calls ?? 0) + 1;
}

/** Token-Bilanz eines erfolgreichen Aufrufs dazurechnen. */
/**
 * Verbrauch in die Diagnose-Spur addieren.
 *
 * Nimmt `unknown` und normalisiert ueber leseVerbrauch(): Anthropic und
 * OpenRouter liefern verschiedene Formen, und sie zaehlen den Cache
 * GEGENSAETZLICH (Anthropics `input_tokens` enthaelt das Gecachte nicht,
 * OpenAIs `prompt_tokens` sehr wohl). Wer hier stur Anthropics Feldnamen
 * liest, bekommt bei einem fremden Modell lauter Nullen — die Karte auf
 * /admin saehe dann aus, als haette der Aufruf nichts gekostet.
 */
export function merkeVerbrauch(
  log: { inputTokens?: number; cacheRead?: number; cacheWrite?: number; outputTokens?: number },
  usage?: unknown,
): void {
  if (!usage) return;
  const v = leseVerbrauch(usage);
  log.inputTokens = (log.inputTokens ?? 0) + v.ein;
  log.outputTokens = (log.outputTokens ?? 0) + v.aus;
  log.cacheRead = (log.cacheRead ?? 0) + v.cacheGelesen;
  log.cacheWrite = (log.cacheWrite ?? 0) + v.cacheGeschrieben;
}

// Deckt BEIDE Faelle ab, in denen dieser Aufruf greift.
//
// Vorher stand hier nur "was du gerade geändert hast — kurz". Das ist auf
// schreibende Werkzeuge zugeschnitten und arbeitet gegen den Lesefall: nach
// einer Abfrage wurde nichts geaendert, und "kurz" draengt weg von genau dem,
// was der Athlet sehen will. So entstand der gemeldete Fall — der Coach hatte
// die Liste der Uhr-Trainings samt ids im Werkzeug-Ergebnis und gab sie nicht
// weiter ("Wie sehen die id aus? Ich sehe nichts"). Werkzeug-Ergebnisse
// werden nicht persistiert: was er hier nicht ausspricht, ist danach weg.
const CLOSING_REQUEST =
  "Antworte jetzt dem Athleten. Hast du etwas geändert, sag es kurz. Hast du etwas abgefragt, gib das Ergebnis konkret weiter — mit den Namen, Werten und Kennungen aus dem Werkzeug-Ergebnis, nicht als Zusammenfassung. Was du hier nicht nennst, ist danach weg.";

export function withClosingRequest(messages: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  return appendUserNote(messages, CLOSING_REQUEST);
}

// Hinweis nach einer abgeschnittenen Antwort: der Werkzeug-Aufruf war zu
// lang und damit unbrauchbar. Statt kommentarlos aufzugeben, bekommt das
// Modell die Chance, dieselbe Änderung in kleineren Häppchen zu machen.
export const TRUNCATION_HINT =
  "Deine letzte Antwort war zu lang und wurde abgeschnitten, der Werkzeug-Aufruf kam deshalb nicht an. Versuch es nochmal kompakter: ändere pro Aufruf höchstens drei Tage, halte die Beschreibungen kurz, und lass watchSteps weg, wo sie nicht nötig sind.";

export async function dispatchCoachTool(
  userId: string,
  toolUse: Anthropic.ToolUseBlock,
): Promise<string> {
  try {
    if (toolUse.name === PLAN_EDIT_TOOL.name) {
      return await executePlanEditTool(userId, toolUse.input as PlanEditToolInput);
    }
    if (toolUse.name === PLAN_TOOL.name) {
      const input = toolUse.input as { instruction?: string };
      return await executePlanTool(userId, input.instruction ?? "");
    }
    if (toolUse.name === PERFORMANCE_TOOL.name) {
      return await executePerformanceTool(userId, toolUse.input as PerformanceToolInput);
    }
    if (toolUse.name === WATCH_PUSH_TOOL.name) {
      return await executeWatchPushTool(userId, toolUse.input as WatchPushToolInput);
    }
    if (toolUse.name === SCHEDULE_TOOL.name) {
      return await executeScheduleTool(userId, toolUse.input as ScheduleToolInput);
    }
    if (toolUse.name === SETTINGS_TOOL.name) {
      return await executeSettingsTool(userId, toolUse.input as SettingsToolInput);
    }
    if (toolUse.name === LIVE_GARMIN_TOOL.name) {
      return await executeLiveGarminTool(userId, toolUse.input as LiveGarminToolInput);
    }
    if (toolUse.name === MEAL_LOG_TOOL.name) {
      return await executeMealTool(userId, toolUse.input as MealToolInput);
    }
    if (toolUse.name === FRAMEWORK_TOOL.name) {
      return await executeFrameworkTool(userId, toolUse.input as FrameworkToolInput);
    }
    if (toolUse.name === RACE_TOOL.name) {
      return await executeRaceTool(userId, toolUse.input as RaceToolInput);
    }
    if (toolUse.name === TRAINING_LOG_TOOL.name) {
      return await executeTrainingLogTool(userId, toolUse.input as TrainingLogToolInput);
    }
    if (toolUse.name === MEMORY_TOOL.name) {
      return await executeMemoryTool(userId, toolUse.input as MemoryToolInput);
    }
    if (toolUse.name === HEALTH_LOG_TOOL.name) {
      return await executeHealthLogTool(userId, toolUse.input as HealthLogToolInput);
    }
    if (toolUse.name === NUTRITION_TOOL.name) {
      return await executeNutritionTool(userId, toolUse.input as NutritionToolInput);
    }
    if (toolUse.name === CALENDAR_TOOL.name) {
      return await executeCalendarTool(userId, toolUse.input as CalendarToolInput);
    }
    const live = await fuehreLiveWerkzeugAus(userId, toolUse.name, toolUse.input);
    if (live !== null) return live;
    return `Unbekanntes Tool "${toolUse.name}" — nichts unternommen.`;
  } catch (err) {
    // Ein einzelnes fehlschlagendes Tool darf die anderen (falls mehrere in
    // derselben Antwort aufgerufen wurden) nicht mitreissen.
    console.error(`dispatchCoachTool: unerwarteter Fehler bei "${toolUse.name}" für User ${userId}:`, err);
    return `Fehler bei "${toolUse.name}": ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
