// Die Krankheitslage eines Athleten, frisch aus der Datenbank — fuer alle Stellen,
// die die Gesundheitstage nicht ohnehin geladen haben (Plan-Werkzeug, Netz, /plan,
// Waechter, log_health_metric). Bis zum 22.12.2026 lud jede davon drei Tage selbst;
// seit eine Krankheit offen bleibt, bis er sich gesund meldet, reicht das nicht mehr.
//
// Eigene schlanke Abfrage statt getHealthMetrics ueber 60 Tage: gebraucht wird nur das
// Tagesdetail, nicht Schlafphasen und Herzfrequenz jeder Quelle. Zusammengefuehrt wird
// nichts — krankheitAus nimmt mehrere Zeilen je Tag.
//
// Was aelter ist als das Fenster, kommt nur dazu, wenn dort etwas zur Krankheit steht: eine
// offene Krankheit endet nicht dadurch, dass Zeit vergeht (R-122).

import { and, eq, gte, isNotNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { healthMetrics, type TagesDetail } from "@/db/schema";
import { krankheitAus, KRANKHEIT_FENSTER_TAGE, krankheitsTage, OFFEN_AB, type KrankheitsLage } from "./krankheit";
import { shiftIsoDate, todayIsoZurich } from "./time";

export type KrankheitsTag = { date: string; tagesDetail: TagesDetail | null };

const SPALTEN = { date: healthMetrics.date, tagesDetail: healthMetrics.tagesDetail };

/**
 * Die Krankheitstage VOR dem Fenster der letzten 60 Tage — fuer alle, die ihre Gesundheitstage
 * schon geladen haben (buildAthleteContext, lib/briefing.ts, lib/plan.ts). Vor OFFEN_AB blieb nichts
 * offen; bis Mitte Februar 2027 kostet das deshalb keine Abfrage.
 */
export async function ladeKrankheitsVorgeschichte(userId: string, heute = todayIsoZurich(), opts: { bis?: string | null } = {}): Promise<KrankheitsTag[]> {
  const vor = shiftIsoDate(heute, -KRANKHEIT_FENSTER_TAGE);
  if (vor <= OFFEN_AB) return [];
  return db
    .select(SPALTEN)
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        gte(healthMetrics.date, OFFEN_AB),
        lt(healthMetrics.date, vor),
        ...(opts.bis ? [lte(healthMetrics.date, opts.bis)] : []),
        sql`jsonb_exists_any(${healthMetrics.tagesDetail}, array['symptome', 'koerpertempC', 'symptomfrei', 'gesundGemeldetAm', 'arztAbgeklaert'])`,
      ),
    );
}

/** Die Tage mit einem Krankheitszeichen in den letzten `tage` Tagen bis und mit heute, aus allen Quellen. */
export async function ladeKrankheitsTage(userId: string, heute: string, tage: number): Promise<string[]> {
  return krankheitsTage(
    await db
      .select(SPALTEN)
      .from(healthMetrics)
      .where(
        and(
          eq(healthMetrics.userId, userId),
          gte(healthMetrics.date, shiftIsoDate(heute, 1 - tage)),
          lte(healthMetrics.date, heute),
          isNotNull(healthMetrics.tagesDetail),
        ),
      ),
  );
}

/**
 * `bis`: letzter sichtbarer Tag, wenn das Konto nicht alles sieht (SichtOpts, lib/repo.ts).
 * `dazu`: Tage, die noch nicht gespeichert sind: «was waere, wenn» vor einem Eintrag.
 */
export async function ladeKrankheitsLage(userId: string, heute: string, opts: { bis?: string | null; dazu?: KrankheitsTag[] } = {}): Promise<KrankheitsLage> {
  const bis = opts.bis && opts.bis < heute ? opts.bis : heute;
  const [tage, vorher] = await Promise.all([
    db
      .select(SPALTEN)
      .from(healthMetrics)
      .where(
        and(
          eq(healthMetrics.userId, userId),
          gte(healthMetrics.date, shiftIsoDate(heute, -KRANKHEIT_FENSTER_TAGE)),
          lte(healthMetrics.date, bis),
          isNotNull(healthMetrics.tagesDetail),
        ),
      ),
    ladeKrankheitsVorgeschichte(userId, heute, opts),
  ]);
  return krankheitAus([...tage, ...vorher, ...(opts.dazu ?? [])], heute);
}
