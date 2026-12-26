// Kennzahl fuer /admin/technik: woher die Schritte auf der Uhr kommen (R-135), ueber alle Konten.
//
// R-135 verlangt sie aus dem Plan statt von einem Sprachmodell. Der Code liest sie aus dem Text der Planzeile
// (lib/uhr/bauplan.ts); nur was er nicht vollstaendig versteht, baut noch das Modell. Diese Zahl sagt, wie oft
// das vorkommt, und bei welchem Text: daran sieht man, was ihm fehlte.

import type { WatchPlan } from "@/db/schema";
import { getUhrSchritteFuerKpi } from "../repo";
import { schritteAusText } from "../watchStepGen";

export type SchritteZeile = { date: string; title: string; detail: string; durationMin: number | null; arbeitMin: number | null; watchPlan: WatchPlan | null };
export type SchritteKpi = {
  code: number;
  modell: number;
  /** Vom Modell, aber so falsch, dass ein Block ueber die ganze Dauer auf der Uhr steht. */
  vereinfacht: number;
  /** Gebaut, bevor die Herkunft festgehalten wurde. */
  ohneAngabe: number;
  /** Die juengsten Einheiten vom Modell, mit dem Grund, warum der Text dem Code nicht reichte. */
  vomModell: { date: string; title: string; grund: string }[];
};

const BEISPIELE = 8;

export function zaehleSchritte(zeilen: readonly SchritteZeile[]): SchritteKpi {
  const k: SchritteKpi = { code: 0, modell: 0, vereinfacht: 0, ohneAngabe: 0, vomModell: [] };
  for (const z of [...zeilen].sort((a, b) => b.date.localeCompare(a.date))) {
    const p = z.watchPlan;
    if (!p?.steps?.length) continue;
    if (p.quelle === "code") k.code += 1;
    else if (!p.quelle) k.ohneAngabe += 1;
    else {
      if (p.vereinfacht) k.vereinfacht += 1;
      else k.modell += 1;
      if (k.vomModell.length < BEISPIELE) {
        const r = schritteAusText({ title: z.title, detail: z.detail, sport: p.sport, durationMin: z.durationMin, arbeitMin: z.arbeitMin });
        k.vomModell.push({ date: z.date, title: z.title, grund: r.ok ? "heute würde der Code sie bauen" : r.grund });
      }
    }
  }
  return k;
}

export const ladeSchritteKpi = async (abIso: string): Promise<SchritteKpi> => zaehleSchritte(await getUhrSchritteFuerKpi(abIso));
