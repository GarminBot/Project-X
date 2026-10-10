// Eigene Folien aus der Datenbank (marketing_bilder) — fuer die oeffentliche
// Bild-Route. Bewusst ein eigenes, schmales Modul: die Route laedt sonst ueber
// lib/marketing/arbeiter.ts den halben Coach (Lagebild, Werkzeuge, Modelle),
// nur um ein PNG zu lesen.

import { and, eq } from "drizzle-orm";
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
