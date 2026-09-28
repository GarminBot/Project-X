// Die Einkaufsliste oder den Essensplan als PDF herunterladen (28.09.2026).
//
// Gerufen vom Knopf auf /ernaehrung und vom Link unter einer Chat-Nachricht
// ([[pdf: …]] / [[pdfknopf: …]], components/CoachChat.tsx):
//   GET /api/ernaehrung/pdf?art=einkaufsliste&start=2026-09-28
// Ohne `start` der Plan, der heute gilt. Gezeichnet in lib/essplanPdf.ts,
// geladen in lib/essplanPdfLaden.ts — derselbe Weg wie in Telegram.
//
// BEWUSST NICHT unter /api/internal/ (in proxy.ts oeffentlich): hier gilt die
// normale Sitzung, und der Plan wird nach userId geladen — die Sitzung sagt
// WER, die Abfrage sagt OB es seiner ist (wie die FIT-Datei).

import { requireExistingUser } from "@/lib/auth";
import { istIsoTag, istPdfArt } from "@/lib/essplanDatei";
import { ladeEssplanPdf } from "@/lib/essplanPdfLaden";
import { PDF_REGEL, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await requireExistingUser();
  const url = new URL(req.url);
  const art = url.searchParams.get("art") ?? "einkaufsliste";
  const start = url.searchParams.get("start");
  if (!istPdfArt(art)) return new Response("Unbekannte Datei — es gibt die Einkaufsliste und den Essensplan.", { status: 400 });
  if (start != null && !istIsoTag(start)) return new Response("Ungültiges Datum.", { status: 400 });

  const drossel = await pruefeUndZaehle("pdf", user.sub, PDF_REGEL);
  if (!drossel.erlaubt) return new Response(sperrText(drossel.sperreSekunden), { status: 429, headers: retryAfter(drossel.sperreSekunden) });

  try {
    const datei = await ladeEssplanPdf(user.sub, art, start);
    if (!datei) {
      return new Response(
        start ? "Diesen Essplan gibt es nicht mehr — der aktuelle steht unter Ernährung." : "Für heute gibt es keinen Essplan — erstell einen unter Ernährung.",
        { status: 404 },
      );
    }
    return new Response(new Uint8Array(datei.bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${datei.dateiname}"; filename*=UTF-8''${encodeURIComponent(datei.dateiname)}`,
        "content-length": String(datei.bytes.byteLength),
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    console.error(`Essplan-PDF (${art}, ${start ?? "heute"}) für ${user.sub} fehlgeschlagen:`, err);
    return new Response("Die Datei konnte nicht erstellt werden. Versuch es gleich nochmal.", { status: 500 });
  }
}
