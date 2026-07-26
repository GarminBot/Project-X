// Reine Datenaufbereitung für die einzelnen /analytics-Panels — nimmt
// bereits geladene Aktivitäten/Gesundheitsdaten entgegen und formt sie in
// die Shapes, die die Chart-Komponenten direkt rendern können. Getrennt von
// lib/trainingLoad.ts (das ist die eigentliche Lastberechnung), damit beide
// Dateien überschaubar bleiben.

import { classifySport } from "./trainingLoad";

export type ShapingActivity = {
  date: string;
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
};

export type WeeklyRollingStats = {
  sessions: number;
  prevSessions: number;
  volumeHours: number;
  prevVolumeHours: number;
  distanceKm: number;
  prevDistanceKm: number;
  avgPaceMinPerKm: number | null;
  prevAvgPaceMinPerKm: number | null;
  avgHr: number | null;
  prevAvgHr: number | null;
};

// Gemeinsame Pace-Formatierung (min:sek/km) — NICHT einfach toFixed(2) +
// Punkt-durch-Doppelpunkt-Ersetzen, das würde z.B. 5.98 (5min 58.8s) als
// "5:98" ausgeben (98 "Sekunden" gibt es nicht). Sekunden korrekt runden
// und bei 60 in die nächste Minute überlaufen lassen.
export function formatPace(minPerKm: number): string {
  let m = Math.floor(minPerKm);
  let s = Math.round((minPerKm - m) * 60);
  if (s === 60) {
    s = 0;
    m += 1;
  }
  return `${m}:${s.toString().padStart(2, "0")}/km`;
}

function daysAgoIso(days: number, todayIso: string): string {
  const d = new Date(todayIso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function avg(values: number[]): number | null {
  return values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

export function computeWeeklyRolling(activities: ShapingActivity[], todayIso: string): WeeklyRollingStats {
  const sevenAgo = daysAgoIso(7, todayIso);
  const fourteenAgo = daysAgoIso(14, todayIso);
  const last7 = activities.filter((a) => a.date >= sevenAgo && a.date <= todayIso);
  const prev7 = activities.filter((a) => a.date >= fourteenAgo && a.date < sevenAgo);

  const sum = (items: ShapingActivity[], f: (a: ShapingActivity) => number) => items.reduce((s, a) => s + f(a), 0);

  return {
    sessions: last7.length,
    prevSessions: prev7.length,
    volumeHours: Math.round((sum(last7, (a) => a.durationMin) / 60) * 10) / 10,
    prevVolumeHours: Math.round((sum(prev7, (a) => a.durationMin) / 60) * 10) / 10,
    distanceKm: Math.round(sum(last7, (a) => a.distanceKm) * 10) / 10,
    prevDistanceKm: Math.round(sum(prev7, (a) => a.distanceKm) * 10) / 10,
    avgPaceMinPerKm: avg(last7.map((a) => a.avgPaceMinPerKm).filter((v): v is number => v != null)),
    prevAvgPaceMinPerKm: avg(prev7.map((a) => a.avgPaceMinPerKm).filter((v): v is number => v != null)),
    avgHr: avg(last7.map((a) => a.avgHr).filter((v): v is number => v != null)),
    prevAvgHr: avg(prev7.map((a) => a.avgHr).filter((v): v is number => v != null)),
  };
}

export type HeatmapCell = { date: string; level: 0 | 1 | 2 | 3 | 4; minutes: number };

// Wochen als Spalten (älteste links), Wochentage als Zeilen (Mo-So) — wie im
// GitHub-Contributions-Stil. weeks Kalenderwochen zurück ab todayIso.
export function computeConsistencyHeatmap(activities: ShapingActivity[], todayIso: string, weeks = 12): HeatmapCell[][] {
  const minutesByDate = new Map<string, number>();
  for (const a of activities) minutesByDate.set(a.date, (minutesByDate.get(a.date) ?? 0) + a.durationMin);

  const today = new Date(todayIso + "T00:00:00Z");
  const dayOfWeek = (today.getUTCDay() + 6) % 7; // 0=Mo
  const gridEnd = new Date(today);
  gridEnd.setUTCDate(gridEnd.getUTCDate() + (6 - dayOfWeek)); // bis Sonntag dieser Woche
  const gridStart = new Date(gridEnd);
  gridStart.setUTCDate(gridStart.getUTCDate() - (weeks * 7 - 1));

  const columns: HeatmapCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(gridStart);
      date.setUTCDate(date.getUTCDate() + w * 7 + d);
      const iso = date.toISOString().slice(0, 10);
      const minutes = minutesByDate.get(iso) ?? 0;
      const level: HeatmapCell["level"] = minutes === 0 ? 0 : minutes < 30 ? 1 : minutes < 60 ? 2 : minutes < 90 ? 3 : 4;
      col.push({ date: iso, level, minutes });
    }
    columns.push(col);
  }
  return columns;
}

export type WeekVolume = { weekStart: string; label: string; rideHours: number; runHours: number; otherHours: number };

export function computeWeeklyVolume(activities: ShapingActivity[], todayIso: string, weeks = 12): WeekVolume[] {
  const today = new Date(todayIso + "T00:00:00Z");
  const dayOfWeek = (today.getUTCDay() + 6) % 7;
  const thisWeekStart = new Date(today);
  thisWeekStart.setUTCDate(thisWeekStart.getUTCDate() - dayOfWeek);

  const result: WeekVolume[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = new Date(thisWeekStart);
    start.setUTCDate(start.getUTCDate() - w * 7);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);

    const inWeek = activities.filter((a) => a.date >= startIso && a.date <= endIso);
    const hoursFor = (bucket: "ride" | "run" | "other") =>
      Math.round((inWeek.filter((a) => classifySport(a.type) === bucket).reduce((s, a) => s + a.durationMin, 0) / 60) * 10) / 10;

    result.push({
      weekStart: startIso,
      label: `Wk ${new Date(startIso + "T12:00:00Z").toLocaleDateString("de-CH", { month: "short", day: "numeric" })}`,
      rideHours: hoursFor("ride"),
      runHours: hoursFor("run"),
      otherHours: hoursFor("other"),
    });
  }
  return result;
}

export type PacePoint = { date: string; paceMinPerKm: number };

export function computePaceTrend(activities: ShapingActivity[], sport: "ride" | "run"): PacePoint[] {
  return activities
    .filter((a) => classifySport(a.type) === sport && a.avgPaceMinPerKm != null && a.avgPaceMinPerKm > 0)
    .map((a) => ({ date: a.date, paceMinPerKm: a.avgPaceMinPerKm! }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type EfficiencyPoint = { avgHr: number; paceMinPerKm: number };

export function computeAerobicEfficiency(activities: ShapingActivity[], sport: "ride" | "run"): EfficiencyPoint[] {
  return activities
    .filter((a) => classifySport(a.type) === sport && a.avgHr != null && a.avgPaceMinPerKm != null && a.avgPaceMinPerKm > 0)
    .map((a) => ({ avgHr: a.avgHr!, paceMinPerKm: a.avgPaceMinPerKm! }));
}

export type LoggedActivity = {
  id: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  source: string;
};

export type ActivityLogGroup = { activities: LoggedActivity[]; sources: string[] };

// Erkennt wahrscheinliche Duplikate rein zur ANZEIGE (keine DB-Änderung):
// gleicher Tag, ähnliche Dauer (±10%) und Distanz (±15%), aber
// unterschiedliche Quelle — typischer Fall, wenn Garmin automatisch zu
// Strava hochlädt. Reine Heuristik, kein Beweis — deshalb "möglich",
// nicht automatisch gelöscht.
// Quellen benennen dieselbe Sportart unterschiedlich (Strava deutsch, Garmin
// englisch). Für den Duplikat-Vergleich zählt nur die grobe Familie — und nur
// dann, wenn BEIDE Seiten eindeutig sind: "Sonstiges" ist bei Strava ein
// Sammelbecken (eine E-Bike-Ausfahrt landet dort, während Garmin sie als
// "cycling" führt) und darf deshalb nie ein Ausschlussgrund sein.
const TYPE_FAMILY: Record<string, string> = {
  lauf: "run", laufen: "run", running: "run", run: "run",
  rad: "ride", radfahren: "ride", cycling: "ride", ride: "ride",
  kraft: "strength", krafttraining: "strength", strength: "strength", strength_training: "strength",
  schwimmen: "swim", swimming: "swim", swim: "swim",
};

function typeFamily(type: string): string | null {
  return TYPE_FAMILY[type.trim().toLowerCase()] ?? null;
}

function relativeDiff(a: number, b: number): number {
  const max = Math.max(a, b);
  return max === 0 ? 0 : Math.abs(a - b) / max;
}

// Ist das sehr wahrscheinlich dieselbe reale Einheit, nur aus zwei Quellen?
//
// Die frühere Regel verlangte Dauer UND Distanz jeweils eng beieinander
// (±10% / ±15%). An echten Daten dieses Athleten ist das zu streng: Strava
// zählt bei Radfahrten die BEWEGUNGSZEIT, Garmin die Gesamtzeit — bei
// identischer Distanz (0.0% Abweichung!) lagen die Dauern 10.7% bzw. 14.3%
// auseinander, und beide Einheiten lösten je eine eigene Coach-Nachricht aus.
//
// Deshalb ist jetzt die DISTANZ das starke Indiz: stimmt sie auf 2% überein,
// ist es dieselbe Strecke. Die Dauer dient nur noch als grobe Plausibilität
// (bis 40%), damit z.B. ein 10-km-Lauf nicht mit einer 10-km-Radfahrt
// verschmilzt. Die alte Regel bleibt als zweiter Weg bestehen — sie deckt die
// Fälle ohne Distanz ab (Kraft, Yoga), wo es nur die Dauer gibt.
function isLikelySameActivity(a: LoggedActivity, b: LoggedActivity): boolean {
  if (a.source === b.source || a.date !== b.date) return false;

  // Zwei eindeutig verschiedene Sportarten sind nie dieselbe Einheit, egal wie
  // ähnlich die Zahlen zufällig aussehen.
  const famA = typeFamily(a.type);
  const famB = typeFamily(b.type);
  if (famA && famB && famA !== famB) return false;

  const durDiff = relativeDiff(a.durationMin, b.durationMin);
  const hasDistance = a.distanceKm > 0.05 && b.distanceKm > 0.05;

  if (hasDistance && relativeDiff(a.distanceKm, b.distanceKm) <= 0.02 && durDiff <= 0.4) return true;

  return durDiff <= 0.1 && Math.abs(b.distanceKm - a.distanceKm) <= Math.max(a.distanceKm, b.distanceKm, 1) * 0.15;
}

export function groupLikelyDuplicateActivities<T extends LoggedActivity>(activities: T[]): { activities: T[]; sources: string[] }[] {
  const sorted = [...activities].sort((a, b) => b.date.localeCompare(a.date));
  const used = new Set<string>();
  const groups: { activities: T[]; sources: string[] }[] = [];

  for (const a of sorted) {
    if (used.has(a.id)) continue;
    const group = [a];
    used.add(a.id);
    for (const b of sorted) {
      if (used.has(b.id)) continue;
      // Eine reale Einheit liefert pro Quelle höchstens EINE Zeile. Ohne diese
      // Schranke könnten über einen gemeinsamen Partner zwei verschiedene
      // Einheiten derselben Quelle in einer Gruppe landen.
      if (group.some((g) => g.source === b.source)) continue;
      // Gegen die bereits im Bund befindlichen Einträge prüfen, nicht nur
      // gegen den ersten: sonst hinge das Ergebnis an der Reihenfolge.
      if (group.some((g) => isLikelySameActivity(g, b))) {
        group.push(b);
        used.add(b.id);
      }
    }
    groups.push({ activities: group, sources: [...new Set(group.map((g) => g.source))] });
  }
  return groups;
}
