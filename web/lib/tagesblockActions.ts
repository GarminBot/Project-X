"use server";

// Server Actions fuer die eigenen Zeitangaben — der Weg von der Tagesachse
// aus. Eigene Datei statt lib/actions.ts: die ist ueber 1000 Zeilen, und
// dieser Weg braucht genau eine Funktion.

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { deleteTagesblock, setzeTagesblockAusnahme } from "./repo";

/**
 * Einen eigenen Block von der Achse nehmen.
 *
 * Nur das, was der Athlet selbst (ueber den Coach) eingetragen hat, laesst
 * sich hier anfassen — die Achse bietet den Knopf nur bei `loeschbar` an, und
 * das Repo prueft die Zugehoerigkeit ueber userId. Ein Kalendertermin eines
 * Anbieters ist von hier aus unantastbar: er gehoert dem Kalender.
 *
 * WIEDERKEHREND HEISST "HEUTE NICHT", NICHT "NIE MEHR": ein Klick auf einem
 * Regel-Tag ("Arbeit, jeden Werktag") setzt eine Ausnahme fuer genau dieses
 * Datum. Die Regel und ihre anderen Ausnahmen bleiben. Vorher haette
 * derselbe Klick die ganze Wochenregel geloescht — aus einem Klick, der nach
 * "heute frei" aussieht.
 */
export async function loescheTagesblockAction(eingabe: { id: string; regelId?: string | null; datum?: string }): Promise<void> {
  const user = await requireUser();
  if (eingabe.regelId && eingabe.datum) {
    await setzeTagesblockAusnahme(user.sub, eingabe.regelId, eingabe.datum, { entfaellt: true });
  } else {
    await deleteTagesblock(user.sub, eingabe.id);
  }
  revalidatePath("/");
}
