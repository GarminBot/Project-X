// Warum ein Neuaufbau geschah, in einem Satz fuer den Athleten — und ob er es ueberhaupt gesagt
// bekommt (lib/planMeldung.ts).
//
// Bis zum 23.12.2026 stand in jeder Nachricht nach einem automatischen Neuaufbau «Ich habe deinen
// Plan neu berechnet»: das Was, nie das Warum. Und ob ueberhaupt eine Nachricht kam, hing am Namen
// des Laufs: aenderte der Trainingspartner die gemeinsame Einheit oder brachte der Vereinskalender
// ein neues Rennen, baute der Coach den Plan um und sagte nichts.
//
// Wer mit einem Knopf selbst etwas aendert, sieht auf /plan nach: dort meldet niemand. Im Gespraech ist es
// anders (31.12.2026): der Coach schlug in seiner Antwort etwas fuer die naechsten Tage vor, Minuten spaeter
// stand im Plan etwas Drittes, und niemand sagte es. Was der Neuaufbau bringt, weiss er beim Antworten noch
// nicht, darum kommt danach die Nachricht (lib/planMeldungPflege.ts meldeNachGespraech).

import { AsyncLocalStorage } from "node:async_hooks";
import type { SkelettRegel } from "@/db/schema";
import { regelText } from "./festeRegeln";
import { regelVerstoesse, type RegelZeile } from "./festeRegelnPruefung";
import { geplantAbTag } from "./planFenster";
import type { Vorgang } from "./planProtokoll";
import { shiftIsoDate } from "./time";

const satz = new AsyncLocalStorage<string>();

/** Alles darin geschieht aus diesem Grund (planRefreshNeed().athlet, lib/plan.ts). */
export function mitAusloeser<T>(grund: string | undefined, fn: () => Promise<T>): Promise<T> {
  return grund ? satz.run(grund, fn) : fn();
}

/** Neue feste Regeln als Grund. Laenger fasst das Protokoll nicht (lib/planProtokoll.ts), und ein halber Satz ist schlechter als der allgemeine. */
export function regelGrund(texte: readonly string[]): string | null {
  if (texte.length === 0) return null;
  const text = `${texte.length === 1 ? "Neu gilt diese feste Regel" : "Neu gelten feste Regeln, etwa"}: ${texte[0]}. Darum habe ich neu geplant.`;
  return text.length <= 300 ? text : null;
}

/** planRefreshNeed (lib/plan.ts) kennt nur den Zeitpunkt einer Aenderung der Einstellungen, nicht, was sich aenderte. */
export const GRUNDLAGE_GEAENDERT = "Die Grundlage deines Plans hat sich geändert (etwa Ziel, Wochenstunden oder Trainingsphase), darum habe ich neu geplant.";

/**
 * Kam seit der letzten Planung eine feste Regel dazu, gegen die der alte Plan verstoesst, ist sie der
 * Grund, und die Nachricht nennt sie. Bis zum 28.12.2026 las jemand, der gerade kein Rad hatte, nur den
 * allgemeinen Satz oben. Verstoesst der alte Plan nicht dagegen, war es etwas anderes.
 */
export function grundMitRegel(
  grund: string | undefined,
  o: { regeln: readonly SkelettRegel[] | null | undefined; plan: readonly RegelZeile[]; geplantAm: Date | null | undefined; heute: string },
): string | undefined {
  if (grund !== GRUNDLAGE_GEAENDERT) return grund;
  const neue = (o.regeln ?? []).filter((r) => r.am != null && !geplantAbTag(o.geplantAm, shiftIsoDate(r.am, 1)));
  return regelGrund([...new Set(regelVerstoesse(o.plan, neue, { heute: o.heute }).filter((v) => !v.fest).map((v) => regelText(v.regel)))]) ?? grund;
}

/** Was im Gespraech zum Neuaufbau fuehrte, erkannt am Namen, mit dem das Werkzeug ihn ruft. */
const AUS_DEM_GESPRAECH: readonly { muster: RegExp; satz: string }[] = [
  { muster: /^Beschwerde .*: abgeschlossen$/, satz: "Deine Beschwerde ist abgeschlossen, darum habe ich neu geplant." },
  { muster: /^Beschwerde /, satz: "Du hast mir von einer Beschwerde erzählt, darum habe ich den Plan angepasst." },
  { muster: /^Krankheit/, satz: "Du bist wieder gesund, darum steht jetzt der gestufte Wiedereinstieg im Plan." },
  { muster: /^Fahrtag abgesagt/, satz: "Ein Fahrtag fällt aus, darum habe ich die Woche umgestellt." },
  { muster: /^Fahrtag doch/, satz: "Der Fahrtag findet doch statt, darum habe ich die Woche umgestellt." },
  { muster: /ohne Rad$/, satz: "Du hast weiterhin kein Rad, darum habe ich neu geplant." },
  { muster: /^Rennresultat/, satz: "Nach deinem Rennresultat habe ich die Schwerpunkte im Training neu gewichtet." },
  { muster: /Strecke/, satz: "Die Strecke deines Wettkampfs ist neu hinterlegt, darum habe ich das Training darauf ausgerichtet." },
  { muster: /^(?:Wettkampf|Rennserie|Pflichttermin|Trainingslager|Absage)/, satz: "In deinem Kalender hat sich etwas geändert, darum habe ich den Plan angepasst." },
  { muster: /^Dokument/, satz: "Du hast mir ein Dokument geschickt, darum habe ich neu geplant." },
];

/** Der Grund eines Neuaufbaus aus dem Gespraech, in einem Satz fuer ihn. */
export function gespraechsGrund(quelle: string): string {
  const neu = /^\S+ "(.+)" eingetragen$/.exec(quelle);
  if (neu) return `«${neu[1]}» steht neu in deinem Kalender, darum habe ich den Plan angepasst.`;
  return AUS_DEM_GESPRAECH.find((a) => a.muster.test(quelle))?.satz ?? "Nach unserem Gespräch habe ich deinen Plan angepasst.";
}

/** Anstoesse ohne Zutun des Athleten, erkannt am Namen, mit dem sie den Neuaufbau rufen. */
const OHNE_IHN: readonly { muster: RegExp; satz: string }[] = [
  { muster: /vom Trainingspartner/, satz: "Bei einer gemeinsamen Einheit hat sich etwas geändert, darum habe ich deine Woche darauf abgestimmt." },
  { muster: /^Wettkampfkalender aktualisiert/, satz: "In deinem Wettkampfkalender hat sich etwas geändert, darum habe ich den Aufbau angepasst." },
  { muster: /^Abo-Pause vorbei/, satz: "Deine Pause ist vorbei, darum habe ich neu geplant." },
];

/** `vonSelbst`: der Neuaufbau der Planpflege. Steht ein Ausloeser fest, erfaehrt er immer davon: auch ein Neuaufbau aus dem Gespraech traegt einen. */
export function neuaufbauVorgang(quelle: string, vonSelbst: boolean): Vorgang {
  const anlass = satz.getStore() ?? OHNE_IHN.find((a) => a.muster.test(quelle))?.satz;
  if (vonSelbst) return { quelle: "planer", grund: anlass ?? "Ich habe deinen Plan neu berechnet.", melden: true, neuaufbau: true };
  return { quelle: "planer", grund: anlass ?? `Plan neu berechnet (${quelle})`, melden: anlass != null, neuaufbau: true };
}
