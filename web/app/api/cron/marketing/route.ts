// Der Takt der Marketing-Zentrale (lib/marketing/takt.ts) — stuendlich aus vercel.json.
//
// Antwortet sofort und arbeitet im Hintergrund weiter (lib/cronAntwort.ts
// beschreibt, warum: der Aufrufer wirft den Koerper weg, und Vercel wartet
// sonst bis zur vollen Laufzeit). Mit ?warten=1 kommt das Ergebnis erst nach
// getaner Arbeit — fuer die Pruefung von Hand.
//
// 800 s wie plan-review (Pro-Tarif): ein Takt kann mehrere Rollen laufen
// lassen, und jede Rolle hat bis zu 150 s (lib/marketing/lauf.ts). Neue
// Rollen startet der Takt nach 520 s nicht mehr.

import { after } from "next/server";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { marketingTakt } from "@/lib/marketing/takt";
import { bewertungenTakt } from "@/lib/bewertungFreigabe";
import { instagramTakt } from "@/lib/instagramFreigabe";

export const runtime = "nodejs";
export const maxDuration = 800;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) return new Response("Nicht berechtigt", { status: 401 });
  if (new URL(req.url).searchParams.get("warten") === "1") {
    const bewertungen = await bewertungenTakt();
    const instagram = await instagramTakt();
    return Response.json({ ...(await marketingTakt()), bewertungen, instagram });
  }
  after(async () => {
    // Bewertungen (lib/bewertungFreigabe.ts) — VOR dem Takt und unabhaengig
    // von dessen Schalter: Rueckmeldungen der Athleten und ihre Freigaben
    // gehoeren keiner Rolle, und eine ausgeschaltete Marketing-Zentrale darf
    // eine Bewertung nicht liegen lassen. Wirft nie.
    console.log(`[cron] bewertungen: ${await bewertungenTakt()}`);
    // Instagram-Markierungen (lib/instagramFreigabe.ts) — aus demselben Grund
    // vor dem Takt: ein markierter Beitrag gehoert keiner Rolle. Wirft nie.
    console.log(`[cron] instagram: ${await instagramTakt()}`);
    try {
      const r = await marketingTakt();
      console.log(`[cron] marketing fertig in ${r.dauerMs} ms — ${JSON.stringify({ laeufe: r.laeufe.length, ausgefuehrt: r.ausgefuehrt.length, notbremsen: r.notbremsen, freigaben: r.freigaben })}`);
    } catch (err) {
      console.error("[cron] marketing gescheitert:", err);
    }
  });
  return Response.json({ ok: true, angenommen: "marketing" });
}
