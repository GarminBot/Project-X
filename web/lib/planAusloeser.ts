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
import type { Vorgang } from "./planProtokoll";

const satz = new AsyncLocalStorage<string>();

/** Alles darin geschieht aus diesem Grund (planRefreshNeed().athlet, lib/plan.ts). */
export function mitAusloeser<T>(grund: string | undefined, fn: () => Promise<T>): Promise<T> {
  return grund ? satz.run(grund, fn) : fn();
}

/** Anstoesse ohne Zutun des Athleten, erkannt am Namen, mit dem sie den Neuaufbau rufen. */
const OHNE_IHN: readonly { muster: RegExp; satz: string }[] = [
  { muster: /vom Trainingspartner/, satz: "Bei einer gemeinsamen Einheit hat sich etwas geändert, darum habe ich deine Woche darauf abgestimmt." },
  { muster: /^Wettkampfkalender aktualisiert/, satz: "In deinem Wettkampfkalender hat sich etwas geändert, darum habe ich den Aufbau angepasst." },
  { muster: /^Abo-Pause vorbei/, satz: "Deine Pause ist vorbei, darum habe ich neu geplant." },
];

/** `vonSelbst`: der Neuaufbau der Planpflege. */
export function neuaufbauVorgang(quelle: string, vonSelbst: boolean): Vorgang {
  if (vonSelbst) return { quelle: "planer", grund: satz.getStore() ?? "Ich habe deinen Plan neu berechnet.", melden: true };
  const anstoss = OHNE_IHN.find((a) => a.muster.test(quelle));
  return anstoss ? { quelle: "planer", grund: anstoss.satz, melden: true } : { quelle: "planer", grund: `Plan neu berechnet (${quelle})`, melden: false };
}
