// Eigene Folien aus der Datenbank (marketing_bilder) — fuer die oeffentliche
// Bild-Route. Bewusst ein eigenes, schmales Modul: die Route laedt sonst ueber
// lib/marketing/arbeiter.ts den halben Coach (Lagebild, Werkzeuge, Modelle),
// nur um ein PNG zu lesen.

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingBilder } from "@/db/schema";
import type { Format } from "./bilder";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Das PNG einer eigenen Folie — nur im Format, fuer das es hochgeladen wurde. */
export async function ladeEigenesBild(id: string, format: Format): Promise<Buffer | null> {
  if (!UUID.test(id)) return null;
  const [b] = await db.select({ png: marketingBilder.png }).from(marketingBilder).where(and(eq(marketingBilder.id, id), eq(marketingBilder.format, format))).limit(1);
  return b?.png ?? null;
}

/** So lange bleibt eine eigene Folie liegen, die nirgends verwendet wird. */
export const BILDER_UNBENUTZT_TAGE = 30;

/**
 * Loescht eigene Folien, die nach BILDER_UNBENUTZT_TAGE an keiner Aktion,
 * keinem Kreativ-Vorschlag und keinem veroeffentlichten Inhalt haengen —
 * sonst waechst marketing_bilder ohne Ende (Pruefung vom 10.10.2026).
 *
 * Ausdrueckliches SQL mit Aliasen: in einer Drizzle-Abfrage ueber eine
 * Tabelle rendert sql`` die Spalte ohne Tabellennamen, und die korrelierte
 * Unterabfrage verglich dann eine Spalte mit sich selbst (Erinnerung
 * „Drizzle: Spalte ohne Tabelle“).
 */
export async function raeumeBilderAuf(jetzt = new Date()): Promise<number> {
  const grenze = new Date(jetzt.getTime() - BILDER_UNBENUTZT_TAGE * 86_400_000);
  const r = await db.execute(sql`
    delete from marketing_bilder b
    where b.created_at < ${grenze}
      and not exists (select 1 from marketing_aktionen a where a.nutzlast::text like '%' || b.id::text || '%')
      and not exists (select 1 from marketing_wissen w where w.daten::text like '%' || b.id::text || '%')
      and not exists (select 1 from marketing_inhalte i where i.daten::text like '%' || b.id::text || '%')
    returning b.id`);
  return r.rows.length;
}
