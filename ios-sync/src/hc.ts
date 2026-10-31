// Der EINZIGE Import von react-native-health-connect — das Gegenstueck zu
// hk.ts auf dem iPhone. Liest Health Connect und gibt die Datensaetze an
// hcUmwandlung.ts weiter; gerechnet wird auf dem Server.
//
// Nur auf Android geladen (src/einstieg.android.ts): die Bibliothek hat kein
// iOS-Modul, und umgekehrt wuerde hk.ts auf Android beim Start abstuerzen.
//
// Zwei Regeln, beide aus der Recherche vom 31.10.2026:
//   - Kennzahlen einer Einheit (Puls, Distanz, Kalorien) per aggregate ueber
//     ihr Zeitfenster, und zwar NUR aus der App, die die Einheit geschrieben
//     hat (dataOriginFilter). Sonst mischte sich der Puls des Telefons oder
//     einer zweiten Uhr hinein.
//   - Tageszaehler (Schritte, aktive Kalorien) per aggregateGroupByPeriod:
//     nur so entdoppelt Health Connect Uhr und Telefon nach der Reihenfolge,
//     die der Athlet in Health Connect eingestellt hat.

import {
  ExerciseType,
  SdkAvailabilityStatus,
  aggregateGroupByPeriod,
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  readRecords,
  requestPermission,
} from "react-native-health-connect";
import type { HcAdapter, HcFreigabe, HcStatus } from "./hcLauf";
import type { HcMessart, HcWireEinheit } from "./hcWire";
import {
  einheitAus,
  messungAus,
  nachtAus,
  nachtMittel,
  tageAus,
  verlaufAusSerien,
  type RohDistanz,
  type RohEinheit,
  type RohLeistungSerie,
  type RohMessung,
  type RohNacht,
  type RohPulsSerie,
  type RohTagesGruppe,
} from "./hcUmwandlung";

/** Zahl → Name der Sportart, aus der Bibliothek selbst (eine Quelle). */
const SPORT_NAMEN: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(ExerciseType).map(([name, code]) => [code, name]),
);

type LeseTyp =
  | "ExerciseSession"
  | "SleepSession"
  | "HeartRate"
  | "Distance"
  | "ActiveCaloriesBurned"
  | "ElevationGained"
  | "Power"
  | "RestingHeartRate"
  | "HeartRateVariabilityRmssd"
  | "Weight"
  | "BodyFat"
  | "Vo2Max"
  | "OxygenSaturation"
  | "RespiratoryRate"
  | "Steps";

/**
 * Was die App liest — und fuer welche Funktion. Genau diese Liste steht als
 * Berechtigung im Manifest (app.config.ts) und muss mit der Begruendung in
 * der Play-Deklaration uebereinstimmen. Nicht die rund 190 Typen der
 * iPhone-App: Googles Richtlinie lehnt Apps ab, die mehr anfragen, als sie
 * sichtbar brauchen.
 */
export const LESE_TYPEN: readonly { recordType: LeseTyp; freigabe: HcFreigabe }[] = [
  { recordType: "ExerciseSession", freigabe: "einheiten" },
  { recordType: "SleepSession", freigabe: "naechte" },
  { recordType: "HeartRate", freigabe: "puls" },
  { recordType: "Distance", freigabe: "distanz" },
  { recordType: "ActiveCaloriesBurned", freigabe: "aktivKcal" },
  { recordType: "ElevationGained", freigabe: "hoehe" },
  { recordType: "Power", freigabe: "leistung" },
  { recordType: "RestingHeartRate", freigabe: "ruhepuls" },
  { recordType: "HeartRateVariabilityRmssd", freigabe: "hrv" },
  { recordType: "Weight", freigabe: "gewicht" },
  { recordType: "BodyFat", freigabe: "koerperfett" },
  { recordType: "Vo2Max", freigabe: "vo2max" },
  { recordType: "OxygenSaturation", freigabe: "spo2" },
  { recordType: "RespiratoryRate", freigabe: "atemfrequenz" },
  { recordType: "Steps", freigabe: "schritte" },
];

const MESSART_TYP: Readonly<Record<HcMessart, LeseTyp>> = {
  ruhepuls: "RestingHeartRate",
  hrv_rmssd: "HeartRateVariabilityRmssd",
  gewicht: "Weight",
  koerperfett: "BodyFat",
  vo2max: "Vo2Max",
  spo2: "OxygenSaturation",
  atemfrequenz: "RespiratoryRate",
};

/** Hoechstens so viele Seiten je Abfrage — ein Deckel gegen eine Endlosschleife, nicht gegen Daten. */
const MAX_SEITEN = 20;

function zeitraum(von: Date | string, bis: Date | string) {
  const s = typeof von === "string" ? von : von.toISOString();
  const e = typeof bis === "string" ? bis : bis.toISOString();
  return { operator: "between" as const, startTime: s, endTime: e };
}

/** Alle Seiten einer Abfrage. Die Typen der Bibliothek sind je Datensatz verschieden; gelesen wird nur, was hcUmwandlung kennt. */
async function alle<T>(recordType: LeseTyp, von: Date | string, bis: Date | string, herkunft?: string | null): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  for (let seite = 0; seite < MAX_SEITEN; seite++) {
    const r = await readRecords(recordType, {
      timeRangeFilter: zeitraum(von, bis),
      pageSize: 1000,
      ...(pageToken ? { pageToken } : {}),
      ...(herkunft ? { dataOriginFilter: [herkunft] } : {}),
    });
    out.push(...(r.records as unknown as T[]));
    pageToken = r.pageToken || undefined;
    if (!pageToken) break;
  }
  return out;
}

/** Eine Zahl > 0 oder null — aggregate meldet "keine Messung" als 0. */
function positiv(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/** Ein Kennzahl-Abruf, der nie wirft: fehlt sie, fehlt sie — die Einheit geht trotzdem. */
async function versuch<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch {
    return null;
  }
}

/**
 * Alle Freigaben in EINEM Dialog anfragen — dazu das Lesen im Hintergrund.
 *
 * NICHT angefragt: "Vergangenheit lesen" (READ_HEALTH_DATA_HISTORY). Die
 * Bibliothek meldet dieses Recht nie als erteilt (Issue #276, Fix seit August
 * offen) — die App koennte es also nicht nutzen, und ein angefragtes,
 * ungenutztes Gesundheitsrecht ist in Googles Pruefung ein Ablehnungsgrund.
 * Der erste Lauf liest deshalb die 30 Tage, die Health Connect ohne dieses
 * Recht hergibt (hcLauf.ts ERST_FENSTER_TAGE).
 */
export async function alleFreigebenAnfragen(): Promise<HcFreigabe[]> {
  await initialize();
  const erteilt = await requestPermission([
    ...LESE_TYPEN.map((t) => ({ accessType: "read" as const, recordType: t.recordType })),
    { accessType: "read" as const, recordType: "BackgroundAccessPermission" as const },
  ]);
  return freigabenAus(erteilt as { accessType: string; recordType: string }[]);
}

function freigabenAus(erteilt: { accessType: string; recordType: string }[]): HcFreigabe[] {
  const out = new Set<HcFreigabe>();
  for (const p of erteilt) {
    if (p.accessType !== "read") continue;
    if (p.recordType === "BackgroundAccessPermission") out.add("hintergrund");
    else {
      const t = LESE_TYPEN.find((x) => x.recordType === p.recordType);
      if (t) out.add(t.freigabe);
    }
  }
  return [...out];
}

export const hcAdapter: HcAdapter = {
  async status(): Promise<HcStatus> {
    const s = await getSdkStatus();
    if (s === SdkAvailabilityStatus.SDK_AVAILABLE) {
      await initialize();
      return "ok";
    }
    // 2: die App "Health Connect" fehlt (Android 9-13) oder braucht ein Update.
    if (s === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return "update";
    return "nein";
  },

  async freigaben() {
    const erteilt = await getGrantedPermissions();
    return new Set(freigabenAus(erteilt as { accessType: string; recordType: string }[]));
  },

  async einheiten(von, bis) {
    const roh = await alle<RohEinheit>("ExerciseSession", von, bis);
    return roh.map((r) => einheitAus(r, SPORT_NAMEN)).filter((e): e is NonNullable<typeof e> => e !== null);
  },

  async details(e, f) {
    const fenster = zeitraum(e.start, e.ende);
    const herkunft = e.herkunft ? [e.herkunft] : undefined;
    const aus = { timeRangeFilter: fenster, ...(herkunft ? { dataOriginFilter: herkunft } : {}) };
    const out: Partial<HcWireEinheit> = {};
    if (f.has("puls")) {
      const a = await versuch(() => aggregateRecord({ recordType: "HeartRate", ...aus }));
      out.pulsMittel = positiv(a?.BPM_AVG);
      out.pulsMax = positiv(a?.BPM_MAX);
    }
    if (f.has("distanz")) out.distanzM = positiv((await versuch(() => aggregateRecord({ recordType: "Distance", ...aus })))?.DISTANCE?.inMeters);
    if (f.has("aktivKcal")) {
      out.kcal = positiv((await versuch(() => aggregateRecord({ recordType: "ActiveCaloriesBurned", ...aus })))?.ACTIVE_CALORIES_TOTAL?.inKilocalories);
    }
    if (f.has("hoehe")) {
      out.hoehenmeterAuf = positiv((await versuch(() => aggregateRecord({ recordType: "ElevationGained", ...aus })))?.ELEVATION_GAINED_TOTAL?.inMeters);
    }
    if (f.has("leistung")) out.leistungMittel = positiv((await versuch(() => aggregateRecord({ recordType: "Power", ...aus })))?.POWER_AVG?.inWatts);
    // Der Verlauf fuer Runden, Zonen und das Bild nach der Einheit.
    const puls = f.has("puls") ? ((await versuch(() => alle<RohPulsSerie>("HeartRate", e.start, e.ende, e.herkunft))) ?? []) : [];
    const leistung = f.has("leistung") ? ((await versuch(() => alle<RohLeistungSerie>("Power", e.start, e.ende, e.herkunft))) ?? []) : [];
    const distanz = f.has("distanz") ? ((await versuch(() => alle<RohDistanz>("Distance", e.start, e.ende, e.herkunft))) ?? []) : [];
    out.verlauf = verlaufAusSerien(e.start, e.ende, { puls, leistung, distanz });
    return out;
  },

  async naechte(von, bis) {
    const roh = await alle<RohNacht>("SleepSession", von, bis);
    return roh.map(nachtAus).filter((n): n is NonNullable<typeof n> => n !== null);
  },

  async messungen(von, bis, arten, naechte) {
    const out = [];
    for (const art of arten) {
      const roh = await alle<RohMessung>(MESSART_TYP[art], von, bis);
      if (art === "spo2" || art === "atemfrequenz") out.push(...nachtMittel(art, roh, naechte));
      else out.push(...roh.map((r) => messungAus(art, r)).filter((m): m is NonNullable<typeof m> => m !== null));
    }
    return out;
  },

  async tage(vonDatum, bisDatum, mitKcal) {
    // Ortszeit-Mitternacht des Telefons als Zeitpunkt; die Bibliothek macht
    // daraus wieder eine LocalDateTime (getTimeRangeFilterLocal).
    const von = new Date(`${vonDatum}T00:00:00`);
    const bis = new Date(new Date(`${bisDatum}T00:00:00`).getTime() + 86_400_000);
    const fenster = zeitraum(von, bis);
    const schritte = (await aggregateGroupByPeriod({ recordType: "Steps", timeRangeFilter: fenster, timeRangeSlicer: { period: "DAYS", length: 1 } })) as unknown as RohTagesGruppe[];
    const kcal = mitKcal
      ? (((await versuch(() =>
          aggregateGroupByPeriod({ recordType: "ActiveCaloriesBurned", timeRangeFilter: fenster, timeRangeSlicer: { period: "DAYS", length: 1 } }),
        )) ?? []) as unknown as RohTagesGruppe[])
      : [];
    return tageAus(schritte, kcal);
  },
};
