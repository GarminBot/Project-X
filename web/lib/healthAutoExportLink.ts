// Deep-Link, der in "Health Auto Export" eine fertige REST-API-Automatisierung
// ANLEGT — der Ein-Tipp-Weg, den es bei Telegram schon gibt.
//
// BELEGT, nicht geraten: das Schema stammt aus der offiziellen Dokumentation
// (help.healthyapps.dev/en/health-auto-export/automations/deep-link). Dort
// steht ausdruecklich, dass der Link eine NEUE Automatisierung erzeugt und
// vorkonfiguriert — er loest nicht bloss eine bestehende aus. Pflichtfelder
// sind `url` und `name`, alles Weitere ist optional.
//
// WARUM ZWEI LINKS: eine Automatisierung hat GENAU EINEN `datatype`. Schlaf,
// Ruhepuls und HRV liegen unter `healthMetrics`, aufgezeichnete Einheiten
// unter `workouts` — beides in einem Link ginge nur, wenn man eines davon
// weglaesst.
//
// WARUM KEIN `metrics`-Parameter: welche Kennungen die App dort erwartet, ist
// nirgends dokumentiert (die Hilfeseite listet nur Anzeigenamen wie "Sleep
// Analysis"). Ein geratener Name wuerde die Auswahl still auf nichts setzen.
// Ohne den Parameter nimmt die App ihre eigene Auswahl, und unser Ingest
// meldet in der Antwort `erkannt`/`ignoriert` — der Athlet sieht also
// unmittelbar, was tatsaechlich ankommt (lib/appleHealthPayload.ts).

const SCHEMA = "com.HealthExport://automation";

export type HaeAutomation = {
  /** Was der Athlet in der App als Namen sieht. */
  name: string;
  /** healthMetrics = Schlaf, Ruhepuls, HRV, Gewicht, Naehrwerte. workouts = Einheiten. */
  datatype: "healthMetrics" | "workouts";
  /** Wie oft. Stuendlich ist ein guter Kompromiss: frisch genug fuers Morgen-Briefing, ohne Akku zu fressen. */
  syncquantity: number;
  syncinterval: "minutes" | "hours" | "days" | "weeks";
};

export const HAE_AUTOMATIONEN: HaeAutomation[] = [
  { name: "AI-Coach — Gesundheit", datatype: "healthMetrics", syncquantity: 1, syncinterval: "hours" },
  { name: "AI-Coach — Trainings", datatype: "workouts", syncquantity: 1, syncinterval: "hours" },
];

/**
 * Baut den Deep-Link fuer eine Automatisierung.
 *
 * `ingestUrl` enthaelt das Token bereits als Query-Parameter — deshalb braucht
 * es keinen `headers`-Eintrag. Die gesamte Adresse wird kodiert, sonst
 * zerlegt das `&` vor dem Token den aeusseren Link.
 */
export function haeDeepLink(ingestUrl: string, a: HaeAutomation): string {
  const p = new URLSearchParams({
    url: ingestUrl,
    name: a.name,
    format: "json",
    datatype: a.datatype,
    enabled: "true",
    // "none" ist der Default der App und laut ihrer Doku "the full previous
    // day plus data up to the current date and time" — also VORTAG UND HEUTE.
    //
    // Vorher stand hier "today". Der Gedanke war richtig (ein verpasster Lauf
    // soll nachholen), die Wahl aber falsch: ab Mitternacht ist der Vortag
    // damit unerreichbar — und die NACHT liegt genau auf dieser Grenze. Wer um
    // 23:40 einschlaeft, dessen Schlafbeginn faellt aus dem Fenster.
    //
    // Bewusst NICHT "previous7days", obwohl das noch mehr abdecken wuerde: die
    // Doku beschreibt es als "the full previous seven days" — ohne den Zusatz
    // "up to the current date and time", den "none" ausdruecklich traegt. Der
    // LAUFENDE Tag waere dann vermutlich nicht enthalten, und
    // hasSleepDataForDate(heute) bliebe dauerhaft false. Das haette die
    // Morgennachricht abgeschaltet, um ein Nachliefer-Problem zu loesen.
    //
    // Doppelte Uebertragungen sind folgenlos: der Ingest schreibt pro Tag und
    // Quelle EINE Zeile (upsert).
    period: "none",
    syncinterval: a.syncinterval,
    syncquantity: String(a.syncquantity),
  });
  return `${SCHEMA}?${p.toString()}`;
}
