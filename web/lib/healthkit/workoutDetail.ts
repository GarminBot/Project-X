// Aus dem Workout-Verlauf der Sync-App (activities.workout_series) die
// Detailansicht rechnen, die Garmin fertig liefert: Runden, Zeit je
// Herzfrequenz- und Leistungszone, Trittfrequenz, Normalized Power, Max-Puls.
//
// ── WARUM ES DIESES MODUL BRAUCHT ──────────────────────────────────────────
//
// Der Verlauf wurde seit Phase 1 der Sync-App gespeichert — mit dem im
// Schema festgehaltenen Zweck, die Execution-Engine (lib/execution.ts: VI,
// Drift, EF) zu speisen. Gelesen hat ihn niemand: die Engine rechnet die
// aerobe Drift aus `garminDetail.runden`, die Zonen-Auswertung auf /analytics
// aus `garminDetail.zonenMinuten`, und beides blieb fuer Apple-Einheiten leer.
// Ein Athlet mit Apple Watch bekam damit weder Drift noch Zonenverteilung,
// obwohl die Sekundenaufloesung dafuer in der Datenbank lag.
//
// Statt die Leser um einen zweiten Datenpfad zu erweitern, wird hier EINMAL
// beim Ankommen der Einheit dieselbe Struktur erzeugt, die Garmin liefert
// (GarminActivityDetail, siehe db/schema.ts `quelle`). Alle Leser greifen
// dann ohne Sonderfall.
//
// Rein und ohne Datenbank — pruefbar in tests/healthkitWorkoutDetail.test.mjs.
// Die Zonen-Grenzen kommen aus denselben Regeln wie "Deine Zonen" auf
// /analytics (components/analytics/klartext/ZonenHeute.tsx hfZonen): eigene
// Obergrenzen des Athleten vor %LTHR (lib/uhr/zielUmrechnung.ts).

import type { GarminActivityDetail, GarminRunde, GarminZonenMinuten, PerformanceSettings, WorkoutVerlauf, ZoneCeilings } from "@/db/schema";
import { PCT_LTHR, wattZone } from "@/lib/uhr/zielUmrechnung";
import { classifySport, type SportBucket } from "@/lib/trainingLoad";

/** Wie Garmin: hoechstens so viele Runden, sonst waechst der Kontext mit jedem Ultra. */
export const MAX_RUNDEN = 60;
/** Runden ohne Distanz (Indoor, Kraft, Schwimmen ohne Streckenreihe): feste Zeitscheiben. */
export const ZEIT_RUNDE_SEK = 300;
/** Ab dieser Restdistanz zaehlt die letzte, unvollstaendige Runde noch mit. */
const MIN_RESTRUNDE_M = 100;
/** Coggan: Normalized Power ueber ein 30-Sekunden-Fenster. */
const NP_FENSTER_SEK = 30;

type Reihe = (number | null)[];

function mittel(werte: number[]): number | null {
  return werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;
}
function runde(v: number | null, stellen: number): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  const f = 10 ** stellen;
  return Math.round(v * f) / f;
}
function reihe(v: WorkoutVerlauf, name: string): Reihe | null {
  const r = v.reihen[name];
  return Array.isArray(r) && r.length > 0 ? r : null;
}
function laenge(v: WorkoutVerlauf): number {
  return Math.max(0, ...Object.values(v.reihen).map((r) => r.length));
}

/**
 * Die Pulszonen-Obergrenzen (Zone 1-4) in bpm fuer diese Sportart — oder
 * null, wenn der Athlet keinen Schwellenpuls hat. Dieselbe Regel wie auf
 * /analytics: eigene Grenzen gewinnen, sonst %LTHR.
 */
export function zonenGrenzenBpm(settings: PerformanceSettings | null | undefined, sport: SportBucket): [number, number, number, number] | null {
  const eigene: ZoneCeilings | undefined = sport === "ride" ? settings?.customZones?.ride : settings?.customZones?.run;
  const lthr = sport === "ride" ? settings?.lthrRide : (settings?.lthrRun ?? settings?.lthrRide);
  const z = (eigen: number | undefined, pct: number): number | null => eigen ?? (lthr ? Math.round(lthr * pct) : null);
  const z1 = z(eigene?.z1Max, PCT_LTHR.z1);
  const z2 = z(eigene?.z2Max, PCT_LTHR.z2);
  const z3 = z(eigene?.z3Max, PCT_LTHR.z3);
  const z4 = z(eigene?.z4Max, PCT_LTHR.z4);
  if (z1 == null || z2 == null || z3 == null || z4 == null) return null;
  return [z1, z2, z3, z4];
}

/**
 * Zeit je Herzfrequenzzone aus der Pulsreihe. Jede Zeitscheibe mit Messwert
 * zaehlt zu genau einer Zone; Scheiben ohne Puls zaehlen nirgends — sie
 * fehlen, sie sind nicht "Zone 1".
 */
export function hfZonenMinuten(hr: Reihe, schrittSek: number, grenzen: [number, number, number, number]): GarminZonenMinuten[] {
  const sekunden = [0, 0, 0, 0, 0];
  for (const w of hr) {
    if (w == null || !Number.isFinite(w) || w <= 0) continue;
    const zone = w <= grenzen[0] ? 0 : w <= grenzen[1] ? 1 : w <= grenzen[2] ? 2 : w <= grenzen[3] ? 3 : 4;
    sekunden[zone] += schrittSek;
  }
  if (sekunden.every((s) => s === 0)) return [];
  return sekunden.map((s, i) => ({
    zone: i + 1,
    minuten: Math.round(s / 60),
    von: i === 0 ? 0 : grenzen[i - 1] + 1,
    ...(i < 4 ? { bis: grenzen[i] } : {}),
    einheit: "bpm" as const,
  }));
}

/** Zeit je Coggan-Leistungszone (1-7) — nur mit bekannter FTP sinnvoll. */
export function leistungsZonenMinuten(power: Reihe, schrittSek: number, ftp: number): GarminZonenMinuten[] {
  const sekunden = [0, 0, 0, 0, 0, 0, 0];
  for (const w of power) {
    if (w == null || !Number.isFinite(w) || w < 0) continue;
    sekunden[wattZone(w / ftp) - 1] += schrittSek;
  }
  if (sekunden.every((s) => s === 0)) return [];
  return sekunden.map((s, i) => ({ zone: i + 1, minuten: Math.round(s / 60), einheit: "watt" as const }));
}

/**
 * Normalized Power nach Coggan: 30-Sekunden-Gleitmittel, vierte Potenz,
 * Mittel, vierte Wurzel. Null, wenn die Reihe fuer ein einziges Fenster zu
 * kurz ist — ein NP aus zehn Sekunden waere nur ein Durchschnitt mit
 * falschem Etikett.
 */
export function normalizedPowerAus(power: Reihe, schrittSek: number): number | null {
  const werte = power.map((w) => (w != null && Number.isFinite(w) && w >= 0 ? w : null));
  const fenster = Math.max(1, Math.round(NP_FENSTER_SEK / schrittSek));
  if (werte.filter((w) => w != null).length < fenster) return null;
  let summe4 = 0;
  let n = 0;
  for (let i = 0; i + fenster <= werte.length; i++) {
    let s = 0;
    let k = 0;
    for (let j = i; j < i + fenster; j++) {
      const w = werte[j];
      if (w == null) continue;
      s += w;
      k++;
    }
    if (k < fenster / 2) continue; // halb leeres Fenster: keine Aussage
    const m = s / k;
    summe4 += m ** 4;
    n++;
  }
  if (n === 0) return null;
  return Math.round((summe4 / n) ** 0.25);
}

/**
 * Runden aus dem Verlauf.
 *
 * Mit Distanzreihe: Kilometer-Runden wie Garmins Autolap (bei sehr langen
 * Einheiten Mehrkilometer-Runden, damit der Deckel haelt). Ohne Distanz:
 * feste Zeitscheiben — dann tragen die Runden Puls und Dauer, aber kein Tempo,
 * und lib/execution.ts kann daraus keine Drift rechnen (das ist richtig so:
 * ohne Strecke gibt es kein "langsamer bei gleichem Puls").
 *
 * Nach Sekunden gewichtete Mittel, keine Scheibenzaehlung: eine Scheibe ohne
 * Puls verkuerzt die Rundenzeit nicht.
 */
export function rundenAus(v: WorkoutVerlauf): GarminRunde[] {
  const n = laenge(v);
  if (n === 0 || !(v.schrittSek > 0)) return [];
  const hr = reihe(v, "heartRate");
  const dist = reihe(v, "distance");
  const gesamtM = dist ? dist.reduce<number>((a, b) => a + (b ?? 0), 0) : 0;

  const runden: GarminRunde[] = [];
  const schliesse = (scheiben: number, distanzM: number | null, pulse: number[]) => {
    if (scheiben === 0) return;
    const sekunden = scheiben * v.schrittSek;
    const r: GarminRunde = { sekunden };
    if (distanzM != null && distanzM > 0) {
      r.distanzM = Math.round(distanzM);
      r.paceMinProKm = runde(sekunden / 60 / (distanzM / 1000), 2) ?? undefined;
    }
    const p = mittel(pulse);
    if (p != null) r.puls = Math.round(p);
    runden.push(r);
  };

  if (dist && gesamtM >= 1000) {
    // Kilometerrunden; bei mehr als MAX_RUNDEN Kilometern entsprechend laenger.
    // Gleitkomma: 60 x 16.667 m sind 999.9999 m — ohne Toleranz schloesse jede
    // Runde eine Scheibe zu spaet, und aus 120 km wuerden 3-km-Runden.
    const EPS = 1e-6;
    const rundeM = 1000 * Math.ceil(gesamtM / 1000 / MAX_RUNDEN - EPS);
    let acc = 0;
    let scheiben = 0;
    let pulse: number[] = [];
    for (let i = 0; i < n; i++) {
      acc += dist[i] ?? 0;
      scheiben++;
      const p = hr?.[i];
      if (p != null && Number.isFinite(p) && p > 0) pulse.push(p);
      if (acc + EPS >= rundeM) {
        schliesse(scheiben, acc, pulse);
        acc = 0;
        scheiben = 0;
        pulse = [];
      }
    }
    if (acc >= MIN_RESTRUNDE_M) schliesse(scheiben, acc, pulse);
    return runden;
  }

  // Zeitscheiben — so lang, dass der Deckel haelt.
  const gesamtSek = n * v.schrittSek;
  const rundeSek = ZEIT_RUNDE_SEK * Math.ceil(gesamtSek / ZEIT_RUNDE_SEK / MAX_RUNDEN);
  const scheibenJeRunde = Math.max(1, Math.round(rundeSek / v.schrittSek));
  for (let start = 0; start < n; start += scheibenJeRunde) {
    const ende = Math.min(n, start + scheibenJeRunde);
    const pulse: number[] = [];
    let distanzM = 0;
    for (let i = start; i < ende; i++) {
      const p = hr?.[i];
      if (p != null && Number.isFinite(p) && p > 0) pulse.push(p);
      distanzM += dist?.[i] ?? 0;
    }
    schliesse(ende - start, dist ? distanzM : null, pulse);
  }
  return runden;
}

export type VerlaufDetail = {
  detail: Partial<GarminActivityDetail>;
  /** Aus der Leistungsreihe — die App liefert nur den Durchschnitt. */
  normalizedWatts: number | null;
  maxWatts: number | null;
  /** Rueckfall, falls die Statistik der App keinen Maximalpuls hatte. */
  maxHr: number | null;
};

/**
 * Alles, was sich aus dem Verlauf ableiten laesst. Jedes Feld nur, wenn die
 * Grundlage da ist — ein leeres Objekt ist die ehrliche Antwort auf einen
 * Verlauf ohne Reihen.
 */
export function detailAusVerlauf(v: WorkoutVerlauf | null | undefined, p: { type: string; settings: PerformanceSettings | null | undefined }): VerlaufDetail {
  const leer: VerlaufDetail = { detail: {}, normalizedWatts: null, maxWatts: null, maxHr: null };
  if (!v || !(v.schrittSek > 0) || laenge(v) === 0) return leer;
  const sport = classifySport(p.type);
  const detail: Partial<GarminActivityDetail> = {};

  const runden = rundenAus(v);
  if (runden.length >= 2) detail.runden = runden;

  const hr = reihe(v, "heartRate");
  let maxHr: number | null = null;
  if (hr) {
    const grenzen = zonenGrenzenBpm(p.settings, sport);
    if (grenzen) {
      const zonen = hfZonenMinuten(hr, v.schrittSek, grenzen);
      if (zonen.length) detail.zonenMinuten = zonen;
    }
    const werte = hr.filter((w): w is number => w != null && Number.isFinite(w) && w > 0);
    if (werte.length) maxHr = Math.round(Math.max(...werte));
  }

  const power = reihe(v, "power");
  let normalizedWatts: number | null = null;
  let maxWatts: number | null = null;
  if (power) {
    normalizedWatts = normalizedPowerAus(power, v.schrittSek);
    const werte = power.filter((w): w is number => w != null && Number.isFinite(w) && w > 0);
    if (werte.length) maxWatts = Math.round(Math.max(...werte));
    // Leistungszonen nur auf dem Rad: Coggans Tabelle ist eine Radtabelle,
    // Laufwatt (Stryd) haben andere Zonen, und die Rad-FTP ist dort ohnehin
    // der falsche Bezug (lib/sportreihe.ts).
    const ftp = p.settings?.ftpWatts;
    if (sport === "ride" && ftp && ftp > 0) {
      const lz = leistungsZonenMinuten(power, v.schrittSek, ftp);
      if (lz.length) detail.leistungsZonenMinuten = lz;
    }
  }

  const cadence = reihe(v, "cadence");
  if (cadence) {
    const werte = cadence.filter((w): w is number => w != null && Number.isFinite(w) && w > 0);
    // Mindestens ein paar Minuten Messung, sonst ist der Mittelwert ein Zufall.
    if (werte.length * v.schrittSek >= 120) {
      const m = mittel(werte);
      if (m != null) detail.trittfrequenz = Math.round(m);
    }
  }

  return { detail, normalizedWatts, maxWatts, maxHr };
}
