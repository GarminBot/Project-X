// Lesepfad des Tresors fuer den Coach (get_health_samples, lib/healthSamplesTool.ts).
//
// Der Tresor haelt 190 Typen, von denen nur 15 eine eigene Spalte haben
// (abbildung.ts). Fuer alles andere — Handgelenktemperatur, Atemfrequenz,
// Laufdynamik, Symptome, Blutdruck — gibt es KEINE Projektion, und soll es
// auch nicht geben: eine Spalte je Typ waere die Tabelle, die niemand pflegt.
// Stattdessen liest der Coach hier gezielt, wenn der Athlet fragt.
//
// Drei Fragen, drei Funktionen:
//   typenMitDaten   welche Typen hat dieser Athlet ueberhaupt (aus sync_state)
//   stundenFuer     Stundenwerte fuer Hochfrequenz-Typen (healthkit_series —
//                   die Rohwerte verfallen nach 30 Tagen, die Stunden nicht)
//   samplesFuer     Rohzeilen fuer alles andere (Tageswerte, Category,
//                   Korrelationen, Workouts, Merkmale)
//
// Alles nach Athlet gefiltert, nichts geschrieben.

import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { healthkitSamples, healthkitSeries, healthkitSyncState } from "@/db/schema";

export type TypMitDaten = { type: string; count: number; lastSeenAt: Date | null };

export async function typenMitDaten(userId: string): Promise<TypMitDaten[]> {
  const rows = await db
    .select({ type: healthkitSyncState.type, count: healthkitSyncState.count, lastSeenAt: healthkitSyncState.lastSeenAt })
    .from(healthkitSyncState)
    .where(and(eq(healthkitSyncState.userId, userId), sql`${healthkitSyncState.lastSeenAt} is not null`))
    .orderBy(desc(healthkitSyncState.lastSeenAt));
  return rows.map((r) => ({ type: r.type, count: r.count, lastSeenAt: r.lastSeenAt }));
}

export type StundenZeile = { hourStart: Date; min: number | null; max: number | null; avg: number | null; sum: number | null; count: number; unit: string | null };

export async function stundenFuer(userId: string, type: string, von: Date, bis: Date): Promise<StundenZeile[]> {
  return db
    .select({
      hourStart: healthkitSeries.hourStart,
      min: healthkitSeries.min,
      max: healthkitSeries.max,
      avg: healthkitSeries.avg,
      sum: healthkitSeries.sum,
      count: healthkitSeries.count,
      unit: healthkitSeries.unit,
    })
    .from(healthkitSeries)
    .where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, type), gte(healthkitSeries.hourStart, von), lte(healthkitSeries.hourStart, bis)))
    .orderBy(asc(healthkitSeries.hourStart));
}

export type SampleZeile = {
  startAt: Date;
  endAt: Date;
  value: number | null;
  unit: string | null;
  categoryValue: number | null;
  sourceName: string | null;
  metadata: Record<string, unknown> | null;
  skipReason: string | null;
};

export async function samplesFuer(userId: string, type: string, von: Date, bis: Date, limit: number): Promise<SampleZeile[]> {
  return db
    .select({
      startAt: healthkitSamples.startAt,
      endAt: healthkitSamples.endAt,
      value: healthkitSamples.value,
      unit: healthkitSamples.unit,
      categoryValue: healthkitSamples.categoryValue,
      sourceName: healthkitSamples.sourceName,
      metadata: healthkitSamples.metadata,
      skipReason: healthkitSamples.skipReason,
    })
    .from(healthkitSamples)
    .where(and(eq(healthkitSamples.userId, userId), eq(healthkitSamples.type, type), gte(healthkitSamples.endAt, von), lte(healthkitSamples.startAt, bis)))
    .orderBy(desc(healthkitSamples.startAt))
    .limit(limit);
}

/**
 * Rohzeilen MEHRERER Typen in einem Zeitfenster — fuer die Verknuepfung mit
 * einer Einheit (lib/healthkit/einheitVerknuepfung.ts). Eine Abfrage statt
 * einer je Typ. Uebersprungene Zeilen (skip_reason, D3) bleiben draussen.
 */
export async function samplesImFenster(
  userId: string,
  types: readonly string[],
  von: Date,
  bis: Date,
): Promise<(SampleZeile & { type: string })[]> {
  if (types.length === 0) return [];
  return db
    .select({
      type: healthkitSamples.type,
      startAt: healthkitSamples.startAt,
      endAt: healthkitSamples.endAt,
      value: healthkitSamples.value,
      unit: healthkitSamples.unit,
      categoryValue: healthkitSamples.categoryValue,
      sourceName: healthkitSamples.sourceName,
      metadata: healthkitSamples.metadata,
      skipReason: healthkitSamples.skipReason,
    })
    .from(healthkitSamples)
    .where(
      and(
        eq(healthkitSamples.userId, userId),
        inArray(healthkitSamples.type, [...types]),
        gte(healthkitSamples.startAt, von),
        lte(healthkitSamples.startAt, bis),
        sql`${healthkitSamples.skipReason} is null`,
      ),
    )
    .orderBy(asc(healthkitSamples.startAt))
    .limit(5000);
}
