// Garmins Pushes (offizielle Anbindung): Aktivitaeten, Aufzeichnungen, Schlaf,
// Tageswerte, Abmeldungen und Freigaben — alles an dieser einen Adresse.
//
// ── ECHTHEIT ───────────────────────────────────────────────────────────────
// Garmin zeichnet seine Aufrufe nicht. Was hier ankommt, wird aber GESPEICHERT
// und nicht nachgefragt (lib/garminPush.ts). Deshalb steht ein Geheimnis in der
// Adresse, die nur im Garmin-Entwicklerportal eingetragen ist. Den Kopf
// `garmin-client-id` schickt Garmin zusaetzlich; ist er da, muss er stimmen.
//
// ── ANTWORT ────────────────────────────────────────────────────────────────
// 200, sobald die Daten abgelegt sind, also bevor gerechnet wird: Garmin wartet
// hoechstens 30 Sekunden. Scheitert das Ablegen, kommt eine 500, und Garmin
// schickt denselben Push spaeter nochmal.

import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { nimmPushAn, verarbeiteEingang } from "@/lib/garminPush";
import { markConnectionSynced, merkeSyncSpur } from "@/lib/repo";
import { sendPostWorkoutFeedback } from "@/lib/sync";

export const runtime = "nodejs";
export const maxDuration = 120;

/** So lange wird verarbeitet; danach bleibt Zeit fuer die Rueckmeldung zum Training. */
const FRIST_MS = 45_000;

const antwort = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/** Ueber den Hash: gleich lang, egal was geschickt wird. */
function gleich(a: string, b: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

export async function POST(req: Request, { params }: { params: Promise<{ geheimnis: string }> }) {
  const erwartet = process.env.GARMIN_PUSH_SECRET?.trim();
  if (!erwartet) {
    console.error("Garmin-Push: GARMIN_PUSH_SECRET ist nicht gesetzt.");
    return antwort(503);
  }
  if (!gleich((await params).geheimnis, erwartet)) return antwort(404);
  const kennung = req.headers.get("garmin-client-id")?.trim();
  const unsere = process.env.GARMIN_CLIENT_ID?.trim();
  if (kennung && unsere && !gleich(kennung, unsere)) {
    console.warn("Garmin-Push mit fremder Client-ID abgewiesen.");
    return antwort(403);
  }

  let rumpf: unknown;
  try {
    rumpf = await req.json();
  } catch {
    return antwort(400);
  }

  let konten: string[];
  try {
    konten = await nimmPushAn(rumpf);
  } catch (err) {
    console.error("Garmin-Push nicht abgelegt:", err instanceof Error ? err.message : err);
    return antwort(500);
  }

  if (konten.length > 0) {
    after(async () => {
      const bis = Date.now() + FRIST_MS;
      for (const userId of konten) {
        // Reicht die Zeit nicht, macht der regelmaessige Lauf weiter.
        const rest = bis - Date.now();
        if (rest < 1_000) break;
        try {
          const erg = await verarbeiteEingang({ userId, fristMs: rest, warten: true });
          if (erg.gespeichert > 0) {
            await markConnectionSynced(userId, "garmin");
            await merkeSyncSpur(userId, "garmin", [{ name: "Empfang", ergebnis: `${erg.gespeichert} Datensätze` }], erg.gespeichert);
          }
          if (erg.einheitFertig) await sendPostWorkoutFeedback(userId);
        } catch (err) {
          console.error(`Garmin-Push: Verarbeitung fuer ${userId} fehlgeschlagen:`, err);
        }
      }
    });
  }
  return antwort(200);
}

/** Garmins Einrichtungsseite und Neugierige: hier gibt es nichts zu lesen. */
export async function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
}
