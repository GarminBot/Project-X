// Die Werkzeuge des MCP — was eine KI-App mit Sniixx tun kann.
//
// ── WIE BEI ATHLETEDATA: LESEN UND SCHREIBEN ────────────────────────────────
//
// Lesewerkzeuge (Recht mcp:read) liefern Daten des Athleten, gerechnet wie in
// der App (lib/mcp/lesen.ts). Schreibwerkzeuge (Recht mcp:write) sind die
// bewaehrten Werkzeuge des Coachs, mit ihrem Schema und ihrer ganzen Pruefung
// (Wochenvertrag, Abstand harter Tage, Kraft, Abmachungen): was Claude am Plan
// aendert, laeuft durch denselben Code wie eine Aenderung im Sniixx-Chat.
//
// ── WAS FEHLT, MIT ABSICHT ──────────────────────────────────────────────────
//
//   - consult_framework: die Trainingsgrundlagen sind intern.
//   - Strava (Live-Werkzeuge, Beschreibung): Stravas Regeln.
//   - update_training_plan, schedule_message, manage_meal_plan: die rufen
//     UNSERE Modelle oder schreiben als Coach — das ist der Sniixx-Coach, nicht
//     der MCP.
//   - update_athlete_settings, manage_memory: sie formen, was der Coach
//     glaubt und plant. Das bleibt im Gespraech mit ihm.
//
// ── ANNOTATIONEN ────────────────────────────────────────────────────────────
//
// Jedes Werkzeug traegt title, readOnlyHint, destructiveHint, idempotentHint
// und openWorldHint ausdruecklich (Anthropic verlangt title und read/
// destructive, OpenAI alle drei als Boolean). Ein Wächter-Test haelt das fest.

import type Anthropic from "@anthropic-ai/sdk";
import { COACH_TOOLS, dispatchCoachTool } from "../coachTools";
import { GARMIN } from "../garminNennung";
import { ohneDokumentVerweise } from "../internesWissen";
import { LIVE_PROVIDER } from "../live";
import { CALENDAR_PROVIDERS } from "../repo";
import { LESEN, SCHREIBEN, type McpScope } from "./oauth";
import {
  belastungText,
  einheitDetailText,
  einheitenText,
  ernaehrungText,
  gedaechtnisText,
  gesundheitText,
  planText,
  profilText,
  wettkaempfeText,
} from "./lesen";

export type McpAnnotationen = {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
};

export type McpWerkzeug = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  scope: McpScope;
  annotations: McpAnnotationen;
  /** Nur sichtbar, wenn eine dieser Verbindungen besteht (wie coachTools). */
  brauchtApp?: readonly string[];
  ausfuehren: (userId: string, args: Record<string, unknown>) => Promise<string>;
};

/**
 * Text fuer eine fremde KI: ohne interne Verweise (lib/internesWissen.ts) und
 * ohne Bezug auf den Kontext des Coachs, den Claude nicht hat. `code`: Text aus
 * unserem Code (Schemas) — dort duerfen auch nackte Abschnittsnummern weg.
 */
export function fuerFremdeKi(text: string, code = false): string {
  return ohneDokumentVerweise(text, code ? { nackteAbschnitte: true } : {})
    .replace(/Trainingslehre\s+\d+(?:\.\d+)*:?\s*/g, "")
    .replace(/\b(?:in deinem|im) Kontext\b/g, "in Sniixx")
    .replace(/[^.]*consult_framework[^.]*\.\s*/g, "");
}

/** Jede description in einem Schema durch fuerFremdeKi — rekursiv, ohne das Original anzufassen. */
export function saeubereSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map((x) => saeubereSchema(x)) as T;
  if (!schema || typeof schema !== "object") return schema;
  const neu: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    neu[k] = k === "description" && typeof v === "string" ? fuerFremdeKi(v, true) : saeubereSchema(v);
  }
  return neu as T;
}

const LESEN_ANNOT = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const ZEITRAUM = {
  von: { type: "string", description: "Erster Tag, YYYY-MM-DD." },
  bis: { type: "string", description: "Letzter Tag, YYYY-MM-DD." },
};

function lesend(
  name: string,
  title: string,
  description: string,
  properties: Record<string, unknown>,
  ausfuehren: McpWerkzeug["ausfuehren"],
  extra: Partial<McpWerkzeug> = {},
): McpWerkzeug {
  return {
    name,
    title,
    description,
    inputSchema: { type: "object", properties, additionalProperties: false },
    scope: LESEN,
    annotations: { title, ...LESEN_ANNOT },
    ausfuehren,
    ...extra,
  };
}

function ausDemCoach(
  name: string,
  opts: {
    title: string;
    description: string;
    scope: McpScope;
    destructive: boolean;
    idempotent: boolean;
    openWorld: boolean;
    brauchtApp?: readonly string[];
    /**
     * Steht als erste Zeile ueber der Antwort. Der Coach sagt bei Garmin "deine
     * Uhr"; eine fremde KI braucht die Quelle beim Namen, denn die Werte
     * verlassen hier die App (lib/garminNennung.ts).
     */
    quelle?: string;
  },
): McpWerkzeug {
  const def = COACH_TOOLS.find((t) => t.name === name);
  if (!def) throw new Error(`MCP: Coach-Werkzeug ${name} fehlt`);
  const lesen = opts.scope === LESEN;
  return {
    name,
    title: opts.title,
    description: opts.description,
    inputSchema: saeubereSchema(def.input_schema as unknown as Record<string, unknown>),
    scope: opts.scope,
    annotations: {
      title: opts.title,
      readOnlyHint: lesen,
      destructiveHint: lesen ? false : opts.destructive,
      idempotentHint: opts.idempotent,
      openWorldHint: opts.openWorld,
    },
    brauchtApp: opts.brauchtApp,
    ausfuehren: async (userId, args) => {
      // Ohne Nachricht des Athleten (athletenText): die Sicherungen, die eine
      // ausdrueckliche Bitte verlangen (Mahlzeit loeschen), bleiben damit zu.
      const text = await dispatchCoachTool(userId, { type: "tool_use", id: "mcp", name, input: args } as unknown as Anthropic.ToolUseBlock);
      return opts.quelle ? `Quelle: ${opts.quelle}\n${text}` : text;
    },
  };
}

/** Die Live-Werkzeuge der Anbieter, ohne Strava — mit Beschreibungen fuer eine fremde KI. */
const LIVE_BESCHREIBUNG: Record<string, { title: string; description: string }> = {
  get_whoop_recovery: {
    title: "WHOOP Recovery",
    description: "WHOOP-Erholung der letzten Tage mit Bestandteilen: Recovery-Score, HRV, Ruhepuls, Sauerstoffsättigung, Hauttemperatur. Live von WHOOP abgerufen.",
  },
  get_whoop_strain: {
    title: "WHOOP Strain",
    description: "WHOOPs Tages-Strain mit Durchschnitts- und Maximalpuls und Energieumsatz — über den ganzen Tag, nicht nur über die Einheiten. Live von WHOOP.",
  },
  get_oura_readiness: {
    title: "Oura Readiness",
    description: "Ouras Readiness der letzten Tage mit Bestandteilen (Körpertemperatur, HRV-Balance, Erholungsindex, Vortagsbelastung). Live von Oura.",
  },
  get_oura_activity: {
    title: "Oura Aktivität",
    description: "Ouras Tagesaktivität: Schritte, aktive Kalorien, Zeit in hoher Aktivität, Sitzzeit. Live von Oura.",
  },
  get_oura_sessions: {
    title: "Oura Sessions",
    description: "Nickerchen, Meditations- und Atemsitzungen sowie eigene Notizen (Tags) aus Oura. Live von Oura.",
  },
  get_polar_recharge: {
    title: "Polar Nightly Recharge",
    description: "Polars Nightly Recharge: Status, ANS-Ladung, nächtlicher Puls, HRV und Atemfrequenz. Live von Polar.",
  },
  get_polar_thresholds: {
    title: "Polar Schwellen",
    description: "Die Werte, die Polar für den Athleten führt: aerobe und anaerobe Schwelle, VO2max, Maximalpuls. Nur Auskunft; übernommen wird nichts.",
  },
  get_polar_cardio_load: {
    title: "Polar Cardio Load",
    description: "Polars eigenes Lasturteil (Cardio Load, Strain, Tolerance, Status). Eine zweite Meinung neben der Sniixx-Belastung (get_training_load) — immer als Polars Urteil nennen.",
  },
  get_suunto_workouts: {
    title: "Suunto Workouts",
    description: "Die zuletzt in Suunto aufgezeichneten Trainings mit Dauer, Distanz, Höhenmetern und Puls. Live von Suunto.",
  },
  get_google_health_devices: {
    title: "Google-Health-Geräte",
    description: "Welche Geräte am Google-Health-Konto hängen (Fitbit, Pixel Watch) mit letztem Sync und Akkustand, und welche Apps zuletzt Werte geliefert haben.",
  },
  get_calendar_events: {
    title: "Kalendertermine",
    description: "Termine aus den Kalendern, die der Athlet in Sniixx freigegeben hat, auch Wochen voraus. Live abgerufen, nicht gespeichert.",
  },
};

function liveWerkzeuge(): McpWerkzeug[] {
  return Object.entries(LIVE_PROVIDER)
    .filter(([name, provider]) => provider !== "strava" && !name.startsWith("get_strava") && LIVE_BESCHREIBUNG[name])
    .map(([name, provider]) =>
      ausDemCoach(name, {
        ...LIVE_BESCHREIBUNG[name],
        scope: LESEN,
        destructive: false,
        idempotent: true,
        openWorld: true,
        brauchtApp: provider ? [provider] : CALENDAR_PROVIDERS,
      }),
    );
}

/**
 * Der ganze Katalog. Als Funktion, nicht als Konstante beim Laden: er liest
 * COACH_TOOLS, und ein Importkreis machte die Ladereihenfolge sonst zum Fehler
 * (CLAUDE.md, „Was ein Werkzeug lädt, darf coachTools nicht statisch erreichen“).
 */
export function mcpWerkzeuge(): McpWerkzeug[] {
  return [
    lesend(
      "get_athlete_profile",
      "Profil und Leistungswerte",
      "Sportart, Level, Ziel, Wochenziel, Körperdaten, Leistungswerte (FTP, Schwellenpuls, Schwellenpace, Lauf-CP) und verbundene Quellen des Athleten. Nimm das zuerst, wenn du den Athleten noch nicht kennst.",
      {},
      (u) => profilText(u),
    ),
    lesend(
      "get_training_plan",
      "Trainingsplan",
      "Der Trainingsplan aus Sniixx, genau wie der Athlet ihn in der App sieht: je Tag Titel, Dauer, Typ, Tagesabschnitt, Beschreibung, Uhr-Status, Wettkämpfe und gemeinsame Termine. Ohne Angabe ab heute bis zum Ende der Vorschau. Liegt von in der Vergangenheit (höchstens 35 Tage), kommen die vergangenen Planzeilen mit Rückmeldung (erledigt, ausgefallen) dazu. Fragen nach dem Plan nur hieraus beantworten.",
      ZEITRAUM,
      (u, a) => planText(u, a),
    ),
    lesend(
      "get_activities",
      "Trainingseinheiten",
      "Aufgezeichnete Einheiten (Garmin, Apple Health, Polar, Wahoo, COROS, manuell …), zusammengeführt wie in der App: eine reale Einheit ist eine Zeile, auch wenn zwei Geräte sie liefern. Mit Distanz, Dauer, Puls, Tempo, Watt, Höhenmetern, RPE und id für get_activity_details. Ohne Angabe die letzten 28 Tage, höchstens ein Jahr. Aufzeichnungen, die nur von Strava kommen, sind nicht enthalten.",
      {
        ...ZEITRAUM,
        sportart: { type: "string", enum: ["laufen", "rad", "schwimmen", "andere"], description: "Nur diese Sportart." },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Höchstens so viele Zeilen (Standard 60)." },
      },
      (u, a) => einheitenText(u, a),
    ),
    lesend(
      "get_activity_details",
      "Details einer Einheit",
      "Runden, Zeit in den Pulszonen, Kraftsätze, Wetter, Maximalwerte und die Einordnung des Sniixx-Coachs zu einer Einheit. Die id kommt aus get_activities.",
      { activity_id: { type: "string", description: "Die id aus get_activities." } },
      (u, a) => einheitDetailText(u, a),
      { inputSchema: { type: "object", properties: { activity_id: { type: "string", description: "Die id aus get_activities." } }, required: ["activity_id"], additionalProperties: false } },
    ),
    lesend(
      "get_health_metrics",
      "Gesundheitswerte",
      "Schlaf, Ruhepuls, HRV, Body Battery, Stress, Gewicht, Körperfett, VO2max, Schritte und Morgen-Check je Tag, feldweise aus der Quelle, die der Athlet in Sniixx vorn hat, dazu die Messreihen, die er selbst nennt (Magermasse, Umfänge, Laktat). Ohne Angabe die letzten 14 Tage, höchstens ein Jahr.",
      ZEITRAUM,
      (u, a) => gesundheitText(u, a),
    ),
    lesend(
      "get_training_load",
      "Trainingsbelastung",
      "Fitness, Ermüdung und Form (42- und 7-Tage-Schnitt der Tageslast), Load Ratio mit dem Hinweis, ob sie schon trägt, Wochenumfänge Montag bis Sonntag und der Tagesverlauf — dieselbe Rechnung wie die Analyse in der Sniixx-App.",
      { tage: { type: "integer", minimum: 7, maximum: 120, description: "Wie viele Tage Verlauf (Standard 42)." } },
      (u, a) => belastungText(u, a),
    ),
    lesend(
      "get_races",
      "Wettkämpfe",
      "Eingetragene Wettkämpfe, Trainingslager und Rennserien mit Priorität (A, B, C), Strecke, Notiz und id. Ohne Angabe nur kommende.",
      { vergangene: { type: "boolean", description: "Auch vergangene zeigen." } },
      (u, a) => wettkaempfeText(u, a),
    ),
    lesend(
      "get_nutrition",
      "Ernährung",
      "Erfasste Mahlzeiten mit kcal und Makros je Tag, die Tagessumme und das Tagesziel. Ohne Angabe heute, höchstens 31 Tage.",
      ZEITRAUM,
      (u, a) => ernaehrungText(u, a),
    ),
    lesend(
      "get_coach_memory",
      "Gedächtnis des Coachs",
      "Was der Sniixx-Coach über den Athleten festgehalten hat: Abmachungen, Verletzungen, Ziele, Vorlieben. Hilft, nichts vorzuschlagen, das dem widerspricht.",
      {},
      (u) => gedaechtnisText(u),
    ),
    ausDemCoach("get_live_garmin_data", {
      title: "Garmin im Detail",
      description:
        "Was Garmin über die Tageswerte hinaus geschickt hat: VO2max, Schwellen, Schlafdetails, Stress und Body Battery Stunde für Stunde, Blutdruck, Essen aus Garmin Connect, Zonen, Runden und Verlauf einer Einheit, und was an einem Tag auf der Uhr liegt. Trainingsstatus, Readiness, Prognosen und Rekorde gibt Garmin nicht weiter. Erst die anderen Werkzeuge, dann dieses.",
      scope: LESEN,
      destructive: false,
      idempotent: true,
      openWorld: true,
      brauchtApp: ["garmin"],
      quelle: GARMIN,
    }),
    ausDemCoach("get_weather", {
      title: "Wetter",
      description: "Wettervorhersage für einen beliebigen Ort aus echten Modelldaten, bis 16 Tage — für Wohnort, Wettkampf- oder Ferienort. Über 7 Tage ist eine Vorhersage unsicher.",
      scope: LESEN,
      destructive: false,
      idempotent: true,
      openWorld: true,
    }),
    ausDemCoach("get_health_samples", {
      title: "Apple-Health-Rohwerte",
      description:
        "Rohwerte aus Apple Health ohne eigene Spalte: Handgelenktemperatur, Atemfrequenz, SpO2, Laufdynamik, Trittfrequenz, Schlafphasen, Blutdruck und rund 170 weitere Typen. list = welche Typen vorliegen, query = ein Typ über einen Zeitraum.",
      scope: LESEN,
      destructive: false,
      idempotent: true,
      openWorld: false,
      brauchtApp: ["apple_health"],
    }),
    ...liveWerkzeuge(),
    // ── Schreiben ──────────────────────────────────────────────────────────
    ausDemCoach("edit_planned_workouts", {
      title: "Trainingsplan ändern",
      description:
        "Einzelne Tage im Sniixx-Trainingsplan ändern, sofort wirksam, beliebig viele in einem Aufruf. move für Uhrzeit, Tagesabschnitt oder anderen Tag (die Einheit bleibt erhalten); swap tauscht zwei Tage oder zwei Einheiten, Inhalt unverändert; edit ändert nur die mitgegebenen Felder einer Einheit; set nur, wenn eine andere Einheit dastehen soll (braucht title und detail, dazu watchEligible und watchSport für die Uhr); clear leert einen Tag; mark bewertet einen vergangenen Tag (erledigt, ausgefallen, teilweise); pin hält eine Einheit fest, wie sie dasteht; unpin löst eine Abmachung. Ändere nur, was der Athlet verlangt hat; was am Ziel schon steht, wird nicht still gelöscht. set, edit, move, swap und clear nur ab heute, mark nur für Vergangenes. Eine harte Einheit (Schwelle, HIT) braucht arbeitMin. Die Antwort enthält den neuen Stand und die Hinweise der Plan-Prüfung (Abstand harter Tage, Kraft je Woche, Abmachungen) — gib sie dem Athleten weiter.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: false,
    }),
    ausDemCoach("log_training", {
      title: "Training erfassen",
      description:
        "Ein Training von Hand erfassen, das kein Gerät aufgezeichnet hat (Fussballmatch, Kraft, Yoga): add mit rpe und feeling in einem Aufruf. rate bewertet eine aufgezeichnete Einheit mit RPE und Empfinden, update korrigiert falsch aufgezeichnete Messwerte (bleibt beim nächsten Sync), delete entfernt einen eigenen Eintrag.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: false,
    }),
    ausDemCoach("log_health_metric", {
      title: "Messwert erfassen",
      description:
        "Schlaf, Ruhepuls, HRV, Gewicht, Stress, die vier Morgen-Items (Müdigkeit, Muskelkater, Stress, Motivation) oder Krankheitszeichen (symptome) von Hand eintragen — einzeln oder als Messreihe über viele Tage (reihe). Messwerte ohne eigenes Feld (Körperanalyse, Körperfett, Umfänge, Laktat) mit werte. Krankheitszeichen wirken in Sniixx auf die Planung und bleiben offen, bis symptomfrei gesetzt wird.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: false,
    }),
    ausDemCoach("log_meal", {
      title: "Mahlzeit erfassen",
      description:
        "Eine Mahlzeit erfassen oder korrigieren: in Zutaten zerlegen (Menge in Gramm und englischer Suchbegriff), die Nährwerte rechnet die USDA-Datenbank. Nur ein Aufruf zählt — eine Aufzählung im Text speichert nichts. Die Tagessumme steht im Ergebnis; nenne sie von dort. Eine weitere Mahlzeit ist immer add. Löschen geht über die App, nicht hier.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: false,
    }),
    ausDemCoach("manage_races", {
      title: "Wettkämpfe verwalten",
      description:
        "Wettkampf, Trainingslager oder MX-Rennserie eintragen, ändern, absagen (cancel: bleibt sichtbar, zählt nicht mehr), wieder aufnehmen (reinstate) oder löschen (nur, wenn er nie hätte dastehen sollen). Priorität A ist der Saisonhöhepunkt, B wichtig, C ein Trainingswettkampf; Sniixx richtet Aufbau und Tapering danach. Dazu Strecke (strecke_suchen, strecke_auf_uhr für Garmin, Eckdaten), Resultat mit Splits, Zeitbudget und Renntaktik.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: true,
    }),
    ausDemCoach("update_performance_settings", {
      title: "Leistungswerte setzen",
      description:
        "FTP, Schwellenpuls (Rad, Laufen), Schwellenpace, Lauf-CP (Stryd), eigene Zonengrenzen und die Watt-Vorliebe für die Uhr setzen, dazu womit der Puls gemessen wird (Brustgurt oder Handgelenk). Mit einem Testergebnis und seinem Protokoll rechnet Sniixx die Schwelle selbst um. Die Zonen in der App und auf der Uhr folgen daraus.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: true,
      openWorld: false,
    }),
    ausDemCoach("push_workout_to_watch", {
      title: "Einheit auf die Garmin-Uhr",
      description:
        "Eine geplante Einheit auf die Garmin-Uhr und in den Garmin-Kalender legen (push), wieder herunternehmen (remove), überzählige Einträge eines Tages aufräumen (cleanup_date, zuerst ohne confirm ansehen) oder ein Garmin-Workout per id löschen (remove_by_id). Die Struktur auf der Uhr baut Sniixx aus der Planzeile.",
      scope: SCHREIBEN,
      destructive: true,
      idempotent: false,
      openWorld: true,
      brauchtApp: ["garmin"],
    }),
  ];
}

/** Die Werkzeuge fuer diese Verbindung: nach Recht und nach verbundenen Apps (wie coachTools). */
export function sichtbareWerkzeuge(alle: readonly McpWerkzeug[], scopes: readonly McpScope[], verbunden: ReadonlySet<string> | null): McpWerkzeug[] {
  return alle.filter((w) => scopes.includes(w.scope) && (!w.brauchtApp || !verbunden || w.brauchtApp.some((p) => verbunden.has(p))));
}

/** Die Form, die tools/list liefert (MCP 2025-11-25). */
export function alsMcpDefinition(w: McpWerkzeug) {
  return {
    name: w.name,
    title: w.title,
    description: fuerFremdeKi(w.description),
    inputSchema: w.inputSchema,
    annotations: w.annotations,
  };
}
