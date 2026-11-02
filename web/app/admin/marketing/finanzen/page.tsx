// /admin/marketing/finanzen — alle Einnahmen und Kosten von Sniixx an einem Ort.
//
// Die Seite prueft die Rolle, laedt die Lage und reicht die Server-Aktionen an
// die Ansicht (components/marketing/FinanzenAnsicht.tsx). Gerechnet wird in
// lib/finanzen.ts, gelesen und geschrieben in lib/finanzenRepo.ts.

import { requireAdmin } from "@/lib/auth";
import { eigeneBuchungAnlegenAction, eigeneBuchungBeendenAction, eigeneBuchungLoeschenAction } from "@/lib/finanzenActions";
import { ladeFinanzen } from "@/lib/finanzenRepo";
import { offeneFreigaben } from "@/lib/marketing/seite";
import FinanzenAnsicht, { artAus } from "@/components/marketing/FinanzenAnsicht";

export const metadata = { title: "Finanzen · Marketing" };

export default async function Finanzen({ searchParams }: { searchParams: Promise<{ zeitraum?: string; art?: string; meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [lage, offen] = await Promise.all([ladeFinanzen({ zeitraum: sp.zeitraum }), offeneFreigaben()]);
  return (
    <FinanzenAnsicht
      lage={lage}
      art={artAus(sp.art)}
      offen={offen}
      meldung={sp.meldung}
      fehler={sp.fehler}
      aktionen={{ anlegen: eigeneBuchungAnlegenAction, beenden: eigeneBuchungBeendenAction, loeschen: eigeneBuchungLoeschenAction }}
    />
  );
}
