// Die Ablage fuer Garmins Pushes (Tabelle garmin_push_eingang) — nur Datenbank.
//
// Ablauf: der Empfaenger legt ab und antwortet, danach nimmt ein Lauf die Zeilen
// der Reihe nach heraus, verarbeitet und loescht sie (lib/garminPush.ts). Bricht
// er ab, verfaellt die Reservierung, und der naechste Takt macht weiter.

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, deletedActivities, garminPushEingang, healthkitSamples, healthMetrics, type GarminActivityDetail } from "@/db/schema";
import { mitMeldung } from "./einheitDetail";
import type { ZyklusMeldung } from "./garminPushDaten";
import { GARMIN_TRESOR_PRAEFIX } from "./garminWeg";
import { shiftIsoDate } from "./time";

/** Danach gilt ein abgebrochener Lauf als tot. Laenger als jede Function laeuft. */
const RESERVIERT_MS = 6 * 60 * 1000;
/** Nach so vielen Fehlschlaegen bleibt die Zeile liegen, bis sie verfaellt. */
export const MAX_VERSUCHE = 8;
/** So lange liegt eine unverarbeitbare Zeile zur Ansicht. Es sind Gesundheitsdaten, nicht laenger. */
const AUFBEWAHRUNG_TAGE = 14;

export type EingangsZeile = typeof garminPushEingang.$inferSelect;

export async function legeInEingang(zeilen: { userId: string; art: string; inhalt: Record<string, unknown>[]; kennung?: string | null }[]): Promise<void> {
  if (zeilen.length === 0) return;
  await db.insert(garminPushEingang).values(zeilen.map((z) => ({ ...z, kennung: z.kennung ?? null })));
}

/**
 * Die naechste faellige Zeile dieses Athleten, fuer DIESEN Lauf reserviert.
 *
 * Aufzeichnungen nach den Meldungen: sie ergaenzen eine Einheit, die ihre
 * eigene Meldung erst anlegt. Der Verlauf je Viertelstunde ganz am Schluss: er
 * kommt in vielen Stuecken, und auf ihn wartet niemand, auf die Rueckmeldung
 * zum Training schon. Sonst in der Reihenfolge des Eintreffens, denn bei Garmin
 * gilt die spaetere Fassung.
 */
export async function nimmNaechste(userId: string): Promise<EingangsZeile | null> {
  const verfallen = new Date(Date.now() - RESERVIERT_MS);
  const frei = or(isNull(garminPushEingang.beanspruchtAm), lt(garminPushEingang.beanspruchtAm, verfallen));
  const kandidat = db
    .select({ id: garminPushEingang.id })
    .from(garminPushEingang)
    .where(
      and(
        eq(garminPushEingang.userId, userId),
        lte(garminPushEingang.naechsterVersuchAm, sql`now()`),
        lt(garminPushEingang.versuche, MAX_VERSUCHE),
        frei,
      ),
    )
    .orderBy(
      sql`case when ${garminPushEingang.art} = 'activityFiles' then 1 when ${garminPushEingang.art} in ('epochs', 'allDayRespiration', 'pulseox') then 2 else 0 end`,
      asc(garminPushEingang.empfangenAm),
    )
    .limit(1)
    .for("update", { skipLocked: true });
  // "=" und nicht "in": bei "in" fuehrt Postgres die Auswahl je nach Plan fuer
  // jede Zeile neu aus. Dann reserviert EIN Griff alle wartenden Zeilen, heraus
  // kommt nur die erste, und die uebrigen stehen sechs Minuten still.
  const [zeile] = await db
    .update(garminPushEingang)
    .set({ beanspruchtAm: sql`now()` })
    .where(sql`${garminPushEingang.id} = ${kandidat}`)
    .returning();
  return zeile ?? null;
}

/** In wie vielen Millisekunden die naechste freie Zeile faellig wird — null, wenn keine wartet. */
export async function naechsteIn(userId: string): Promise<number | null> {
  const [z] = await db
    .select({ am: garminPushEingang.naechsterVersuchAm })
    .from(garminPushEingang)
    .where(and(eq(garminPushEingang.userId, userId), isNull(garminPushEingang.beanspruchtAm), lt(garminPushEingang.versuche, MAX_VERSUCHE)))
    .orderBy(asc(garminPushEingang.naechsterVersuchAm))
    .limit(1);
  return z ? Math.max(0, new Date(z.am).getTime() - Date.now()) : null;
}

export async function ausEingangLoeschen(id: string): Promise<void> {
  await db.delete(garminPushEingang).where(eq(garminPushEingang.id, id));
}

/**
 * Verarbeitet, aber die Zeile bleibt als Merker: "diese Einheit hat der Athlet
 * bearbeitet". Ohne Inhalt, und sie verfaellt mit den uebrigen
 * (AUFBEWAHRUNG_TAGE) — laenger, als Garmin eine Lieferung wiederholt.
 */
export async function alsMerkerBehalten(id: string): Promise<void> {
  await db.update(garminPushEingang).set({ inhalt: [], versuche: MAX_VERSUCHE, beanspruchtAm: null, fehler: null }).where(eq(garminPushEingang.id, id));
}

/**
 * Nur eine GESPEICHERTE Bearbeitung zaehlt. Wartet sie noch, darf die
 * urspruengliche Fassung hinein und wird danach ueberschrieben; waere sie
 * endgueltig gescheitert, fehlte die Einheit sonst ganz.
 */
export async function istBearbeitet(userId: string, kennung: string): Promise<boolean> {
  const [z] = await db
    .select({ id: garminPushEingang.id })
    .from(garminPushEingang)
    .where(
      and(
        eq(garminPushEingang.userId, userId),
        eq(garminPushEingang.art, "manuallyUpdatedActivities"),
        eq(garminPushEingang.kennung, kennung),
        gte(garminPushEingang.versuche, MAX_VERSUCHE),
        isNull(garminPushEingang.fehler),
      ),
    )
    .limit(1);
  return z != null;
}

/** Spaeter nochmal. `zaehlt: false`, wenn nichts schiefging (Garmin bittet um eine Pause). */
export async function vertageEingang(id: string, versuche: number, fehler: string, opts: { pauseMs?: number; zaehlt?: boolean } = {}): Promise<void> {
  const zaehlt = opts.zaehlt !== false;
  // 2, 4, 8 … Minuten: ein kurzer Aussetzer ist beim naechsten Takt vorbei,
  // acht Versuche decken rund acht Stunden.
  const pause = opts.pauseMs ?? 2 ** (versuche + 1) * 60_000;
  await db
    .update(garminPushEingang)
    .set({
      versuche: zaehlt ? versuche + 1 : versuche,
      naechsterVersuchAm: new Date(Date.now() + pause),
      beanspruchtAm: null,
      fehler: fehler.slice(0, 500),
    })
    .where(eq(garminPushEingang.id, id));
}

/**
 * Die geladene Aufzeichnung sichern, BEVOR sie gelesen wird: Garmin gibt jede
 * genau einmal heraus. Haengt dieselbe Uhr an zwei Konten, bekommt sie auch das
 * andere — dessen eigener Abruf liefe ins Leere.
 */
export async function sichereDatei(userIds: string[], kennung: string, datei: Buffer): Promise<void> {
  await db
    .update(garminPushEingang)
    .set({ datei })
    .where(and(inArray(garminPushEingang.userId, userIds), eq(garminPushEingang.art, "activityFiles"), eq(garminPushEingang.kennung, kennung)));
}

/** Frisch nachsehen, ob das andere Konto die Datei inzwischen abgelegt hat. */
export async function leseDatei(id: string): Promise<Buffer | null> {
  const [z] = await db.select({ datei: garminPushEingang.datei }).from(garminPushEingang).where(eq(garminPushEingang.id, id)).limit(1);
  return z?.datei ?? null;
}

/**
 * Beim Trennen: was noch wartet, gehoert zu einer Verbindung, die es nicht mehr
 * gibt. Mit `art` nur diese — fuer eine Einwilligung, die widerrufen wurde.
 */
export async function leereEingang(userId: string, art?: string): Promise<void> {
  await db.delete(garminPushEingang).where(and(eq(garminPushEingang.userId, userId), art ? eq(garminPushEingang.art, art) : undefined));
}

/** Im Hintergrund-Takt. Wirft nie. */
export async function raeumeGarminEingang(): Promise<void> {
  try {
    const grenze = new Date(Date.now() - AUFBEWAHRUNG_TAGE * 24 * 60 * 60 * 1000);
    await db.delete(garminPushEingang).where(lt(garminPushEingang.empfangenAm, grenze));
  } catch (err) {
    console.error("raeumeGarminEingang:", err instanceof Error ? err.message : err);
  }
}

// ── Die Einheit, zu der eine Aufzeichnung gehoert ───────────────────────────

export type GarminZeile = { externalId: string; type: string; title: string; startedAt: string | null; garminDetail: unknown; garminDetailAt: Date | null };

const SPALTEN = {
  externalId: activities.externalId,
  type: activities.type,
  title: activities.title,
  startedAt: activities.startedAt,
  garminDetail: activities.garminDetail,
  garminDetailAt: activities.garminDetailAt,
};

export async function leseGarminEinheit(userId: string, externalId: string): Promise<GarminZeile | null> {
  const [z] = await db
    .select(SPALTEN)
    .from(activities)
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId), eq(activities.source, "Garmin")))
    .limit(1);
  return z ? { ...z, externalId } : null;
}

/** Alle Garmin-Einheiten eines Tages — fuer die Teile eines Triathlons. */
export async function leseGarminEinheitenAm(userId: string, tage: string[]): Promise<GarminZeile[]> {
  const zeilen = await db
    .select(SPALTEN)
    .from(activities)
    .where(and(eq(activities.userId, userId), inArray(activities.date, tage), eq(activities.source, "Garmin")));
  return zeilen.flatMap((z) => (z.externalId ? [{ ...z, externalId: z.externalId }] : []));
}

/** Hat der Athlet diese Einheit bei uns geloescht? Dann kommt auch ihre Aufzeichnung nicht zurueck. */
export async function istGeloescht(userId: string, externalId: string): Promise<boolean> {
  const [z] = await db
    .select({ id: deletedActivities.externalId })
    .from(deletedActivities)
    .where(and(eq(deletedActivities.userId, userId), eq(deletedActivities.externalId, externalId)))
    .limit(1);
  return Boolean(z);
}

/** Wie fertig Garmin die gespeicherten Naechte gewertet hat, je Tag. */
export async function leseSchlafStatus(userId: string, tage: string[]): Promise<Map<string, string | null>> {
  if (tage.length === 0) return new Map();
  const zeilen = await db
    .select({ date: healthMetrics.date, status: healthMetrics.sleepStatus })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, "Garmin"), inArray(healthMetrics.date, tage)));
  return new Map(zeilen.map((z) => [z.date, z.status]));
}

/**
 * Geraet, hoechster Puls und Frequenz aus der Meldung zur Einheit ablegen. Sie
 * kommt auch nach der Aufzeichnung noch einmal (umbenannt, bearbeitet): was
 * dann schon ausgewertet ist, bleibt stehen (mitMeldung, lib/einheitDetail.ts).
 */
export async function merkeMeldung(userId: string, externalId: string, eckwerte: GarminActivityDetail): Promise<void> {
  const diese = and(eq(activities.userId, userId), eq(activities.externalId, externalId), eq(activities.source, "Garmin"));
  await db.transaction(async (tx) => {
    const [z] = await tx.select({ detail: activities.garminDetail }).from(activities).where(diese).limit(1).for("update");
    const neu = z ? mitMeldung(z.detail, eckwerte) : null;
    if (neu) await tx.update(activities).set({ garminDetail: neu }).where(diese);
  });
}

/** "Nachgesehen, es gibt keine Aufzeichnung" — ohne ein vorhandenes Detail anzufassen. */
export async function schliesseOhneDetail(userId: string, externalId: string): Promise<void> {
  await db
    .update(activities)
    .set({ garminDetailAt: new Date() })
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId), eq(activities.source, "Garmin"), isNull(activities.garminDetailAt)));
}

// ── Zyklus ──────────────────────────────────────────────────────────────────

/** Naeher beieinander beginnen keine zwei Perioden: dann hat sie den Beginn verschoben. */
const KORREKTUR_TAGE = 10;
/** So lange nach dem Termin gilt eine eingetragene Schwangerschaft noch. */
const NACH_TERMIN_TAGE = 21;

/**
 * Den Zyklus-Stand aus Garmin ablegen. Der Aufrufer hat die Einwilligung
 * geprueft (hatZyklusEinwilligung).
 *
 * Der Beginn steht als erfasste Blutung in health_metrics, genau EIN Tag: wie
 * lange sie dauerte, gibt Garmin nicht weiter. Die Schwangerschaft liegt bei
 * denselben Eintraegen aus Apple Health (lib/zyklusMarker.ts), damit der
 * Widerruf beide mit einem Griff loescht.
 */
export async function merkeZyklus(userId: string, z: ZyklusMeldung): Promise<void> {
  const kennung = `${GARMIN_TRESOR_PRAEFIX}schwangerschaft`;
  const mitternacht = (tag: string) => new Date(`${tag}T00:00:00Z`);
  if (z.schwanger) {
    const werte = {
      family: "category",
      type: "HKCategoryTypeIdentifierPregnancy",
      startAt: mitternacht(z.schwanger.von),
      endAt: mitternacht(shiftIsoDate(z.schwanger.bis, NACH_TERMIN_TAGE)),
      sourceName: "Garmin",
    };
    await db
      .insert(healthkitSamples)
      .values({ userId, hkUuid: kennung, ...werte })
      .onConflictDoUpdate({ target: [healthkitSamples.userId, healthkitSamples.hkUuid], set: werte });
    return;
  }
  // Nicht (mehr) schwanger: der Eintrag endet, statt zu verschwinden. Bis der
  // Zyklus wieder laeuft, ist sein Ausbleiben kein Warnzeichen (schwangerBis,
  // lib/reds.ts). Gestern statt jetzt: heute gilt er schon nicht mehr.
  await db
    .update(healthkitSamples)
    .set({ endAt: sql`least(${healthkitSamples.endAt}, now() - interval '1 day')` })
    .where(and(eq(healthkitSamples.userId, userId), eq(healthkitSamples.hkUuid, kennung)));
  if (!z.beginn) return;
  await db
    .update(healthMetrics)
    .set({ menstrualFlow: null })
    .where(
      and(
        eq(healthMetrics.userId, userId),
        eq(healthMetrics.source, "Garmin"),
        isNotNull(healthMetrics.menstrualFlow),
        ne(healthMetrics.date, z.beginn),
        gte(healthMetrics.date, shiftIsoDate(z.beginn, -KORREKTUR_TAGE)),
        lte(healthMetrics.date, z.stand),
      ),
    );
  // "unbekannt" heisst: Blutung erfasst, Staerke offen (lib/reds.ts).
  await db
    .insert(healthMetrics)
    .values({ userId, source: "Garmin", date: z.beginn, menstrualFlow: "unbekannt" })
    .onConflictDoUpdate({ target: [healthMetrics.userId, healthMetrics.date, healthMetrics.source], set: { menstrualFlow: "unbekannt" } });
}

/** Der Sekundenverlauf der Einheit, in derselben Form wie bei der Sync-App (activities.workout_series). */
export async function speichereVerlauf(userId: string, externalId: string, verlauf: NonNullable<(typeof activities.$inferSelect)["workoutSeries"]>): Promise<void> {
  await db
    .update(activities)
    .set({ workoutSeries: verlauf })
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId), eq(activities.source, "Garmin")));
}
