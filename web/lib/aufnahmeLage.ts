// Der Stand der Aufnahme aus Profil, Aufzeichnungen und Wettkaempfen: die EINE Rechnung fuer Kontext,
// Neuaufbau, Einrichtung und Nachfragen (lib/aufnahme.ts sagt, was die Felder bedeuten). Rein.

import type { PerformanceSettings } from "@/db/schema";
import { aufnahmeStand, istNeuesKonto, type AufnahmeDaten, type AufnahmeProfil, type AufnahmeStand } from "./aufnahme";
import { messLage, type MessEinheit } from "./messbar";
import { aufzeichnungsTage, bezugsMontag, vergangeneMinutenJeTag, wochenSchnitt, type UmfangEinheit } from "./wochenumfang";

export type AufnahmeQuellen = {
  /** Zusammengefuehrte Einheiten (mergeDuplicateActivities), sonst zaehlt eine doppelt. */
  einheiten: readonly (UmfangEinheit & MessEinheit)[];
  races: readonly { date: string; cancelledAt?: Date | null }[];
  heute: string;
};

export function aufnahmeDaten(ps: PerformanceSettings | null | undefined, q: AufnahmeQuellen): AufnahmeDaten {
  const schnitt = wochenSchnitt(vergangeneMinutenJeTag(q.einheiten, [], q.heute), bezugsMontag(q.heute), { aufgezeichnet: aufzeichnungsTage(q.einheiten) });
  return {
    hatWettkampf: q.races.some((r) => !r.cancelledAt && r.date >= q.heute),
    messLage: messLage(ps, q.einheiten, q.heute),
    umfangAusDaten: schnitt.minuten != null,
  };
}

export function aufnahmeLage(p: AufnahmeProfil, q: AufnahmeQuellen): AufnahmeStand {
  // Ein Bestandskonto kostet hier nichts.
  return istNeuesKonto(p) ? aufnahmeStand(p, aufnahmeDaten(p.performanceSettings, q)) : aufnahmeStand(p, { hatWettkampf: false, messLage: { radWatt: null, laufTempo: null, radGrund: null, laufGrund: null }, umfangAusDaten: false });
}
