// /admin/finanzen — alle Einnahmen und Kosten von Sniixx an einem Ort.
//
// Die Seite prueft die Rolle, laedt die Lage und reicht die Server-Aktionen an
// die Ansicht (components/finanzen/FinanzenAnsicht.tsx). Gerechnet wird in
// lib/finanzen.ts, gelesen und geschrieben in lib/finanzenRepo.ts.

import { requireAdmin } from "@/lib/auth";
import { eigeneBuchungAnlegenAction, eigeneBuchungBeendenAction, eigeneBuchungLoeschenAction } from "@/lib/finanzenActions";
import { ladeFinanzen } from "@/lib/finanzenRepo";
import FinanzenAnsicht, { artAus } from "@/components/finanzen/FinanzenAnsicht";

export const metadata = { title: "Finanzen · Admin" };

export default async function Finanzen({ searchParams }: { searchParams: Promise<{ zeitraum?: string; art?: string; meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const lage = await ladeFinanzen({ zeitraum: sp.zeitraum });
  return (
    <FinanzenAnsicht
      lage={lage}
      art={artAus(sp.art)}
      meldung={sp.meldung}
      fehler={sp.fehler}
      aktionen={{ anlegen: eigeneBuchungAnlegenAction, beenden: eigeneBuchungBeendenAction, loeschen: eigeneBuchungLoeschenAction }}
    />
  );
}
