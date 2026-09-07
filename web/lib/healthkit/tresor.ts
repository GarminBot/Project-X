// Der Tresor: Schreibpfad fuer healthkit_samples, healthkit_series und
// healthkit_sync_state (db/schema.ts). Alles, was hier passiert, ist
// idempotent ueber Apples UUID — ein doppelter Upload aendert nichts, eine
// Loeschung per HKDeletedObject nimmt genau eine Zeile.
//
// Die Stundenwerte (healthkit_series) werden NICHT inkrementell gerechnet,
// sondern fuer jede beruehrte Stunde aus den Rohzeilen NEU gelesen. Das ist
// eine Abfrage mehr je Stunde — und der Grund, warum ein erneuter Upload
// derselben UUID oder eine Loeschung den Stundenwert nicht verfaelscht:
// inkrementell haette man addieren muessen, was schon drin ist.

import { and, eq, inArray, lt, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, healthkitSamples, healthkitSeries, healthkitSyncState, type WorkoutVerlauf } from "@/db/schema";
import { HK_VERFALL, HK_ZYKLUS_TYPEN, hkTyp } from "./typen";
import type { SyncSample } from "./batch";

const STUNDE_MS = 3600_000;
const SCHREIBBLOCK = 500;

/** Beginn der lokalen Stunde (Geraete-Offset) als UTC-Zeitpunkt. */
export function stundenBeginn(zeit: Date, tzOffsetMin: number): Date {
  const lokal = zeit.getTime() + tzOffsetMin * 60_000;
  const abgerundet = Math.floor(lokal / STUNDE_MS) * STUNDE_MS;
  return new Date(abgerundet - tzOffsetMin * 60_000);
}

export type Gespeichert = {
  neu: number;
  aktualisiert: number;
  uebersprungen: number;
  /** Stunden je Typ, die neu verdichtet wurden. */
  verdichtet: number;
};

/**
 * Samples ablegen. `skipReasonFuer` liefert je Sample den Grund, warum es
 * NICHT abgebildet wird (D3: Anbieter direkt verbunden) — gespeichert wird es
 * trotzdem. Die Stundenwerte lassen uebersprungene Zeilen aussen vor, sonst
 * kaeme Garmins Puls doppelt in den Schnitt.
 */
export async function speichereSamples(
  userId: string,
  samples: SyncSample[],
  opts: { tzOffsetMin: number; skipReasonFuer: (s: SyncSample) => string | null },
): Promise<Gespeichert> {
  const out: Gespeichert = { neu: 0, aktualisiert: 0, uebersprungen: 0, verdichtet: 0 };
  if (samples.length === 0) return out;

  const stunden = new Map<string, { type: string; hourStart: Date }>();
  for (let i = 0; i < samples.length; i += SCHREIBBLOCK) {
    const block = samples.slice(i, i + SCHREIBBLOCK);
    const zeilen = block.map((s) => {
      const skipReason = opts.skipReasonFuer(s);
      if (skipReason) out.uebersprungen++;
      return {
        userId,
        hkUuid: s.uuid,
        family: s.familie,
        type: s.type,
        startAt: s.start,
        endAt: s.end,
        tzOffsetMin: opts.tzOffsetMin,
        value: s.value,
        unit: s.unit,
        categoryValue: s.categoryValue,
        sourceBundle: s.sourceBundle,
        sourceName: s.sourceName,
        device: s.device,
        metadata: s.workout ? { ...(s.metadata ?? {}), workout: workoutOhneVerlauf(s) } : s.metadata,
        skipReason,
      };
    });
    const ergebnis = await db
      .insert(healthkitSamples)
      .values(zeilen)
      .onConflictDoUpdate({
        target: [healthkitSamples.userId, healthkitSamples.hkUuid],
        set: {
          family: sql`excluded.family`,
          type: sql`excluded.type`,
          startAt: sql`excluded.start_at`,
          endAt: sql`excluded.end_at`,
          tzOffsetMin: sql`excluded.tz_offset_min`,
          value: sql`excluded.value`,
          unit: sql`excluded.unit`,
          categoryValue: sql`excluded.category_value`,
          sourceBundle: sql`excluded.source_bundle`,
          sourceName: sql`excluded.source_name`,
          device: sql`excluded.device`,
          metadata: sql`excluded.metadata`,
          skipReason: sql`excluded.skip_reason`,
          receivedAt: sql`now()`,
        },
      })
      // xmax = 0 heisst: die Zeile wurde in DIESER Transaktion angelegt, nicht
      // aktualisiert. Der uebliche Postgres-Weg, neu von geaendert zu trennen.
      .returning({ neu: sql<boolean>`(xmax = 0)` });
    for (const r of ergebnis) {
      if (r.neu) out.neu++;
      else out.aktualisiert++;
    }

    for (const s of block) {
      if (hkTyp(s.type)?.klasse !== "hochfrequenz") continue;
      const h = stundenBeginn(s.start, opts.tzOffsetMin);
      stunden.set(`${s.type}|${h.toISOString()}`, { type: s.type, hourStart: h });
    }
  }

  out.verdichtet = await verdichteStunden(userId, [...stunden.values()]);
  return out;
}

function workoutOhneVerlauf(s: SyncSample): Record<string, unknown> | null {
  if (!s.workout) return null;
  const { verlauf: _verlauf, ...rest } = s.workout;
  void _verlauf;
  return rest;
}

/**
 * Eine Stunde aus den Rohzeilen neu rechnen und ablegen.
 *
 * `sum` ist NICHT die Summe ueber alle Zeilen, sondern das Maximum der
 * Summen je schreibender App: iPhone und Watch zaehlen beide Schritte, und
 * HealthKit selbst entdoppelt das nur in Statistik-Abfragen — in den
 * Rohdaten steht beides. Wer stur summiert, zaehlt jeden Schritt doppelt.
 * min/max/avg laufen ueber alle Zeilen; ein Puls ist ein Puls, egal wer ihn
 * geschrieben hat.
 */
export type StundenPaar = { type: string; hourStart: Date };

// Hoechstens so viele Paare je Anweisung: 2 Parameter je Paar, Postgres
// erlaubt 65535 — und ein einzelnes Statement soll lesbar im Log bleiben.
const PAARE_JE_ANWEISUNG = 2000;

/**
 * Alle beruehrten Stunden in EINER Anweisung neu rechnen (je Block).
 *
 * Warum nicht Stunde fuer Stunde: der erste echte Sync vom iPhone (07.09.2026)
 * brachte 2000 Rohzeilen in unter einer Sekunde in die Tabelle — und die
 * Verdichtung danach lief mit drei Abfragen je Stunde in den 60-Sekunden-
 * Deckel der Vercel-Function: 200 Stunden geschafft, dann abgeschossen, kein
 * Sync-Zustand geschrieben, die App bekam "Zeitueberschreitung". Round-Trips
 * sind hier der Preis, nicht die Datenmenge.
 *
 * Semantik unveraendert (siehe verdichteStundeEinzeln): min/max/avg/count
 * ueber alle nicht uebersprungenen Zeilen, `sum` = Maximum der Summen je
 * schreibender App, unit = max(unit). Eine Stunde, die keine gueltige Zeile
 * mehr hat, verliert ihre Serienzeile.
 */
export async function verdichteStunden(userId: string, paare: StundenPaar[]): Promise<number> {
  const eindeutig = new Map<string, StundenPaar>();
  for (const p of paare) eindeutig.set(`${p.type}|${p.hourStart.toISOString()}`, p);
  const liste = [...eindeutig.values()];
  for (let i = 0; i < liste.length; i += PAARE_JE_ANWEISUNG) {
    const block = liste.slice(i, i + PAARE_JE_ANWEISUNG);
    const werte = sql.join(
      block.map((p) => sql`(${p.type}::text, ${p.hourStart}::timestamptz)`),
      sql`, `,
    );
    await db.execute(sql`
      with paare(type, hour_start) as (values ${werte}),
      je_quelle as (
        select p.type, p.hour_start, coalesce(s.source_bundle, '') as q,
               min(s.value) as mn, max(s.value) as mx, avg(s.value) as av, sum(s.value) as su,
               count(*)::int as n, max(s.unit) as unit
        from paare p
        join healthkit_samples s
          on s.user_id = ${userId} and s.type = p.type
         and s.start_at >= p.hour_start and s.start_at < p.hour_start + interval '1 hour'
         and s.skip_reason is null
        group by p.type, p.hour_start, q
      ),
      agg as (
        select type, hour_start,
               min(mn) as min, max(mx) as max,
               sum(av * n) / sum(n) as avg,
               max(su) as sum,
               sum(n)::int as count,
               max(unit) as unit
        from je_quelle
        group by type, hour_start
      )
      insert into healthkit_series (user_id, type, hour_start, min, max, avg, sum, count, unit, updated_at)
      select ${userId}, type, hour_start, min, max, avg, sum, count, unit, now() from agg
      on conflict (user_id, type, hour_start) do update
        set min = excluded.min, max = excluded.max, avg = excluded.avg, sum = excluded.sum,
            count = excluded.count, unit = excluded.unit, updated_at = excluded.updated_at
    `);
    await db.execute(sql`
      with paare(type, hour_start) as (values ${werte})
      delete from healthkit_series hs
      using paare p
      where hs.user_id = ${userId} and hs.type = p.type and hs.hour_start = p.hour_start
        and not exists (
          select 1 from healthkit_samples s
          where s.user_id = ${userId} and s.type = p.type
            and s.start_at >= p.hour_start and s.start_at < p.hour_start + interval '1 hour'
            and s.skip_reason is null
        )
    `);
  }
  return liste.length;
}

/** Eine einzelne Stunde — nur noch ein Wrapper um verdichteStunden. */
export async function verdichteStunde(userId: string, type: string, hourStart: Date): Promise<void> {
  await verdichteStunden(userId, [{ type, hourStart }]);
}

/**
 * Die alte Einzel-Fassung — bleibt als lesbarer Beleg der Semantik stehen,
 * die verdichteStunden in SQL nachbildet; nicht mehr aufgerufen.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function verdichteStundeEinzeln(userId: string, type: string, hourStart: Date): Promise<void> {
  const ende = new Date(hourStart.getTime() + STUNDE_MS);
  const [z] = await db
    .select({
      min: sql<number | null>`min(${healthkitSamples.value})`,
      max: sql<number | null>`max(${healthkitSamples.value})`,
      avg: sql<number | null>`avg(${healthkitSamples.value})`,
      count: sql<number>`count(*)::int`,
      unit: sql<string | null>`max(${healthkitSamples.unit})`,
    })
    .from(healthkitSamples)
    .where(
      and(
        eq(healthkitSamples.userId, userId),
        eq(healthkitSamples.type, type),
        sql`${healthkitSamples.startAt} >= ${hourStart}`,
        sql`${healthkitSamples.startAt} < ${ende}`,
        sql`${healthkitSamples.skipReason} is null`,
      ),
    );
  const [s] = await db
    .select({
      sum: sql<number | null>`max(je.s)`,
    })
    .from(
      sql`(select coalesce(${healthkitSamples.sourceBundle}, '') as q, sum(${healthkitSamples.value}) as s
           from ${healthkitSamples}
           where ${healthkitSamples.userId} = ${userId} and ${healthkitSamples.type} = ${type}
             and ${healthkitSamples.startAt} >= ${hourStart} and ${healthkitSamples.startAt} < ${ende}
             and ${healthkitSamples.skipReason} is null
           group by q) as je`,
    );
  if (!z || z.count === 0) {
    await db
      .delete(healthkitSeries)
      .where(and(eq(healthkitSeries.userId, userId), eq(healthkitSeries.type, type), eq(healthkitSeries.hourStart, hourStart)));
    return;
  }
  const werte = {
    min: z.min == null ? null : Number(z.min),
    max: z.max == null ? null : Number(z.max),
    avg: z.avg == null ? null : Number(z.avg),
    sum: s?.sum == null ? null : Number(s.sum),
    count: z.count,
    unit: z.unit,
    updatedAt: new Date(),
  };
  await db
    .insert(healthkitSeries)
    .values({ userId, type, hourStart, ...werte })
    .onConflictDoUpdate({ target: [healthkitSeries.userId, healthkitSeries.type, healthkitSeries.hourStart], set: werte });
}

export type Geloescht = { type: string; startAt: Date; endAt: Date; tzOffsetMin: number | null; familie: string; hkUuid: string };

/** Zeilen per HKDeletedObject entfernen; beruehrte Stunden werden neu gerechnet. */
export async function loescheSamples(userId: string, uuids: string[]): Promise<Geloescht[]> {
  if (uuids.length === 0) return [];
  const weg = await db
    .delete(healthkitSamples)
    .where(and(eq(healthkitSamples.userId, userId), inArray(healthkitSamples.hkUuid, uuids)))
    .returning({
      type: healthkitSamples.type,
      startAt: healthkitSamples.startAt,
      endAt: healthkitSamples.endAt,
      tzOffsetMin: healthkitSamples.tzOffsetMin,
      familie: healthkitSamples.family,
      hkUuid: healthkitSamples.hkUuid,
    });
  const stunden = new Map<string, { type: string; hourStart: Date }>();
  for (const w of weg) {
    if (hkTyp(w.type)?.klasse !== "hochfrequenz") continue;
    const h = stundenBeginn(w.startAt, w.tzOffsetMin ?? 0);
    stunden.set(`${w.type}|${h.toISOString()}`, { type: w.type, hourStart: h });
  }
  await verdichteStunden(userId, [...stunden.values()]);
  return weg;
}

/** "Zuletzt gesehen" je Typ fortschreiben — auch fuer Typen ohne neue Werte. */
export async function merkeSyncState(
  userId: string,
  typen: string[],
  samples: SyncSample[],
  trigger: string,
): Promise<void> {
  const juengstes = new Map<string, Date>();
  const anzahl = new Map<string, number>();
  for (const s of samples) {
    const alt = juengstes.get(s.type);
    if (!alt || s.end > alt) juengstes.set(s.type, s.end);
    anzahl.set(s.type, (anzahl.get(s.type) ?? 0) + 1);
  }
  const jetzt = new Date();
  const alle = new Set([...typen, ...juengstes.keys()]);
  const zeilen = [...alle].map((type) => ({
    userId,
    type,
    lastSeenAt: juengstes.get(type) ?? null,
    lastRunAt: jetzt,
    lastTrigger: trigger,
    count: anzahl.get(type) ?? 0,
  }));
  for (let i = 0; i < zeilen.length; i += SCHREIBBLOCK) {
    await db
      .insert(healthkitSyncState)
      .values(zeilen.slice(i, i + SCHREIBBLOCK))
      .onConflictDoUpdate({
        target: [healthkitSyncState.userId, healthkitSyncState.type],
        set: {
          lastSeenAt: sql`greatest(${healthkitSyncState.lastSeenAt}, excluded.last_seen_at)`,
          lastRunAt: sql`excluded.last_run_at`,
          lastTrigger: sql`excluded.last_trigger`,
          count: sql`${healthkitSyncState.count} + excluded.count`,
        },
      });
  }
}

export async function setzeWorkoutVerlauf(userId: string, externalId: string, verlauf: WorkoutVerlauf | null): Promise<void> {
  if (!verlauf) return;
  await db
    .update(activities)
    .set({ workoutSeries: verlauf })
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId)));
}

/**
 * Verfall (AUFTRAG-IOS-SYNC-APP.md 2.1): Hochfrequenz-Rohwerte aelter als ihre
 * Frist werden geloescht — aber ERST, nachdem ihre Stunde verdichtet ist.
 *
 * Die Verdichtung passiert normalerweise beim Empfang. Sie hier zu
 * wiederholen kostet eine Aggregat-Abfrage je Typ und Lauf und schliesst den
 * einen Fall, in dem sie fehlen kann: ein Abbruch zwischen Einfuegen und
 * Verdichten. Ein Loeschen ohne diese Sicherung waere genau die Luecke, die
 * der Abschnitt ausschliesst ("nichts, was eine Engine liest, verfaellt").
 */
export async function verfalleRohwerte(opts: { jetzt?: Date; maxZeilenProTyp?: number } = {}): Promise<{
  geloescht: Record<string, number>;
  verdichtet: number;
  dauerMs: number;
}> {
  const t0 = Date.now();
  const jetzt = opts.jetzt ?? new Date();
  const limit = opts.maxZeilenProTyp ?? 20_000;
  const geloescht: Record<string, number> = {};
  let verdichtet = 0;

  for (const { id, fristTage } of HK_VERFALL) {
    const grenze = new Date(jetzt.getTime() - fristTage * 24 * STUNDE_MS);
    // Welche Stunden welcher Athleten betroffen sind — verdichten, dann loeschen.
    const stunden = await db
      .select({
        userId: healthkitSamples.userId,
        tz: healthkitSamples.tzOffsetMin,
        stunde: sql<string>`date_trunc('hour', ${healthkitSamples.startAt} + make_interval(mins => coalesce(${healthkitSamples.tzOffsetMin}, 0)))`,
      })
      .from(healthkitSamples)
      .where(and(eq(healthkitSamples.type, id), lt(healthkitSamples.endAt, grenze)))
      .groupBy(healthkitSamples.userId, healthkitSamples.tzOffsetMin, sql`3`)
      .limit(5000);
    const jeAthlet = new Map<string, StundenPaar[]>();
    for (const h of stunden) {
      const lokal = new Date(h.stunde);
      // date_trunc lieferte die LOKALE Stunde als "UTC-Zeichenkette"; zurueck
      // auf den echten Zeitpunkt.
      const hourStart = new Date(lokal.getTime() - (h.tz ?? 0) * 60_000);
      const liste = jeAthlet.get(h.userId) ?? [];
      liste.push({ type: id, hourStart });
      jeAthlet.set(h.userId, liste);
    }
    for (const [athlet, paare] of jeAthlet) verdichtet += await verdichteStunden(athlet, paare);
    const weg = await db.execute(sql`
      delete from ${healthkitSamples}
      where ${healthkitSamples.id} in (
        select ${healthkitSamples.id} from ${healthkitSamples}
        where ${healthkitSamples.type} = ${id} and ${healthkitSamples.endAt} < ${grenze}
        limit ${limit}
      )`);
    const n = (weg as unknown as { rowCount?: number }).rowCount ?? 0;
    if (n > 0) geloescht[id] = n;
  }
  return { geloescht, verdichtet, dauerMs: Date.now() - t0 };
}

/** Widerruf der Zyklus-Einwilligung: alle Zyklus-Samples des Athleten loeschen. */
export async function loescheZyklusSamples(userId: string): Promise<number> {
  if (HK_ZYKLUS_TYPEN.length === 0) return 0;
  const weg = await db
    .delete(healthkitSamples)
    .where(and(eq(healthkitSamples.userId, userId), inArray(healthkitSamples.type, [...HK_ZYKLUS_TYPEN])))
    .returning({ id: healthkitSamples.id });
  return weg.length;
}

export type TresorUebersicht = {
  zeilen: number;
  aeltestes: Date | null;
  juengstes: Date | null;
  jeKlasse: Record<string, number>;
  stunden: number;
  typenGesehen: number;
  /** Groesse der drei Tabellen insgesamt in MB (alle Athleten). */
  tabellenMb: number | null;
};

export async function tresorUebersicht(userId: string): Promise<TresorUebersicht> {
  const jeTyp = await db
    .select({ type: healthkitSamples.type, n: sql<number>`count(*)::int`, min: sql<string | null>`min(${healthkitSamples.endAt})`, max: sql<string | null>`max(${healthkitSamples.endAt})` })
    .from(healthkitSamples)
    .where(eq(healthkitSamples.userId, userId))
    .groupBy(healthkitSamples.type);
  const jeKlasse: Record<string, number> = {};
  let zeilen = 0;
  let aeltestes: Date | null = null;
  let juengstes: Date | null = null;
  for (const r of jeTyp) {
    const k = hkTyp(r.type)?.klasse ?? "unbekannt";
    jeKlasse[k] = (jeKlasse[k] ?? 0) + r.n;
    zeilen += r.n;
    if (r.min && (!aeltestes || new Date(r.min) < aeltestes)) aeltestes = new Date(r.min);
    if (r.max && (!juengstes || new Date(r.max) > juengstes)) juengstes = new Date(r.max);
  }
  const [st] = await db.select({ n: sql<number>`count(*)::int` }).from(healthkitSeries).where(eq(healthkitSeries.userId, userId));
  const [ty] = await db.select({ n: sql<number>`count(*)::int` }).from(healthkitSyncState).where(eq(healthkitSyncState.userId, userId));
  let tabellenMb: number | null = null;
  try {
    const r = await db.execute(sql`select (pg_total_relation_size('healthkit_samples') + pg_total_relation_size('healthkit_series') + pg_total_relation_size('healthkit_sync_state'))::bigint as b`);
    const b = (r as unknown as { rows?: { b: string }[] }).rows?.[0]?.b;
    if (b != null) tabellenMb = Math.round((Number(b) / 1_048_576) * 10) / 10;
  } catch {
    /* Groesse ist Komfort, kein Muss. */
  }
  return { zeilen, aeltestes, juengstes, jeKlasse, stunden: st?.n ?? 0, typenGesehen: ty?.n ?? 0, tabellenMb };
}

export async function syncStateFuer(userId: string) {
  return db
    .select({
      type: healthkitSyncState.type,
      lastSeenAt: healthkitSyncState.lastSeenAt,
      lastRunAt: healthkitSyncState.lastRunAt,
      lastTrigger: healthkitSyncState.lastTrigger,
      count: healthkitSyncState.count,
    })
    .from(healthkitSyncState)
    .where(eq(healthkitSyncState.userId, userId))
    .orderBy(healthkitSyncState.type);
}

/** Juengster Zeitpunkt, den der Tresor fuer diesen Athleten kennt — fuer /verbindungen. */
export async function juengstesSample(userId: string): Promise<Date | null> {
  const [r] = await db.select({ m: max(healthkitSamples.endAt) }).from(healthkitSamples).where(eq(healthkitSamples.userId, userId));
  return r?.m ?? null;
}
