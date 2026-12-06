// Ein Batch der Sync-App, von der Annahme bis zur Antwort. Die Route
// (app/api/connections/apple-health/sync) macht nur Auth und JSON — alles
// Fachliche steht hier, damit es ohne HTTP testbar ist.
//
// Reihenfolge, und warum sie so ist:
//   1. Einwilligung pruefen, Zyklus-Samples ohne sie VERWERFEN (nicht
//      speichern — ein Tresor, in dem Art.-9-Daten ohne Einwilligung liegen,
//      ist genau der Zustand, den es nie geben darf).
//   2. Quellenfilter (D3): direkt verbundene Anbieter markieren.
//   3. Speichern, Loeschen, Sync-Zustand.
//   4. Abbilden — aus dem Tresor, fuer die beruehrten Tage.
//   5. Protokoll und Lauf-Notiz an der Verbindung, dann die proaktiven Laeufe
//      anstossen (wie beim Kurzbefehl-Ingest).

import { after } from "next/server";
import { deleteActivityByExternalId, getConnection, getConnections, hatZyklusEinwilligung, upsertConnection } from "@/lib/repo";
import { ANBIETER_BUNDLES, rueckblickFuer, einheitenFuer, hkTyp, typenFuer } from "./typen";
import type { Abgelehnt, ProtokollEintrag, SyncBatch, SyncSample } from "./batch";
import { loescheSamples, merkeSyncState, speichereSamples } from "./tresor";
import { abbildeTage, abbildeWorkouts, betroffeneTage, externalIdFuer, istWorkoutTyp } from "./abbildung";
import { ergaenzeStammdaten } from "./stammdaten";
import { ergaenzeEinheitenAusTresor } from "./einheitVerknuepfung";
import { syncAppAblauf } from "@/lib/syncAppStand";

export type SyncAntwort = {
  ok: true;
  accepted: number;
  neu: number;
  aktualisiert: number;
  uebersprungen: number;
  deleted: number;
  rejected: Abgelehnt[];
  abgebildet: { tage: number; einheiten: number; bilanzen: number };
  verworfen: string[];
  typesWanted: string[];
  /** Einheit je Quantity-Typ fuer die Abfrage (typen.ts einheitenFuer). */
  typeUnits: Record<string, string>;
  /** Rueckblick in Tagen je Typ — nur Hochfrequenz (typen.ts, HOCHFREQUENZ_RUECKBLICK_TAGE). */
  typeLookbackDays: Record<string, number>;
  consent: { cycle: boolean };
  serverTime: string;
  dauerMs: number;
};

export type SyncAppLauf = {
  at: string;
  trigger: string;
  dauerMs: number;
  samples: number;
  neu: number;
  aktualisiert: number;
  deleted: number;
  rejected: number;
  app: string;
  ios: string | null;
  geraet: string | null;
};

const PROTOKOLL_MAX = 50;

/** Bundle-ID → Anbieter, nur fuer die beim Athleten VERBUNDENEN. */
function skipRegel(verbunden: Set<string>): (s: SyncSample) => string | null {
  const nachBundle = new Map<string, string>();
  for (const [anbieter, bundles] of Object.entries(ANBIETER_BUNDLES)) {
    if (!verbunden.has(anbieter)) continue;
    for (const b of bundles) nachBundle.set(b.toLowerCase(), anbieter);
  }
  return (s) => {
    if (!s.sourceBundle) return null;
    const a = nachBundle.get(s.sourceBundle.toLowerCase());
    return a ? `${a}-direkt` : null;
  };
}

export async function verarbeiteSyncBatch(userId: string, batch: SyncBatch, vorabAbgelehnt: Abgelehnt[]): Promise<SyncAntwort> {
  const t0 = Date.now();
  const rejected: Abgelehnt[] = [...vorabAbgelehnt];

  // 1. Einwilligung
  const zyklus = await hatZyklusEinwilligung(userId);
  const samples: SyncSample[] = [];
  for (const s of batch.samples) {
    if (!zyklus && hkTyp(s.type)?.zyklus) {
      rejected.push({ uuid: s.uuid, grund: "Zyklusdaten ohne Einwilligung — in Sniixx unter «Mehr» → «Profil» erteilen" });
      continue;
    }
    samples.push(s);
  }

  // 2. Quellenfilter
  const verbunden = new Set((await getConnections(userId)).map((c) => c.provider as string));
  const skipReasonFuer = skipRegel(verbunden);

  // 3. Speichern, Loeschen, Zustand
  const gespeichert = await speichereSamples(userId, samples, { tzOffsetMin: batch.device.tzOffsetMin, skipReasonFuer });
  const geloescht = await loescheSamples(userId, batch.deleted);
  await merkeSyncState(userId, typenFuer(zyklus), samples, batch.trigger);

  // 4. Abbilden — nur, was nicht uebersprungen wurde; Loeschungen ebenfalls.
  const abbildbar = samples.filter((s) => !skipReasonFuer(s));
  // Stammdaten VOR den Tageswerten: die Groesse aus diesem Batch soll schon
  // fuer den Tagesbedarf desselben Laufs zaehlen (lib/healthkit/stammdaten.ts).
  await ergaenzeStammdaten(userId, abbildbar);
  const tage = betroffeneTage(
    [...abbildbar.map((s) => ({ type: s.type, endAt: s.end })), ...geloescht.map((g) => ({ type: g.type, endAt: g.endAt }))],
    batch.device.tzOffsetMin,
  );
  const tagesErgebnis = await abbildeTage(userId, tage, batch.device.tzOffsetMin);
  const einheiten = await abbildeWorkouts(
    userId,
    abbildbar.filter((s) => istWorkoutTyp(s.type)),
    batch.device.tzOffsetMin,
  );
  // Anstrengung und Laufdynamik an die Einheit — in beide Richtungen, weil
  // Workout und Werte in verschiedenen Stuecken ankommen (siehe Modul).
  try {
    await ergaenzeEinheitenAusTresor(userId, abbildbar, batch.device.tzOffsetMin);
  } catch (err) {
    console.error(`HealthKit: Einheiten-Verknuepfung fuer ${userId} fehlgeschlagen:`, err);
  }
  for (const g of geloescht) {
    if (!istWorkoutTyp(g.type)) continue;
    try {
      await deleteActivityByExternalId(userId, "Apple Health", externalIdFuer(g.hkUuid));
    } catch (err) {
      console.error(`HealthKit: Workout ${g.hkUuid} liess sich nicht loeschen:`, err);
    }
  }

  // 5. Protokoll, Anstoss
  const dauerMs = Date.now() - t0;
  const lauf: SyncAppLauf = {
    at: new Date().toISOString(),
    trigger: batch.trigger,
    dauerMs,
    samples: samples.length,
    neu: gespeichert.neu,
    aktualisiert: gespeichert.aktualisiert,
    deleted: geloescht.length,
    rejected: rejected.length,
    app: batch.app.build ? `${batch.app.version} (${batch.app.build})` : batch.app.version,
    ios: batch.app.ios,
    geraet: batch.device.model ?? batch.device.name,
  };
  await merkeSyncAppLauf(userId, lauf, batch.protokoll);

  const etwasNeu = gespeichert.neu + gespeichert.aktualisiert + geloescht.length > 0;
  if (etwasNeu) {
    try {
      const { dispatchProactiveCheck } = await import("@/lib/proactive");
      dispatchProactiveCheck(userId);
    } catch (err) {
      console.error(`HealthKit: proaktiver Anstoss fuer ${userId} fehlgeschlagen:`, err);
    }
  }
  if (einheiten > 0) {
    after(async () => {
      try {
        const { sendPostWorkoutFeedback } = await import("@/lib/sync");
        await sendPostWorkoutFeedback(userId);
      } catch (err) {
        console.error(`HealthKit: Rueckmeldung nach dem Training fuer ${userId} fehlgeschlagen:`, err);
      }
    });
  }

  return {
    ok: true,
    accepted: gespeichert.neu + gespeichert.aktualisiert,
    neu: gespeichert.neu,
    aktualisiert: gespeichert.aktualisiert,
    uebersprungen: gespeichert.uebersprungen,
    deleted: geloescht.length,
    rejected,
    abgebildet: { tage: tagesErgebnis.tage, einheiten, bilanzen: tagesErgebnis.bilanzen },
    verworfen: tagesErgebnis.verworfen,
    typesWanted: typenFuer(zyklus),
    typeUnits: einheitenFuer(zyklus),
    typeLookbackDays: rueckblickFuer(zyklus),
    consent: { cycle: zyklus },
    serverTime: new Date().toISOString(),
    dauerMs,
  };
}

/**
 * Lauf-Notiz und App-Protokoll an der apple_health-Verbindung (Read-Merge-
 * Write in connections.meta — dort liegen auch die Kurzbefehl-Spuren).
 * Wirft nie: eine Diagnose-Notiz darf den Batch nicht kippen.
 */
export async function merkeSyncAppLauf(userId: string, lauf: SyncAppLauf, protokoll: ProtokollEintrag[]): Promise<void> {
  try {
    const conn = await getConnection(userId, "apple_health");
    const meta = (conn?.meta as Record<string, unknown> | null) ?? {};
    const altSpur = meta.syncApp as { protokoll?: ProtokollEintrag[]; builds?: Record<string, string> } | undefined;
    const alt = altSpur?.protokoll ?? [];
    // Wann welcher Build ZUERST gesehen wurde — die einzige Handhabe fuer den
    // TestFlight-Ablauf (90 Tage ab Upload): der Upload liegt vor dem ersten
    // Kontakt, die Rechnung "seit erstem Kontakt" ist also eine Obergrenze.
    const builds: Record<string, string> = { ...(altSpur?.builds ?? {}) };
    if (!builds[lauf.app]) builds[lauf.app] = lauf.at;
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
      syncApp: { letzterLauf: lauf, protokoll: zusammen, builds },
      // Dieselbe Kennzahl wie bei den Pull-Anbietern (SyncLieferung), damit
      // /verbindungen und der Watchdog EINE Regel fuer alle Quellen haben.
      ...(lauf.neu + lauf.aktualisiert > 0 ? { letzteLieferung: { at: lauf.at, anzahl: lauf.neu + lauf.aktualisiert } } : {}),
    };
    await upsertConnection(userId, "apple_health", { meta: weiter });
  } catch (err) {
    console.error(`HealthKit: Lauf-Notiz fuer ${userId} nicht gespeichert:`, err);
  }
}

// Die Laufzeit und die Ablauf-Rechnung liegen in lib/syncAppStand.ts (rein),
// damit /verbindungen und /admin dieselbe Zahl zeigen.
export { TESTFLIGHT_LAUFZEIT_TAGE } from "@/lib/syncAppStand";

export type SyncAppSpur = {
  letzterLauf: SyncAppLauf;
  protokoll: ProtokollEintrag[];
  /** Minuten seit dem letzten Lauf — hier gerechnet, weil Date.now() im Rendern unrein ist. */
  alterMin: number;
  /** Erster Kontakt des aktuellen Builds (ISO) — null bei Altbestand ohne Aufzeichnung. */
  buildSeit: string | null;
  /** Tage bis zum spaetesten Ablauf des aktuellen Builds; negativ = ueberfaellig. */
  ablaufTage: number | null;
};

export async function getSyncAppSpur(userId: string): Promise<SyncAppSpur | null> {
  const conn = await getConnection(userId, "apple_health");
  const s = (conn?.meta as Record<string, unknown> | null)?.syncApp as
    | (Omit<SyncAppSpur, "alterMin" | "buildSeit" | "ablaufTage"> & { builds?: Record<string, string> })
    | undefined;
  if (!s?.letzterLauf?.at) return null;
  const ablauf = syncAppAblauf(conn?.meta as Record<string, unknown> | null);
  const buildSeit = ablauf?.buildSeit ?? null;
  const ablaufTage = ablauf?.tage ?? null;
  return {
    letzterLauf: s.letzterLauf,
    protokoll: Array.isArray(s.protokoll) ? s.protokoll : [],
    alterMin: Math.max(0, Math.round((Date.now() - Date.parse(s.letzterLauf.at)) / 60000)),
    buildSeit,
    ablaufTage,
  };
}
