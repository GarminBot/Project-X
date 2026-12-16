// Daten fuer das Widget der Sync-App (ios-sync/widgets/, seit 16.12.2026).
//
// GET /api/connections/apple-health/widget
//   Authorization: Bearer <persoenliches Token>   — dasselbe wie beim Sync
//   Antwort: Format "w1", siehe lib/widgetDaten.ts
//
// Warum hier und nicht im Sync-Endpunkt mit: der Upload im Hintergrund hat ein
// festes 25-s-Fenster, und sein Engpass ist schon heute der kalte Server
// (ios-sync/src/sync.ts, Budgets). Den Plan dort mitzulesen, verlaengerte
// genau den Schritt, der zu knapp ist. Die App holt das Widget deshalb
// getrennt und darf dabei scheitern — das Widget zeigt dann den letzten Stand.
//
// Unter apple-health/, weil das Token dort gilt: oeffentlich ueber denselben
// Praefix (lib/oeffentlichePfade.ts), und die Website reicht den Pfad per
// Rewrite durch (site/vercel.json) — iOS verliert den Bearer-Kopf bei jeder
// Weiterleitung, ein aelterer Kopplungslink mit sniixx.com bleibt so gueltig.
//
// Nur lesen. Keine Gesundheitswerte in der Antwort: Plan und Wettkampf.

import { createHash } from "node:crypto";
import { ladePlanSicht } from "@/lib/plan";
import { getAthleteProfile, getRaces, getUserIdByExternalId } from "@/lib/repo";
import { todayIsoZurich } from "@/lib/time";
import { widgetAntwortAus } from "@/lib/widgetDaten";

export const runtime = "nodejs";

async function userIdAus(req: Request): Promise<string | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;
  const hash = createHash("sha256").update(token).digest("hex");
  return (await getUserIdByExternalId("apple_health", hash)) ?? null;
}

export async function GET(req: Request) {
  const userId = await userIdAus(req);
  if (!userId) return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });

  try {
    const [profile, races] = await Promise.all([getAthleteProfile(userId), getRaces(userId)]);
    const sicht = await ladePlanSicht(userId, profile, races);
    const antwort = widgetAntwortAus({ tage: sicht.tage, races, heute: todayIsoZurich(), jetzt: new Date() });
    // Nie zwischenspeichern: der Plan aendert sich mit jeder Coach-Nachricht,
    // und die Antwort gehoert genau einem Konto.
    return Response.json(antwort, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(`Widget-Daten fuer ${userId} gescheitert:`, err);
    return Response.json({ error: "Plan gerade nicht lesbar — das Widget behält den letzten Stand." }, { status: 500 });
  }
}
