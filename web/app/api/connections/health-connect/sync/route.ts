// Sync-Endpunkt der Sync-App auf ANDROID (Health Connect).
//
// POST /api/connections/health-connect/sync
//   Authorization: Bearer <persoenliches Token>
//   Rumpf: Format hc1, siehe lib/healthConnect/format.ts (gzip oder roh)
//
// Getrennt vom iOS-Endpunkt (../../apple-health/sync), weil beide Enden ein
// anderes Format sprechen und der iOS-Weg bei echten Athleten laeuft: eine
// Aenderung hier darf ihn nicht beruehren. Auth ist dieselbe — SHA-256 des
// Tokens in connections.externalId, hier unter dem Anbieter health_connect.
// Ein iPhone-Token wird deshalb abgewiesen (401), und die App sagt warum.
//
// Idempotent: derselbe Batch zweimal ergibt denselben Stand (Einheiten ueber
// ihre Kennung, Tage ueber Tag und Quelle). Die App schreibt ihren Stand erst
// nach der Antwort fort.

import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { getUserIdByExternalId } from "@/lib/repo";
import { parseHcBatch } from "@/lib/healthConnect/format";
import { HC_PROVIDER, verarbeiteHcBatch } from "@/lib/healthConnect/verarbeite";

export const runtime = "nodejs";
// Wie beim iOS-Endpunkt: ein Sicherheitsnetz fuer den ersten Lauf, der bis
// zu 30 Tage Trainings samt Pulskurven bringt.
export const maxDuration = 300;

/** Vercels Grenze fuer Anfragekoerper liegt bei ~4.5 MB; die App teilt bei 2 MB. */
const MAX_BYTES = 4_000_000;
/** Ein Stueck der App ist hoechstens 2 MB JSON — mehr entpackt ist kein Batch, sondern eine Bombe. */
const MAX_ENTPACKT = 12_000_000;

async function userIdAus(req: Request): Promise<string | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;
  const hash = createHash("sha256").update(token).digest("hex");
  return (await getUserIdByExternalId(HC_PROVIDER, hash)) ?? null;
}

async function rumpfText(req: Request): Promise<string> {
  const roh = new Uint8Array(await req.arrayBuffer());
  // An den Magic Bytes erkannt, nicht am Header: ein Proxy koennte den Header
  // abstreifen oder den Rumpf schon entpackt haben.
  const gzip = roh.length > 2 && roh[0] === 0x1f && roh[1] === 0x8b;
  return new TextDecoder().decode(gzip ? gunzipSync(roh, { maxOutputLength: MAX_ENTPACKT }) : roh);
}

export async function POST(req: Request) {
  const laenge = Number(req.headers.get("content-length") ?? "0");
  if (laenge > MAX_BYTES) {
    return Response.json({ error: `Batch zu gross (${laenge} Bytes) — die App teilt bei 2 MB.` }, { status: 413 });
  }
  // Erst das Token, dann der Rumpf: ein Fremder soll nicht einmal das
  // Entpacken auf unsere Kosten ausloesen koennen.
  const userId = await userIdAus(req);
  if (!userId) {
    return Response.json(
      { error: "Ungültiges oder fehlendes Token — in Sniixx unter Verbindungen › Android (Health Connect) neu koppeln." },
      { status: 401 },
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(await rumpfText(req));
  } catch {
    return Response.json({ error: "Rumpf ist kein gültiges JSON." }, { status: 400 });
  }
  const geparst = parseHcBatch(body);
  if (!geparst.ok) return Response.json({ error: geparst.fehler }, { status: 400 });

  try {
    return Response.json(await verarbeiteHcBatch(userId, geparst.batch, geparst.abgelehnt));
  } catch (err) {
    // Nichts Halbes bestaetigen: die App behaelt ihren Stand und schickt erneut.
    console.error(`Health-Connect-Sync fuer ${userId} gescheitert:`, err);
    return Response.json({ error: "Verarbeitung fehlgeschlagen — bitte erneut schicken." }, { status: 500 });
  }
}

export function GET() {
  return Response.json(
    { error: "Dieser Endpunkt nimmt nur POST mit dem Batch der Sync-App an (Format hc1, lib/healthConnect/format.ts)." },
    { status: 405 },
  );
}
