// Welche EINE Frage die Nachricht nach dem Training stellt (R-140, 23.12.2026).
//
// Bis dahin stand im Auftrag «zum Schluss die Frage, wie es sich angefuehlt hat», samt einer Ausnahme,
// wenn die Uhr schon ein Empfinden lieferte. Das Modell haengte die Frage nach der Beschwerde an
// denselben Satz: 38 von 246 Nachrichten. Jetzt waehlt der Code vorher, und die Skala 1–10 kommt als
// eigene Nachricht, wenn der Text nach etwas anderem fragt (mitSkala, lib/engines/fragen.ts).
//
// Und seit dem 24.12.2026 nur, was heute noch niemand gefragt und er nicht schon beantwortet hat
// (R-141, R-151): das sagt lib/engines/frageTor.ts, hier faellt die Wahl auf die naechste Frage.
//
// Rein, ohne Datenbank: die Regeln stehen in tests/eineFrage.test.mjs.

import { betroffeneSportarten } from "./beschwerdeRueckkehr";
import type { Beschwerde } from "@/db/schema";
import { normalisiereBeschwerden, offeneBeschwerden } from "./beschwerden";
import { istGolf } from "./lastfrei";
import { sportFamilie, type SportFamilie } from "./sportFamilie";

export type SchlussFrage = {
  art: "beschwerde" | "empfinden" | "rennen" | "keine";
  /** Punkt (4) des Auftrags an das Modell. */
  auftrag: string;
};

const STEHT_DA = "Oben steht schon seine Selbsteinschätzung: greif sie höchstens in einem Halbsatz auf ('7 von 10, das passt zum Bild') und frag nicht danach. Steht dort UNBESTAETIGT, erwähnst du sie gar nicht. ";
const SCHON_GEFRAGT = "Wie anstrengend es war, ist schon gefragt oder beantwortet (siehe <letzte_wortwechsel>): frag nicht noch einmal danach. ";
/** Eine Zahl zu einer Runde Golf naehme keine Rechnung (R-161): dann fragt sie auch niemand, die Skala darunter fehlt ebenso (lib/sync.ts). */
const NICHT_BEI_GOLF = "Wie anstrengend die Runde war, fragst du nicht: Golf zählt nicht zur Belastung. ";

/** Kann diese Einheit die Stelle belastet haben? Kraft, Gemischtes und Unbekanntes zaehlen mit, ein Eintrag ohne Sportart auch. */
export function belastetStelle(familie: SportFamilie | null, sportarten: readonly SportFamilie[]): boolean {
  return familie === null || familie === "kraft" || familie === "sonst" || sportarten.length === 0 || sportarten.includes(familie);
}

/** Eine offene Beschwerde geht vor, wenn die Einheit die Stelle belastet haben kann. Ein Warnzeichen (Atemnot, Schwindel) immer. */
export function schlussFrage(p: {
  einheit: { type: string; title?: string | null };
  beschwerden: unknown;
  empfindenDa: boolean;
  /** Was jetzt keiner fragen soll (beschwerdeGesperrt und empfindenGesperrt, lib/engines/frageTor.ts). */
  gesperrt?: { beschwerde: (b: Beschwerde) => boolean; empfinden: boolean };
  /** Am Renntag ist nur das Aufwaermen da, auch Stunden spaeter (R-155). */
  rennenFehlt?: boolean;
}): SchlussFrage {
  if (p.rennenFehlt) {
    return {
      art: "rennen",
      auftrag:
        "(4) HIER GILT STATT (1) BIS (3): höchstens zwei Sätze und kein Wort zum Einlaufen. Sag, dass du vom Rennen noch keine Aufzeichnung siehst, " +
        "und stell genau EINE Frage, sonst keine: wie es gelaufen ist. ",
    };
  }
  const liste = normalisiereBeschwerden(p.beschwerden);
  const familie = sportFamilie(p.einheit.type, p.einheit.title);
  const offen = offeneBeschwerden(liste).filter((x) => !p.gesperrt?.beschwerde(x));
  const b = offen.find((x) => x.art === "warnzeichen") ?? offen.find((x) => belastetStelle(familie, betroffeneSportarten(x, liste)));
  const ohneSkala = istGolf(p.einheit) ? NICHT_BEI_GOLF : p.gesperrt?.empfinden ? SCHON_GEFRAGT : null;
  if (b) {
    return {
      art: "beschwerde",
      auftrag:
        `(4) zum Schluss genau EINE Frage, und zwar nach der offenen Beschwerde («${b.ort}»): ob er bei oder nach dieser Einheit etwas davon gemerkt hat. Sonst fragst du nichts. ` +
        "Hat er unter <letzte_wortwechsel> gerade gesagt, wie es damit steht, frag gar nicht. " +
        (p.empfindenDa ? STEHT_DA : (ohneSkala ?? "Wie anstrengend es war, fragt gleich danach eine eigene Nachricht mit der Skala 1–10: erwähne das nicht. ")),
    };
  }
  if (p.empfindenDa) return { art: "keine", auftrag: `(4) keine Frage nach dem Empfinden. ${STEHT_DA}` };
  if (ohneSkala) return { art: "keine", auftrag: `(4) keine Frage zum Schluss. ${ohneSkala}` };
  return {
    art: "empfinden",
    auftrag:
      "(4) zum Schluss genau EINE Frage, sonst keine: wie es sich angefühlt hat. Sie ist erwünscht: seine Antwort ist das einzige Überlastungssignal, das auch ohne Uhr trägt (RPE), und du hältst sie danach mit log_training 'rate' fest. " +
      "AUSNAHME: hat er unter <letzte_wortwechsel> gerade erzählt, wie es war, frag NICHT erneut, sondern greif es in einem Halbsatz auf. ",
  };
}
