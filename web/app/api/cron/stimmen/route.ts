// Stuendlich (vercel.json): Bewertungen, Instagram-Markierungen, Werbekosten
// und Rueckmeldungen an die Werbeplattformen. Kein Modellaufruf.
//
// Bis zum 28.12.2026 hing das am Takt des Marketing-Teams (/api/cron/marketing).
// Das Team laeuft seither ausserhalb der App; diese vier Aufgaben gehoerten nie
// einer Rolle:
//
//   Bewertungen   Rueckmeldungen der Athleten, Freigabe per Telegram
//                 (lib/bewertungFreigabe.ts)
//   Instagram     Beitraege, in denen Sniixx markiert ist (lib/instagramFreigabe.ts)
//   Kosten        was die Werbekonten melden, fuer /admin/finanzen
//   Rueckmeldung  Registrierung/Einrichtung/Abo an Google und Meta, nur mit
//                 Einwilligung (beides lib/marketing/datenAbgleich.ts)
//
// Antwortet sofort und arbeitet im Hintergrund weiter (lib/cronAntwort.ts
// beschreibt, warum). Mit ?warten=1 kommt das Ergebnis erst nach getaner
// Arbeit — fuer die Pruefung von Hand.

import { after } from "next/server";
import { bewertungenTakt } from "@/lib/bewertungFreigabe";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { instagramTakt } from "@/lib/instagramFreigabe";
import { kostenAbgleich, rueckmeldungenSenden, type Abgleich } from "@/lib/marketing/datenAbgleich";
import { ladeEinstellungen } from "@/lib/marketing/einstellungen";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Jeder Schritt fuer sich: ein ausgefallenes Meta darf keine Bewertung liegen lassen. Wirft nie. */
async function laufe(): Promise<{ bewertungen: string; instagram: string; abgleich: Abgleich[] }> {
  const bewertungen = await bewertungenTakt();
  const instagram = await instagramTakt();
  const abgleich: Abgleich[] = [];
  const einstellungen = await ladeEinstellungen();
  for (const [schritt, lauf] of [
    ["Kosten", kostenAbgleich],
    ["Rückmeldung", rueckmeldungenSenden],
  ] as const) {
    try {
      abgleich.push(...(await lauf(einstellungen)));
    } catch (err) {
      abgleich.push({ schritt, ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  }
  return { bewertungen, instagram, abgleich };
}

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) return new Response("Nicht berechtigt", { status: 401 });
  if (new URL(req.url).searchParams.get("warten") === "1") return Response.json(await laufe());
  after(async () => {
    const r = await laufe();
    console.log(`[cron] bewertungen: ${r.bewertungen}`);
    console.log(`[cron] instagram: ${r.instagram}`);
    for (const a of r.abgleich) (a.ok ? console.log : console.error)(`[cron] ${a.schritt}: ${a.text}`);
  });
  return Response.json({ ok: true, angenommen: "stimmen" });
}
