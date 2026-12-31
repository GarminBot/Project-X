// Was der Coach sagt, waehrend der Plan neu gemacht wird (31.12.2026).
//
// Ein Werkzeug stoesst den Neuaufbau an und kehrt sofort zurueck, der neue Plan steht erst Minuten spaeter.
// Dazwischen sah der Coach nur den alten: er bot in derselben Antwort einen eigenen Ersatz an, der Neuaufbau
// legte etwas anderes hin, und beides stand sich gegenueber. Jetzt sagt er, dass der Plan neu gemacht wird
// und dass eine Nachricht kommt, falls sich in den naechsten Tagen etwas aendert (lib/planMeldungPflege.ts
// meldeNachGespraech). Einen Vorschlag rechnet er erst wieder, wenn der neue Plan steht.
//
// Was ER selbst will, traegt der Coach weiterhin sofort ein: Vereinbartes laesst jeder Neuaufbau stehen.
//
// Rein, ohne Datenbank. Ob ein Neuaufbau laeuft, sagt lib/plan.ts neuaufbauLaeuft.

import { STARTWERTE } from "./startwerte";

const TAGE = STARTWERTE.planProtokoll.meldenTage;
const SELBST = "Will er selbst etwas Bestimmtes, trag es ein: das bleibt im neuen Plan stehen.";

/** Daran erkennt die Nachpruefung, dass «ich schreibe dir, was sich aendert» gedeckt ist (lib/engines/nachfassen.ts). */
export const NACHRICHT_KOMMT = "bekommt er gleich danach von selbst eine Nachricht";

/**
 * Steht in der Antwort jedes Werkzeugs, das einen Neuaufbau anstoesst (lib/coachTools.ts).
 * `kennenlernen`: vor dem Abschluss plant niemand. `erster`: davor stand nur der Standardplan, dazu kommt keine Nachricht.
 */
export function neuaufbauHinweis(lage: "kennenlernen" | "erster" | "laufend"): string {
  if (lage === "kennenlernen") return "Geplant wird aber erst, wenn das Kennenlernen abgeschlossen ist: versprich ihm jetzt keinen neuen Plan.";
  if (lage === "erster") return "Das wird sein erster Plan. In ein paar Minuten steht er unter «Plan»: sag ihm das, und nenn noch keine Einheiten daraus.";
  return (
    `Der neue Plan steht in ein paar Minuten. Aendert sich dadurch in den naechsten ${TAGE} Tagen etwas, ${NACHRICHT_KOMMT}: sag ihm das in einem Satz. ` +
    "Bis dahin ist offen, was darin steht. Schlag ihm darum keinen eigenen Ersatz vor, und nenn keine Einheit, die noch nicht im Plan steht. Was hier schon als geaendert steht, darfst du nennen. " +
    SELBST
  );
}

/** Die Rechenprobe (edit_planned_workouts mit nurPruefen), solange der Plan neu gemacht wird. */
export const PROBE_WARTET =
  "Nicht gerechnet: sein Plan wird gerade neu gemacht, und ein Vorschlag aus dem alten Plan gaelte in ein paar Minuten nicht mehr. " +
  `Biete ihm jetzt keinen eigenen Ersatz an. Sag ihm, dass der neue Plan in ein paar Minuten steht. ${SELBST}`;

/** Statt der Aufforderung, Kraft, langen Lauf, Reiz oder Sportart nachzutragen (lib/planEditTool.ts). */
export const LUECKE_WARTET =
  "Einer Woche fehlt jetzt etwas (Kraft, der lange Lauf, ein harter Reiz oder eine vereinbarte Sportart). Darum kuemmert sich der neue Plan, der gerade entsteht: " +
  "nenn ihm dafuer keinen Tag und biete ihm nichts an.";

/** Steht im Kontext jeder Nachricht, solange der Plan neu gemacht wird. */
export const NEUAUFBAU_KONTEXT =
  "<neuaufbau>\nSein Plan wird in diesen Minuten neu gemacht. Was oben fuer die naechsten Tage steht, kann gleich anders aussehen, und was sich aendert, weisst du noch nicht: " +
  "sag weder, dass etwas so bleibt, noch dass sich wenig aendert, und schlag keinen Ersatz vor. " +
  `Geht es um die naechsten Tage, sag ihm, dass der neue Plan in ein paar Minuten steht. ${SELBST}\n</neuaufbau>`;
