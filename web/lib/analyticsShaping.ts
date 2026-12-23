// Reine Datenaufbereitung für die einzelnen /analytics-Panels — nimmt
// bereits geladene Aktivitäten/Gesundheitsdaten entgegen und formt sie in
// die Shapes, die die Chart-Komponenten direkt rendern können. Getrennt von
// lib/trainingLoad.ts (das ist die eigentliche Lastberechnung), damit beide
// Dateien überschaubar bleiben.

import { classifySport } from "./trainingLoad";
import { disziplinDerEinheit, type Disziplin } from "./sportreihe";
import { DEFAULT_SOURCE_PRIORITY, MANUAL_SOURCE, mitManuell, quellenRang } from "./sourcePriority";
import { hatSpur } from "./route";
import { paceMinSek } from "./zeitformat";
import { reicheresDetail } from "./einheitDetail";
import { GARMIN, garminDabeiAus } from "./garminNennung";

export type ShapingActivity = {
  date: string;
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  /** Fuer die Disziplin einer "other"-Einheit (Fussball, Langlauf, Motocross) — lib/sportreihe.ts. */
  title?: string | null;
};

// Die Reihenfolge kommt jetzt vom Athleten (athlete_profiles.source_priority,
// aufgelöst in lib/sourcePriority.ts) statt aus einer eigenen Liste. Vorher
// stand hier eine dritte, leicht abweichende Kopie derselben Regel — "Manuell"
// steckte mitten in den Geräten, während lib/sync.ts sie gar nicht kannte und
// lib/repo.ts sie feldweise immer gewinnen liess. Dasselbe Training konnte
// dadurch im Chat anders aussehen als auf /analytics.

/**
 * Führt dieselbe reale Einheit aus mehreren Quellen zu EINER angereicherten
 * Zeile zusammen und ergänzt fehlende Werte, die sich rechnen lassen.
 *
 * WARUM: /analytics las bisher nur die Zeilen der höchstpriorisierten Quelle.
 * Bei einem echten Konto hiess das: nur Garmin — und Garmins Listen-Endpunkt
 * liefert weder Ø-Puls noch Pace. In der Produktions-Datenbank hatten so 35
 * von 36 Garmin-Zeilen keine Pace, während die Strava-Kopie derselben Einheit
 * sie in 39 von 39 Fällen hatte. Ergebnis auf der Seite: "Keine Pace-Daten für
 * Läufe" und "Keine Aktivitäten mit Puls UND Pace gleichzeitig", obwohl beides
 * vorlag — nur eben in der jeweils anderen Zeile.
 *
 * Die Pace wird zusätzlich aus Distanz und Dauer gerechnet, wenn keine Quelle
 * sie liefert: sie steckt vollständig in diesen beiden Werten.
 *
 * @param order Die Quellen-Reihenfolge des Athleten. Ohne Angabe gilt die
 *              Werkseinstellung — das ist der richtige Wert für reine
 *              Anzeige-Hilfsfunktionen ohne Athletenbezug, jeder Lesepfad mit
 *              userId sollte sie dagegen durchreichen.
 */
export function mergeDuplicateActivities<T extends LoggedActivity>(activities: T[], order?: string[]): T[] {
  const reihenfolge = mitManuell(order ?? DEFAULT_SOURCE_PRIORITY);
  return groupLikelyDuplicateActivities(activities).map((group) => {
    // Wer fuehrt: die Quelle des Athleten, aber nie ein Stummel (ordneEinheit).
    const sorted = ordneEinheit(group.activities, reihenfolge);
    const base = { ...sorted[0] };
    // MESSWERTE KOMMEN VOM GERÄT, auch wenn die manuelle Zeile führt.
    //
    // "Manuell" steht in der Reihenfolge ganz vorn, weil eine Angabe des
    // Athleten eine bewusste Aussage ist ("das war ein Fussballmatch, kein
    // Lauf") — für Titel, Art und sein Empfinden ist das genau richtig. Für
    // Distanz und Dauer ist es das NICHT: ein nachgetragenes "ca. 45 Min" ist
    // nicht leer, nur ungenau, und schlug damit die 52 gemessenen Minuten der
    // Uhr. Das geht direkt in hrTSS und damit in CTL/ATL/TSB und die
    // Überlastungsprüfung. Ergänzt wird also nicht nur, was fehlt: liegt eine
    // Gerätemessung vor, gewinnt sie.
    const geraet = sorted.find((a) => a.source !== MANUAL_SOURCE);
    if (base.source === MANUAL_SOURCE && geraet) {
      if (geraet.distanceKm > 0) base.distanceKm = geraet.distanceKm;
      if (geraet.durationMin > 0) base.durationMin = geraet.durationMin;
    }
    for (const other of sorted.slice(1)) {
      if (base.avgHr == null && other.avgHr != null) base.avgHr = other.avgHr;
      if (base.avgPaceMinPerKm == null && other.avgPaceMinPerKm != null) base.avgPaceMinPerKm = other.avgPaceMinPerKm;
      // Der Weg: was fehlt, wird ergaenzt — und "fehlt" heisst auch die 60 Meter
      // GPS-Drift einer stehenden Aufzeichnung neben den Kilometern des Rads
      // (wegFehlt). Eine echte kurze Strecke bleibt, was sie ist.
      if ((base.distanceKm <= 0 && other.distanceKm > 0) || wegFehlt(base.distanceKm, other.distanceKm)) base.distanceKm = other.distanceKm;
      if (base.durationMin <= 0 && other.durationMin > 0) base.durationMin = other.durationMin;
      // Dieselbe Begruendung wie beim Puls eine Zeile darueber: Garmins
      // Listen-Endpunkt liefert das Detail nicht, der Detail-Abruf schon —
      // liegt es an der Zweitquelle derselben Einheit, gehoert es hierher.
      // Und solange unsere Uhr nur die Eckwerte gemeldet hat, geht eine
      // ausgewertete Aufzeichnung der anderen Quelle vor.
      const detail = reicheresDetail(base.garminDetail, other.garminDetail);
      if (detail !== base.garminDetail) base.garminDetail = detail;
      // Hoehenmeter wie der Puls — Begruendung am Typ.
      if (base.elevationGainM == null && other.elevationGainM != null) base.elevationGainM = other.elevationGainM;
      if (base.elevationLossM == null && other.elevationLossM != null) base.elevationLossM = other.elevationLossM;
      // Strecke und Segmente ebenso. Begruendung je Feld oben am Typ.
      //
      // DIE GRENZE, die hier gilt wie fuer jedes andere Feld: die Gruppe ist
      // eine Heuristik mit Toleranzbaendern (isLikelySameActivity), kein
      // Beweis. Liegt sie daneben, zeigt die Karte die Linie einer anderen
      // Einheit. Das Risiko ist dasselbe, das die Funktion fuer Distanz, Dauer
      // und Puls seit jeher eingeht — die Strecke davon auszunehmen waere
      // keine Vorsicht, sondern eine Inkonsequenz: waere die Gruppierung
      // falsch, stimmten die Zahlen daneben ohnehin schon nicht.
      //
      // Eine leere Route zaehlt als Wert (punkte === 0 ist der Vermerk
      // "geprueft, keine Spur", siehe leereRoute in lib/route.ts) — sie soll
      // die Suche NICHT beenden, sonst verdeckt ein Indoor-Befund der einen
      // Quelle die echte Spur der anderen.
      if (!hatSpur(base.route) && hatSpur(other.route)) base.route = other.route;
      if (base.stravaSegments == null && other.stravaSegments != null) base.stravaSegments = other.stravaSegments;
      // Das Empfinden gilt der realen Einheit, nicht einer Quelle: die Skala
      // nach dem Training schreibt es an die Zeile, nach der gefragt wurde
      // (lib/sync.ts), die Uhr an ihre eigene. Fuehrt eine andere Kopie,
      // fehlte es sonst in Belastungsrechnung und Kontext (25.09.2026).
      if (base.rpe == null && other.rpe != null) base.rpe = other.rpe;
      if (base.feeling == null && other.feeling != null) base.feeling = other.feeling;
    }
    // Hat die Uhr zu dieser Einheit etwas beigetragen, ohne sie zu fuehren, geht
    // ihre Nennung mit: die ergaenzten Werte oben sind dann ihre
    // (lib/garminNennung.ts). Zwei Garmin-Zeilen einer Einheit ebenso — Uhr und
    // Radcomputer zugleich.
    // Wurde das eigene Detail gegen eine Aufzeichnung getauscht, stuende sonst
    // das eigene Geraet nirgends mehr.
    const garmin = garminDabeiAus(base.garminDetail === sorted[0].garminDetail ? sorted.slice(1) : sorted);
    if (garmin && !(base.source === GARMIN && garmin.every((n) => n === GARMIN))) base.garminDabei = garmin;
    if (base.avgPaceMinPerKm == null && base.distanceKm > 0 && base.durationMin > 0) {
      base.avgPaceMinPerKm = Math.round((base.durationMin / base.distanceKm) * 100) / 100;
    }
    return base;
  });
}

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
  // Aufteilung pro Sportart — die Gesamtzeilen oben bleiben für Sessions und
  // Volumen sinnvoll, Distanz und Pace sind quer über Sportarten dagegen
  // wertlos (91 km "Distanz" aus 33 km Laufen und 59 km Rad sagen nichts).
  perSport: SportRollingRow[];
};

export type SportRollingRow = {
  bucket: "run" | "ride" | "other";
  label: string;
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
  // Die Umrechnung selbst liegt in lib/zeitformat.ts (paceMinSek) — eine
  // Implementierung fuer Formular, Zonen, Diagramme und Coach-Texte.
  return `${paceMinSek(minPerKm)}/km`;
}

// Schneller als das laeuft niemand ueber eine ganze Einheit. Der Weltrekord
// ueber 1500 m liegt bei etwa 2:16/km, ein Marathon bei etwa 2:50/km — ein
// Freizeitathlet erreicht das nie. Ein Wert darunter ist also mit Sicherheit
// kein Laufen, egal was in der Sportart steht.
const NIE_ZU_FUSS_MIN_PRO_KM = 3.0;

/**
 * Tempo so darstellen, wie es in der jeweiligen Sportart gelesen wird.
 *
 * DER FEHLER, DEN DAS BEHEBT (vom Athleten gemeldet, in Produktion belegt):
 * Am 08.08. ging die Nachricht "55 Km/h Schnitt bei 2:40/km Pace auf dem Rad"
 * raus. Die echte Fahrt war 20.64 km in 55 Minuten, also 22.5 km/h. Die "55"
 * war die DAUER IN MINUTEN, und "2:40/km" war unsere gespeicherte
 * min/km-Zahl, die fuer ein Rad niemand so liest. Beide Haelften des Satzes
 * gehen auf unsere Darstellung zurueck, nicht auf eine Modell-Halluzination.
 *
 * min/km und km/h sind dieselbe physikalische Groesse in reziproken
 * Einheiten — der Wert in der Datenbank ist also nicht falsch. Falsch war,
 * ihn sportart-blind als Lauf-Pace zu etikettieren. Deshalb wird hier
 * umgerechnet statt gespeicherte Werte anzufassen.
 *
 * Bewusst mit Plausibilitaetsgrenze statt allein ueber die Sportart: eine
 * Radfahrt mit 28 km/h liegt in Produktion als type='other' vor (Garmin
 * liefert "other", Strava "Sonstiges" als Rueckfall). Ueber die Sportart
 * allein waere genau die nicht erfasst.
 */
export function formatTempo(minPerKm: number, type: string): string {
  if (!Number.isFinite(minPerKm) || minPerKm <= 0) return "";
  const bucket = classifySport(type);
  const kmh = 60 / minPerKm;
  if (bucket === "ride") return `${kmh.toFixed(1)} km/h`;
  // Schwimmen wird in min pro 100 m gelesen, nie in min/km.
  if (bucket === "swim") {
    const proHundert = minPerKm / 10;
    const m = Math.floor(proHundert);
    let s = Math.round((proHundert - m) * 60);
    let min = m;
    if (s === 60) {
      s = 0;
      min += 1;
    }
    return `${min}:${s.toString().padStart(2, "0")}/100m`;
  }
  if (bucket === "run") return formatPace(minPerKm);
  // Langlauf wird wie das Rad in km/h gelesen — dieselbe Einheit wie im
  // Tempo-Trend und in der Dashboard-Kachel (lib/sportreihe.ts). Mit der
  // Physik unten stand eine 15-km/h-Einheit als "4:00/km" da.
  if (disziplinDerEinheit({ type }) === "ski") return `${kmh.toFixed(1)} km/h`;
  // Unbekannte Sportart: die Physik entscheidet. Zu schnell fuer Beine
  // heisst Fahrzeug oder Rad — dann ist km/h die einzige lesbare Einheit.
  return minPerKm < NIE_ZU_FUSS_MIN_PRO_KM ? `${kmh.toFixed(1)} km/h` : formatPace(minPerKm);
}

/**
 * Tempo MIT passender Beschriftung, als ein Stueck.
 *
 * Warum zusammen und nicht getrennt: als zwei Aufrufe entschieden Beschriftung
 * und Wert unabhaengig voneinander, und beim Testen kam prompt
 * "Ø Tempo 28.0 km/h" heraus — die Sportart war "other", also griff die
 * Rad-Weiche der Beschriftung nicht, waehrend der Wert ueber die
 * Plausibilitaetsgrenze doch auf km/h umgestellt hatte. Wer den Wert
 * ausgibt, soll die Beschriftung nicht mehr selbst waehlen muessen.
 */
export function tempoMitLabel(minPerKm: number, type: string, praefix = "Ø"): string {
  const wert = formatTempo(minPerKm, type);
  if (!wert) return "";
  const label = wert.endsWith("km/h") ? "Geschwindigkeit" : "Tempo";
  return `${praefix} ${label} ${wert}`;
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
    perSport: SPORT_ROWS.map(({ bucket, label }) => {
      const a7 = last7.filter((a) => classifySport(a.type) === bucket);
      const a14 = prev7.filter((a) => classifySport(a.type) === bucket);
      return {
        bucket,
        label,
        sessions: a7.length,
        prevSessions: a14.length,
        volumeHours: Math.round((sum(a7, (a) => a.durationMin) / 60) * 10) / 10,
        prevVolumeHours: Math.round((sum(a14, (a) => a.durationMin) / 60) * 10) / 10,
        distanceKm: Math.round(sum(a7, (a) => a.distanceKm) * 10) / 10,
        prevDistanceKm: Math.round(sum(a14, (a) => a.distanceKm) * 10) / 10,
        // Pace/Speed NUR innerhalb einer Sportart mitteln. Über alle Sportarten
        // gemittelt kam bei einem echten Konto "2:53/km" heraus — das war die
        // Radausfahrt, die als einzige Zeile eine Pace hatte. Als Laufwert
        // gelesen ist das Unsinn, und beim Rad gehört ohnehin km/h hin.
        avgPaceMinPerKm: avg(a7.map((a) => a.avgPaceMinPerKm).filter((v): v is number => v != null)),
        prevAvgPaceMinPerKm: avg(a14.map((a) => a.avgPaceMinPerKm).filter((v): v is number => v != null)),
        avgHr: avg(a7.map((a) => a.avgHr).filter((v): v is number => v != null)),
        prevAvgHr: avg(a14.map((a) => a.avgHr).filter((v): v is number => v != null)),
      };
    }).filter((row) => row.sessions > 0 || row.prevSessions > 0),
  };
}

const SPORT_ROWS: { bucket: "run" | "ride" | "other"; label: string }[] = [
  { bucket: "run", label: "Laufen" },
  { bucket: "ride", label: "Rad" },
  { bucket: "other", label: "Sonstiges" },
];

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

export type WeekVolume = {
  weekStart: string;
  label: string;
  rideHours: number;
  runHours: number;
  otherHours: number;
  /** Kilometer je Sportart — fuer die Distanz-Ansicht des Wochenvolumens. */
  rideKm: number;
  runKm: number;
  otherKm: number;
  /** Anzahl Einheiten je Sportart — fuer die Sportverteilung. */
  rideSessions: number;
  runSessions: number;
  otherSessions: number;
  /**
   * Dasselbe je Disziplin (lib/sportreihe.ts), "andere" fuer alles ohne —
   * damit die Wochenbalken die eigene Sportart zeigen koennen (Motos,
   * Matches, Langlauf, Athletik) statt sie im grauen "Anderes" zu verstecken,
   * und in der Reihenfolge des Profils. Nur Disziplinen mit Einheiten.
   */
  jeDisziplin: Partial<Record<Disziplin | "andere", { stunden: number; km: number; einheiten: number }>>;
};

function jeDisziplin(einheiten: ShapingActivity[]): WeekVolume["jeDisziplin"] {
  const roh: Partial<Record<Disziplin | "andere", { min: number; km: number; einheiten: number }>> = {};
  for (const a of einheiten) {
    const d = disziplinDerEinheit(a) ?? "andere";
    const z = (roh[d] ??= { min: 0, km: 0, einheiten: 0 });
    z.min += a.durationMin;
    z.km += a.distanceKm ?? 0;
    z.einheiten += 1;
  }
  const out: WeekVolume["jeDisziplin"] = {};
  for (const [d, z] of Object.entries(roh) as [Disziplin | "andere", { min: number; km: number; einheiten: number }][]) {
    out[d] = { stunden: Math.round((z.min / 60) * 10) / 10, km: Math.round(z.km * 10) / 10, einheiten: z.einheiten };
  }
  return out;
}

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
    // "swim" ist eine eigene Klasse von classifySport, gehoert hier aber zu
    // "other" — vorher fiel eine Schwimmeinheit aus dem Wochenvolumen heraus,
    // weil sie weder ride noch run noch wortgleich "other" war.
    const eimer = (t: string): "ride" | "run" | "other" => {
      const b = classifySport(t);
      return b === "ride" || b === "run" ? b : "other";
    };
    const je = (bucket: "ride" | "run" | "other") => inWeek.filter((a) => eimer(a.type) === bucket);
    const hoursFor = (bucket: "ride" | "run" | "other") => Math.round((je(bucket).reduce((s, a) => s + a.durationMin, 0) / 60) * 10) / 10;
    const kmFor = (bucket: "ride" | "run" | "other") => Math.round(je(bucket).reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 10) / 10;

    result.push({
      weekStart: startIso,
      label: `Wk ${new Date(startIso + "T12:00:00Z").toLocaleDateString("de-CH", { month: "short", day: "numeric" })}`,
      rideHours: hoursFor("ride"),
      runHours: hoursFor("run"),
      otherHours: hoursFor("other"),
      rideKm: kmFor("ride"),
      runKm: kmFor("run"),
      otherKm: kmFor("other"),
      rideSessions: je("ride").length,
      runSessions: je("run").length,
      otherSessions: je("other").length,
      jeDisziplin: jeDisziplin(inWeek),
    });
  }
  return result;
}

/**
 * Dasselbe je MONAT statt je Woche — fuer das Jahresfenster.
 *
 * 52 Wochenbalken sind auf einem Telefon nicht mehr lesbar, und ein Deckel bei
 * 26 machte "1 Jahr" und "6 Monate" ununterscheidbar (gemeldet am 20.09.2026:
 * "ich sehe keinen grossen Unterschied"). Zwoelf Monatsbalken zeigen das Jahr
 * wirklich und bleiben lesbar.
 *
 * Liefert denselben Typ wie computeWeeklyVolume: `weekStart` ist dann der
 * Monatsanfang. Der Name bleibt, damit die Anzeige nicht zwei Formen kennen
 * muss — was ein Balken umfasst, steht in seinem Label.
 */
export function computeMonthlyVolume(activities: ShapingActivity[], todayIso: string, months = 12): WeekVolume[] {
  const heute = new Date(todayIso + "T00:00:00Z");
  const result: WeekVolume[] = [];
  for (let m = months - 1; m >= 0; m--) {
    const start = new Date(Date.UTC(heute.getUTCFullYear(), heute.getUTCMonth() - m, 1));
    // Tag 0 des Folgemonats ist dessen letzter Tag — die Monatslaenge muss
    // nicht gerechnet werden, und der Februar stimmt auch im Schaltjahr.
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    const startIso = start.toISOString().slice(0, 10);
    const endIso = end.toISOString().slice(0, 10);

    const imMonat = activities.filter((a) => a.date >= startIso && a.date <= endIso);
    const eimer = (t: string): "ride" | "run" | "other" => {
      const b = classifySport(t);
      return b === "ride" || b === "run" ? b : "other";
    };
    const je = (bucket: "ride" | "run" | "other") => imMonat.filter((a) => eimer(a.type) === bucket);
    const hoursFor = (bucket: "ride" | "run" | "other") => Math.round((je(bucket).reduce((s, a) => s + a.durationMin, 0) / 60) * 10) / 10;
    const kmFor = (bucket: "ride" | "run" | "other") => Math.round(je(bucket).reduce((s, a) => s + (a.distanceKm ?? 0), 0) * 10) / 10;

    result.push({
      weekStart: startIso,
      label: new Date(startIso + "T12:00:00Z").toLocaleDateString("de-CH", { month: "long", year: "numeric" }),
      rideHours: hoursFor("ride"),
      runHours: hoursFor("run"),
      otherHours: hoursFor("other"),
      rideKm: kmFor("ride"),
      runKm: kmFor("run"),
      otherKm: kmFor("other"),
      rideSessions: je("ride").length,
      runSessions: je("run").length,
      otherSessions: je("other").length,
      jeDisziplin: jeDisziplin(imMonat),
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
  /** Empfinden 1–10 und Gefuehl — wie der Puls aus der Zweitquelle ergaenzt (siehe unten). */
  rpe?: number | null;
  feeling?: string | null;
  /**
   * Optional, damit reine Anzeige-Aufrufer unberuehrt bleiben.
   *
   * Wird bei der Zusammenfuehrung wie avgHr aus der Zweitquelle ergaenzt: es
   * ist ein reiner Messwert-Anhang derselben realen Einheit, kein Urteil.
   * Garmins Listen-Endpunkt liefert ihn nicht, der Detail-Abruf schon — und
   * genau daran haengt `lockereEinheit` in lib/execution.ts. Ohne die
   * Ergaenzung gilt bei fehlendem Detail JEDE Einheit als locker, und der
   * EF-Trend bildet dann nur noch den Trainingsmix ab statt der Oekonomie.
   */
  garminDetail?: unknown;
  /**
   * Die aufgezeichnete Strecke (activities.route).
   *
   * WARUM SIE UEBER DIE GRUPPE HINWEG ERGAENZT WIRD: sie liegt je Quelle
   * getrennt vor — Garmin holt sie aus seiner Detailansicht, Strava aus
   * seiner. Fuer dieselbe reale Einheit hat also mal die eine, mal die andere
   * Zeile eine Spur, und die Anzeige nimmt die der fuehrenden Quelle. Gemessen
   * in Produktion (17.09.2026): 150 Einheiten, bei denen die Garmin-Zeile
   * fuehrt und keine Strecke hat, waehrend das Strava-Pendant eine haette.
   * Ohne die Ergaenzung bliebe die Karte dort leer, obwohl die Daten daliegen.
   */
  route?: unknown;
  /**
   * Stravas Segment-Auswertung (activities.stravaSegments).
   *
   * Sie kann per Konstruktion NUR auf der Strava-Zeile liegen — der Abruf
   * filtert auf `source = 'Strava'`. Bei jedem Athleten mit Garmin fuehrt aber
   * die Garmin-Zeile, und ohne diese Ergaenzung erreichte die Auswertung
   * niemanden: gemessen 253 von 276 Zeilen mit Segmenten haben ein
   * Garmin-Pendant. Ein Abruf pro Einheit gegen Stravas knappes Leselimit,
   * dessen Ergebnis danach verworfen wurde.
   */
  stravaSegments?: unknown;
  /**
   * Hoehenmeter bergauf/bergab (activities.elevation_gain_m/_loss_m).
   *
   * Wie der Puls ein Messwert derselben realen Einheit, deshalb aus der
   * Zweitquelle ergaenzt: bei einem Athleten mit Garmin vorn und Strava als
   * Weiterleitung traegt oft nur eine der beiden Zeilen den Wert. Ohne die
   * Ergaenzung zaehlte die Wochensumme die Einheit mit 0 statt mit ihren
   * Hoehenmetern — oder, ohne Zusammenfuehrung, doppelt.
   */
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  /**
   * Startzeit als Ortszeit-Text (Garmin "2026-10-28 16:40:42", Strava mit "Z"
   * am Ende, siehe ortszeitAusStempel in lib/time.ts). Optional — gebraucht
   * nur, um zwei Zeilen DERSELBEN Quelle als eine Einheit zu erkennen
   * (gleicherStart unten).
   */
  startedAt?: string | null;
  /**
   * Garmin-Nennungen der Zeilen, die in dieser aufgegangen sind — nur nach
   * mergeDuplicateActivities gesetzt. Gelesen wird es ueber quelleDerEinheit
   * (lib/garminNennung.ts).
   */
  garminDabei?: string[] | null;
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
  rad: "ride", radfahren: "ride", cycling: "ride", ride: "ride", indoor_cycling: "ride", virtual_ride: "ride",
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

/** Sekunden seit Mitternacht aus der Ortszeit im Stempel — textuell, wie ortszeitAusStempel (lib/time.ts). */
function startSekunden(roh: string | null | undefined): number | null {
  if (!roh) return null;
  const m = /\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(roh);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) : null;
}

/** Wie nah zwei Starts beieinander liegen duerfen, um als derselbe zu gelten. */
const GLEICHER_START_SEKUNDEN = 180;

/**
 * Zwei Zeilen DERSELBEN Quelle mit (fast) gleichem Start sind dieselbe Einheit.
 *
 * Christof (0240b3d0) faehrt auf der Rolle mit Zwift. Garmin fuehrt die Fahrt
 * dann zweimal — als virtual_ride (von Zwift) und als indoor_cycling (von der
 * Uhr), Start 16:40:45 und 16:40:42 am 28.10.2026 — und Strava ebenso. Weil
 * die Erkennung annahm, jede Quelle liefere eine Einheit nur einmal, standen
 * zwei Einheiten da: am 24. und 28.10. je zwei verschiedene Rueckmeldungen
 * ("gerade ist noch eine zweite Aufzeichnung hereingekommen"), doppelte Zeit
 * im Bedarf.
 *
 * Zwei echte Einheiten beginnen nie in denselben drei Minuten. Ohne Startzeit
 * (von Hand erfasst) bleibt es bei der alten Regel: dieselbe Quelle, zwei
 * Einheiten.
 */
function gleicherStart(a: LoggedActivity, b: LoggedActivity): boolean {
  const sa = startSekunden(a.startedAt);
  const sb = startSekunden(b.startedAt);
  return sa != null && sb != null && Math.abs(sa - sb) <= GLEICHER_START_SEKUNDEN;
}

// ── DERSELBE ZEITRAUM IST DIESELBE EINHEIT ──────────────────────────────────
//
// Dauer und Distanz sind Indizien, der Zeitraum ist ein Beweis: niemand
// trainiert zweimal gleichzeitig. Bis zum 14.11.2026 kannte die Erkennung nur
// die Indizien, und genau die fehlen, sobald zwei Geraete dieselbe Einheit
// verschieden messen. Das Muster: jemand faehrt eine Stunde auf dem Indoor-Rad
// und zeichnet mit der Uhr auf, das Rad meldet seine Klasse selbst.
//
//   Uhr               volle Dauer, ein paar Meter GPS-Drift, Puls
//   Uhr ueber Strava  eine Minute (Strava zaehlt die BEWEGUNGSZEIT), kein Weg
//   Rad ueber Strava  die Klasse: kuerzer als die Uhr, echte Kilometer, Watt
//
// Keine zwei davon liegen in Dauer und Distanz beieinander. Es standen drei
// Einheiten da, die Tageslast zaehlte alle drei, und der Athlet bekam drei
// Rueckmeldungen. Mit zwei gleich langen Zeilen, von denen nur eine Kilometer
// traegt, zaehlte die Last doppelt.
//
// Die Regel (Trainingsgrundlagen, Deduplizierung vor jeder Lastberechnung):
// liegt mindestens die Haelfte der KUERZEREN Aufzeichnung im Zeitraum der
// anderen, ist es ein Ereignis. Gemessen an der kuerzeren, weil der Stummel
// ganz in der vollen Aufzeichnung liegt und trotzdem nur einen Bruchteil von
// ihr deckt.
//
// Sie ergaenzt die Indizien und ersetzt sie nicht: von Hand erfasste Einheiten
// haben keine Startzeit, und nicht jede Quelle liefert eine.

/** Ab diesem Anteil der kuerzeren Aufzeichnung gilt der Zeitraum als derselbe. */
export const UEBERLAPPUNG_ANTEIL = 0.5;

/**
 * Unter so vielen Minuten ist eine Aufzeichnung ein Stummel: ein abgebrochener
 * Start oder eine stehende Aufzeichnung, von der Strava nur die Bewegungszeit
 * zaehlt. Ein Stummel fuehrt keine Einheit (ordneEinheit) und erfuellt keine
 * geplante (comparePlanToActual in lib/plan.ts).
 */
export const KURZAUFZEICHNUNG_MIN = 3;

function zeitraum(a: LoggedActivity): { von: number; bis: number } | null {
  const von = startSekunden(a.startedAt);
  if (von == null || !(a.durationMin > 0)) return null;
  return { von, bis: von + a.durationMin * 60 };
}

/**
 * Welcher Anteil der KUERZEREN Aufzeichnung im Zeitraum der anderen liegt
 * (0 bis 1). null, wenn einer der beiden die Startzeit oder die Dauer fehlt —
 * dann sagt der Zeitraum nichts, und es bleibt bei Dauer und Distanz.
 */
export function ueberlappungsAnteil(a: LoggedActivity, b: LoggedActivity): number | null {
  if (a.date !== b.date) return null;
  const za = zeitraum(a);
  const zb = zeitraum(b);
  if (!za || !zb) return null;
  const gemeinsam = Math.min(za.bis, zb.bis) - Math.max(za.von, zb.von);
  if (gemeinsam <= 0) return 0;
  return gemeinsam / Math.min(za.bis - za.von, zb.bis - zb.von);
}

/** Derselbe Zeitraum, und die Sportarten widersprechen sich nicht. */
function zeitgleich(a: LoggedActivity, b: LoggedActivity): boolean {
  const famA = typeFamily(a.type);
  const famB = typeFamily(b.type);
  if (famA && famB && famA !== famB) return false;
  const anteil = ueberlappungsAnteil(a, b);
  return anteil != null && anteil >= UEBERLAPPUNG_ANTEIL;
}

/** Unter dieser Distanz hat eine Aufzeichnung keinen Weg gemessen (GPS-Drift im Stand). */
const KEIN_WEG_KM = 0.1;
/** Erst ab dieser Distanz ersetzt die Zweitquelle einen fehlenden Weg. */
const ECHTER_WEG_KM = 0.5;

/**
 * Die Reihenfolge INNERHALB einer realen Einheit: wer fuehrt (Titel, Art,
 * Dauer, Puls) und wer ergaenzt.
 *
 * Es fuehrt die Quelle, die der Athlet vorn hat (source_priority) — das ist
 * seine Einstellung, und sie bleibt. Zwei Ausnahmen, beide aus dem Fall oben:
 *
 *   - Ein Stummel fuehrt nie, wenn die Einheit eine volle Aufzeichnung hat.
 *     Sonst haette die Stunde auf dem Rad die Dauer "1 Minute".
 *   - Liefert dieselbe Quelle zwei Zeilen (zwei Geraete am selben Konto),
 *     fuehrt die, deren Dauer am naechsten an der mittleren Dauer aller
 *     Aufzeichnungen der Einheit liegt; bei Gleichstand die laengere. Gemessen
 *     an der Produktion (14.11.2026): eine Ausfahrt, von drei Geraeten mit rund
 *     dreieinhalb Stunden aufgezeichnet und von einem vierten, das weiterlief,
 *     mit ueber sechs. Die laengste waere dort der Ausreisser.
 *
 * Was der fuehrenden Zeile fehlt (Puls, Weg, Hoehenmeter, Empfinden), kommt
 * von den anderen — kein Messkanal geht verloren, auch wenn die Quelle mit den
 * meisten Kanaelen nicht vorn steht.
 */
export function ordneEinheit<T extends { source: string; durationMin: number }>(zeilen: readonly T[], reihenfolge: readonly string[]): T[] {
  const order = [...reihenfolge];
  const volle = zeilen.filter((z) => z.durationMin >= KURZAUFZEICHNUNG_MIN).map((z) => z.durationMin).sort((a, b) => a - b);
  const hatVolle = volle.length > 0;
  const mitte = hatVolle ? (volle.length % 2 ? volle[(volle.length - 1) / 2] : (volle[volle.length / 2 - 1] + volle[volle.length / 2]) / 2) : 0;
  const stummel = (z: T) => (hatVolle && z.durationMin < KURZAUFZEICHNUNG_MIN ? 1 : 0);
  const abstand = (z: T) => Math.abs(z.durationMin - mitte);
  return zeilen
    .map((z, i) => ({ z, i }))
    .sort((a, b) => {
      const sa = stummel(a.z);
      const sb = stummel(b.z);
      if (sa !== sb) return sa - sb;
      const ra = quellenRang(order, a.z.source);
      const rb = quellenRang(order, b.z.source);
      if (ra !== rb) return ra - rb;
      if (abstand(a.z) !== abstand(b.z)) return abstand(a.z) - abstand(b.z);
      if (a.z.durationMin !== b.z.durationMin) return b.z.durationMin - a.z.durationMin;
      return a.i - b.i;
    })
    .map((x) => x.z);
}

/**
 * Hat die fuehrende Zeile keinen Weg gemessen, eine andere aber schon?
 * (Die Uhr im Stand misst ein paar Meter Drift, das Rad selbst seine Kilometer.)
 */
export function wegFehlt(fuehrendKm: number, andereKm: number): boolean {
  return fuehrendKm < KEIN_WEG_KM && andereKm >= ECHTER_WEG_KM;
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
  if (a.date !== b.date) return false;

  // Zwei eindeutig verschiedene Sportarten sind nie dieselbe Einheit, egal wie
  // ähnlich die Zahlen zufällig aussehen.
  const famA = typeFamily(a.type);
  const famB = typeFamily(b.type);
  if (famA && famB && famA !== famB) return false;

  // Derselbe Zeitraum entscheidet es allein — auch bei derselben Quelle (zwei
  // Geraete, die beide zu Strava hochladen).
  if (zeitgleich(a, b)) return true;

  const durDiff = relativeDiff(a.durationMin, b.durationMin);

  // Dieselbe Quelle: sonst nur mit gleichem Start (gleicherStart).
  if (a.source === b.source) return gleicherStart(a, b) && durDiff <= 0.1;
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
    // SO LANGE, BIS NIEMAND MEHR DAZUKOMMT. Ein einzelner Durchgang hing an der
    // Reihenfolge der Zeilen: beginnt die Gruppe mit dem Stummel, passt die
    // Zeile des Rads zu ihm nicht (kein gemeinsamer Zeitraum) und war schon
    // uebersprungen, wenn die volle Aufzeichnung der Uhr dazukam, in deren
    // Zeitraum beide liegen.
    let gewachsen = true;
    while (gewachsen) {
      gewachsen = false;
      for (const b of sorted) {
        if (used.has(b.id)) continue;
        // Derselbe Zeitraum wie ein Mitglied: dieselbe Einheit, aus welcher
        // Quelle auch immer.
        const imZeitraum = group.some((g) => zeitgleich(g, b));
        // Eine reale Einheit liefert pro Quelle meist EINE Zeile. Ohne diese
        // Schranke könnten über einen gemeinsamen Partner zwei verschiedene
        // Einheiten derselben Quelle in einer Gruppe landen — das gilt fuer die
        // Indizien (aehnliche Dauer und Distanz), nicht fuer den Zeitraum.
        // Ausnahme wie bisher: dieselbe Quelle mit gleichem Start (gleicherStart).
        if (!imZeitraum && group.some((g) => g.source === b.source && !gleicherStart(g, b))) continue;
        // Gegen die bereits im Bund befindlichen Einträge prüfen, nicht nur
        // gegen den ersten: sonst hinge das Ergebnis an der Reihenfolge.
        if (imZeitraum || group.some((g) => isLikelySameActivity(g, b))) {
          group.push(b);
          used.add(b.id);
          gewachsen = true;
        }
      }
    }
    groups.push({ activities: group, sources: [...new Set(group.map((g) => g.source))] });
  }
  return groups;
}
