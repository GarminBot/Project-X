// Der Stand der Aufnahme aus Profil, Aufzeichnungen und Wettkaempfen: die EINE Rechnung fuer Kontext,
// Neuaufbau, Einrichtung und Nachfragen (lib/aufnahme.ts sagt, was die Felder bedeuten). Rein.

import type { PerformanceSettings } from "@/db/schema";
import { aufnahmeStand, FELD_REGELN, istNeuesKonto, startUmfang, type AufnahmeDaten, type AufnahmeProfil, type AufnahmeStand } from "./aufnahme";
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

/**
 * Fuer die Rueckmeldung des Einstellungs-Werkzeugs, wenn es neu plant: Ohne seinen Umfang beginnt der Plan
 * am unteren Ende, auch wenn er gesagt hat, WIE OFT er trainiert. In der Probe vom 27.12.2026 hielt der
 * Coach nur die Haeufigkeit fest und versprach einen Plan «auf deinem echten Umfang». "" = nichts zu sagen.
 */
export function umfangFehltHinweis(p: AufnahmeProfil, q: AufnahmeQuellen): string {
  const start = startUmfang(p);
  if (!start || FELD_REGELN.umfang.gesetzt(p, aufnahmeDaten(p.performanceSettings, q))) return "";
  return (
    `Sein Umfang der letzten vier Wochen fehlt noch: Bis er ihn nennt, beginnt der Plan bei rund ${start.minuten} Min pro Woche, auch wenn er gesagt hat, wie oft er trainiert. ` +
    "Sag nicht, der Plan stehe auf seinem Umfang. Hat er gerade von seinem Training erzaehlt, frag in derselben Antwort, wie viele Stunden pro Woche das waren, und trag sie danach als umfangMinuten ein."
  );
}
