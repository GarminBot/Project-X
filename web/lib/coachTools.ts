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
import { neuaufbauZuViel } from "./umfangPruefung";
import { imGespraech, laufendesGespraech } from "./planProtokoll";
import { neuaufbauHinweis } from "./neuaufbauText";
import { torOffen } from "./aufnahme";
import { PLAN_EDIT_TOOL, executePlanEditTool, type PlanEditToolInput } from "./planEditTool";
import { nurProbe } from "./werkzeugListe";
import { PERFORMANCE_TOOL, executePerformanceTool, type PerformanceToolInput } from "./performanceTool";
import { WATCH_PUSH_TOOL, executeWatchPushTool, type WatchPushToolInput } from "./watchPushTool";
import { SETTINGS_TOOL, executeSettingsTool, type SettingsToolInput } from "./settingsTool";
import { SCHEDULE_TOOL, executeScheduleTool, type ScheduleToolInput } from "./scheduleTool";
import { LIVE_GARMIN_TOOL, executeLiveGarminTool, type LiveGarminToolInput } from "./liveGarminTool";
import { MEAL_LOG_TOOL, executeMealTool, type MealToolInput } from "./mealTool";
import { FRAMEWORK_TOOL, executeFrameworkTool, type FrameworkToolInput } from "./frameworkTool";
import { WEATHER_TOOL, executeWeatherTool, type WeatherToolInput } from "./weatherTool";
import { UEBUNG_VIDEO_TOOL, executeUebungVideoTool, type UebungVideoToolInput } from "./uebungVideoTool";
import { RACE_TOOL, executeRaceTool, type RaceToolInput } from "./raceTool";
import { TRAINING_LOG_TOOL, executeTrainingLogTool, type TrainingLogToolInput } from "./trainingLogTool";
import { MEMORY_TOOL, executeMemoryTool, type MemoryToolInput } from "./memoryTool";
import { HEALTH_LOG_TOOL, executeHealthLogTool, type HealthLogToolInput } from "./healthLogTool";
import { INJURY_TOOL, executeInjuryTool, type InjuryToolInput } from "./injuryTool";
import { NUTRITION_TOOL, executeNutritionTool, type NutritionToolInput } from "./nutritionTool";
import { trenneBeilagen } from "./chatMarker";
import { ESSPLAN_TOOL, executeEssplanTool, type EssplanToolInput } from "./essplanTool";
import { CALENDAR_TOOL, executeCalendarTool, type CalendarToolInput } from "./calendarTool";
import { DAY_BLOCK_TOOL, executeDayBlockTool, type DayBlockToolInput } from "./tagesblockTool";
import { HEALTH_SAMPLES_TOOL, executeHealthSamplesTool, type HealthSamplesToolInput } from "./healthSamplesTool";
import { STRAVA_TEXT_TOOL, executeStravaTextTool, type StravaTextToolInput } from "./stravaTextTool";
import { LIVE_PROVIDER, LIVE_TOOLS, fuehreLiveWerkzeugAus } from "./live";
import { CALENDAR_PROVIDERS, getActivityByDateAndTitle, getActivityById, getAthleteProfile, getCoachMessages } from "./repo";
import { trennenAbgelehnt, trennenVerlangt } from "./engines/trennAbsicht";
import { anweisungAbgelehnt, anweisungZugestimmt, pruefeAnweisungsAenderung } from "./anweisungAenderung";
import { levelAbgelehnt, levelZugestimmt } from "./levelRueckfrage";
import { VORGABEN_FELDER, vorgabenTor } from "./planVorgabe";
import { LEVELS, type Level } from "./framework";
import { todayIsoZurich } from "./time";
import { fragtNachUhrwert, uhrwertIm } from "./uhrwerte";
import { belegAus } from "./wertBeleg";
import { nurBelegteWerte } from "./wertBelegWerkzeuge";
import { ablehnungsHinweis, type WerkzeugErgebnis } from "./engines/speicherBehauptung";
import { fragtNachZweiZahlen, offeneStrecke } from "./engines/gespraechsFaden";
import { leseMarker } from "./chatMarker";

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
  WEATHER_TOOL,
  // Ein YouTube-Video zu einer Uebung an die Antwort (23.11.2026): zuerst
  // das Video aus dem Plan, sonst die Suche. Geht immer mit — das Video aus
  // dem Plan braucht weder App noch Schluessel.
  UEBUNG_VIDEO_TOOL,
  RACE_TOOL,
  TRAINING_LOG_TOOL,
  MEMORY_TOOL,
  HEALTH_LOG_TOOL,
  // Schmerz, Verletzung, Warnzeichen als Struktur, der der Plan folgt (15.11.2026).
  INJURY_TOOL,
  NUTRITION_TOOL,
  // Wochen-Ernaehrungsplan: einstellen, erstellen, tauschen, Einkaufsliste.
  ESSPLAN_TOOL,
  CALENDAR_TOOL,
  // Eigene Zeitangaben (Arbeit, Termine, wiederkehrend) — braucht keine App.
  DAY_BLOCK_TOOL,
  // Rohwerte aus dem HealthKit-Tresor der iOS-Sync-App (175 Typen ohne Spalte).
  HEALTH_SAMPLES_TOOL,
  // Die Zeile in der Strava-Beschreibung nach dem Training (28.09.2026).
  STRAVA_TEXT_TOOL,
  // Phase 10: Live-Abrufe bei den verbundenen Apps. Definition, Suchbegriffe
  // und Ausfuehrung liegen je Werkzeug beieinander (lib/live/).
  ...LIVE_TOOLS,
];

/** Alle Definitionen, ungekürzt — für die Kostenmessung und als Rückfallebene. */
export const COACH_TOOLS: Anthropic.Tool[] = ALLE_WERKZEUGE;

/**
 * Werkzeuge, die eine verbundene App brauchen — und welche.
 *
 * Alles, was hier NICHT steht, ist ein Konto-Werkzeug (Plan, Ernaehrung,
 * Gedaechtnis, Einstellungen, Wettkaempfe, ...) und geht IMMER mit.
 *
 * Die Live-Werkzeuge bringen ihre Zuordnung selbst mit (lib/live/index.ts).
 * Dazu drei, die zwar keine Live-Abrufe sind, aber ohne die passende App
 * genauso wenig ausrichten koennen:
 *   - get_live_garmin_data und push_workout_to_watch brauchen Garmin,
 *   - manage_calendar und get_calendar_events einen Kalender (irgendeinen).
 */
const BRAUCHT_APP: Record<string, readonly string[]> = {
  ...Object.fromEntries(
    Object.entries(LIVE_PROVIDER)
      .filter(([, p]) => p !== null)
      .map(([name, p]) => [name, [p as string]]),
  ),
  get_live_garmin_data: ["garmin"],
  push_workout_to_watch: ["garmin"],
  get_calendar_events: CALENDAR_PROVIDERS,
  manage_calendar: CALENDAR_PROVIDERS,
  // Der Tresor wird ausschliesslich von der Sync-App gefuellt (Kurzbefehl und
  // Export-App schreiben nur die abgebildeten Spalten) — ohne apple_health
  // gaebe es nichts zu lesen.
  get_health_samples: ["apple_health"],
  // Der Schalter fuer die Zeile in der Strava-Beschreibung.
  edit_strava_description: ["strava"],
};

/**
 * Die Werkzeugliste fuer einen Chat-Aufruf.
 *
 * `verbundeneApps` = die Anbieter, die dieser Athlet tatsaechlich verbunden
 * hat. Werkzeuge fuer alles andere bleiben weg — sie koennten ohnehin nur
 * "nicht verbunden" antworten.
 *
 * ── WARUM DAS HIER SICHER IST, ANDERS ALS DIE ZURUECKHALTUNG VOM 26.08. ────
 *
 * Weiter unten steht, warum Werkzeuge NICHT mehr zurueckgehalten werden: ein
 * Athlet fragte nach seinen Strava-Segmenten, und der Coach konnte nicht
 * antworten, weil das Werkzeug herausgefiltert war. Der Unterschied ist
 * entscheidend:
 *
 *   damals — weggefiltert wurden Werkzeuge, die FUNKTIONIERT haetten.
 *   hier   — weggelassen wird nur, was garantiert "nicht verbunden" ergaebe.
 *
 * Es geht also keine einzige beantwortbare Frage verloren. Damit der Coach
 * trotzdem den GRUND nennen kann statt "dazu habe ich kein Werkzeug", steht
 * die Liste der verbundenen Apps zusaetzlich im Athletenkontext
 * (lib/coach.ts, "## Verbundene Apps").
 *
 * OHNE ARGUMENT KOMMEN ALLE WERKZEUGE MIT. Das ist der sichere Rueckfall und
 * bewusst so herum: schlaegt die Verbindungsabfrage fehl, ist ein Werkzeug zu
 * viel harmlos — eines zu wenig ist der teuerste Fehler, den dieser Assistent
 * machen kann.
 *
 * WAS ES BRINGT (an den Produktionsdaten gemessen): ein Athlet mit Garmin,
 * Strava und Kalender bekommt 19 statt 28 Werkzeuge. Weg fallen die neun fuer
 * WHOOP, Oura, Polar und Suunto — Anbieter, die in Produktion niemand
 * verbunden hat. Das spart nicht nur rund 880 Tokens, sondern verbessert vor
 * allem die Treffsicherheit: Anthropic nennt als Faustregel, dass die Auswahl
 * ab 30-50 Werkzeugen leidet, und die wiederkehrende Stoerung dieses Projekts
 * ist nicht "das Werkzeug fehlt", sondern "das Modell hat es nicht aufgerufen".
 *
 * DER BEFUERCHTETE PREIS TRITT NICHT EIN, und das ist gemessen: die Werkzeuge
 * stehen VOR dem System-Prompt im Prefix, der erste Cache-Breakpoint sitzt
 * dahinter. Eine athletenspezifische Liste teilt diesen bisher geteilten
 * Eintrag also theoretisch in eine Variante je Verbindungs-Kombination.
 *
 * An 14 Tagen echter Chat-Aufrufe nachgesehen: in 19 von 20 Stunden ist nur
 * EIN Athlet aktiv (im Schnitt 5.4 Aufrufe pro Stunde). Der Eintrag wird also
 * ohnehin praktisch nie von mehreren geteilt — jeder schreibt seinen selbst,
 * und ein kleinerer Prefix ist dann in BEIDE Richtungen billiger. Gemessen:
 * 28 auf 17 Werkzeuge, 32478 auf 27648 Zeichen, bei 2 Varianten fuer 4
 * Athleten. Sollte das Projekt je viele gleichzeitig aktive Athleten haben,
 * gehoert diese Rechnung neu gemacht — dann kann der geteilte Eintrag wieder
 * mehr wert sein als der kleinere.
 *
 * Die Reihenfolge bleibt strikt die von ALLE_WERKZEUGE: gleiche Verbindungen
 * ergeben einen byte-identischen Prefix, sonst zerfiele der Cache zufaellig
 * statt kontrolliert.
 */
export function coachTools(verbundeneApps?: ReadonlySet<string> | null): Anthropic.ToolUnion[] {
  // ── KEINE ZURUECKHALTUNG NACH RELEVANZ ───────────────────────────────────
  //
  // Hier stand bis zum 26.08. ein zweigeteilter Aufbau: entweder Tool Search
  // mit `defer_loading` (nur edit_planned_workouts sofort geladen, der Rest
  // per Regex-Suche auffindbar), oder — bei `werkzeugeNachladen = 0` auf
  // /admin — alle Werkzeuge AUSSER den Live-Werkzeugen.
  //
  // Beide Zweige hatten dasselbe Loch, und es ist in Produktion aufgetreten:
  // der Athlet fragte nach seinen Strava-Segmenten, und der Coach konnte
  // nicht antworten.
  //
  //   - `werkzeugeNachladen` steht in STANDARD_ENGINE_SETTINGS auf 0, war also
  //     der Normalfall. Der Zweig filterte die 13 Live-Werkzeuge gezielt
  //     heraus — get_strava_segment war in Produktion NIE im Aufruf.
  //   - Und selbst mit Nachladen greift es nur, wenn das Modell tatsaechlich
  //     sucht. Bei einem Fremdmodell (OpenRouter) ist Tool Search gar nicht
  //     verfuegbar, dort war der Wert ohnehin immer false.
  //
  // Ein Werkzeug, das der Coach nicht sieht, ist fuer den Athleten dasselbe
  // wie eines, das es nicht gibt. Das ist der teuerste denkbare Fehler bei
  // einem Assistenten, und er kostete rund 7'000 Tokens pro Nachricht
  // einzusparen — bei den heutigen Preisen ein Bruchteil eines Rappens.
  //
  // Deshalb jetzt: keine Suche, keine Zurueckhaltung, kein Schalter. Der
  // Katalog in lib/werkzeugKatalog.ts sagt dem Coach zusaetzlich im
  // System-Prompt, WANN er welches nimmt — die Definitionen allein sind eine
  // Referenz, keine Anleitung.
  //
  // WAS DAS KOSTET, damit die Entscheidung nachvollziehbar bleibt: rund 9'000
  // Tokens im Prompt-Prefix statt rund 960. Der Prefix liegt hinter einem
  // Cache-Breakpoint mit 1h-Frist und wird ueber alle Athleten und Kanaele
  // geteilt, ein Treffer kostet also 10 %.
  //
  // WORAN MAN MERKT, DASS ES ZU VIELE WERDEN: Anthropic nennt als Faustregel,
  // dass die Treffsicherheit ab 30-50 Werkzeugen leidet. Wir liegen bei 36
  // (seit dem 23.11.2026, find_exercise_video; der Deckel steht in
  // tests/liveWerkzeuge.test.mjs, ein Athlet sieht nur die seiner Apps).
  // Steigt die Zahl deutlich, ist die Antwort NICHT wieder Zurueckhaltung,
  // sondern Zusammenlegen — nach dem Muster von get_live_garmin_data, das alle
  // Abfragen hinter EINER `category` buendelt.
  // GEFILTERT WIRD AUSSCHLIESSLICH NACH VERBUNDENEN APPS (siehe oben), nie
  // danach, ob ein Werkzeug gerade "relevant" scheint. Der Unterschied ist der
  // ganze Punkt: was nicht verbunden ist, kann nichts liefern — was relevant
  // ist, entscheidet der Athlet mit seiner naechsten Frage, nicht wir vorher.
  //
  // Nur filtern, wenn wirklich eine Menge kommt. Ein anderer Wert (ein
  // Ueberbleibsel eines frueheren Schalters, ein Array aus einem Test)
  // wuerde sonst bei `.has()` werfen — und ein Fehler HIER kippt den
  // gesamten Chat, nicht nur ein Werkzeug. Im Zweifel also alles
  // mitschicken, genau wie beim fehlenden Argument.
  if (!verbundeneApps || typeof (verbundeneApps as { has?: unknown }).has !== "function") {
    return ALLE_WERKZEUGE;
  }
  return ALLE_WERKZEUGE.filter((w) => {
    const noetig = BRAUCHT_APP[w.name];
    // Kein Eintrag = Konto-Werkzeug. Geht immer mit.
    if (!noetig) return true;
    return noetig.some((p) => verbundeneApps.has(p));
  });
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
 * Jeden tatsaechlichen Modell-Aufruf einer Athletennachricht mitzaehlen.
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
  // in der Abrechnung des Anbieters genauso auf und ist Teil dessen, was der Athlet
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
  "Antworte jetzt dem Athleten, nur mit Text und ohne weiteren Werkzeug-Aufruf. Hast du etwas geändert, sag es kurz. Hast du etwas abgefragt, gib das Ergebnis konkret weiter — mit den Namen, Werten und Kennungen aus dem Werkzeug-Ergebnis, nicht als Zusammenfassung. Was du hier nicht nennst, ist danach weg.";

/**
 * Derselbe Abschluss, aber fuer eine UNGEFRAGTE Nachricht.
 *
 * WARUM ES DEN ZWEITEN GIBT: der Text oben ist fuer den Chat geschrieben, wo
 * die Frage des Athleten den Rahmen setzt und die Werkzeug-Bestaetigung die
 * Antwort IST. Bei einer proaktiven Nachricht ist es umgekehrt — die
 * Einordnung ist die Aufgabe, ein Werkzeug-Aufruf nur Beiwerk.
 *
 * Der Anlass war ein Vorfall am 03.09.2026: nach einem Morgenlauf plante der
 * Coach die vereinbarte Abend-Erinnerung ein und schrieb als GANZE Rueckmeldung
 * nur noch "RPE + Bein-Check kommt heute um 21:15 automatisch". Die Einordnung
 * des Laufs fiel weg, und weil die Erinnerung dem Fussballtraining am Abend
 * galt, las sich die Nachricht zum Lauf wie eine Nachricht zum Abendtraining.
 *
 * EHRLICHE EINSCHRAENKUNG: dass dieser Text die Ursache war, ist eine
 * Hypothese und KEIN Messergebnis. Nachgestellt wurde die Lage in 14 Laeufen
 * gegen das echte Modell — mit und ohne diese Aenderung, mit der echten
 * Einstellung reply_length="kurz" und mit einer schon bestehenden Erinnerung.
 * In allen 14 Faellen kam eine vollstaendige Einordnung; der Vorfall liess
 * sich nicht reproduzieren. Die Unterscheidung bleibt trotzdem richtig — im
 * Chat ist die Werkzeug-Bestaetigung die Antwort, in einer ungefragten
 * Nachricht ist sie es nie —, aber wer hier kuerzt, kuerzt keine bewiesene
 * Schutzmassnahme weg, sondern eine plausible.
 */
const CLOSING_REQUEST_PROAKTIV =
  "Schreib jetzt die Nachricht. Der Anlass aus dem Auftrag oben ist der Inhalt — ein Werkzeug-Aufruf ersetzt ihn NICHT: eine eingeplante Erinnerung oder eine Planaenderung ist hoechstens ein Satz am Ende, nie die ganze Nachricht. Beziehst du dich auf eine Einheit, nenn sie beim Namen, damit klar ist, welche gemeint ist — an einem Tag mit zwei Einheiten sonst besonders verwirrend.";

export function withClosingRequest(messages: Anthropic.MessageParam[], proaktiv = false): Anthropic.MessageParam[] {
  return appendUserNote(messages, proaktiv ? CLOSING_REQUEST_PROAKTIV : CLOSING_REQUEST);
}

/**
 * Der Abschluss-Aufruf der Chat-Schleifen mit einem Hinweis auf Werkzeuge, die
 * in ALLEN Runden abgelehnt haben (lib/engines/speicherBehauptung.ts). Nach der
 * letzten Werkzeug-Runde gibt es keine Nachfass-Runde mehr — "manage_races
 * lehnt dreimal ab, die Antwort sagt Erledigt" (05.10.) endet sonst genau hier.
 */
export function mitAblehnungsHinweis(messages: Anthropic.MessageParam[], ergebnisse: readonly WerkzeugErgebnis[]): Anthropic.MessageParam[] {
  const hinweis = ablehnungsHinweis(ergebnisse);
  return hinweis ? appendUserNote(messages, hinweis) : messages;
}

// Hinweis nach einer abgeschnittenen Antwort: der Werkzeug-Aufruf war zu
// lang und damit unbrauchbar. Statt kommentarlos aufzugeben, bekommt das
// Modell die Chance, dieselbe Änderung in kleineren Häppchen zu machen.
export const TRUNCATION_HINT =
  "Deine letzte Antwort war zu lang und wurde abgeschnitten, der Werkzeug-Aufruf kam deshalb nicht an. Versuch es nochmal kompakter: ändere pro Aufruf höchstens drei Tage, halte die Beschreibungen kurz, und lass watchSteps weg, wo sie nicht nötig sind.";

/**
 * Fuehrt einen Werkzeug-Aufruf aus.
 *
 * `athletenText` ist die Nachricht, die diesen Zug ausgeloest hat. Sie ist
 * optional, weil die proaktiven Pfade keine haben (dort schreibt der Coach von
 * sich aus) — gebraucht wird sie bisher an genau einer Stelle: log_meal muss
 * wissen, ob der Athlet eine Loeschung ueberhaupt verlangt hat. Siehe
 * lib/mealTool.ts und lib/engines/essAbsicht.ts.
 */
/**
 * dispatchCoachTool fuer die beiden Chat-Schleifen (lib/chatbot.ts,
 * app/api/coach/route.ts): nimmt die Beilagen ([[pdf: …]]) aus dem Ergebnis,
 * BEVOR das Modell es liest, und sammelt sie in `beilagen` — die Schleife
 * haengt sie an die fertige Antwort (mitBeilagen, lib/chatMarker.ts). Die
 * proaktive Runde braucht das nicht: manage_meal_plan gehoert nicht zu ihren
 * Werkzeugen (PROAKTIV_WERKZEUGE, Waechter in tests/essplanPdf.test.mjs).
 */
export async function dispatchMitBeilagen(
  userId: string,
  toolUse: Anthropic.ToolUseBlock,
  athletenText: string | undefined,
  beilagen: string[],
  /** Kam in diesem Zug ein Foto oder Dokument mit? Messwerte koennen daraus stammen (lib/wertBeleg.ts). */
  anhang = false,
): Promise<string> {
  const { text, beilagen: neu } = trenneBeilagen(await dispatchCoachTool(userId, toolUse, athletenText, anhang));
  beilagen.push(...neu);
  return text;
}

/**
 * Die letzte Nachricht des Coachs VOR der Nachricht dieses Zugs — fuer die
 * Frage, ob er vor dem Trennen gewarnt hat (lib/engines/trennAbsicht.ts). Die
 * Nachricht des Athleten ist zu diesem Zeitpunkt schon gespeichert, der Text
 * dieses Zugs noch nicht.
 */
async function vorigeCoachNachricht(userId: string): Promise<string> {
  try {
    const verlauf = await getCoachMessages(userId, 2, 12);
    return [...verlauf].reverse().find((m) => m.role === "assistant")?.content ?? "";
  } catch {
    return "";
  }
}

/**
 * Darf ein Werkzeug zeigen, was sein Geraet selbst ueber seine Erholung urteilt (R-142)? Nur, wenn er danach
 * fragt. Ohne Nachricht von ihm (KI-App) sieht er seine Daten selbst an: dann ohne Einschraenkung.
 */
async function uhrurteilErlaubt(userId: string, athletenText: string | undefined, bild: boolean): Promise<boolean> {
  return athletenText === undefined || fragtNachUhrwert(athletenText, "", bild) || fragtNachUhrwert(athletenText, await vorigeCoachNachricht(userId));
}

/**
 * Unter welchem Namen ein Aufruf in diesem Zug zaehlt. Rechnet edit_planned_workouts nur durch
 * (nurPruefen), hat es am Plan nichts geaendert: fuer die Nachpruefungen ist es ein Nachsehen, sonst
 * gaelte «ist eingetragen» als gedeckt.
 */
export const nameImZug = (t: { name: string; input: unknown }): string => (t.name === PLAN_EDIT_TOOL.name && nurProbe(t.input) ? "get_plan_probe" : t.name);

export async function dispatchCoachTool(
  userId: string,
  toolUse: Anthropic.ToolUseBlock,
  athletenText?: string,
  anhang = false,
): Promise<string> {
  // Was ein Werkzeug am Plan aendert, sagt der Coach in dieser Antwort selbst (lib/planProtokoll.ts).
  return imGespraech(() => fuehreWerkzeugAus(userId, toolUse, athletenText, anhang).then((text) => mitNeuaufbauHinweis(userId, text)));
}

/**
 * Hat dieser Aufruf einen Neuaufbau angestossen? Dann steht hier, einmal fuer alle Werkzeuge, was der Coach dazu
 * sagt (lib/neuaufbauText.ts). Das Profil frisch gelesen: der Aufruf kann das Kennenlernen abgeschlossen haben.
 */
async function mitNeuaufbauHinweis(userId: string, text: string): Promise<string> {
  if (!laufendesGespraech()?.angestossen) return text;
  const p = await getAthleteProfile(userId).catch(() => null);
  const lage = p && (!p.coachIntroCompleted || !torOffen(p)) ? "kennenlernen" : p && p.planLastRegeneratedAt == null ? "erster" : "laufend";
  return `${text}\n${neuaufbauHinweis(lage)}`;
}

/**
 * Fuehrt ein Werkzeug aus, das Werte des Athleten eintraegt: vorher faellt jede Zahl weg, die er
 * nicht genannt hat (R-146, lib/wertBelegWerkzeuge.ts). Ohne Nachricht des Athleten kommt der Aufruf
 * aus einer KI-App, und ist der Verlauf nicht lesbar, wird nichts abgelehnt.
 */
/**
 * Steht seit seiner letzten Nachricht eine Frage nach der Anstrengung UND eine nach einer Beschwerde
 * offen (R-138, R-146)? Die Skala, die er schon angetippt hat, zaehlt nicht mehr: davon steht nichts
 * im Verlauf, nur an der Einheit.
 */
async function zweiZahlenOffen(userId: string, verlauf: readonly { role: string; content: string }[]): Promise<boolean> {
  const { von, bis } = offeneStrecke(verlauf);
  const texte = verlauf.slice(von, bis).map((m) => m.content);
  if (!fragtNachZweiZahlen(texte)) return false;
  const rpe = new Map<string, number>();
  for (const id of texte.map((t) => leseMarker(t).rpe)) {
    const wert = id ? (await getActivityById(userId, id).catch(() => null))?.rpe : null;
    if (id && wert != null) rpe.set(id, wert);
  }
  return fragtNachZweiZahlen(texte, { rpe }) != null;
}

async function mitBeleg(
  userId: string,
  toolUse: Anthropic.ToolUseBlock,
  athletenText: string | undefined,
  anhang: boolean,
  ausfuehren: (input: unknown) => Promise<string>,
): Promise<string> {
  if (athletenText === undefined) return ausfuehren(toolUse.input);
  const verlauf = await getCoachMessages(userId, 3, 24).catch(() => null);
  if (!verlauf) return ausfuehren(toolUse.input);
  const beleg = belegAus(athletenText, verlauf, anhang);
  beleg.doppelfrage = await zweiZahlenOffen(userId, beleg.verlauf);
  // Steht die Zahl schon an der Einheit (von der Uhr), braucht es weder Eintrag noch Rueckfrage.
  const { action, activityId, date, title, rpe } = (toolUse.input ?? {}) as TrainingLogToolInput;
  if (toolUse.name === TRAINING_LOG_TOOL.name && action === "rate" && rpe != null) {
    const einheit = activityId ? getActivityById(userId, activityId) : getActivityByDateAndTitle(userId, date ?? todayIsoZurich(), title);
    beleg.eingetragenesRpe = (await einheit.catch(() => null))?.rpe ?? null;
  }
  const { input, abgelehnt, leer } = nurBelegteWerte(toolUse.name, toolUse.input, beleg);
  const sonst = leer ? "" : await ausfuehren(input);
  return [sonst, ...abgelehnt].filter(Boolean).join("\n");
}

async function fuehreWerkzeugAus(
  userId: string,
  toolUse: Anthropic.ToolUseBlock,
  athletenText?: string,
  anhang = false,
): Promise<string> {
  try {
    if (toolUse.name === PLAN_EDIT_TOOL.name) {
      return await executePlanEditTool(userId, toolUse.input as PlanEditToolInput, athletenText);
    }
    if (toolUse.name === PLAN_TOOL.name) {
      const { instruction = "" } = toolUse.input as { instruction?: string };
      // Ein Wert der Uhr begruendet keinen neuen Plan (R-142). Nennt er ihn selbst, ist es sein Wunsch.
      const uhrwert = uhrwertIm(instruction);
      if (uhrwert && !(await uhrurteilErlaubt(userId, athletenText, anhang))) {
        return `Abgelehnt, es wurde nichts geändert: «${uhrwert}» ist ein Wert seines Geräts und begründet keine Planänderung. Es zählt seine Erholung aus "## Gesundheitsdaten". Spricht sie auch dafür, ruf das Werkzeug mit ihr als Grund noch einmal auf.`;
      }
      const zuViel = await neuaufbauZuViel(userId, athletenText);
      if (zuViel) return zuViel;
      return await executePlanTool(userId, instruction);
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
      let input = toolUse.input as SettingsToolInput;
      const abgelehnt: string[] = [];
      // Trennen loescht alle Daten der Quelle — nur nach Warnung und Zustimmung
      // (lib/engines/trennAbsicht.ts). Der Rest des Aufrufs laeuft trotzdem.
      if (input.verbindungTrennen && !trennenVerlangt(input.verbindungTrennen, athletenText ?? "", await vorigeCoachNachricht(userId))) {
        // OHNE die Begruendung: executeSettingsTool schreibt sie ins Gedaechtnis
        // ("Einstellungsaenderung: Strava wird getrennt"), und dort stuende
        // sonst eine Trennung, die es nie gab.
        const { verbindungTrennen, reasoning: _begruendung, ...rest } = input;
        void _begruendung;
        abgelehnt.push(trennenAbgelehnt(verbindungTrennen));
        input = rest;
      }
      // Seine Anweisungen abschwaechen oder ersetzen nur mit seiner Zustimmung in diesem Zug
      // (lib/anweisungAenderung.ts, Entscheid vom 17.11.2026). Am 07.11. schrieb der Coach
      // Fynns "Rad eine Einheit pro Woche" zu "0-1x optional" um, und zwei Wochen fehlte das Rad.
      if (typeof input.methodologyPreference === "string") {
        const vorher = (await getAthleteProfile(userId).catch(() => null))?.methodologyPreference ?? "";
        const pruefung = pruefeAnweisungsAenderung(vorher, input.methodologyPreference);
        if (pruefung.zustimmungNoetig && !anweisungZugestimmt(athletenText ?? "", await vorigeCoachNachricht(userId), pruefung)) {
          // Ebenfalls ohne Begruendung: sonst stuende die Aenderung im Gedaechtnis.
          const { methodologyPreference: _abgelehnt, reasoning: _begruendung, ...rest } = input;
          void _abgelehnt;
          void _begruendung;
          abgelehnt.push(anweisungAbgelehnt(pruefung));
          input = rest;
        }
      }
      // Das Level nur mit seiner Antwort (lib/levelRueckfrage.ts, Entscheid vom 17.11.2026): ein
      // Einsteiger mit zwoelf Trainingsjahren wird nie still zum Amateur, und eine ungefragte
      // Nachricht (ohne Athletentext) stellt nie um.
      if (typeof input.level === "string") {
        const jetzt = (await getAthleteProfile(userId).catch(() => null))?.level ?? null;
        const ziel = input.level as Level;
        if (ziel !== jetzt && LEVELS.some((l) => l.id === ziel) && !levelZugestimmt(athletenText ?? "", await vorigeCoachNachricht(userId), ziel)) {
          const { level: _abgelehnt, reasoning: _begruendung, ...rest } = input;
          void _abgelehnt;
          void _begruendung;
          abgelehnt.push(levelAbgelehnt(ziel));
          input = rest;
        }
      }
      // Ein vorgegebener Plan (lib/planVorgabe.ts, R-127): was aus einem Dokument oder von seinem Trainer
      // kommt, gilt erst nach seiner Bestaetigung, und gegen den Plan des Trainers fragt der Coach einmal.
      if (athletenText !== undefined && VORGABEN_FELDER.some((f) => input[f] != null)) {
        const [profil, nachrichten] = await Promise.all([getAthleteProfile(userId).catch(() => null), getCoachMessages(userId, 3, 24).catch(() => [])]);
        const beleg = belegAus(athletenText, nachrichten, anhang);
        const skelett = profil?.trainingSkeleton;
        const nein = vorgabenTor(input, {
          bestand: skelett?.makroplan,
          regeln: skelett?.festeRegeln,
          verlauf: beleg.verlauf,
          athletenText,
          anhang: beleg.anhang === true,
          mitFahrtagen: profil?.sport === "mx" || profil?.secondarySports.includes("mx") === true,
          heute: todayIsoZurich(),
        });
        if (nein) {
          // Auch hier ohne Begruendung: sonst stuende im Gedaechtnis, was noch nicht gilt.
          const rest: SettingsToolInput = { ...input };
          for (const f of VORGABEN_FELDER) delete rest[f];
          delete rest.reasoning;
          abgelehnt.push(nein);
          input = rest;
        }
      }
      if (abgelehnt.length === 0) return await executeSettingsTool(userId, input);
      const sonst = Object.keys(input).length > 0 ? await executeSettingsTool(userId, input) : "";
      return [sonst, ...abgelehnt].filter(Boolean).join("\n");
    }
    if (toolUse.name === LIVE_GARMIN_TOOL.name) {
      return await executeLiveGarminTool(userId, toolUse.input as LiveGarminToolInput, await uhrurteilErlaubt(userId, athletenText, anhang));
    }
    if (toolUse.name === MEAL_LOG_TOOL.name) {
      return await executeMealTool(userId, toolUse.input as MealToolInput, athletenText);
    }
    if (toolUse.name === FRAMEWORK_TOOL.name) {
      return await executeFrameworkTool(userId, toolUse.input as FrameworkToolInput);
    }
    if (toolUse.name === WEATHER_TOOL.name) {
      return await executeWeatherTool(userId, toolUse.input as WeatherToolInput);
    }
    if (toolUse.name === UEBUNG_VIDEO_TOOL.name) {
      // Das Video kommt als Beilage ([[video: …]]) — dispatchMitBeilagen nimmt
      // es aus dem Ergebnis, bevor das Modell es liest.
      return await executeUebungVideoTool(userId, toolUse.input as UebungVideoToolInput);
    }
    if (toolUse.name === RACE_TOOL.name) {
      return await executeRaceTool(userId, toolUse.input as RaceToolInput);
    }
    if (toolUse.name === TRAINING_LOG_TOOL.name) {
      // Die Nachricht des Athleten: "super gefühlt, 10 von 10" ist kein RPE
      // (lib/trainingLogTool.ts, empfindenStattAnstrengung).
      return await mitBeleg(userId, toolUse, athletenText, anhang, (input) => executeTrainingLogTool(userId, input as TrainingLogToolInput, athletenText));
    }
    if (toolUse.name === MEMORY_TOOL.name) {
      return await executeMemoryTool(userId, toolUse.input as MemoryToolInput, athletenText);
    }
    if (toolUse.name === HEALTH_LOG_TOOL.name) {
      return await mitBeleg(userId, toolUse, athletenText, anhang, (input) => executeHealthLogTool(userId, input as HealthLogToolInput, athletenText));
    }
    if (toolUse.name === INJURY_TOOL.name) {
      return await mitBeleg(userId, toolUse, athletenText, anhang, (input) => executeInjuryTool(userId, input as InjuryToolInput));
    }
    if (toolUse.name === NUTRITION_TOOL.name) {
      return await executeNutritionTool(userId, toolUse.input as NutritionToolInput);
    }
    if (toolUse.name === ESSPLAN_TOOL.name) {
      return await executeEssplanTool(userId, toolUse.input as EssplanToolInput);
    }
    if (toolUse.name === CALENDAR_TOOL.name) {
      return await executeCalendarTool(userId, toolUse.input as CalendarToolInput);
    }
    if (toolUse.name === DAY_BLOCK_TOOL.name) {
      return await executeDayBlockTool(userId, toolUse.input as DayBlockToolInput);
    }
    if (toolUse.name === HEALTH_SAMPLES_TOOL.name) {
      return await executeHealthSamplesTool(userId, toolUse.input as HealthSamplesToolInput);
    }
    if (toolUse.name === STRAVA_TEXT_TOOL.name) {
      return await executeStravaTextTool(userId, toolUse.input as StravaTextToolInput);
    }
    const live = LIVE_PROVIDER[toolUse.name] === undefined ? null : await fuehreLiveWerkzeugAus(userId, toolUse.name, toolUse.input, await uhrurteilErlaubt(userId, athletenText, anhang));
    if (live !== null) return live;
    return `Unbekanntes Tool "${toolUse.name}" — nichts unternommen.`;
  } catch (err) {
    // Ein einzelnes fehlschlagendes Tool darf die anderen (falls mehrere in
    // derselben Antwort aufgerufen wurden) nicht mitreissen.
    console.error(`dispatchCoachTool: unerwarteter Fehler bei "${toolUse.name}" für User ${userId}:`, err);
    return `Fehler bei "${toolUse.name}": ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
