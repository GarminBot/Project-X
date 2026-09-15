// Oeffentlicher Gesundheits-Endpunkt fuer das Uptime-Monitoring.
//
// Was er prueft und was "down" heisst, steht in lib/health.ts. Hier nur die
// zwei Messungen (Datenbank-Ping mit Frist, Alter des letzten externen
// Cron-Ticks) und die Antwort. Kein next/server-Import, damit die Route im
// Test-Runner ausfuehrbar bleibt (tests/health.test.mjs).
//
// Bewusst KEIN Rate-Limit und KEINE Sitzung: der Dienst kommt ohne Cookie,
// und ein `select 1` je Aufruf ist die billigste Abfrage, die es gibt. Was
// die Antwort NICHT enthaelt, steht im Kopf von lib/health.ts.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { TAKT_GRENZE_MIN, alterMinuten, lesePuls } from "@/lib/heartbeat";
import { DB_FRIST_MS, bewerteHealth, type Health } from "@/lib/health";

export const runtime = "nodejs";
export const maxDuration = 15;
export const dynamic = "force-dynamic";

async function pingDb(): Promise<{ ok: boolean; ms: number | null }> {
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Datenbank antwortet nicht innerhalb der Frist")), DB_FRIST_MS);
      }),
    ]);
    return { ok: true, ms: Date.now() - t0 };
  } catch (err) {
    console.error("/api/health: Datenbank-Ping fehlgeschlagen:", err instanceof Error ? err.message : err);
    return { ok: false, ms: Date.now() - t0 };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function messen(): Promise<Health> {
  const dbStand = await pingDb();
  // lesePuls faengt seine Fehler selbst und liefert dann null — bei toter
  // Datenbank steht der Takt damit als "unbekannt", nicht als Absturz.
  const [tick, version] = dbStand.ok ? await Promise.all([lesePuls("tick-extern"), lesePuls("version")]) : [null, null];
  return bewerteHealth({
    dbOk: dbStand.ok,
    dbMs: dbStand.ms,
    taktAlterMin: alterMinuten(tick),
    taktGrenzeMin: TAKT_GRENZE_MIN,
    version: version?.note ?? null,
  });
}

const KOPF = { "cache-control": "no-store" };

export async function GET() {
  const h = await messen();
  return Response.json(h, { status: h.http, headers: KOPF });
}

export async function HEAD() {
  const h = await messen();
  return new Response(null, { status: h.http, headers: KOPF });
}
