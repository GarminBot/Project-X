// Warum ein Neuaufbau geschah, in einem Satz fuer den Athleten — und ob er es ueberhaupt gesagt
// bekommt (lib/planMeldung.ts).
//
// Bis zum 23.12.2026 stand in jeder Nachricht nach einem automatischen Neuaufbau «Ich habe deinen
// Plan neu berechnet»: das Was, nie das Warum. Und ob ueberhaupt eine Nachricht kam, hing am Namen
// des Laufs: aenderte der Trainingspartner die gemeinsame Einheit oder brachte der Vereinskalender
// ein neues Rennen, baute der Coach den Plan um und sagte nichts.
//
// Wer im Gespraech oder mit einem Knopf selbst etwas aendert, weiss es: dort meldet niemand.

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
  const texte = [...new Set(regelVerstoesse(o.plan, neue, { heute: o.heute }).filter((v) => !v.fest).map((v) => regelText(v.regel)))];
  if (texte.length === 0) return grund;
  const satz = `${texte.length === 1 ? "Neu gilt diese feste Regel" : "Neu gelten feste Regeln, etwa"}: ${texte[0]}. Darum habe ich neu geplant.`;
  // Laenger fasst das Protokoll nicht (lib/planProtokoll.ts), und ein halber Satz ist schlechter als der allgemeine.
  return satz.length <= 300 ? satz : grund;
}

/** Anstoesse ohne Zutun des Athleten, erkannt am Namen, mit dem sie den Neuaufbau rufen. */
const OHNE_IHN: readonly { muster: RegExp; satz: string }[] = [
  { muster: /vom Trainingspartner/, satz: "Bei einer gemeinsamen Einheit hat sich etwas geändert, darum habe ich deine Woche darauf abgestimmt." },
  { muster: /^Wettkampfkalender aktualisiert/, satz: "In deinem Wettkampfkalender hat sich etwas geändert, darum habe ich den Aufbau angepasst." },
  { muster: /^Abo-Pause vorbei/, satz: "Deine Pause ist vorbei, darum habe ich neu geplant." },
];

/** `vonSelbst`: der Neuaufbau der Planpflege. */
export function neuaufbauVorgang(quelle: string, vonSelbst: boolean): Vorgang {
  if (vonSelbst) return { quelle: "planer", grund: satz.getStore() ?? "Ich habe deinen Plan neu berechnet.", melden: true, neuaufbau: true };
  const anstoss = OHNE_IHN.find((a) => a.muster.test(quelle));
  return { quelle: "planer", grund: anstoss?.satz ?? `Plan neu berechnet (${quelle})`, melden: anstoss != null, neuaufbau: true };
}
