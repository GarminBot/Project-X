// Ingest-Endpunkt für Apple Health — da HealthKit keine Web-OAuth-API bietet,
// schickt eine iOS-Kurzbefehle-Automatisierung (siehe /verbindungen für die
// Anleitung) Gesundheitsdaten hierher, authentifiziert mit dem persönlichen
// Token aus lib/actions.ts connectAppleHealthAction().
//
// Erwarteter Body: ein Objekt ODER {"items": [Objekt, ...]}, jedes Objekt:
// { "date": "YYYY-MM-DD", "sleepHours"?: number, "restingHr"?: number,
//   "hrv"?: number, "bodyBattery"?: number }

import { createHash } from "node:crypto";
import { getUserIdByExternalId, upsertHealthMetrics } from "@/lib/repo";

export const runtime = "nodejs";

type IngestItem = {
  date: string;
  sleepHours?: number | null;
  restingHr?: number | null;
  hrv?: number | null;
  bodyBattery?: number | null;
};

function isValidItem(x: unknown): x is IngestItem {
  if (!x || typeof x !== "object") return false;
  const item = x as Record<string, unknown>;
  return typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date);
}

export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  const token = auth?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return Response.json({ error: "Fehlender Authorization: Bearer <token>-Header." }, { status: 401 });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const userId = await getUserIdByExternalId("apple_health", tokenHash);
  if (!userId) {
    return Response.json({ error: "Ungültiges Token." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Ungültiges JSON." }, { status: 400 });
  }

  const raw = Array.isArray((body as { items?: unknown })?.items) ? (body as { items: unknown[] }).items : [body];
  const items = raw.filter(isValidItem);
  if (items.length === 0) {
    return Response.json({ error: "Kein gültiges Item mit 'date' (YYYY-MM-DD) gefunden." }, { status: 400 });
  }

  await upsertHealthMetrics(
    userId,
    "Apple Health",
    items.map((i) => ({
      date: i.date,
      sleepHours: i.sleepHours ?? null,
      restingHr: i.restingHr ?? null,
      hrv: i.hrv ?? null,
      bodyBattery: i.bodyBattery ?? null,
    })),
  );

  return Response.json({ ok: true, saved: items.length });
}
