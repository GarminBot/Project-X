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

// Token entweder aus dem Authorization-Header (bisheriger Weg) ODER aus dem
// token-Query-Parameter. Grund für die Erweiterung: in der iOS-Kurzbefehle-App
// ist das Setzen eines Headers plus JSON-Body die mit Abstand fummeligste
// Stelle der Einrichtung. Mit Token und Werten in der URL genügt EINE Aktion
// ("Inhalt der URL abrufen") ohne Header und ohne Body.
async function resolveUserId(req: Request, url: URL): Promise<string | null> {
  const headerToken = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const token = headerToken ?? url.searchParams.get("token") ?? undefined;
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return (await getUserIdByExternalId("apple_health", tokenHash)) ?? null;
}

function numberParam(url: URL, name: string): number | null {
  const raw = url.searchParams.get(name);
  if (raw == null || raw.trim() === "") return null;
  // Kurzbefehle liefert Dezimalzahlen je nach Geräte-Sprache mit Komma.
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// GET-Variante für die Kurzbefehle-Automatisierung: alle Werte als
// Query-Parameter, kein Header, kein Body. Beispiel:
//   .../ingest?token=XXX&date=2026-07-26&sleepHours=7.5&restingHr=48
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await resolveUserId(req, url);
  if (!userId) return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });

  // Ohne Datum: heutiges Datum annehmen — die Automatisierung läuft morgens
  // für die vergangene Nacht, und ein fehlendes Datum soll den Nutzer nicht
  // mit einem Fehler zurücklassen.
  const date = url.searchParams.get("date")?.trim() || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "date muss YYYY-MM-DD sein." }, { status: 400 });
  }

  const item = {
    date,
    sleepHours: numberParam(url, "sleepHours"),
    restingHr: numberParam(url, "restingHr"),
    hrv: numberParam(url, "hrv"),
    bodyBattery: numberParam(url, "bodyBattery"),
  };
  if (item.sleepHours == null && item.restingHr == null && item.hrv == null && item.bodyBattery == null) {
    return Response.json({ error: "Mindestens ein Messwert nötig (sleepHours, restingHr, hrv, bodyBattery)." }, { status: 400 });
  }

  await upsertHealthMetrics(userId, "Apple Health", [item]);
  return Response.json({ ok: true, saved: 1, date });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const userId = await resolveUserId(req, url);
  if (!userId) {
    return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });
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
