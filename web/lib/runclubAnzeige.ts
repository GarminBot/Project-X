// Die Laeufe eines Clubs fuer die ANZEIGE — als Information, unabhaengig von
// Mitgliedschaft und Eintraegen (Interessenten auf /runclubs, der Betreiber
// auf /admin/runclubs). Dieselbe Aufloesung wie fuer den Plan
// (loeseRunclubLaeufe), nur ohne Eintraege: jeder Termin kommt mit
// eingetragen: false zurueck.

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
  return termineImZeitraum(
    (d) => loeseRunclubLaeufe(laeufe, d, { teilnahmen: new Set(), absagen: new Set(), clubNamen }),
    vonIso,
    verschiebeTag(vonIso, tage - 1),
  );
}
