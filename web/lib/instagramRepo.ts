// Instagram-Beitraege — die Datenbank (Tabelle instagram_beitraege, Migration 0115).
//
// Jeder Uebergang ist ein bedingtes UPDATE auf den Status, den er erwartet:
// gemeldet wird nur, was "neu" ist, entschieden nur, was "gemeldet" ist,
// weggenommen nur, was "frei" ist. Zwei gleichzeitige Tipps oder ein Takt
// neben einem Tipp aendern so nie dasselbe zweimal.
//
// Was nicht (mehr) gezeigt wird, verliert Name, Link und Beschreibung
// (OHNE_PERSON). Es bleibt die Kennung von Instagram — damit derselbe Beitrag
// nicht noch einmal gemeldet wird — und, bis die Dateien aus dem Repo sind,
// der Vermerk `website`.

import { and, asc, eq, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings, instagramBeitraege } from "@/db/schema";
import { artAus, auszug, BESCHRIFTUNG_MAX, istNutzername, istVerschwunden, normalisiereLink, type Status } from "./instagram";

export type BeitragRow = typeof instagramBeitraege.$inferSelect;

/** Was eine Suche ueber einen Beitrag weiss (lib/marketing/plattformen/meta.ts MarkierterBeitrag, ohne die Bildadresse). */
export type Gefunden = { mediaId: string; mediaType: string | null; nutzer: string | null; permalink: string | null; beschriftung: string | null; zeit: string | null };

const OHNE_PERSON = { nutzer: null, permalink: null, beschriftung: null } as const;
/** Wer noch im Spiel ist: gemeldet werden kann, entschieden werden kann oder gezeigt wird. */
const AKTIV: Status[] = ["neu", "gemeldet", "frei"];

/**
 * Was eine Suche fand. Neue Beitraege legt sie an (Status "neu") — nur mit
 * gueltigem Namen, Link und Art, sonst koennte die Website ihn nie zeigen.
 * Bekannte, die noch im Spiel sind, bekommen zuletzt_gesehen_am, verlieren
 * vermisst_seit und uebernehmen einen geaenderten Instagram-Namen (der Link
 * haengt nicht am Namen, die Anzeige schon).
 */
export async function merkeGefundene(liste: Gefunden[], jetzt: Date): Promise<{ neu: number }> {
  const brauchbar = liste
    .map((b) => ({ b, art: artAus(b.mediaType), link: normalisiereLink(b.permalink) }))
    .filter((x) => x.art && x.link && istNutzername(x.b.nutzer) && x.b.mediaId);
  if (!brauchbar.length) return { neu: 0 };
  const angelegt = await db
    .insert(instagramBeitraege)
    .values(
      brauchbar.map(({ b, art, link }) => {
        const zeit = b.zeit ? new Date(b.zeit) : null;
        return {
          mediaId: b.mediaId,
          nutzer: b.nutzer,
          permalink: link,
          art: art as string,
          beschriftung: auszug(b.beschriftung, BESCHRIFTUNG_MAX),
          veroeffentlichtAm: zeit && !Number.isNaN(zeit.getTime()) ? zeit : null,
          gefundenAm: jetzt,
          zuletztGesehenAm: jetzt,
        };
      }),
    )
    .onConflictDoNothing({ target: instagramBeitraege.mediaId })
    .returning({ id: instagramBeitraege.id });
  const ids = brauchbar.map(({ b }) => b.mediaId);
  await db
    .update(instagramBeitraege)
    .set({ zuletztGesehenAm: jetzt, vermisstSeit: null })
    .where(and(inArray(instagramBeitraege.mediaId, ids), inArray(instagramBeitraege.status, AKTIV)));
  // Umbenannt? Einzeln — es sind wenige, und ein Name gehoert genau einer Zeile.
  const bekannt = await db
    .select({ id: instagramBeitraege.id, mediaId: instagramBeitraege.mediaId, nutzer: instagramBeitraege.nutzer })
    .from(instagramBeitraege)
    .where(and(inArray(instagramBeitraege.mediaId, ids), inArray(instagramBeitraege.status, AKTIV)));
  const nameVon = new Map(brauchbar.map(({ b }) => [b.mediaId, b.nutzer as string]));
  for (const z of bekannt) {
    const neuerName = nameVon.get(z.mediaId);
    if (neuerName && neuerName !== z.nutzer) {
      await db
        .update(instagramBeitraege)
        .set({ nutzer: neuerName })
        .where(and(eq(instagramBeitraege.id, z.id), inArray(instagramBeitraege.status, AKTIV)));
    }
  }
  return { neu: angelegt.length };
}

/**
 * Nach einer VOLLSTAENDIGEN Suche: wer im Spiel ist und fehlt, wird vermisst;
 * wer schon seit einer frueheren Suche fehlt (istVerschwunden), ist weg —
 * Markierung entfernt, Beitrag geloescht oder privat. Gibt die Weggefallenen
 * zurueck, wie sie VOR dem Wegnehmen waren (fuer die Nachricht an den Inhaber).
 */
export async function pruefeFehlende(gefundenIds: string[], jetzt: Date): Promise<BeitragRow[]> {
  const fehlend = await db
    .select()
    .from(instagramBeitraege)
    .where(and(inArray(instagramBeitraege.status, AKTIV), gefundenIds.length ? notInArray(instagramBeitraege.mediaId, gefundenIds) : sql`true`));
  const weg: BeitragRow[] = [];
  for (const z of fehlend) {
    if (!z.vermisstSeit) {
      await db.update(instagramBeitraege).set({ vermisstSeit: jetzt }).where(and(eq(instagramBeitraege.id, z.id), isNull(instagramBeitraege.vermisstSeit)));
      continue;
    }
    if (!istVerschwunden(z, jetzt)) continue;
    const [r] = await db
      .update(instagramBeitraege)
      .set({ status: "entfernt", entferntAm: jetzt, entferntGrund: "instagram", ...OHNE_PERSON })
      .where(and(eq(instagramBeitraege.id, z.id), eq(instagramBeitraege.status, z.status)))
      .returning({ id: instagramBeitraege.id });
    if (r) weg.push(z);
  }
  return weg;
}

/** Was auf seine Meldung wartet — die aeltesten zuerst. */
export async function meldeKandidaten(): Promise<BeitragRow[]> {
  return db.select().from(instagramBeitraege).where(eq(instagramBeitraege.status, "neu")).orderBy(asc(instagramBeitraege.gefundenAm));
}

/** Beansprucht die Meldung: neu → gemeldet, genau einmal. null = schon gemeldet (oder nicht mehr im Spiel). */
export async function beanspruecheMeldung(id: string, jetzt: Date): Promise<BeitragRow | null> {
  const [r] = await db
    .update(instagramBeitraege)
    .set({ status: "gemeldet", gemeldetAm: jetzt })
    .where(and(eq(instagramBeitraege.id, id), eq(instagramBeitraege.status, "neu")))
    .returning();
  return r ?? null;
}

/** Der Versand scheiterte: zurueck auf "neu", der naechste Takt versucht es wieder. */
export async function gibMeldungFrei(id: string): Promise<void> {
  await db
    .update(instagramBeitraege)
    .set({ status: "neu", gemeldetAm: null })
    .where(and(eq(instagramBeitraege.id, id), eq(instagramBeitraege.status, "gemeldet"), isNull(instagramBeitraege.telegram)));
}

export async function merkeMeldung(id: string, telegram: unknown): Promise<void> {
  await db.update(instagramBeitraege).set({ telegram: telegram as never }).where(eq(instagramBeitraege.id, id));
}

export async function beitragPerId(id: string): Promise<BeitragRow | null> {
  const [r] = await db.select().from(instagramBeitraege).where(eq(instagramBeitraege.id, id)).limit(1);
  return r ?? null;
}

/**
 * Der Entscheid des Inhabers: gemeldet → frei oder nicht, genau einmal.
 * "nicht" verliert dabei Name, Link und Beschreibung. null = schon entschieden.
 */
export async function entscheide(id: string, wie: "frei" | "nicht", jetzt: Date): Promise<boolean> {
  const r = await db
    .update(instagramBeitraege)
    .set({ status: wie, entschiedenAm: jetzt, ...(wie === "nicht" ? OHNE_PERSON : {}) })
    .where(and(eq(instagramBeitraege.id, id), eq(instagramBeitraege.status, "gemeldet")))
    .returning({ id: instagramBeitraege.id });
  return r.length > 0;
}

/** „Von der Website nehmen“: frei → entfernt, ohne Person. Die Dateien nimmt die naechste Veroeffentlichung aus dem Repo. */
export async function nimmVonWebsite(id: string, jetzt: Date): Promise<boolean> {
  const r = await db
    .update(instagramBeitraege)
    .set({ status: "entfernt", entferntAm: jetzt, entferntGrund: "inhaber", ...OHNE_PERSON })
    .where(and(eq(instagramBeitraege.id, id), eq(instagramBeitraege.status, "frei")))
    .returning({ id: instagramBeitraege.id });
  return r.length > 0;
}

/** Was die Website betrifft: alles Freigegebene und alles, dessen Bilder noch im Repo liegen. */
export async function zeilenFuerWebsite(): Promise<BeitragRow[]> {
  return db
    .select()
    .from(instagramBeitraege)
    .where(or(eq(instagramBeitraege.status, "frei"), isNotNull(instagramBeitraege.website)));
}

/**
 * Nach einem Commit: welche Bilder einer Zeile im Repo liegen (null = keine
 * mehr). Gesetzt wird der Vermerk auch, wenn die Zeile waehrenddessen
 * weggenommen wurde — gerade dann: nur so findet die naechste
 * Veroeffentlichung die Dateien und nimmt sie wieder heraus.
 */
export async function merkeWebsite(id: string, website: unknown): Promise<void> {
  await db.update(instagramBeitraege).set({ website: website as never }).where(eq(instagramBeitraege.id, id));
}

// ── DIE LAGE (fuer /admin/marketing/einstellungen) ──────────────────────────

/** Die letzte Suche — der Takt schreibt sie (lib/instagramFreigabe.ts). */
export const SUCHE_SETTINGS_ID = "instagram-suche";

export type SucheStand = {
  am: string;
  /** "ok" | "wartet" (Meta nicht verbunden) | "fehler" */
  ergebnis: "ok" | "wartet" | "fehler";
  text: string;
  gefunden?: number;
  vollstaendig?: boolean;
};

export async function merkeSuche(s: SucheStand): Promise<void> {
  await db
    .insert(engineSettings)
    // `as never` wie bei den anderen Zeilen: die Spalte ist auf EngineSettings typisiert, haelt aber mehrere Zeilen.
    .values({ id: SUCHE_SETTINGS_ID, settings: s as never, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: s as never, updatedAt: new Date() } });
}

export type InstagramLage = {
  suche: SucheStand | null;
  zahlen: Record<Status, number>;
  /** Freigegeben, aber das Bild liegt noch nicht im Repo (holt der naechste Takt). */
  ohneBild: number;
};

export async function instagramLage(): Promise<InstagramLage> {
  const [s] = await db.select({ s: engineSettings.settings }).from(engineSettings).where(eq(engineSettings.id, SUCHE_SETTINGS_ID)).limit(1);
  const zeilen = await db
    .select({ status: instagramBeitraege.status, n: sql<number>`count(*)::int` })
    .from(instagramBeitraege)
    .groupBy(instagramBeitraege.status);
  const zahlen: Record<Status, number> = { neu: 0, gemeldet: 0, frei: 0, nicht: 0, entfernt: 0 };
  for (const z of zeilen) if (z.status in zahlen) zahlen[z.status as Status] = z.n;
  const [o] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(instagramBeitraege)
    .where(and(eq(instagramBeitraege.status, "frei"), isNull(instagramBeitraege.website)));
  return { suche: (s?.s as SucheStand | undefined) ?? null, zahlen, ohneBild: o?.n ?? 0 };
}
