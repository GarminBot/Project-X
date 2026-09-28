// Laedt einen gespeicherten Essplan und baut daraus das PDF — der EINE Weg fuer
// die Route (app/api/ernaehrung/pdf) und fuer Telegram (lib/telegram.ts).
//
// Welcher Plan: mit `start` genau der, der an diesem Tag beginnt (so liefert
// ein Knopf unter der Nachricht von letzter Woche die Liste von letzter Woche,
// nicht die von heute); ohne `start` der, der heute gilt — dieselbe Auswahl
// wie /ernaehrung (ladeAktuellenEssplan). Beides nur fuer diesen Athleten.

import { getAthleteProfile } from "./repo";
import { ladeAktuellenEssplan, ladeEssplanFuerStart } from "./essplanRepo";
import { planPersonen, type GespeicherterPlan } from "./essplan";
import { baueEssplanPdf } from "./essplanPdf";
import { PDF_NAMEN, pdfDateiname, zeitraumKurz, type PdfArt } from "./essplanDatei";
import { todayIsoIn } from "./time";

export type EssplanPdf = { bytes: Uint8Array; dateiname: string; beschriftung: string; start: string };

/** "Einkaufsliste 28.09.–04.10. · 39 Artikel · für 3 Personen" — Bildunterschrift in Telegram. */
export function pdfBeschriftung(art: PdfArt, plan: GespeicherterPlan): string {
  const personen = planPersonen(plan.grundlage);
  const artikel = plan.inhalt.einkaufsliste.reduce((n, k) => n + k.artikel.length, 0);
  return [
    `${PDF_NAMEN[art]} ${zeitraumKurz(plan.start)}`,
    art === "einkaufsliste" ? `${artikel} Artikel` : null,
    personen > 1 ? `für ${personen} Personen` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Die Datei — oder null, wenn es den Plan (fuer diesen Athleten) nicht gibt. */
export async function ladeEssplanPdf(userId: string, art: PdfArt, start?: string | null): Promise<EssplanPdf | null> {
  const plan = start
    ? await ladeEssplanFuerStart(userId, start)
    : await ladeAktuellenEssplan(userId, todayIsoIn((await getAthleteProfile(userId)).timezone));
  if (!plan) return null;
  return {
    bytes: await baueEssplanPdf(art, plan),
    dateiname: pdfDateiname(art, plan.start),
    beschriftung: pdfBeschriftung(art, plan),
    start: plan.start,
  };
}
