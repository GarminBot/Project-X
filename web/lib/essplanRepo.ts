// Datenschicht des Wochen-Ernaehrungsplans (lib/essplan.ts).
//
// Eigenes Modul statt lib/repo.ts (6'500 Zeilen), mit derselben Regel: jede
// Funktion nimmt die userId entgegen und liest oder schreibt nur Zeilen dieses
// Athleten.
//
// Welcher Plan gilt, entscheidet EINE Funktion (ladeAktuellenEssplan): der
// juengste Starttag, der heute einschliesst. Seite, Coach-Kontext, Werkzeug und
// Versand lesen alle ueber sie — zwei Regeln fuer "der aktuelle Plan" waeren
// zwei Antworten, sobald sich Plaene ueberlappen (Versandtag geaendert, von
// Hand neu erstellt).

import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, ernaehrungsplaene, type EssplanGrundlage, type EssplanInhalt, type EssplanSpur, type ErnaehrungVorlieben, type TextVorliebe } from "@/db/schema";
import { ohneDoppeltenWettkampf, VERSANDTAGE, verschiebe, type GespeicherterPlan } from "./essplan";
import { VORWOCHEN_PLAENE, VORWOCHEN_TAGE, type VorwochenPlan } from "./essplanVielfalt";
import { ladeTextVorlieben } from "./repo";
import { ohneVorlieben, portionOhneTrinkmenge } from "./textVorlieben";

export type EssplanZeile = GespeicherterPlan & { id: string; quelle: string; anweisung: string | null };

/**
 * Was er in keinem Text lesen will, faellt beim Lesen weg (lib/textVorlieben.ts, R-136): der gespeicherte
 * Plan bleibt ganz, und wer die Vorliebe zuruecknimmt, hat alles wieder. Was eingekauft und gekocht wird,
 * behaelt seine Mengen: «5 l Milch» ist kein Rat zum Trinken.
 */
export function inhaltNachVorlieben(p: EssplanInhalt, vorlieben: readonly TextVorliebe[]): EssplanInhalt {
  if (vorlieben.length === 0) return p;
  const rat = (s: string) => ohneVorlieben(s, vorlieben);
  const menge = (s: string) => ohneVorlieben(s, vorlieben.filter((v) => v !== "trinkmengen"));
  const portion = (m: EssplanInhalt["tage"][number]["mahlzeiten"][number]) => (vorlieben.includes("trinkmengen") ? menge(portionOhneTrinkmenge(m.portion, m.gericht)) : menge(m.portion));
  return {
    tage: p.tage.map((t) => ({
      ...t,
      fokus: rat(t.fokus),
      ...(t.vorkochen ? { vorkochen: menge(t.vorkochen) } : {}),
      mahlzeiten: t.mahlzeiten.map((m) => ({ ...m, gericht: menge(m.gericht), portion: portion(m), ...(m.zeitpunkt ? { zeitpunkt: rat(m.zeitpunkt) } : {}), ...(m.fuerAlle ? { fuerAlle: menge(m.fuerAlle) } : {}) })),
    })),
    einkaufsliste: p.einkaufsliste.map((k) => ({ kategorie: menge(k.kategorie), artikel: k.artikel.map((a) => ({ name: menge(a.name), menge: a.menge })) })),
    tipps: p.tipps.map(rat),
  };
}

/** Dasselbe fuer die gerechnete Trinkmenge je Tag: auch der Schreiber des Plans bekommt sie dann nicht. */
export const grundlageNachVorlieben = (g: EssplanGrundlage, vorlieben: readonly TextVorliebe[]): EssplanGrundlage =>
  vorlieben.includes("trinkmengen") ? { ...g, tage: (g?.tage ?? []).map((t) => ({ ...t, trinkenMinMl: null, trinkenMaxMl: null })) } : g;

function zeile(r: typeof ernaehrungsplaene.$inferSelect, vorlieben: readonly TextVorliebe[]): EssplanZeile {
  const grundlage = grundlageNachVorlieben(r.grundlage, vorlieben);
  return {
    id: r.id,
    start: r.startDatum,
    inhalt: inhaltNachVorlieben(r.inhalt, vorlieben),
    // Plaene vor dem 24.09.2026 nennen einen Wettkampf doppelt, wenn die
    // Einheit des Tages er selbst ist — hier gelesen, damit Seite, Coach und
    // Werkzeug dieselbe Zeile sehen (lib/essplan.ts, ohneDoppeltenWettkampf).
    grundlage: { ...grundlage, tage: (grundlage?.tage ?? []).map((t) => ({ ...t, training: typeof t.training === "string" ? ohneDoppeltenWettkampf(t.training) : t.training })) },
    erstelltAm: r.erstelltAm,
    geaendertAm: r.geaendertAm ?? null,
    quelle: r.quelle,
    anweisung: r.anweisung ?? null,
  };
}

/** Der Plan, der heute gilt — oder null. */
export async function ladeAktuellenEssplan(userId: string, heute: string): Promise<EssplanZeile | null> {
  const [r] = await db
    .select()
    .from(ernaehrungsplaene)
    .where(
      and(
        eq(ernaehrungsplaene.userId, userId),
        lte(ernaehrungsplaene.startDatum, heute),
        // Text-Vergleich reicht: ISO-Tage sortieren lexikalisch richtig.
        gte(ernaehrungsplaene.startDatum, verschiebe(heute, -6)),
      ),
    )
    .orderBy(desc(ernaehrungsplaene.startDatum))
    .limit(1);
  return r ? zeile(r, await ladeTextVorlieben(userId)) : null;
}

/**
 * Die letzten Plaene bis und mit diesem Starttag — fuer die Abwechslung
 * (lib/essplanVielfalt.ts): was darin stand, soll der neue Plan nicht
 * wiederholen. Ein Plan fuer DENSELBEN Starttag zaehlt mit: wer neu
 * erstellt, will etwas anderes als das, was er ersetzt. Hoechstens drei
 * Wochen zurueck — ein Plan von vor drei Monaten ist keine Vorwoche.
 */
export async function ladeVorwochenPlaene(userId: string, start: string): Promise<VorwochenPlan[]> {
  const rows = await db
    .select({ start: ernaehrungsplaene.startDatum, inhalt: ernaehrungsplaene.inhalt })
    .from(ernaehrungsplaene)
    .where(
      and(
        eq(ernaehrungsplaene.userId, userId),
        lte(ernaehrungsplaene.startDatum, start),
        gte(ernaehrungsplaene.startDatum, verschiebe(start, -VORWOCHEN_TAGE)),
      ),
    )
    .orderBy(desc(ernaehrungsplaene.startDatum))
    .limit(VORWOCHEN_PLAENE);
  return rows;
}

/** Liegt fuer genau diesen Starttag schon ein Plan? */
export async function ladeEssplanFuerStart(userId: string, start: string): Promise<EssplanZeile | null> {
  const [r] = await db
    .select()
    .from(ernaehrungsplaene)
    .where(and(eq(ernaehrungsplaene.userId, userId), eq(ernaehrungsplaene.startDatum, start)))
    .limit(1);
  return r ? zeile(r, await ladeTextVorlieben(userId)) : null;
}

/**
 * Speichert einen neuen Plan. Fuer denselben Starttag ERSETZT er den alten
 * (Unique auf user_id + start_datum) — ein zweiter Plan fuer dieselbe Woche
 * waere eine zweite Wahrheit.
 */
export async function speichereEssplan(
  userId: string,
  p: { start: string; inhalt: EssplanInhalt; grundlage: EssplanGrundlage; quelle: string; anweisung?: string | null },
): Promise<EssplanZeile> {
  const jetzt = new Date();
  const [r] = await db
    .insert(ernaehrungsplaene)
    .values({
      userId,
      startDatum: p.start,
      inhalt: p.inhalt,
      grundlage: p.grundlage,
      quelle: p.quelle,
      anweisung: p.anweisung?.trim() || null,
      erstelltAm: jetzt,
    })
    .onConflictDoUpdate({
      target: [ernaehrungsplaene.userId, ernaehrungsplaene.startDatum],
      set: {
        inhalt: p.inhalt,
        grundlage: p.grundlage,
        quelle: p.quelle,
        anweisung: p.anweisung?.trim() || null,
        erstelltAm: jetzt,
        geaendertAm: null,
      },
    })
    .returning();
  return zeile(r, await ladeTextVorlieben(userId));
}

/** Der Coach hat eine Mahlzeit getauscht — nur der Inhalt aendert sich. */
export async function aendereEssplanInhalt(userId: string, id: string, inhalt: EssplanInhalt): Promise<boolean> {
  const r = await db
    .update(ernaehrungsplaene)
    .set({ inhalt, geaendertAm: new Date() })
    .where(and(eq(ernaehrungsplaene.id, id), eq(ernaehrungsplaene.userId, userId)))
    .returning({ id: ernaehrungsplaene.id });
  return r.length > 0;
}

/**
 * Fuehrt die Spur fort, statt sie zu ersetzen — `angebotAm` darf nicht
 * verschwinden, weil ein Plan-Lauf `status` setzt. Im selben UPDATE
 * zusammengefuehrt (jsonb ||), damit zwei gleichzeitige Laeufe sich nicht
 * gegenseitig ein Feld wegschreiben.
 */
export async function merkeEssplanSpur(userId: string, teil: EssplanSpur): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ essplanSpur: sql`coalesce(${athleteProfiles.essplanSpur}, '{}'::jsonb) || ${JSON.stringify(teil)}::jsonb` })
    .where(eq(athleteProfiles.userId, userId));
}

/**
 * Merkt den Wunsch fuer den naechsten Plan (manage_meal_plan wunsch) — oder
 * loescht ihn mit `null`. Ersetzt einen frueheren ganz.
 */
export async function merkeWunsch(userId: string, wunsch: { text: string; am: string } | null): Promise<void> {
  await merkeEssplanSpur(userId, { wunsch });
}

/**
 * Leert den gemerkten Wunsch, wenn er noch DERSELBE ist, den der Plan gelesen
 * hat. Ein Plan braucht 1-3 Minuten; sagt der Athlet in der Zeit etwas Neues,
 * gehoert das in den naechsten Plan und darf hier nicht verschwinden.
 */
export async function leereWunsch(userId: string, gelesen: { text: string; am: string }): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ essplanSpur: sql`${athleteProfiles.essplanSpur} || '{"wunsch": null}'::jsonb` })
    .where(
      and(
        eq(athleteProfiles.userId, userId),
        sql`${athleteProfiles.essplanSpur} -> 'wunsch' ->> 'text' = ${gelesen.text}`,
        sql`${athleteProfiles.essplanSpur} -> 'wunsch' ->> 'am' = ${gelesen.am}`,
      ),
    );
}

/** Versandtag und Angaben — beide optional, geschrieben wird nur, was kommt. */
export async function speichereEssplanEinstellung(
  userId: string,
  p: { versandtag?: string | null; vorlieben?: ErnaehrungVorlieben },
): Promise<void> {
  const set: Partial<typeof athleteProfiles.$inferInsert> = {};
  if (p.versandtag !== undefined) set.essplanVersandtag = p.versandtag;
  if (p.vorlieben !== undefined) set.ernaehrungVorlieben = p.vorlieben;
  if (Object.keys(set).length === 0) return;
  await db.update(athleteProfiles).set(set).where(eq(athleteProfiles.userId, userId));
}

export type EssplanKandidat = {
  userId: string;
  versandtag: string | null;
  timezone: string;
  coachIntroCompleted: boolean;
  setupCompletedAt: Date | null;
  spur: EssplanSpur | null;
};

/**
 * Wer fuer den Cron-Durchgang in Frage kommt: eingerichtet, und entweder mit
 * einem Versandtag oder noch nie gefragt (das Angebot). Eine Abfrage fuer
 * alle, danach nur noch Rechnung — an den allermeisten Ticks ist bei niemandem
 * etwas faellig.
 *
 * BEWUSST NICHT getUserIdsForBackgroundWork: die verlangt eine
 * Geraeteverbindung. Ein Ernaehrungsplan braucht keine Uhr, und ausgerechnet
 * wer nichts verbunden hat, soll vom Angebot auch erfahren.
 */
export async function leseEssplanKandidaten(): Promise<EssplanKandidat[]> {
  const rows = await db
    .select({
      userId: athleteProfiles.userId,
      versandtag: athleteProfiles.essplanVersandtag,
      timezone: athleteProfiles.timezone,
      coachIntroCompleted: athleteProfiles.coachIntroCompleted,
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      spur: athleteProfiles.essplanSpur,
    })
    .from(athleteProfiles)
    .where(
      and(
        eq(athleteProfiles.coachIntroCompleted, true),
        or(isNull(athleteProfiles.essplanVersandtag), inArray(athleteProfiles.essplanVersandtag, [...VERSANDTAGE])),
      ),
    );
  return rows.map((r) => ({ ...r, setupCompletedAt: r.setupCompletedAt ?? null, spur: r.spur ?? null }));
}
