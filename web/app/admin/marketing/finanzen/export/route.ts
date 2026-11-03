// Das Journal von /admin/marketing/finanzen als CSV — fuer Excel und den
// Treuhaender. Derselbe Zeitraum und derselbe Filter wie auf der Seite.
//
// Nur fuer Admins (requireAdmin: Rolle UND zweiter Faktor). Die Datei traegt
// Namen zahlender Konten — Buchfuehrung des Inhabers, nicht fuer Dritte.

import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { alsCsv } from "@/lib/finanzen";
import { ladeFinanzen } from "@/lib/finanzenRepo";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  await requireAdmin();
  const zeitraumParam = request.nextUrl.searchParams.get("zeitraum");
  const art = request.nextUrl.searchParams.get("art");
  let lage;
  try {
    lage = await ladeFinanzen({ zeitraum: zeitraumParam, gegenprobe: false });
  } catch (err) {
    console.error("[Finanzen] Export fehlgeschlagen:", err);
    return new Response("Der Export ist gerade nicht möglich. Versuch es in ein paar Minuten nochmal.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const buchungen = lage.buchungen.filter((b) => (art === "einnahmen" ? b.richtung === "einnahme" : art === "kosten" ? b.richtung === "ausgabe" : true));
  const name = `sniixx-finanzen-${lage.zeitraum.schluessel}${art === "einnahmen" || art === "kosten" ? `-${art}` : ""}.csv`;
  return new Response(alsCsv(buchungen), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
