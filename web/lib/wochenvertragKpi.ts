// Kennzahl fuer /admin/technik: Kraft je Kalenderwoche im Plan, ueber alle Konten.
//
// Der Audit vom 10.11.2026 (R-4) fand: "Kraft pro Woche wird nirgends gemessen — weder
// in web/scripts noch in web/app/admin kommt 'kraft' vor. Die Zahlen in diesem Audit
// sind die ersten." Ohne sie merkt niemand, wenn ein Konto wieder Wochen ohne Kraft
// plant; mit ihr steht es in einer Zeile.
//
// Gezaehlt wird der PLAN (planned_workouts), nicht die Aufzeichnung: es ist die Kennzahl
// der Planerstellung. Die Zeilen vergangener Tage bleiben nur 21 Tage stehen, ab dort
// zeigt die Zahl, was zuletzt dort stand — ein Richtungsbeleg wie im Audit.

import { db } from "@/db";
import { athleteProfiles } from "@/db/schema";
import { getPlanzeilenFuerKpi } from "./repo";
import { kraftSollFuer } from "./planPruefKontext";
import { istKraftZeile } from "./wochenvertrag";
import { shiftIsoDate, wochenMontag } from "./time";

export type KraftWoche = {
  montag: string;
  /** Tage mit Krafteinheit im Plan (je Tag einmal, ausgefallene nicht). */
  kraft: number;
  /** Tage dieser Woche, an denen im Plan irgendetwas steht. */
  tage: number;
  /** Die Woche liegt ganz hinter uns. */
  vergangen: boolean;
};

export type KraftJeAthlet = {
  userId: string;
  sport: string | null;
  /** Hat dieses Konto ueberhaupt eine Kraft-Untergrenze? Seit dem 26.12.2026 auch Fitness (zwei je Woche, R-157). */
  verlangt: boolean;
  wochen: KraftWoche[];
};

/** Eine Zeile je Konto: die Kraft je Kalenderwoche ab dem Montag der Vorwoche — rein, ohne Datenbank. */
export function kraftWochenAusZeilen(
  zeilen: readonly { date: string; sessionTyp: string | null; title: string; outcome: string | null }[],
  heute: string,
): KraftWoche[] {
  const je = new Map<string, { kraft: Set<string>; tage: Set<string> }>();
  for (const z of zeilen) {
    const m = wochenMontag(z.date);
    const w = je.get(m) ?? je.set(m, { kraft: new Set(), tage: new Set() }).get(m)!;
    w.tage.add(z.date);
    if (istKraftZeile(z) && z.outcome !== "ausgefallen") w.kraft.add(z.date);
  }
  return [...je.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([montag, w]) => ({ montag, kraft: w.kraft.size, tage: w.tage.size, vergangen: shiftIsoDate(montag, 6) < heute }));
}

export async function ladeKraftJeWoche(heute: string): Promise<KraftJeAthlet[]> {
  const ab = shiftIsoDate(wochenMontag(heute), -7);
  const [zeilen, profile] = await Promise.all([
    getPlanzeilenFuerKpi(ab),
    db.select({ userId: athleteProfiles.userId, sport: athleteProfiles.sport }).from(athleteProfiles),
  ]);
  const jeKonto = new Map<string, typeof zeilen>();
  for (const z of zeilen) (jeKonto.get(z.userId) ?? jeKonto.set(z.userId, []).get(z.userId)!).push(z);
  return profile
    .filter((p) => jeKonto.has(p.userId))
    .map((p) => ({
      userId: p.userId,
      sport: p.sport ?? null,
      verlangt: kraftSollFuer((p.sport ?? null) as Parameters<typeof kraftSollFuer>[0], null) != null,
      wochen: kraftWochenAusZeilen(jeKonto.get(p.userId)!, heute),
    }));
}

/**
 * Wochen, die von heute an im Plan liegen, kein Stueck mehr in der Vergangenheit haben
 * und ganz geplant sind (sieben Tage) — und trotzdem keine Kraft tragen. Nur Konten mit
 * Kraft-Untergrenze. Das ist die Zahl, die nach dem Audit gegen null gehen soll.
 */
export function wochenOhneKraft(konten: readonly KraftJeAthlet[]): { ohne: number; ausgeplant: number } {
  let ohne = 0;
  let ausgeplant = 0;
  for (const k of konten) {
    if (!k.verlangt) continue;
    for (const w of k.wochen) {
      if (w.vergangen || w.tage < 7) continue;
      ausgeplant += 1;
      if (w.kraft === 0) ohne += 1;
    }
  }
  return { ohne, ausgeplant };
}
