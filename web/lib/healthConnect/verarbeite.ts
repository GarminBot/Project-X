// Ein Batch der Android-Sync-App, von der Annahme bis zur Antwort. Die Route
// (app/api/connections/health-connect/sync) macht nur Auth und JSON — alles
// Fachliche steht hier.
//
// Reihenfolge:
//   1. Wer ist direkt verbunden (Garmin, Polar …)? Deren Datensaetze in
//      Health Connect sind Kopien und werden uebersprungen.
//   2. Einheiten schreiben (Zeile, Verlauf, Detail) — dieselben Schreibwege
//      wie die iOS-App (lib/healthkit/abbildung.ts abbildeWorkouts).
//   3. Im Fenster loeschen, was Health Connect nicht mehr hat — NUR fuer eine
//      Art, die die App vollstaendig gelesen hat (format.ts, Kopf).
//   4. Tageswerte schreiben.
//   5. Lauf-Notiz an der Verbindung, dann die proaktiven Laeufe anstossen.

import { after } from "next/server";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { activities } from "@/db/schema";
import { getAthleteProfile, getConnection, getConnections, setActivityGarminDetail, upsertActivities, upsertConnection, upsertHealthMetrics } from "@/lib/repo";
import { RHR_DEVICE } from "@/lib/restingHrMethod";
import { setzeWorkoutVerlauf } from "@/lib/healthkit/tresor";
import type { ProtokollEintrag } from "@/lib/healthkit/batch";
import type { HcAbgelehnt, HcBatch } from "./format";
import { HC_QUELLE, direktVerbunden, externalIdFuer, hatWert, lokalesDatum, projiziereEinheit, projiziereTage, type HcAktivitaet } from "./abbildung";

/** Die Verbindung in connections.provider. */
export const HC_PROVIDER = "health_connect";

/**
 * Wie weit die App beim naechsten Lauf liest. Acht Tage: was ein Athlet in
 * Samsung Health nachtraegt oder loescht, steht fast immer in dieser Woche,
 * und ein Lauf kostet das Telefon dafuer ein paar Abfragen. Den ersten Lauf
 * bestimmt die App selbst (so weit Health Connect zurueckreicht).
 */
export const HC_FENSTER_TAGE = 8;

export type HcAntwort = {
  ok: true;
  einheiten: {
    geschrieben: number;
    uebersprungen: number;
    geloescht: number;
    /** Als `stub` gemeldet, hier aber nicht vorhanden — die App schickt sie beim naechsten Lauf ganz. */
    fehlend: string[];
  };
  tage: number;
  rejected: HcAbgelehnt[];
  verworfen: string[];
  /** Fenster fuer den naechsten normalen Lauf, in Tagen. */
  fensterTage: number;
  serverTime: string;
  dauerMs: number;
};

export type HcLauf = {
  at: string;
  trigger: string;
  dauerMs: number;
  /** Datensaetze im Batch (Einheiten, Naechte, Messungen, Tage) — fuer dieselbe Anzeige wie bei der iOS-App. */
  samples: number;
  neu: number;
  aktualisiert: number;
  deleted: number;
  rejected: number;
  app: string;
  ios: null;
  android: string | null;
  geraet: string | null;
};

const PROTOKOLL_MAX = 50;

export async function verarbeiteHcBatch(userId: string, batch: HcBatch, vorabAbgelehnt: HcAbgelehnt[]): Promise<HcAntwort> {
  const t0 = Date.now();
  const rejected: HcAbgelehnt[] = [...vorabAbgelehnt];

  // 1. Direkt verbundene Anbieter
  const verbunden = new Set((await getConnections(userId)).map((c) => c.provider as string));

  // 2. Einheiten
  const settings = (await getAthleteProfile(userId))?.performanceSettings ?? null;
  let uebersprungen = 0;
  const behalten = new Set<string>();
  const neu: HcAktivitaet[] = [];
  for (const e of batch.einheiten) {
    if (direktVerbunden(e.herkunft, verbunden)) {
      uebersprungen++;
      continue;
    }
    behalten.add(externalIdFuer(e.id));
    if (e.stub) continue;
    const a = projiziereEinheit(e, batch.device.tzOffsetMin, settings);
    if (a) neu.push(a);
    else rejected.push({ id: e.id, grund: "Einheit ohne Dauer" });
  }
  const geschrieben = await upsertActivities(
    userId,
    neu.map(({ detail: _d, verlauf: _v, ...a }) => {
      void _d;
      void _v;
      return a;
    }),
  );
  for (const a of neu) {
    if (a.verlauf) await setzeWorkoutVerlauf(userId, a.externalId, a.verlauf);
    await setActivityGarminDetail(userId, a.externalId, a.detail, { erledigt: true, source: HC_QUELLE });
  }

  // 3. Im Fenster: was Health Connect nicht mehr hat, verschwindet auch hier.
  //    Und was die App als unveraendert meldet, das wir aber nicht haben
  //    (Verbindung getrennt und neu gekoppelt), fordern wir ganz an.
  let geloescht = 0;
  const fehlend: string[] = [];
  const bestehend = await db
    .select({ externalId: activities.externalId })
    .from(activities)
    .where(
      and(
        eq(activities.userId, userId),
        eq(activities.source, HC_QUELLE),
        gte(activities.date, batch.fenster.von),
        lte(activities.date, batch.fenster.bis),
      ),
    );
  const vorhanden = new Set(bestehend.map((r) => r.externalId).filter((x): x is string => Boolean(x)));
  for (const e of batch.einheiten) {
    if (!e.stub) continue;
    const ext = externalIdFuer(e.id);
    // Ein Stub ausserhalb des Fensters (Datum nach Ortszeit) kann hier nicht
    // geprueft werden — er gilt als vorhanden, statt endlos nachgefordert zu werden.
    const datum = lokalesDatum(e.start, e.startOffsetMin ?? batch.device.tzOffsetMin);
    if (datum < batch.fenster.von || datum > batch.fenster.bis) continue;
    if (behalten.has(ext) && !vorhanden.has(ext)) fehlend.push(e.id);
  }
  if (batch.vollstaendig.einheiten) {
    const weg = [...vorhanden].filter((ext) => !behalten.has(ext));
    if (weg.length > 0) {
      await db
        .delete(activities)
        .where(and(eq(activities.userId, userId), eq(activities.source, HC_QUELLE), inArray(activities.externalId, weg)));
      geloescht = weg.length;
    }
  }

  // 4. Tageswerte
  const tage = projiziereTage(batch, verbunden).filter(hatWert);
  const verworfen: string[] = [];
  if (tage.length > 0) {
    const v = await upsertHealthMetrics(
      userId,
      HC_QUELLE,
      tage.map((t) => ({
        date: t.date,
        sleepHours: t.sleepHours,
        sleepEndAt: t.sleepEndAt,
        sleepDetail: t.sleepDetail,
        restingHr: t.restingHr,
        // Health Connect fuehrt den Ruhepuls als eigenen Datensatz der Uhr —
        // ein Geraetewert, keine Schaetzung aus der Pulskurve.
        restingHrMethod: t.restingHr != null ? RHR_DEVICE : null,
        hrv: t.hrv,
        weightKg: t.weightKg,
        bodyFatPct: t.bodyFatPct,
        vo2max: t.vo2max,
        steps: t.steps,
        activeKcal: t.activeKcal,
        origin: t.origin,
      })),
    );
    verworfen.push(...v.map((x) => `${x.feld}=${x.wert} (erwartet ${x.grenze})`));
  }

  // 5. Lauf-Notiz, Anstoss
  const dauerMs = Date.now() - t0;
  const anzahl = batch.einheiten.length + batch.naechte.length + batch.messungen.length + batch.tage.length;
  const lauf: HcLauf = {
    at: new Date().toISOString(),
    trigger: batch.trigger,
    dauerMs,
    samples: anzahl,
    neu: geschrieben,
    aktualisiert: tage.length,
    deleted: geloescht,
    rejected: rejected.length,
    app: batch.app.build ? `${batch.app.version} (${batch.app.build})` : batch.app.version,
    ios: null,
    android: batch.app.android,
    geraet: [batch.device.hersteller, batch.device.model].filter(Boolean).join(" ") || null,
  };
  await merkeHcLauf(userId, lauf, batch.protokoll, geschrieben + tage.length);

  const heute = lokalesDatum(new Date(), batch.device.tzOffsetMin);
  const gestern = lokalesDatum(new Date(Date.now() - 86_400_000), batch.device.tzOffsetMin);
  const morgenRelevant = tage.some((t) => t.date === heute || t.date === gestern);
  if (geschrieben > 0 || geloescht > 0 || morgenRelevant) {
    try {
      const { dispatchProactiveCheck } = await import("@/lib/proactive");
      dispatchProactiveCheck(userId);
    } catch (err) {
      console.error(`Health Connect: proaktiver Anstoss fuer ${userId} fehlgeschlagen:`, err);
    }
  }
  if (geschrieben > 0) {
    after(async () => {
      try {
        const { sendPostWorkoutFeedback } = await import("@/lib/sync");
        await sendPostWorkoutFeedback(userId);
      } catch (err) {
        console.error(`Health Connect: Rueckmeldung nach dem Training fuer ${userId} fehlgeschlagen:`, err);
      }
    });
  }

  return {
    ok: true,
    einheiten: { geschrieben, uebersprungen, geloescht, fehlend },
    tage: tage.length,
    rejected,
    verworfen,
    fensterTage: HC_FENSTER_TAGE,
    serverTime: new Date().toISOString(),
    dauerMs,
  };
}

/**
 * Lauf-Notiz und App-Protokoll an der health_connect-Verbindung. Dieselbe
 * Form wie bei der iOS-App (meta.syncApp), damit /verbindungen und der
 * Waechter EINE Regel fuer beide haben — aber ohne `builds`: es gibt hier
 * keine TestFlight-Frist. Wirft nie: eine Diagnose-Notiz darf den Batch
 * nicht kippen.
 */
export async function merkeHcLauf(userId: string, lauf: HcLauf, protokoll: ProtokollEintrag[], geliefert: number): Promise<void> {
  try {
    const conn = await getConnection(userId, HC_PROVIDER);
    const meta = (conn?.meta as Record<string, unknown> | null) ?? {};
    const alt = (meta.syncApp as { protokoll?: ProtokollEintrag[] } | undefined)?.protokoll ?? [];
    const gesehen = new Set<string>();
    const zusammen = [...protokoll, ...alt]
      .filter((e) => {
        const k = `${e.at}|${e.trigger}`;
        if (gesehen.has(k)) return false;
        gesehen.add(k);
        return true;
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, PROTOKOLL_MAX);
    const weiter: Record<string, unknown> = {
      ...meta,
      syncApp: { letzterLauf: lauf, protokoll: zusammen },
      ...(geliefert > 0 ? { letzteLieferung: { at: lauf.at, anzahl: geliefert } } : {}),
    };
    await upsertConnection(userId, HC_PROVIDER, { meta: weiter });
  } catch (err) {
    console.error(`Health Connect: Lauf-Notiz fuer ${userId} nicht gespeichert:`, err);
  }
}
