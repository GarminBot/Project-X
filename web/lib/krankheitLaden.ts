// Die Krankheitslage eines Athleten, frisch aus der Datenbank — fuer alle Stellen,
// die die Gesundheitstage nicht ohnehin geladen haben (Plan-Werkzeug, Netz, /plan,
// Waechter, log_health_metric). Bis zum 22.12.2026 lud jede davon drei Tage selbst;
// seit eine Krankheit offen bleibt, bis er sich gesund meldet, reicht das nicht mehr.
//
// Eigene schlanke Abfrage statt getHealthMetrics ueber 60 Tage: gebraucht wird nur das
// Tagesdetail, nicht Schlafphasen und Herzfrequenz jeder Quelle. Zusammengefuehrt wird
// nichts — krankheitAus nimmt mehrere Zeilen je Tag.

import { and, eq, gte, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { healthMetrics } from "@/db/schema";
import { krankheitAus, OFFEN_HOECHSTENS_TAGE, type KrankheitsLage } from "./krankheit";
import { shiftIsoDate } from "./time";

/** `bis`: letzter sichtbarer Tag, wenn das Konto nicht alles sieht (SichtOpts, lib/repo.ts). */
export async function ladeKrankheitsLage(userId: string, heute: string, opts: { bis?: string | null } = {}): Promise<KrankheitsLage> {
  const bis = opts.bis && opts.bis < heute ? opts.bis : heute;
  const tage = await db
    .select({ date: healthMetrics.date, tagesDetail: healthMetrics.tagesDetail })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        gte(healthMetrics.date, shiftIsoDate(heute, -OFFEN_HOECHSTENS_TAGE)),
        lte(healthMetrics.date, bis),
        isNotNull(healthMetrics.tagesDetail),
      ),
    );
  return krankheitAus(tage, heute);
}
