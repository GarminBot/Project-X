// Health Connect → unsere Zeilen: Einheiten nach `activities`, Naechte,
// Messungen und Tageszaehler nach `health_metrics`. Rein und ohne Datenbank
// (tests/healthConnectAbbildung.test.mjs); geschrieben wird in verarbeite.ts.
//
// Die Regeln sind die der iOS-Sync-App (lib/healthkit/abbildung.ts), damit
// ein Samsung-Athlet dieselben Zahlen sieht wie ein Apple-Athlet:
//   - eine Nacht gehoert zum Tag des AUFWACHENS (Ende, Ortszeit);
//   - Schlafphasen nur, wenn die Uhr wirklich Phasen misst (Tief oder REM) —
//     sonst stuende "Leicht 480 Min" fuer eine Uhr, die nur "schlaeft" kennt;
//   - ein Paketname wird zum Namen der App, die gemessen hat (origin);
//   - ist der Anbieter dahinter direkt verbunden (Garmin, Polar …), wird sein
//     Datensatz hier uebersprungen, sonst kaeme er doppelt (D3 der iOS-App).
//
// Sportarten und Herkunftsnamen teilen sich die Uebersetzung mit Google
// Health (lib/googleHealth.ts sportAusTyp): die Google Health API ist das
// Wolken-Gegenstueck von Health Connect, die Namen der Sportarten sind
// dieselben ("RUNNING", "BIKING_STATIONARY", "STRENGTH_TRAINING").

import type { GarminActivityDetail, PerformanceSettings, WorkoutVerlauf } from "@/db/schema";
import { sportAusTyp } from "@/lib/googleHealth";
import { detailAusVerlauf } from "@/lib/healthkit/workoutDetail";
import type { HcBatch, HcEinheit, HcMessung, HcNacht, HcSchlafstufe, HcTag } from "./format";

/** Die Quelle in activities.source und health_metrics.source. */
export const HC_QUELLE = "Health Connect";

const TAG_MS = 86_400_000;

// ── Zeit ────────────────────────────────────────────────────────────────────

/** ISO-Datum des Zeitpunkts bei diesem Versatz. */
export function lokalesDatum(d: Date, offsetMin: number): string {
  return new Date(d.getTime() + offsetMin * 60_000).toISOString().slice(0, 10);
}
/** "YYYY-MM-DD HH:MM:SS" in Ortszeit — dieselbe Form wie Garmins startTimeLocal. */
export function lokalerStempel(d: Date, offsetMin: number): string {
  return new Date(d.getTime() + offsetMin * 60_000).toISOString().slice(0, 19).replace("T", " ");
}
/** Alle Kalendertage von `von` bis `bis` (je einschliesslich). */
export function tageImFenster(von: string, bis: string): string[] {
  const out: string[] = [];
  const ende = Date.parse(`${bis}T00:00:00Z`);
  for (let t = Date.parse(`${von}T00:00:00Z`); t <= ende; t += TAG_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

// ── Herkunft ────────────────────────────────────────────────────────────────

/**
 * Paketnamen der schreibenden Apps → der Name, den der Athlet kennt. Exakte
 * Treffer zuerst; danach Teilworte, weil Hersteller ihre Pakete umbenennen
 * (Zepp hiess frueher Amazfit, Mi Fitness frueher Xiaomi Wear).
 */
const APP_NAMEN: Readonly<Record<string, string>> = {
  "com.sec.android.app.shealth": "Samsung Health",
  "com.huami.watch.hmwatchmanager": "Zepp",
  "com.xiaomi.hm.health": "Zepp Life",
  "com.mi.health": "Mi Fitness",
  "com.xiaomi.wearable": "Mi Fitness",
  "com.huawei.health": "Huawei Health",
  "com.fitbit.fitbitmobile": "Fitbit",
  "com.google.android.apps.fitness": "Google Fit",
  "com.google.android.apps.healthdata": "Health Connect",
  "com.google.android.healthconnect.controller": "Health Connect",
  "com.garmin.android.apps.connectmobile": "Garmin",
  "fi.polar.polarflow": "Polar",
  "com.stt.android.suunto": "Suunto",
  "com.ouraring.oura": "Oura",
  "com.whoop.android": "WHOOP",
  "com.withings.wiscale2": "Withings",
  "com.strava": "Strava",
  "com.ultrahuman.android": "Ultrahuman",
  "com.cronometer.android": "Cronometer",
  "com.cronometer.android.gold": "Cronometer",
  "com.myfitnesspal.android": "MyFitnessPal",
  "com.yazio.android": "Yazio",
  "com.urbandroid.sleep": "Sleep as Android",
};

export function appName(paket: string | null | undefined): string | null {
  if (!paket) return null;
  const p = paket.trim().toLowerCase();
  if (!p) return null;
  const exakt = APP_NAMEN[p];
  if (exakt) return exakt;
  // Die Schritte des Telefons selbst: frueher "android", seit Juni 2026 ein
  // geraeteeigener Name com.android.healthconnect.phone.<hash>.
  if (p === "android" || p.startsWith("com.android.healthconnect.phone")) return "Telefon";
  if (p.includes("shealth") || (p.includes("samsung") && p.includes("health"))) return "Samsung Health";
  if (p.includes("huami") || p.includes("zepp") || p.includes("amazfit")) return "Zepp";
  if (p.includes("xiaomi") || p.includes("mi.health") || p.includes("mifit")) return "Mi Fitness";
  if (p.includes("huawei")) return "Huawei Health";
  if (p.includes("fitbit")) return "Fitbit";
  if (p.includes("garmin")) return "Garmin";
  if (p.includes("polar")) return "Polar";
  if (p.includes("suunto")) return "Suunto";
  if (p.includes("coros")) return "COROS";
  if (p.includes("ouraring")) return "Oura";
  if (p.includes("whoop")) return "WHOOP";
  if (p.includes("withings")) return "Withings";
  if (p.includes("strava")) return "Strava";
  if (p.includes("ultrahuman")) return "Ultrahuman";
  if (p.includes("cronometer")) return "Cronometer";
  return paket.trim();
}

/**
 * Welche Pakete zu einem direkt verbundenen Anbieter gehoeren. Liefert der
 * Anbieter selbst (Garmin ueber den eigenen Abruf), ist sein Datensatz in
 * Health Connect nur die Kopie — er wird uebersprungen, damit dieselbe
 * Einheit nicht zweimal in der Trainingslast steht. Praefixe statt exakter
 * Namen, weil die Hersteller je Region eigene Pakete fuehren.
 */
export const ANBIETER_PAKETE: Readonly<Record<string, readonly string[]>> = {
  garmin: ["com.garmin."],
  strava: ["com.strava"],
  whoop: ["com.whoop."],
  oura: ["com.ouraring."],
  polar: ["fi.polar."],
  suunto: ["com.stt.android.suunto", "com.suunto."],
  coros: ["com.coros.", "com.yf.smart.coros"],
  wahoo: ["com.wahoofitness."],
  zwift: ["com.zwift."],
  // Google Health liefert Fitbit und Pixel Watch selbst (lib/googleHealth.ts).
  google_health: ["com.fitbit.", "com.google.android.apps.fitness"],
};

/**
 * Werte, die eine App aus ihren EINSTELLUNGEN nach Health Connect schreibt,
 * nicht aus einer Messung. Polar Flow legt Ruhepuls, VO2max und Gewicht aus
 * den "physischen Einstellungen" ab (Polars Health-Connect-Hilfe) — als
 * Tageswert gelesen, stuende dort jeden Tag derselbe eingetippte Ruhepuls,
 * und die Bereitschaft rechnete mit einer Konstante.
 */
export const PROFILWERTE: Readonly<Record<string, readonly HcMessung["art"][]>> = {
  "fi.polar.polarflow": ["ruhepuls", "vo2max", "gewicht"],
};

export function istProfilwert(m: Pick<HcMessung, "art" | "herkunft">): boolean {
  const p = m.herkunft?.trim().toLowerCase() ?? "";
  return Object.entries(PROFILWERTE).some(([paket, arten]) => p.startsWith(paket) && arten.includes(m.art));
}

/** Gehoert der Datensatz einem direkt verbundenen Anbieter? Dann dessen Kennung, sonst null. */
export function direktVerbunden(paket: string | null | undefined, verbunden: ReadonlySet<string>): string | null {
  if (!paket) return null;
  const p = paket.trim().toLowerCase();
  for (const [anbieter, praefixe] of Object.entries(ANBIETER_PAKETE)) {
    if (!verbunden.has(anbieter)) continue;
    if (praefixe.some((x) => p.startsWith(x))) return anbieter;
  }
  return null;
}

// ── Einheiten ───────────────────────────────────────────────────────────────

export type HcAktivitaet = {
  externalId: string;
  date: string;
  startedAt: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  maxWatts: number | null;
  deviceWatts: boolean | null;
  /**
   * AKTIVE Kalorien (ohne Grundumsatz) — wie bei Apple Health. Die App
   * schickt nur ActiveCaloriesBurned; ein Gesamtwert kommt bewusst nicht
   * hierher, sonst haette dieselbe Spalte bei derselben Quelle zwei
   * Bedeutungen (lib/tdee.ts kcalOhneGrundumsatz).
   */
  calories: number | null;
  elevationGainM: number | null;
  source: typeof HC_QUELLE;
  detail: GarminActivityDetail;
  verlauf: WorkoutVerlauf | null;
};

export function externalIdFuer(hcId: string): string {
  return `hc-${hcId}`;
}

function runde(v: number | null | undefined, stellen: number): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const f = 10 ** stellen;
  return Math.round(v * f) / f;
}
/** Plausibler Puls — 300 bpm ist ein Sensorfehler, kein Wert. */
function plausiblerPuls(v: number | null | undefined): number | null {
  return v != null && Number.isFinite(v) && v >= 30 && v <= 230 ? Math.round(v) : null;
}

export function projiziereEinheit(
  e: HcEinheit,
  tzOffsetMin: number,
  settings: PerformanceSettings | null = null,
): HcAktivitaet | null {
  if (e.stub) return null;
  const offset = e.startOffsetMin ?? tzOffsetMin;
  const spanneSek = (e.ende.getTime() - e.start.getTime()) / 1000;
  const sek = e.aktivSek ?? spanneSek;
  if (!(sek > 0)) return null;
  const sport = sportAusTyp(e.typ);
  const app = appName(e.herkunft);
  // Fremde App im Titel wie bei Apple Health ("Lauf (Garmin)") — Health
  // Connect selbst ist nur der Sammler und sagt dem Athleten nichts.
  const titel = e.titel?.trim() || (app && app !== HC_QUELLE ? `${sport.title} (${app})` : sport.title);
  const distanceKm = e.distanzM != null && e.distanzM > 0 ? runde(e.distanzM / 1000, 2)! : 0;
  const durationMin = Math.max(1, Math.round(sek / 60));
  const ausVerlauf = detailAusVerlauf(e.verlauf, { type: sport.type, settings });
  const maxHr = plausiblerPuls(e.pulsMax) ?? ausVerlauf.maxHr;
  const kalorien = e.kcal != null && e.kcal > 0 ? Math.round(e.kcal) : null;
  const hoehenmeter = e.hoehenmeterAuf != null && e.hoehenmeterAuf >= 0 ? Math.round(e.hoehenmeterAuf) : null;
  const avgWatts = e.leistungMittel != null && e.leistungMittel > 0 ? Math.round(e.leistungMittel) : null;
  const detail: GarminActivityDetail = {
    quelle: HC_QUELLE,
    ...ausVerlauf.detail,
    ...(maxHr != null ? { maxHr } : {}),
    ...(kalorien != null ? { kalorien } : {}),
    ...(hoehenmeter != null ? { hoehenmeter } : {}),
    startZeit: e.start.toISOString(),
  };
  return {
    externalId: externalIdFuer(e.id),
    date: lokalesDatum(e.start, offset),
    startedAt: lokalerStempel(e.start, offset),
    title: titel,
    type: sport.type,
    distanceKm,
    durationMin,
    avgHr: plausiblerPuls(e.pulsMittel),
    avgPaceMinPerKm: distanceKm > 0 ? runde(durationMin / distanceKm, 2) : null,
    avgWatts,
    normalizedWatts: ausVerlauf.normalizedWatts,
    maxWatts: ausVerlauf.maxWatts,
    // Health Connect fuehrt Leistung nur, wenn ein Messer sie geschrieben hat.
    deviceWatts: avgWatts != null ? true : null,
    calories: kalorien,
    elevationGainM: hoehenmeter,
    source: HC_QUELLE,
    detail,
    verlauf: e.verlauf,
  };
}

// ── Naechte ─────────────────────────────────────────────────────────────────

const SCHLAF: ReadonlySet<HcSchlafstufe> = new Set<HcSchlafstufe>(["SLEEPING", "LIGHT", "DEEP", "REM"]);
const WACH: ReadonlySet<HcSchlafstufe> = new Set<HcSchlafstufe>(["AWAKE", "AWAKE_IN_BED"]);

export type HcNachtWert = {
  /** Tag des Aufwachens, Ortszeit. */
  date: string;
  schlafMin: number;
  ende: Date;
  start: Date;
  detail: Record<string, number>;
  origin: string | null;
};

function minuten(phasen: HcNacht["phasen"], stufen: ReadonlySet<HcSchlafstufe>): number {
  return phasen.filter((p) => stufen.has(p.stufe)).reduce((a, p) => a + (p.ende.getTime() - p.start.getTime()) / 60_000, 0);
}

/**
 * Eine Nacht als Tageswert. Ohne Phasen zaehlt die Spanne als Schlaf — so
 * schreiben einfache Baender und die Handeingabe in Health Connect; mit
 * Phasen zaehlt nur, was als Schlaf markiert ist (Wach und "aus dem Bett"
 * nicht).
 */
export function projiziereNacht(n: HcNacht, tzOffsetMin: number): HcNachtWert | null {
  const spanneMin = (n.ende.getTime() - n.start.getTime()) / 60_000;
  if (!(spanneMin > 0)) return null;
  const mitPhasen = n.phasen.length > 0;
  const schlafMin = mitPhasen ? minuten(n.phasen, SCHLAF) : spanneMin;
  if (!(schlafMin > 0)) return null;
  const tief = minuten(n.phasen, new Set<HcSchlafstufe>(["DEEP"]));
  const rem = minuten(n.phasen, new Set<HcSchlafstufe>(["REM"]));
  const detail: Record<string, number> = {};
  // Nur echte Phasen ablegen (dieselbe Regel wie bei Apple Health).
  if (tief + rem > 0) {
    detail.tiefMin = Math.round(tief);
    detail.remMin = Math.round(rem);
    detail.leichtMin = Math.round(minuten(n.phasen, new Set<HcSchlafstufe>(["LIGHT", "SLEEPING"])));
    detail.wachMin = Math.round(minuten(n.phasen, WACH));
  }
  return {
    date: lokalesDatum(n.ende, n.endeOffsetMin ?? tzOffsetMin),
    schlafMin: Math.round(schlafMin),
    start: n.start,
    ende: n.ende,
    detail,
    origin: appName(n.herkunft),
  };
}

// ── Tage ────────────────────────────────────────────────────────────────────

export type HcTagesWert = {
  date: string;
  sleepHours: number | null;
  sleepEndAt: Date | null;
  sleepDetail: Record<string, number> | null;
  restingHr: number | null;
  hrv: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  vo2max: number | null;
  steps: number | null;
  activeKcal: number | null;
  origin: string | null;
};

function mittel(werte: number[]): number | null {
  return werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;
}
function juengste(liste: HcMessung[]): HcMessung | null {
  return liste.reduce<HcMessung | null>((best, m) => (!best || m.zeit.getTime() > best.zeit.getTime() ? m : best), null);
}

/** Prozentwerte kommen je nach App als 0.97 oder 97 — hier immer 0-100. */
function prozent(v: number): number {
  return v > 0 && v <= 1 ? v * 100 : v;
}

/**
 * Die Tageswerte des Fensters. Jeder Tag im Fenster bekommt eine Zeile —
 * auch ohne Werte, dann bleiben alle Felder null (upsertHealthMetrics
 * ueberschreibt mit null nichts). Felder einer Art, die die App nicht
 * vollstaendig lesen konnte, bleiben null: lieber nichts als ein halber Tag.
 */
export function projiziereTage(
  batch: Pick<HcBatch, "fenster" | "vollstaendig" | "naechte" | "messungen" | "tage" | "device">,
  verbunden: ReadonlySet<string> = new Set(),
): HcTagesWert[] {
  const tz = batch.device.tzOffsetMin;
  const tage = tageImFenster(batch.fenster.von, batch.fenster.bis);
  const imFenster = new Set(tage);

  // Naechte je Aufwach-Tag — bei mehreren (Nickerchen) gilt die laengste.
  const nachtJeTag = new Map<string, HcNachtWert>();
  if (batch.vollstaendig.naechte) {
    for (const n of batch.naechte) {
      if (direktVerbunden(n.herkunft, verbunden)) continue;
      const w = projiziereNacht(n, tz);
      if (!w || !imFenster.has(w.date)) continue;
      const bisher = nachtJeTag.get(w.date);
      if (!bisher || w.schlafMin > bisher.schlafMin) nachtJeTag.set(w.date, w);
    }
  }

  const messungenJeTag = new Map<string, HcMessung[]>();
  if (batch.vollstaendig.messungen) {
    for (const m of batch.messungen) {
      if (direktVerbunden(m.herkunft, verbunden)) continue;
      if (istProfilwert(m)) continue;
      const d = lokalesDatum(m.zeit, m.offsetMin ?? tz);
      if (!imFenster.has(d)) continue;
      const liste = messungenJeTag.get(d) ?? [];
      liste.push(m);
      messungenJeTag.set(d, liste);
    }
  }

  const zaehlerJeTag = new Map<string, HcTag>();
  if (batch.vollstaendig.tage) for (const t of batch.tage) if (imFenster.has(t.datum)) zaehlerJeTag.set(t.datum, t);

  return tage.map((date): HcTagesWert => {
    const nacht = nachtJeTag.get(date) ?? null;
    const ms = messungenJeTag.get(date) ?? [];
    const art = (a: HcMessung["art"]) => ms.filter((m) => m.art === a);

    // SpO2 und Atmung gehoeren zur Nacht: nur, was waehrend ihr gemessen
    // wurde — ein Spotcheck am Nachmittag ist kein Nachtwert.
    const detail: Record<string, number> = { ...(nacht?.detail ?? {}) };
    if (nacht) {
      const inNacht = (m: HcMessung) => m.zeit.getTime() >= nacht.start.getTime() && m.zeit.getTime() <= nacht.ende.getTime();
      const spo2 = mittel(art("spo2").filter(inNacht).map((m) => prozent(m.wert)));
      if (spo2 != null) detail.spo2Prozent = runde(spo2, 1)!;
      const atmung = mittel(art("atemfrequenz").filter(inNacht).map((m) => m.wert));
      if (atmung != null) detail.atmungProMin = runde(atmung, 1)!;
    }

    const rhr = juengste(art("ruhepuls"));
    const hrv = mittel(art("hrv_rmssd").map((m) => m.wert));
    const gewicht = juengste(art("gewicht"));
    const fett = juengste(art("koerperfett"));
    const vo2 = juengste(art("vo2max"));
    const zaehler = zaehlerJeTag.get(date) ?? null;

    // Herkunft: die Nacht zuerst (sie ist der wichtigste Wert des Morgens),
    // sonst die erste Messung des Tages.
    const origin = nacht?.origin ?? (ms.length > 0 ? appName(ms[0].herkunft) : null) ?? (zaehler ? appName(zaehler.herkunft[0]) : null);

    return {
      date,
      sleepHours: nacht ? runde(nacht.schlafMin / 60, 2) : null,
      sleepEndAt: nacht ? nacht.ende : null,
      sleepDetail: Object.keys(detail).length > 0 ? detail : null,
      restingHr: rhr ? Math.round(rhr.wert) : null,
      hrv: hrv != null ? runde(hrv, 1) : null,
      weightKg: gewicht ? runde(gewicht.wert, 2) : null,
      bodyFatPct: fett ? runde(prozent(fett.wert), 1) : null,
      vo2max: vo2 ? runde(vo2.wert, 1) : null,
      steps: zaehler?.schritte ?? null,
      activeKcal: zaehler?.aktivKcal ?? null,
      origin,
    };
  });
}

/** Hat ein Tag ueberhaupt einen Wert? Leere Tage schreiben wir nicht. */
export function hatWert(t: HcTagesWert): boolean {
  return [t.sleepHours, t.restingHr, t.hrv, t.weightKg, t.bodyFatPct, t.vo2max, t.steps, t.activeKcal].some((v) => v != null) || t.sleepDetail != null;
}
