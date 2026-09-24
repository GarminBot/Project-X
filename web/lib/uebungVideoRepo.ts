// Die gemeinsame Videowahl in der Datenbank — alles, was uebung_videos und
// uebung_video_urteile anfasst, steht hier und nur hier. Die Regel, welches
// Video gilt, steht in lib/uebungVideoWahl.ts (rein).
//
// uebung_videos hat KEINEN Personenbezug (Sperre und Wahl am Video, sie
// ueberleben jede Kontoloeschung); uebung_video_urteile ist persoenlich und
// geht mit dem Konto. Schreibende Funktionen nehmen einen Ausfuehrer, damit
// lib/uebungVideoKern.ts mehrere Schritte in EINE Transaktion legen kann.

import { and, eq, gt, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { uebungVideoUrteile, uebungVideos } from "@/db/schema";
import { kuratiertesVideo } from "./uebungVideos";
import type { VideoLage } from "./uebungVideoWahl";

export type Urteil = "gesehen" | "abgelehnt" | "gewaehlt";

/** db selbst oder eine laufende Transaktion. */
export type Ausfuehrer = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Videos und "gesehen"-Zaehlung zu den Schluesseln — zwei Abfragen, egal wie viele. */
export async function ladeVideoLage(schluessel: string[], ex: Ausfuehrer = db): Promise<VideoLage> {
  if (schluessel.length === 0) return { videos: [], gesehen: [] };
  const [videos, gesehen] = await Promise.all([
    ex
      .select({
        schluessel: uebungVideos.schluessel,
        videoId: uebungVideos.videoId,
        titel: uebungVideos.titel,
        kanal: uebungVideos.kanal,
        gewaehltAm: uebungVideos.gewaehltAm,
        gesperrtAm: uebungVideos.gesperrtAm,
      })
      .from(uebungVideos)
      .where(inArray(uebungVideos.schluessel, schluessel)),
    ex
      .select({
        schluessel: uebungVideoUrteile.schluessel,
        videoId: uebungVideoUrteile.videoId,
        athleten: sql<number>`count(distinct ${uebungVideoUrteile.userId})::int`,
      })
      .from(uebungVideoUrteile)
      .where(and(inArray(uebungVideoUrteile.schluessel, schluessel), eq(uebungVideoUrteile.urteil, "gesehen")))
      .groupBy(uebungVideoUrteile.schluessel, uebungVideoUrteile.videoId),
  ]);
  return {
    videos: videos.map((v) => ({
      schluessel: v.schluessel,
      videoId: v.videoId,
      titel: v.titel,
      kanal: v.kanal,
      gewaehltAm: v.gewaehltAm,
      gesperrt: v.gesperrtAm !== null,
    })),
    gesehen,
  };
}

/**
 * Wie ladeVideoLage, aber ohne zu werfen: /plan darf an den Videos nie
 * scheitern. null heisst "nur die Liste" (lib/uebungVideoWahl.ts mitVideoWahl).
 */
export async function ladeVideoLageSicher(schluessel: string[]): Promise<VideoLage | null> {
  try {
    return await ladeVideoLage(schluessel);
  } catch (err) {
    console.error("uebungVideos: Lage nicht lesbar, zeige die Liste:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** Ein Urteil, je Athlet hoechstens einmal. Ein erneutes fuehrt Grund und Zeit nach. */
export async function merkeUrteil(
  userId: string,
  schluessel: string,
  videoId: string,
  urteil: Urteil,
  grund: string | null = null,
  ex: Ausfuehrer = db,
): Promise<void> {
  await ex
    .insert(uebungVideoUrteile)
    .values({ userId, schluessel, videoId, urteil, grund })
    .onConflictDoUpdate({
      target: [uebungVideoUrteile.userId, uebungVideoUrteile.schluessel, uebungVideoUrteile.videoId, uebungVideoUrteile.urteil],
      set: { grund, erstelltAm: sql`now()` },
    });
}

/** Das eigene Urteil zuruecknehmen — nur das eigene. */
export async function loescheUrteil(userId: string, schluessel: string, videoId: string, urteil: Urteil, ex: Ausfuehrer = db): Promise<number> {
  const r = await ex
    .delete(uebungVideoUrteile)
    .where(
      and(
        eq(uebungVideoUrteile.userId, userId),
        eq(uebungVideoUrteile.schluessel, schluessel),
        eq(uebungVideoUrteile.videoId, videoId),
        eq(uebungVideoUrteile.urteil, urteil),
      ),
    )
    .returning({ id: uebungVideoUrteile.id });
  return r.length;
}

/** Wer (mit noch bestehendem Konto) hat dieses Video bei dieser Uebung abgelehnt? */
export async function ablehnendeAthleten(schluessel: string, videoId: string, ex: Ausfuehrer = db): Promise<string[]> {
  const rows = await ex
    .select({ userId: uebungVideoUrteile.userId })
    .from(uebungVideoUrteile)
    .where(
      and(eq(uebungVideoUrteile.schluessel, schluessel), eq(uebungVideoUrteile.videoId, videoId), eq(uebungVideoUrteile.urteil, "abgelehnt")),
    );
  return rows.map((r) => r.userId);
}

/** Sperren: diese Uebung zeigt das Video niemandem mehr. Legt die Zeile an, wenn es sie nicht gibt. */
export async function sperreVideo(
  schluessel: string,
  videoId: string,
  titel: string,
  kanal: string,
  grund: string,
  ex: Ausfuehrer = db,
): Promise<void> {
  await ex
    .insert(uebungVideos)
    .values({ schluessel, videoId, titel, kanal, gesperrtAm: sql`now()`, sperrGrund: grund })
    .onConflictDoUpdate({
      target: [uebungVideos.schluessel, uebungVideos.videoId],
      set: { gesperrtAm: sql`now()`, sperrGrund: grund },
    });
}

/** Die Sperre aufheben. */
export async function entsperreVideo(schluessel: string, videoId: string, ex: Ausfuehrer = db): Promise<void> {
  await ex
    .update(uebungVideos)
    .set({ gesperrtAm: null, sperrGrund: null })
    .where(and(eq(uebungVideos.schluessel, schluessel), eq(uebungVideos.videoId, videoId)));
}

/** Ein gewaehltes Video — die juengste Wahl gewinnt (lib/uebungVideoWahl.ts). */
export async function merkeWahl(schluessel: string, videoId: string, titel: string, kanal: string, ex: Ausfuehrer = db): Promise<void> {
  await ex
    .insert(uebungVideos)
    .values({ schluessel, videoId, titel, kanal, gewaehltAm: sql`now()` })
    .onConflictDoUpdate({
      target: [uebungVideos.schluessel, uebungVideos.videoId],
      set: { titel, kanal, gewaehltAm: sql`now()` },
    });
}

/** Gehoert das Video zu dieser Uebung — aus der Liste oder von einem Athleten gewaehlt? */
export async function istBekanntesVideo(schluessel: string, videoId: string): Promise<boolean> {
  if (kuratiertesVideo(schluessel)?.id === videoId) return true;
  const [r] = await db
    .select({ id: uebungVideos.id })
    .from(uebungVideos)
    .where(and(eq(uebungVideos.schluessel, schluessel), eq(uebungVideos.videoId, videoId), isNotNull(uebungVideos.gewaehltAm)))
    .limit(1);
  return Boolean(r);
}

/**
 * Wie oft hat der Athlet in den letzten 24 Stunden gesperrt oder gewaehlt?
 * Die Grenze schuetzt alle anderen: beides wirkt sofort fuer jeden.
 */
export async function eingriffeLetzteStunden(userId: string, stunden = 24): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(uebungVideoUrteile)
    .where(
      and(
        eq(uebungVideoUrteile.userId, userId),
        ne(uebungVideoUrteile.urteil, "gesehen"),
        gt(uebungVideoUrteile.erstelltAm, sql`now() - make_interval(hours => ${stunden})`),
      ),
    );
  return r?.n ?? 0;
}
