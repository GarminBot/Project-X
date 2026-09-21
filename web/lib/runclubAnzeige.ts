// Die Laeufe eines Clubs fuer die ANZEIGE — unabhaengig davon, ob der Athlet
// dabei ist. Dieselbe Aufloesung wie fuer den Plan (loeseRunclubLaeufe), nur
// mit ALLEN Laeufen als "Teilnahme": ein Interessent soll sehen, wann der
// Club laeuft, bevor er beitritt.

import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { runclubLaeufe, runclubs } from "@/db/schema";
import { loeseRunclubLaeufe, termineImZeitraum, verschiebeTag, type GemeinsamerTermin } from "./partnerTermine";

export async function clubTermineAlle(clubIds: string[], vonIso: string, tage: number): Promise<GemeinsamerTermin[]> {
  if (clubIds.length === 0) return [];
  const [laeufe, clubs] = await Promise.all([
    db.select().from(runclubLaeufe).where(inArray(runclubLaeufe.runclubId, clubIds)),
    db.select({ id: runclubs.id, name: runclubs.name }).from(runclubs).where(inArray(runclubs.id, clubIds)),
  ]);
  const clubNamen = new Map(clubs.map((c) => [c.id, c.name]));
  const alle = new Set(laeufe.filter((l) => !l.regelId).map((l) => l.id));
  return termineImZeitraum(
    (d) => loeseRunclubLaeufe(laeufe, d, { teilnahmen: alle, absagen: new Set(), clubNamen }),
    vonIso,
    verschiebeTag(vonIso, tage - 1),
  );
}
