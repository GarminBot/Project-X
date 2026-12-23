// Wie viele Athleten Strava ueber unsere App noch annimmt — und was der
// Athlet liest, wenn keiner mehr Platz hat.
//
// ── DER BEFUND (31.10.2026, vor dem Flyer am Chlauslauf) ───────────────────
//
// Stravas Standardstufe nimmt ohne Review nur zehn registrierte Athleten an
// (API-Policy 3.3, seit 01.06.2026; RELEASE-CHECKLISTE.md 5). Sechs waren
// verbunden. Der elfte bekam nach Stravas Zustimmungsfenster "Strava hat die
// Verbindung nicht bestaetigt — bitte spaeter nochmal versuchen" — und
// spaeter ging es genauso wenig. Strava antwortet beim Token-Tausch mit 403
// ("Limit of connected athletes exceeded"); unser Code warf nur den
// Statuscode weg.
//
// Jetzt drei Stellen, eine Quelle:
//   - /verbindungen und die Chat-Karte bieten den Knopf nicht mehr an, wenn
//     unsere Zaehlung keinen Platz mehr sieht (stravaPlaetzeFrei);
//   - der Start (authorize) prueft dasselbe, bevor er zu Strava schickt —
//     aber nur fuer Athleten ohne Strava-Verbindung (stravaVollFuer): wer
//     fuer das Schreibrecht neu verbindet, hat seinen Platz schon;
//   - der Rueckweg (callback) erkennt die Ablehnung an Stravas 403 — das ist
//     das Netz, denn unsere Zaehlung kennt nicht jeden Platz, den Strava
//     belegt sieht (eine fruehere Freigabe ohne Rueckzug zaehlt dort weiter).

import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { connections } from "@/db/schema";

export const STRAVA_VOLL_TEXT =
  "Strava nimmt über Sniixx gerade keine weiteren Athleten an — Strava begrenzt neue Apps auf wenige Konten, bis es sie geprüft hat. " +
  "Verbinde statt dessen deine Uhr direkt (Garmin, Polar) oder Apple Health; damit kennt auch dein Coach deine Trainings — von Strava bekommt er keine.";

/** Stravas Grenze fuer diese App — STRAVA_KAPAZITAET, sonst die zehn der Standardstufe; 0 oder unlesbar heisst: keine Grenze bekannt. */
export function stravaKapazitaet(): number | null {
  const grenze = Number(process.env.STRAVA_KAPAZITAET ?? "10");
  return Number.isFinite(grenze) && grenze > 0 ? grenze : null;
}

/** Freie Plaetze nach unserer Zaehlung — null, wenn keine Grenze bekannt ist. */
export async function stravaPlaetzeFrei(): Promise<number | null> {
  const grenze = stravaKapazitaet();
  if (grenze == null) return null;
  const [r] = await db.select({ n: count() }).from(connections).where(eq(connections.provider, "strava"));
  return Math.max(0, grenze - Number(r?.n ?? 0));
}

/**
 * Bekommt DIESER Athlet keinen Platz mehr? Nur, wenn er noch keinen hat: wer
 * schon verbunden ist, belegt seinen Platz bereits, und "Strava neu
 * verbinden" (fehlendes Schreibrecht, /verbindungen) darf nie an der vollen
 * App scheitern — Strava zaehlt dieselbe Freigabe kein zweites Mal. Ein
 * Datenbankfehler sperrt nicht: dann entscheidet Strava, und der Rueckweg
 * faengt die Ablehnung.
 */
export async function stravaVollFuer(userId: string): Promise<boolean> {
  try {
    const [hat] = await db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.userId, userId), eq(connections.provider, "strava")))
      .limit(1);
    if (hat) return false;
    return (await stravaPlaetzeFrei()) === 0;
  } catch {
    return false;
  }
}

/**
 * Hat Strava den Token-Tausch abgelehnt, weil die App voll ist? Ein 403 kommt
 * an dieser Stelle sonst nicht vor — falsche Zugangsdaten der App sind 401,
 * ein verbrauchter oder falscher Code 400. Der Rumpf wird mitgelesen, damit
 * das Log zeigt, was Strava wirklich sagte.
 */
export function istStravaVoll(status: number): boolean {
  return status === 403;
}
