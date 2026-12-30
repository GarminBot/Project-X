// Der Tages-Schnappschuss (garmin_metrics) aus Garmins Pushes.
//
// Der alte Weg fragt alles auf einmal ab und schreibt die Zeile ganz. Die Pushes
// bringen dieselben Werte einzeln und zu verschiedenen Zeiten: Schritte und
// Stress mehrmals am Tag, VO2max nur, wenn er sich aendert. Deshalb wird hier
// ergaenzt statt ersetzt. `tag` und `verlauf` setzen sich selbst aus vielen
// Meldungen zusammen, ihre Regel steht in lib/garminTag.ts.
//
// ── WERTE, DIE LANGE GELTEN ────────────────────────────────────────────────
// Coach und Engines lesen nur den NEUESTEN Tag. Ein VO2max vom Montag waere am
// Dienstag weg, sobald die ersten Schritte eine neue Zeile anlegen. Diese Werte
// wandern deshalb in die neueste Zeile mit, samt dem Tag, von dem sie stammen
// (langsamSeit): nur so ueberschreibt ein nachgelieferter alter Wert keinen neuen.

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { garminMetrics } from "@/db/schema";
import type { SchnappschussTeil } from "./garminPushDaten";
import { legeTagZusammen, legeVerlaufZusammen, type GarminTag, type GarminTagVerlauf } from "./garminTag";

const LANGSAM = [
  "vo2maxRunning",
  "vo2maxCycling",
  "fitnessAge",
  "weightKg",
  "muskelKg",
  "knochenKg",
  "wasserPct",
  "ftpWatts",
  "lactateThresholdHr",
] as const;
type Langsam = (typeof LANGSAM)[number];
type Payload = Record<string, unknown> & {
  langsamSeit?: Partial<Record<Langsam, string>>;
  /** Wie viele Sekunden des Tages die gespeicherten Tageswerte abdecken. */
  tagReichtBisSek?: number;
  tag?: GarminTag;
  verlauf?: GarminTagVerlauf;
};

/**
 * @returns die langsamen Felder, deren neuer Wert jetzt der juengste ist — nur
 *          die darf der Aufrufer weiterreichen (Schwellen ins Profil).
 *          null: `reichtBisSek` ist kuerzer als das Gespeicherte, also eine
 *          aeltere Fassung desselben Tages. Dann wird nichts geaendert.
 */
export async function ergaenzeSchnappschuss(
  userId: string,
  date: string,
  teil: SchnappschussTeil & { ftpWatts?: number; lactateThresholdHr?: number },
  opts: { reichtBisSek?: number } = {},
): Promise<Langsam[] | null> {
  const werte = Object.entries(teil).filter(([, v]) => v != null);
  if (werte.length === 0) return [];
  const { leererSnapshot } = await import("./garminMetrics");
  return db.transaction(async (tx) => {
    // Zwei Pushes desselben Athleten kommen oft zugleich an.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`garmin-schnappschuss:${userId}`}))`);
    const [neueste] = await tx.select().from(garminMetrics).where(eq(garminMetrics.userId, userId)).orderBy(desc(garminMetrics.date)).limit(1);
    const vorhanden =
      neueste?.date === date
        ? neueste
        : (await tx.select().from(garminMetrics).where(and(eq(garminMetrics.userId, userId), eq(garminMetrics.date, date))).limit(1))[0];

    const istNeuester = !neueste || neueste.date <= date;
    const payload: Payload = vorhanden ? { ...(vorhanden.payload as Payload) } : { ...(leererSnapshot(date) as unknown as Payload) };
    if (opts.reichtBisSek) {
      if ((payload.tagReichtBisSek ?? 0) > opts.reichtBisSek) return null;
      payload.tagReichtBisSek = opts.reichtBisSek;
    }
    const seit: Partial<Record<Langsam, string>> = { ...payload.langsamSeit };
    if (!vorhanden && istNeuester && neueste) {
      const alt = neueste.payload as Payload;
      for (const f of LANGSAM) {
        if (alt[f] == null) continue;
        payload[f] = alt[f];
        seit[f] = alt.langsamSeit?.[f] ?? neueste.date;
      }
    }
    for (const [k, v] of werte) {
      if (k === "tag") payload.tag = legeTagZusammen(payload.tag, v as GarminTag);
      else if (k === "verlauf") payload.verlauf = legeVerlaufZusammen(payload.verlauf, v as GarminTagVerlauf);
      else payload[k] = v;
      if ((LANGSAM as readonly string[]).includes(k)) seit[k as Langsam] = date;
    }
    if (Object.keys(seit).length > 0) payload.langsamSeit = seit;
    await tx
      .insert(garminMetrics)
      .values({ userId, date, payload })
      .onConflictDoUpdate({ target: [garminMetrics.userId, garminMetrics.date], set: { payload, fetchedAt: new Date() } });

    const langsam = werte.filter(([k]) => (LANGSAM as readonly string[]).includes(k)) as [Langsam, unknown][];
    if (istNeuester) return langsam.map(([k]) => k);

    // Nachgelieferter aelterer Tag: in der neuesten Zeile nur ersetzen, was
    // noch aelter ist oder fehlt.
    const spaet: Payload = { ...(neueste!.payload as Payload) };
    const spaetSeit = { ...spaet.langsamSeit };
    const uebernommen: Langsam[] = [];
    for (const [k, v] of langsam) {
      const stand = spaetSeit[k] ?? (spaet[k] != null ? neueste!.date : "");
      if (stand >= date) continue;
      spaet[k] = v;
      spaetSeit[k] = date;
      uebernommen.push(k);
    }
    if (uebernommen.length > 0) {
      await tx.update(garminMetrics).set({ payload: { ...spaet, langsamSeit: spaetSeit } }).where(eq(garminMetrics.id, neueste!.id));
    }
    return uebernommen;
  });
}
