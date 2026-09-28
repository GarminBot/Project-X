// Die zwei PDFs zum Wochen-Essplan — Namen, Pfade, Dateinamen.
//
// EIGENES MODUL OHNE IMPORTE: lib/chatMarker.ts liest die PDF-Marker und
// laeuft auch im Browser (components/CoachChat.tsx). Stuenden Namen und Pfade
// in lib/essplanPdf.ts, zoege der Web-Chat pdf-lib in den Browser-Bundle —
// und aus lib/essplan.ts die ganze Planlogik. Gezeichnet wird in
// lib/essplanPdf.ts, ausgeliefert in app/api/ernaehrung/pdf/route.ts.

export const PDF_ARTEN = ["einkaufsliste", "essensplan"] as const;
export type PdfArt = (typeof PDF_ARTEN)[number];

export const PDF_NAMEN: Record<PdfArt, string> = { einkaufsliste: "Einkaufsliste", essensplan: "Essensplan" };

export function istPdfArt(v: unknown): v is PdfArt {
  return typeof v === "string" && (PDF_ARTEN as readonly string[]).includes(v);
}

export function istIsoTag(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

/** In UTC gerechnet — ein ISO-Tag hat keine Zeitzone (wie verschiebe() in lib/essplan.ts). */
function plusTage(iso: string, tage: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + tage)).toISOString().slice(0, 10);
}

/** "28.09." */
function tagMonat(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}.`;
}

/** "28.09.–04.10." — ohne Wochentag, wie in der Vorlage. */
export function zeitraumKurz(start: string): string {
  return `${tagMonat(start)}–${tagMonat(plusTage(start, 6))}`;
}

/** "Einkaufsliste-28.09-04.10.pdf" — nur ASCII: landet in einem Header und in Telegram. */
export function pdfDateiname(art: PdfArt, start: string): string {
  const kurz = (iso: string) => tagMonat(iso).slice(0, -1);
  return `${PDF_NAMEN[art]}-${kurz(start)}-${kurz(plusTage(start, 6))}.pdf`;
}

/** Wo die Datei zu holen ist — mit Anmeldung, nur der eigene Plan. */
export function pdfPfad(art: PdfArt, start: string): string {
  return `/api/ernaehrung/pdf?art=${art}&start=${start}`;
}

/** Beschriftung von Knopf und Chip: "Einkaufsliste (PDF)". */
export function pdfKnopfText(art: PdfArt): string {
  return `${PDF_NAMEN[art]} (PDF)`;
}
