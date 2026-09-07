// Sync-Endpunkt der iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md, Phase 1).
//
// POST /api/connections/apple-health/sync
//   Authorization: Bearer <persoenliches Token>   (oder "token" im Rumpf)
//   Rumpf: Format v1, siehe lib/healthkit/batch.ts
//
// Der Endpunkt ist idempotent ueber Apples UUID — die App darf denselben
// Batch beliebig oft schicken (Outbox-Wiederholung nach einem Abbruch). Was
// sie NICHT darf: ihren Anker fortschreiben, bevor die Antwort da ist.
//
// Getrennt vom Kurzbefehl-Ingest (../ingest), weil dort ein toleranter
// Feldnamen-Parser fuer fremde Apps sitzt. Hier bestimmen wir beide Enden;
// eine unbekannte Kennung ist ein Fehler mit Grund in der Antwort, kein
// Rateversuch. Auth ist dieselbe (SHA-256 des Tokens in connections.externalId).

import { createHash } from "node:crypto";
import { getUserIdByExternalId } from "@/lib/repo";
import { parseSyncBatch } from "@/lib/healthkit/batch";
import { verarbeiteSyncBatch } from "@/lib/healthkit/verarbeite";

import { gunzipSync } from "node:zlib";

export const runtime = "nodejs";
// 300 statt 60 (Pro): ein Sicherheitsnetz fuer grosse Erst-Syncs. Die Arbeit
// selbst ist seit verdichteStunden schnell — vorher liefen drei Abfragen je
// Stunde in den 60er-Deckel, und die App sah nur "Zeitueberschreitung".
export const maxDuration = 300;

/** Vercels Grenze fuer Anfragekoerper liegt bei ~4.5 MB; die App teilt bei 2 MB. */
const MAX_BYTES = 4_000_000;

async function userIdAus(req: Request, bodyToken: unknown): Promise<string | null> {
  const header = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const token = header ?? (typeof bodyToken === "string" ? bodyToken : undefined);
  if (!token?.trim()) return null;
  const hash = createHash("sha256").update(token.trim()).digest("hex");
  return (await getUserIdByExternalId("apple_health", hash)) ?? null;
}

export async function POST(req: Request) {
  const laenge = Number(req.headers.get("content-length") ?? "0");
  if (laenge > MAX_BYTES) {
    return Response.json({ error: `Batch zu gross (${laenge} Bytes) — die App teilt bei 2 MB.` }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(await rumpfText(req));
  } catch {
    return Response.json({ error: "Rumpf ist kein gueltiges JSON." }, { status: 400 });
  }
  const userId = await userIdAus(req, (body as { token?: unknown } | null)?.token);
  if (!userId) return Response.json({ error: "Ungueltiges oder fehlendes Token." }, { status: 401 });

  const geparst = parseSyncBatch(body);
  if (!geparst.ok) return Response.json({ error: geparst.fehler }, { status: 400 });

  try {
    const antwort = await verarbeiteSyncBatch(userId, geparst.batch, geparst.abgelehnt);
    return Response.json(antwort);
  } catch (err) {
    // Nichts Halbes bestaetigen: die App behaelt ihren Anker und schickt den
    // Batch erneut — der Endpunkt ist idempotent, das ist der ganze Sinn.
    console.error(`HealthKit-Sync fuer ${userId} gescheitert:`, err);
    return Response.json({ error: "Verarbeitung fehlgeschlagen — bitte erneut schicken." }, { status: 500 });
  }
}

// Entpackt hoechstens so viel — ein Stueck der App ist per Konstruktion
// hoechstens 2 MB JSON; alles darueber ist kein Batch, sondern eine Bombe.
const MAX_ENTPACKT = 12_000_000;

/**
 * Die App schickt den Rumpf seit dem 07.09.2026 gzip-gepackt (rund ein
 * Zehntel der Groesse — 20 MB je Erst-Sync-Lauf waren fuer Mobilfunk zu viel).
 * Erkannt an den Magic Bytes, nicht am Header: ein Proxy koennte den Header
 * abstreifen oder den Rumpf schon entpackt haben. Ungepackt geht weiterhin.
 */
async function rumpfText(req: Request): Promise<string> {
  const roh = new Uint8Array(await req.arrayBuffer());
  const gzip = roh.length > 2 && roh[0] === 0x1f && roh[1] === 0x8b;
  return new TextDecoder().decode(gzip ? gunzipSync(roh, { maxOutputLength: MAX_ENTPACKT }) : roh);
}

export function GET() {
  return Response.json(
    { error: "Dieser Endpunkt nimmt nur POST mit dem Batch der Sync-App an (Format v1, lib/healthkit/batch.ts)." },
    { status: 405 },
  );
}
