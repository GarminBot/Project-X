// Der Tages-Schnappschuss von Garmin (garmin_metrics): seine Form, seine Texte
// fuer Coach und Seiten, und die Uebernahme der Schwellen ins Profil. Reines
// Lesen und Rechnen, kein Abruf.
//
// ── WAS NEU HINEINKOMMT, UND WAS NUR NOCH ALT DARIN STEHT ──────────────────
// Geschrieben wird er aus Garmins Pushes (lib/garminSchnappschuss.ts): VO2max,
// Fitnessalter, Schwellen aus der Aufzeichnung, Tageswerte, Waage, Trinkmenge
// und der Tag in Viertelstunden (lib/garminTag.ts).
//
// Bis Januar 2027 kamen dazu Garmins eigene Urteile: Trainingsstatus,
// Training Readiness, Erholungszeit, akute Last, Prognosen, Endurance und Hill
// Score, Bestenliste, Ausruestung. Garmin gibt sie ueber die Schnittstelle nicht
// weiter. Die Felder bleiben, weil sie in gespeicherten Tagen stehen und dort
// weiter gelesen werden.

import type { SchwellenFeld } from "./thresholds";
import { schwellenText, springtZuWeit } from "./schwellenPruefung";
import type { PerformanceSettings, SchwelleOffen } from "@/db/schema";
import { renderSchuhWarnung, type GarminWochenblock } from "./garminWeekly";
import { uhrTagKurz, type GarminTag, type GarminTagVerlauf } from "./garminTag";
import { disziplinReihenfolge, laufRadFolge, ordneNachDisziplin, type Disziplin } from "./sportreihe";
import { formatWert } from "./svgChart";

/**
 * Ein einzelner Rekord aus Garmins Bestenliste, wie er in alten Tagen gespeichert ist.
 *
 * Die Einheit wird MITGEFUEHRT statt vom Renderer angenommen: sie haengt an der
 * Rekordart (Sekunden bei Zeiten, Meter bei Distanzen, Watt bei Leistungen).
 * Bis August 2026 galt jede Zahl als Sekunden, und 63.9 km erschienen als
 * "17:44:33". Wo sie nicht belegt war, steht "unbestaetigt" und der Rohwert.
 */
export type GarminBestleistung = {
  /** Garmins eigene Rekordart-Nummer: 1-7 Lauf, 8-11 Rad, der Rest Alltag (rekordDisziplin). */
  typeId: number | null;
  /** Der Name der Rekordart. */
  label: string | null;
  /** "running", "cycling", ... — grenzt die moegliche Bedeutung ein. */
  aktivitaetsTyp: string | null;
  datum: string | null;
  wert: number;
  einheit: "sekunden" | "meter" | "hoehenmeter" | "watt" | "schritte" | "tage" | "unbestaetigt";
};

/** Ein Tag von Garmin. Alles optional; was heute noch hineinkommt, steht im Kopf dieser Datei. */
export type GarminSnapshot = {
  date: string;
  /** VO2max Laufen / Radfahren, Fitnessalter. */
  vo2maxRunning: number | null;
  vo2maxCycling: number | null;
  /**
   * NICHT von Garmin: das Datum des juengsten Laufs in UNSEREN Aktivitaeten
   * (repo.getLetzterLauf), beim Lesen dazugeschrieben (getLatestGarminSnapshot,
   * lib/repo.ts). Nur fuer den Hinweis neben der Lauf-VO2max (vo2maxLaufHinweis).
   * undefined = nicht ermittelt, null = es gibt keinen Lauf.
   */
  letzterLauf?: string | null;
  fitnessAge: number | null;
  /** Garmins eigenes Urteil: PRODUCTIVE, MAINTAINING, OVERREACHING, UNPRODUCTIVE, DETRAINING, RECOVERY, PEAKING. */
  trainingStatus: string | null;
  trainingStatusText: string | null;
  /** Akute Last (7 Tage) und Verhaeltnis zur chronischen — Garmins Pendant zu unserem ACWR. */
  acuteLoad: number | null;
  loadRatio: number | null;
  /** Training Readiness (0-100) inkl. Garmins Begruendung und Erholungszeit. */
  readinessScore: number | null;
  readinessLevel: string | null;
  readinessFeedback: string | null;
  recoveryTimeHours: number | null;
  /** Wettkampfprognosen in Sekunden. */
  race5kSec: number | null;
  race10kSec: number | null;
  raceHalfSec: number | null;
  raceMarathonSec: number | null;
  /** Schwellenwerte, wie sie die Uhr kennt. */
  lactateThresholdHr: number | null;
  /** Laktatschwellen-Pace in min/km. Die Aufzeichnung nennt sie nicht, nur alte Tage. */
  lactateThresholdPace: number | null;
  ftpWatts: number | null;
  /** Weitere Garmin-Scores. */
  enduranceScore: number | null;
  hillScore: number | null;
  /** Tageswerte aus der Tagesuebersicht. */
  steps: number | null;
  intensityMinutes: number | null;
  floors: number | null;
  /** Garmins EIGENER Ruhepuls (nicht unsere Tagesminimum-Naeherung). */
  restingHr: number | null;
  averageStress: number | null;
  respirationAvg: number | null;
  spo2Avg: number | null;
  /** Garmins Bestenliste, ein Eintrag je Rekordart. Nur in alten Tagen. */
  bestleistungen: GarminBestleistung[];
  /** Koerpergewicht in kg von der Garmin-Waage. Es steht auch in health_metrics.weight_kg. */
  weightKg: number | null;
  /**
   * Trinkmenge des Tages und das in Garmin hinterlegte Ziel, in ml.
   * Der Framework-Abschnitt zu Hydration steht laengst im Coach-Kontext —
   * es fehlte nur die Zahl dazu.
   */
  hydrationMl: number | null;
  hydrationZielMl: number | null;
  /** Aus der Waage neben dem Gewicht. Ausgeblendet wie das Gewicht (RF-12). */
  muskelKg?: number | null;
  knochenKg?: number | null;
  wasserPct?: number | null;
  /**
   * Was die Uhr ueber den Tag sonst noch schickt, und der Tag in
   * Viertelstunden (lib/garminTag.ts). Nur ueber die offizielle Verbindung.
   */
  tag?: GarminTag | null;
  verlauf?: GarminTagVerlauf | null;
  /** Schuhe, Gewichtstrend und mehr (lib/garminWeekly.ts). Nur in alten Tagen. */
  wochenblock?: GarminWochenblock | null;
};

export function leererSnapshot(date: string): GarminSnapshot {
  return {
    date,
    vo2maxRunning: null,
    vo2maxCycling: null,
    fitnessAge: null,
    trainingStatus: null,
    trainingStatusText: null,
    acuteLoad: null,
    loadRatio: null,
    readinessScore: null,
    readinessLevel: null,
    readinessFeedback: null,
    recoveryTimeHours: null,
    race5kSec: null,
    race10kSec: null,
    raceHalfSec: null,
    raceMarathonSec: null,
    lactateThresholdHr: null,
    lactateThresholdPace: null,
    ftpWatts: null,
    enduranceScore: null,
    hillScore: null,
    steps: null,
    intensityMinutes: null,
    floors: null,
    restingHr: null,
    averageStress: null,
    respirationAvg: null,
    spo2Avg: null,
    bestleistungen: [],
    weightKg: null,
    hydrationMl: null,
    hydrationZielMl: null,
    wochenblock: null,
  };
}

/** "23.08." im selben Jahr wie der Bezug, sonst "23.08.2025". */
function tagKurz(iso: string, bezugIso: string): string {
  const [j, m, t] = iso.split("-");
  return j === bezugIso.slice(0, 4) ? `${t}.${m}.` : `${t}.${m}.${j}`;
}

/**
 * Der Hinweis neben Garmins Lauf-VO2max, wenn sie GENAU der Rad-Zahl
 * entspricht — "gleich wie Rad · letzter Lauf 23.08.".
 *
 * Garmin fuehrt die Lauf-VO2max bei einem Athleten, der nicht laeuft, offenbar
 * mit der Rad-Zahl nach (belegt am 17.10.2026 an einem Konto, das faehrt und
 * praktisch nie laeuft: 55.4 / 55.4). Entschieden (Fynn, 17.10.2026): Garmins
 * Zahl bleibt stehen, darunter zwei TATSACHEN statt einer Deutung — dass sie der
 * Rad-Zahl gleicht, und wann der letzte Lauf war. Gilt auf /analytics, dem
 * Dashboard und im Coach-Kontext; alle lesen ihn hier.
 *
 * `letzterLauf` setzt getLatestGarminSnapshot (lib/repo.ts) beim Lesen: undefined =
 * nicht ermittelt, dann nur der erste Teil; null = es gibt keinen Lauf.
 */
export function vo2maxLaufHinweis(s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling" | "date" | "letzterLauf"> | null | undefined): string | null {
  if (!s || s.vo2maxRunning == null || s.vo2maxCycling == null || s.vo2maxRunning !== s.vo2maxCycling) return null;
  if (s.letzterLauf === undefined) return "gleich wie Rad";
  return s.letzterLauf ? `gleich wie Rad · letzter Lauf ${tagKurz(s.letzterLauf, s.date)}` : "gleich wie Rad · kein Lauf aufgezeichnet";
}

export type Vo2maxZelle = {
  label: "VO2max Laufen" | "VO2max Rad";
  wert: number | null;
  leerGrund: string;
  /** Nur an der Lauf-Zelle: vo2maxLaufHinweis. */
  hinweis: string | null;
};

/**
 * Die VO2max-Zellen fuer Garmins Block auf /analytics: BEIDE, sobald Garmin
 * eine der zwei liefert (Wunsch vom 17.10.2026, "dass beides angezeigt
 * wird"). Bis dahin stand bei Rad-Athleten an den meisten Tagen nur "VO2max
 * Laufen" da. Steht nur EINE Zahl da, sieht man nicht, welche
 * es ist; erst die Nachbarzelle macht das sichtbar.
 *
 * Das Dashboard nimmt das bewusst NICHT: dort kostet ein Feld ohne Wert keinen
 * Platz (lib/belegAuswahl.ts, Regel 2). Dort sorgt garminVo2maxRaenge dafuer,
 * dass die vorhandene Zahl ihren Platz behaelt.
 *
 * `hauptSport` (hauptSportBucket, lib/sportreihe.ts): bei "ride" steht Rad
 * vor Laufen (25.10.2026) — vorher immer Laufen zuerst, auch fuer Radfahrer.
 */
export function garminVo2maxZellen(
  s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling" | "date" | "letzterLauf"> | null | undefined,
  hauptSport?: "run" | "ride",
): Vo2maxZelle[] {
  if (!s || (s.vo2maxRunning == null && s.vo2maxCycling == null)) return [];
  const zellen: Vo2maxZelle[] = [
    // Kurz, weil die Notiz in der Zelle einzeilig abgeschnitten wird. Garmin
    // rechnet die Lauf-VO2max aus Laeufen draussen mit Puls, die Rad-VO2max
    // nur aus Fahrten mit Leistungsmesser.
    { label: "VO2max Laufen", wert: s.vo2maxRunning, leerGrund: "braucht Läufe draussen", hinweis: vo2maxLaufHinweis(s) },
    { label: "VO2max Rad", wert: s.vo2maxCycling, leerGrund: "braucht Fahrten mit Watt", hinweis: null },
  ];
  return hauptSport === "ride" ? zellen.reverse() : zellen;
}

/** Rang der VO2max-Zellen in der Belegzeile (kleiner = wichtiger, lib/belegAuswahl.ts). */
const VO2_RANG_VORN = 7;
const VO2_RANG_HINTEN = 10;

/**
 * Die Raenge der zwei VO2max-Zellen auf dem Dashboard.
 *
 * Die Belegzeile hat acht Plaetze und streicht nach Rang (lib/belegAuswahl.ts).
 * Fest vergeben stand "VO2max Laufen" auf 7 und "VO2max Rad" auf 10 — dem
 * schlechtesten Rang aller Garmin-Zellen. Solange die Rad-Zahl faelschlich als
 * Laufwert ankam, fiel das nicht auf; nach der Korrektur haette ein
 * Rad-Athlet mit HRV, Schritten und Stress von heute (neun Kandidaten) seine
 * EINZIGE VO2max verloren. Deshalb: die vorhandene Zahl steht vorn; sind
 * beide da, die der Hauptsportart (hauptSportBucket, lib/sportreihe.ts).
 */
export function garminVo2maxRaenge(
  s: Pick<GarminSnapshot, "vo2maxRunning" | "vo2maxCycling"> | null | undefined,
  hauptSport: "run" | "ride" | undefined,
): { lauf: number; rad: number } {
  const lauf = s?.vo2maxRunning != null;
  const rad = s?.vo2maxCycling != null;
  const radVorn = rad && (!lauf || hauptSport === "ride");
  return radVorn ? { lauf: VO2_RANG_HINTEN, rad: VO2_RANG_VORN } : { lauf: VO2_RANG_VORN, rad: VO2_RANG_HINTEN };
}

/**
 * Sekunden als "1:23:45" bzw. "23:45" — fuer Prognosen und Bestzeiten.
 * Die Schreibweise liegt in lib/svgChart.ts (Format "dauer"), damit die
 * Achsen der Analyse-Seite und dieser Text dieselbe Zahl gleich schreiben.
 */
export function formatDauer(sekunden: number | null): string | null {
  if (sekunden == null || !Number.isFinite(sekunden) || sekunden <= 0) return null;
  return formatWert(sekunden, "dauer");
}

/**
 * Zu welcher Disziplin eine Bestleistung gehoert (Garmins typeId 1-7 Lauf,
 * 8-11 Rad, der Rest Alltag) — fuer die Folge der Sportarten
 * (lib/sportreihe.ts) im Kontext, im Live-Werkzeug und auf /analytics.
 */
export function rekordDisziplin(pr: Pick<GarminBestleistung, "typeId">): "lauf" | "rad" | null {
  const t = pr.typeId ?? -1;
  if (t >= 1 && t <= 7) return "lauf";
  if (t >= 8 && t <= 11) return "rad";
  return null;
}

/**
 * Einen Rekord lesbar machen — OHNE seine Einheit anzunehmen.
 *
 * Genau hier steckte der Fehler: `formatDauer(wert)` hat jeden Rekordwert als
 * Sekunden behandelt, also aus 63873.69 (63.9 km) die "Zeit" 17:44:33 gemacht.
 * Solange `einheit` "unbestaetigt" ist, steht der Rohwert da und sagt das auch
 * — eine ehrliche Zahl schlaegt eine falsche Formatierung.
 *
 * Die Benennung faellt der Reihe nach zurueck: Garmins Label, sonst Sportart
 * plus Rekordnummer, sonst nur die Nummer. Die Nummer ist der einzige stabile
 * Schluessel; frueher stand dort der Aktivitaetsname, also ein ORTSNAME.
 */
export function formatBestleistung(pr: GarminBestleistung): string {
  const nummer = pr.typeId != null ? `Rekord ${pr.typeId}` : "Rekord";
  const name = pr.label ?? (pr.aktivitaetsTyp ? `${nummer} (${pr.aktivitaetsTyp})` : nummer);
  const datum = pr.datum ? ` (${pr.datum})` : "";
  if (pr.einheit === "sekunden") return `${name}: ${formatDauer(pr.wert) ?? pr.wert}${datum}`;
  if (pr.einheit === "meter") return `${name}: ${(pr.wert / 1000).toFixed(2)} km${datum}`;
  if (pr.einheit === "hoehenmeter") return `${name}: ${Math.round(pr.wert)} Hm${datum}`;
  if (pr.einheit === "watt") return `${name}: ${Math.round(pr.wert)} W${datum}`;
  if (pr.einheit === "schritte") return `${name}: ${Math.round(pr.wert)}${datum}`;
  if (pr.einheit === "tage") return `${name}: ${Math.round(pr.wert)} Tage${datum}`;
  return `${name}: ${pr.wert} (Einheit unbestaetigt)`;
}

/**
 * Kompakte Textdarstellung fuer den Coach-Kontext. Bewusst knapp gehalten:
 * der Chat-Kontext wurde in Session 35 um 75 % gekuerzt, dieser Block darf das
 * nicht wieder aufblaehen. Es gehen nur Werte mit, die tatsaechlich vorliegen —
 * Zeilen wie "VO2max: nicht gesetzt" sagen dem Coach nichts.
 */
/**
 * "getrunken 1200 von 3056 ml" — oder nichts, wenn Garmin 0 meldet.
 *
 * Garmin liefert 0 ml, wenn der Athlet in Garmin Connect nichts eintraegt —
 * und das tut fast niemand. Bis zum 30.10.2026 stand dann "getrunken 0 von
 * 3056 ml" im Kontext, und der Coach las es als Tatsache: Erich bekam ueber
 * 25 Nachrichten lang "0 von 3700 ml" vorgehalten, obwohl er trank und es
 * mehrfach richtigstellte; Oswald, Oscar und Alain ebenso. Eine 0 ist hier
 * "nicht erfasst", keine Trinkmenge.
 */
export function trinkmengeText(snap: Pick<GarminSnapshot, "hydrationMl" | "hydrationZielMl">): string | null {
  if (snap.hydrationMl == null || snap.hydrationMl <= 0) return null;
  const ziel = snap.hydrationZielMl != null ? ` von ${Math.round(snap.hydrationZielMl)}` : "";
  return `getrunken ${Math.round(snap.hydrationMl)}${ziel} ml`;
}

export function renderGarminSnapshot(
  snap: GarminSnapshot | null,
  opts: {
    ohneTageszaehler?: boolean;
    nurStabil?: boolean;
    /**
     * Die Folge der Sportarten des Athleten (lib/sportreihe.ts). Kommt Rad vor
     * Laufen, stehen VO2max Rad, die FTP und die Rad-Rekorde vorn und die
     * Laufprognose am Ende des Blocks — dieselbe Ordnung wie auf /analytics.
     * Das Modell nennt die erste Zahl erfahrungsgemaess zuerst.
     */
    reihenfolge?: readonly Disziplin[];
  } = {},
): string {
  if (!snap) return "";
  const zeilen: string[] = [];
  const reihenfolge = opts.reihenfolge ?? disziplinReihenfolge(null);
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";

  const leistung: string[] = [];
  const vo2: string[] = [];
  if (snap.vo2maxRunning != null) {
    // Mit Hinweis, wenn Garmin die Rad-Zahl auch als Laufwert fuehrt — sonst
    // liest der Coach daraus eine Laufform, die nie gemessen wurde.
    const hinweis = vo2maxLaufHinweis(snap);
    vo2.push(`VO2max Lauf ${snap.vo2maxRunning}${hinweis ? ` (${hinweis})` : ""}`);
  }
  if (snap.vo2maxCycling != null) vo2.push(`VO2max Rad ${snap.vo2maxCycling}`);
  leistung.push(...(radZuerst ? vo2.reverse() : vo2));
  // Gerundet: Garmin liefert das Fitnessalter mit voller Gleitkomma-Genauigkeit,
  // im Kontext stand deshalb "Fitnessalter 44.85482415530478". Das ist eine
  // vorgetaeuschte Genauigkeit (und kostet bei jeder Nachricht Zeichen) —
  // dieselbe Rundung wie in components/GarminPanel.tsx.
  if (snap.fitnessAge != null) leistung.push(`Fitnessalter ${(Math.round(snap.fitnessAge * 10) / 10).toFixed(1)}`);
  if (snap.enduranceScore != null) leistung.push(`Endurance ${snap.enduranceScore}`);
  if (snap.hillScore != null) leistung.push(`Hill ${snap.hillScore}`);
  if (leistung.length) zeilen.push(`- ${leistung.join(", ")}`);

  const status: string[] = [];
  if (snap.trainingStatus) status.push(`Trainingsstatus laut Garmin: ${snap.trainingStatus}`);
  if (!opts.nurStabil) {
    if (snap.acuteLoad != null) status.push(`akute Last ${Math.round(snap.acuteLoad)}`);
    if (snap.loadRatio != null) status.push(`Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`);
  }
  if (status.length) zeilen.push(`- ${status.join(", ")}`);

  // Readiness und Erholungszeit aenderten sich im LAUF DES TAGES. Deshalb
  // rendert der Chat sie nicht hier im gecachten Prefix, sondern im fluechtigen
  // <jetzt>-Block hinter allen Breakpoints (lib/coach.ts jetztBlock).
  if (!opts.nurStabil) {
    const readiness: string[] = [];
    if (snap.readinessScore != null) {
      readiness.push(`Training Readiness ${snap.readinessScore}/100${snap.readinessLevel ? ` (${snap.readinessLevel})` : ""}`);
    }
    if (snap.recoveryTimeHours != null) readiness.push(`Erholung noch ${snap.recoveryTimeHours} h`);
    if (readiness.length) zeilen.push(`- ${readiness.join(", ")}`);
  }

  const prognose = [
    ["5 km", snap.race5kSec],
    ["10 km", snap.race10kSec],
    ["HM", snap.raceHalfSec],
    ["M", snap.raceMarathonSec],
  ]
    .map(([label, sek]) => {
      const t = formatDauer(sek as number | null);
      return t ? `${label} ${t}` : null;
    })
    .filter(Boolean);
  // Die Prognose gibt es nur fuers Laufen: wer Rad zuerst hat, liest sie am
  // Ende des Blocks (unten), sonst hier wie bisher.
  const prognoseZeile = prognose.length ? `- Garmin-Prognose (Laufen): ${prognose.join(", ")}` : null;
  if (prognoseZeile && !radZuerst) zeilen.push(prognoseZeile);

  // Schuhwechsel: nur als Warnung, nie als Dauerliste.
  const schuhe = renderSchuhWarnung(snap.wochenblock);
  if (schuhe) zeilen.push(schuhe);

  // Bestleistungen stehen nur in Schnappschuessen aus der Zeit, als wir sie
  // noch abfragten; Garmin gibt sie nicht weiter. Nur die TRAININGS-relevanten
  // (Zeiten, Distanzen, Hoehenmeter, Leistung): damit beantwortet der Coach
  // Formfragen ("was ist meine 5k-Bestzeit?"). Schritte-Rekorde sind
  // Motivation, keine Trainingssteuerung.
  // `?? []` wie an allen anderen Lesestellen: der Schnappschuss ist jsonb,
  // ein aelterer Stand ohne dieses Feld liess hier den GANZEN Chat mit einem
  // 500er scheitern (und die Post-Workout-Nachricht gleich mit).
  // In der Folge der Sportarten (Garmins typeId 1-7 Lauf, 8-11 Rad), darin
  // wie geliefert — fuer einen Radfahrer zuerst die Rad-Rekorde.
  const rekorde = ordneNachDisziplin(
    (snap.bestleistungen ?? []).filter((b) => b.einheit === "sekunden" || b.einheit === "meter" || b.einheit === "hoehenmeter" || b.einheit === "watt"),
    rekordDisziplin,
    reihenfolge,
  ).map(formatBestleistung);
  if (rekorde.length) zeilen.push(`- Bestleistungen: ${rekorde.join(" | ")}`);

  // Atemfrequenz und SpO2 der NACHT — bewusst hier im stabilen Block und
  // nicht mehr unten bei den Tageszaehlern. Zwei Gruende:
  //
  //  1. Sie erreichten den Chat-Coach bisher NIE: die Tageszaehler-Gruppe
  //     faellt im Kompaktmodus komplett weg, also sah sie nur die seltene
  //     Plan-Erstellung. Eine erhoehte Atemfrequenz ist aber eine anerkannte
  //     Infekt-Fruehwarnung (Abschnitt 5 des Referenzdokuments) — genau der
  //     Wert, den der Coach im GESPRAECH braucht, nicht in einem Batch-Job.
  //  2. Anders als Schritte oder Trinkmenge sind es Nachtwerte: sie stehen
  //     morgens fest und aendern sich ueber den Tag nicht mehr, taugen also
  //     fuer den gecachten Prefix. Das gilt aber NUR, weil oben ausschliesslich
  //     die Schlaf-Felder gelesen werden — die frueher zusaetzlich erlaubten
  //     Wach-Durchschnitte waeren hier ein Cache-Killer gewesen.
  //
  // Zusaetzlich gerundet: eine Nachkommastelle mehr oder weniger darf den
  // Prefix nicht entwerten.
  const nacht: string[] = [];
  if (snap.respirationAvg != null) nacht.push(`Atmung ${Math.round(snap.respirationAvg)}/min`);
  if (snap.spo2Avg != null) nacht.push(`SpO2 ${Math.round(snap.spo2Avg)}%`);
  if (nacht.length) zeilen.push(`- ${nacht.join(", ")}`);

  // Garmins Laktatschwelle misst die Uhr beim Laufen — "Lauf" dabei, damit das
  // Modell sie nicht aufs Rad uebertraegt. Wer Rad zuerst hat, liest die FTP vorn.
  const laufSchwellen: string[] = [];
  if (snap.lactateThresholdHr != null) laufSchwellen.push(`Schwellenpuls Lauf ${snap.lactateThresholdHr} bpm`);
  if (snap.lactateThresholdPace != null) laufSchwellen.push(`Schwellenpace ${snap.lactateThresholdPace.toFixed(2)} min/km`);
  const radSchwellen = snap.ftpWatts != null ? [`FTP ${snap.ftpWatts} W`] : [];
  const schwellen = radZuerst ? [...radSchwellen, ...laufSchwellen] : [...laufSchwellen, ...radSchwellen];
  if (schwellen.length) zeilen.push(`- ${schwellen.join(", ")}`);
  if (prognoseZeile && radZuerst) zeilen.push(prognoseZeile);

  // Tageszaehler bewusst optional: Schritte und Body-Battery-nahe Werte
  // aendern sich im Minutentakt und wuerden im Chat-Kontext bei JEDER
  // Nachricht den kompletten Prompt-Cache entwerten (Byte-Prefix-Vergleich).
  const tag: string[] = [];
  if (snap.steps != null) tag.push(`${snap.steps} Schritte`);
  if (snap.intensityMinutes != null) tag.push(`${snap.intensityMinutes} Intensitaetsminuten (Garmin-Punkte, kraeftige zaehlen doppelt — nicht die reine Trainingsdauer)`);
  if (snap.averageStress != null) tag.push(`Stress ${snap.averageStress}`);
  // Atmung und SpO2 stehen jetzt weiter oben im stabilen Block — sie sind
  // Nachtwerte und gehoeren nicht zu den ueber den Tag wachsenden Zaehlern.
  // Trinkmenge gehoert hierher und nicht nach oben: sie waechst ueber den Tag
  // und wuerde im gecachten Chat-Prefix bei jedem Schluck den Cache entwerten.
  const trinken = trinkmengeText(snap);
  if (trinken) tag.push(trinken);
  // ZWISCHENSTAND, nicht Tageswert: diese Zaehler wachsen ueber den Tag. Ohne
  // die Kennzeichnung liest ein Modell "80 Schritte" als abgeschlossenen Tag
  // und schliesst auf einen Ruhetag, obwohl es 09:00 Uhr ist. Kostet den Chat
  // nichts — dort faellt die ganze Gruppe ohnehin weg (ohneTageszaehler).
  if (tag.length && !opts.ohneTageszaehler) zeilen.push(`- Bisher heute (Zwischenstand): ${tag.join(", ")}`);

  if (!zeilen.length) return "";
  // Datum absichern: fehlt es (alte Zeile, unvollstaendig zusammengefuehrter
  // Schnappschuss), stand hier woertlich "(undefined)" im Text, der ans Modell
  // geht — und damit ein undatierter Block, den es beliebig einordnen kann.
  // Lieber gar keine Klammer als eine mit Unsinn darin.
  const wann = typeof snap.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(snap.date) ? ` (${snap.date})` : "";
  return `## Kennzahlen deiner Uhr${wann}\n${zeilen.join("\n")}`;
}

// ── Schwellen ins Profil ────────────────────────────────────────────────────

/**
 * Schwellenwerte aus Garmin in die Leistungseinstellungen uebernehmen.
 *
 * Bisher musste der Athlet FTP, Schwellenpuls und Schwellenpace auf
 * /analytics von Hand eintippen — obwohl Garmin sie laufend selbst misst.
 * Ueberschrieben wird NICHTS: gesetzt wird nur, was noch leer ist. Wer seine
 * Werte bewusst selbst gepflegt oder vom Coach hat anpassen lassen, behaelt
 * sie (dieselbe Regel wie beim update_performance_settings-Werkzeug).
 */
export async function uebernehmeSchwellenwerte(
  userId: string,
  snap: Pick<GarminSnapshot, "ftpWatts" | "lactateThresholdHr" | "lactateThresholdPace">,
  aendereLeistungsschwellen: (userId: string, aendern: (alt: PerformanceSettings | null) => PerformanceSettings | null) => Promise<unknown>,
): Promise<void> {
  // ── UNTER DER SPERRE, AUS DEM STAND IM MOMENT DES SCHREIBENS ────────────
  //
  // Bis zum 17.10.2026 rechnete diese Funktion aus einem Profil, das ihr
  // Aufrufer lange vorher gelesen hatte, und schrieb die ganzen
  // performance_settings daraus zurueck. Lief inzwischen
  // update_performance_settings, war dessen Wert danach wieder weg, obwohl der
  // Coach ihn bestaetigt hatte. Jetzt rechnet sie in aendereLeistungsschwellen
  // aus dem gesperrten, aktuellen Stand.
  let geaendert = false;
  await aendereLeistungsschwellen(userId, (bisher) => {
    const aktuell = (bisher ?? {}) as Record<string, unknown>;
    const neu: Record<string, unknown> = { ...aktuell };
    // Was Garmin bei der letzten Uebernahme geschrieben hat. Ohne diese Notiz
    // liesse sich "der Athlet hat den Wert selbst gesetzt" nicht von "wir haben
    // ihn irgendwann aus Garmin uebernommen" unterscheiden — und der Code
    // uebersprang deshalb JEDES belegte Feld. Folge: Garmin passt FTP und
    // Laktatschwelle laufend an, wir haben den erstbesten Wert eingefroren.
    const zuletztVonGarmin = (aktuell.__garmin as Record<string, number> | undefined) ?? {};
    const garminNeu: Record<string, number> = { ...zuletztVonGarmin };

    let merkeOffen = false;
    const setze = (feld: SchwellenFeld, wert: number | null) => {
      if (wert == null || !Number.isFinite(wert) || wert <= 0) return;
      const jetzt = neu[feld];
      // Belegt UND nicht von uns aus Garmin uebernommen = der Athlet (oder der
      // Coach ueber update_performance_settings) hat ihn gesetzt. Der bleibt.
      if (jetzt != null && jetzt !== zuletztVonGarmin[feld]) {
        garminNeu[feld] = wert; // trotzdem mitschreiben, sonst waere der naechste Vergleich blind
        return;
      }
      // Ein Sprung wird nicht still uebernommen (lib/schwellenPruefung.ts, 23.12.2026): der bisherige
      // Wert gilt weiter, und der Coach fragt einmal nach. `garminNeu` bleibt dabei auf dem alten
      // Stand — sonst gaelte der gespeicherte Wert beim naechsten Mal als von Hand gesetzt.
      const offen = { ...((neu.__offen as Record<string, SchwelleOffen> | undefined) ?? {}) };
      if (jetzt != null && springtZuWeit(feld, jetzt as number, wert)) {
        const schon = offen[feld];
        // Hat er den alten Wert bestaetigt oder ist die Frage schon gestellt, nicht noch einmal.
        if (schon || (aktuell.__bestaetigt as Record<string, number> | undefined)?.[feld] === jetzt) return;
        offen[feld] = { wert, vorwert: jetzt as number, seit: new Date().toISOString(), quelle: "garmin", grund: `Garmin meldet ${schwellenText(feld, wert)} statt ${schwellenText(feld, jetzt as number)}` };
        neu.__offen = offen;
        merkeOffen = true;
        return;
      }
      garminNeu[feld] = wert;
      // Garmin liegt wieder nahe am geltenden Wert: seine eigene Frage hat sich erledigt.
      if (offen[feld]?.quelle === "garmin") {
        delete offen[feld];
        if (Object.keys(offen).length > 0) neu.__offen = offen;
        else delete neu.__offen;
        merkeOffen = true;
      }
      if (jetzt === wert) return;
      neu[feld] = wert;
      geaendert = true;
    };
    setze("ftpWatts", snap.ftpWatts);
    setze("lthrRun", snap.lactateThresholdHr);
    setze("thresholdPaceMinPerKm", snap.lactateThresholdPace);
    const merkeGeaendert = JSON.stringify(garminNeu) !== JSON.stringify(zuletztVonGarmin);
    if (!geaendert && !merkeGeaendert && !merkeOffen) return null; // nichts zu schreiben
    neu.__garmin = garminNeu;
    return neu as PerformanceSettings;
  });
  if (geaendert) console.log(`uebernehmeSchwellenwerte: Schwellenwerte aus Garmin aktualisiert für User ${userId}.`);
}

/**
 * Die Garmin-Werte, die sich im Lauf des Tages aendern — fuer den fluechtigen
 * <jetzt>-Block hinter allen Cache-Breakpoints. Bewusst einzeilig: er wird bei
 * JEDER Nachricht ungecacht abgerechnet.
 */
export function renderGarminAktuell(snap: GarminSnapshot | null, opts: { heute?: string } = {}): string {
  if (!snap) return "";
  // ── IST DER STAND UEBERHAUPT VON HEUTE? ──────────────────────────────────
  //
  // Diese Funktion schrieb bedingungslos "Laut Garmin gerade:" — ohne jede
  // Altersangabe. Die Schwesterfunktion renderGarminSnapshot hat die
  // Datumsklammer seit jeher, die Oberflaeche auch; nur der Coach-Pfad hatte
  // beides nicht. Und `getLatestGarminSnapshot` hat KEINE Untergrenze: bleibt
  // die Uhr am Abend auf dem Tisch oder ist der Zugang beendet, bleibt die
  // letzte Zeile stehen und wuerde weiterhin als "gerade" ausgegeben — der
  // Fehler waere dann unbegrenzt gross UND unsichtbar.
  //
  // Ohne `opts.heute` verhaelt sich die Funktion wie bisher, damit kein
  // Aufrufer still kippt.
  const vonHeute = !opts.heute || snap.date === opts.heute;

  const teile: string[] = [];
  if (snap.readinessScore != null) {
    teile.push(`Training Readiness ${snap.readinessScore}/100${snap.readinessLevel ? ` (${snap.readinessLevel})` : ""}`);
  }
  // Ein Countdown von gestern ist abgelaufen — weglassen ist hier besser als
  // datieren, ein datierter Countdown verfuehrt trotzdem zum Rechnen.
  if (vonHeute && snap.recoveryTimeHours != null) teile.push(`Erholung noch ${snap.recoveryTimeHours} h`);
  if (snap.acuteLoad != null) teile.push(`akute Last ${Math.round(snap.acuteLoad)}`);
  if (snap.loadRatio != null) teile.push(`Last-Verhaeltnis ${snap.loadRatio.toFixed(2)}`);
  // Garmins EIGENE Begruendung zur Trainingsbereitschaft ("Dein Schlaf war
  // kuerzer als ueblich..."), sonst koennte der Coach den Wert nennen, aber
  // nicht sagen, WORAN er liegt. Gedeckelt: diese Zeile wird bei JEDER
  // Nachricht ungecacht abgerechnet.
  if (snap.readinessFeedback) {
    const kurz = snap.readinessFeedback.trim().slice(0, 160);
    teile.push(`Garmin dazu: ${kurz}`);
  }

  // TAGESZAEHLER — gehoeren hierher und nicht in den gecachten Block.
  //
  // Sie wuchsen ueber den Tag und haetten im Prompt-Prefix bei jeder Nachricht
  // den Cache entwertet. Die Loesung war bis hierher, sie im Chat GANZ
  // wegzulassen (ohneTageszaehler) — damit konnte der Coach eine einfache
  // Frage nicht beantworten, die auf dem Dashboard danebenstand:
  // "wieviele Schritte habe ich heute gemacht?" (real gemeldet, 20'613
  // Schritte standen im Schnappschuss). Ein Coach, der die Alltagsbelastung
  // nicht kennt, kann eine Trainingsempfehlung auch nicht begruenden.
  //
  // Im fluechtigen Block kosten sie ein paar Tokens pro Nachricht und
  // entwerten nichts.
  //
  // Von einem ALTEN Stand gehoeren sie gar nicht erst in den Text: ein
  // Schrittzaehler von gestern beantwortet keine Frage ueber heute.
  const zaehler: string[] = [];
  if (snap.steps != null && vonHeute) zaehler.push(`${snap.steps} Schritte`);
  if (snap.intensityMinutes != null && vonHeute) zaehler.push(`${snap.intensityMinutes} Intensitaetsminuten (Garmin-Punkte, kraeftige zaehlen doppelt — nicht die reine Trainingsdauer)`);
  if (snap.averageStress != null && vonHeute) zaehler.push(`Stress ${snap.averageStress}`);
  const trinken = trinkmengeText(snap);
  if (trinken && vonHeute) zaehler.push(trinken);
  if (vonHeute) zaehler.push(...uhrTagKurz(snap.tag));
  // ZWISCHENSTAND ausdruecklich benannt: ohne das liest ein Modell "80
  // Schritte" als abgeschlossenen Tag und schliesst auf einen Ruhetag,
  // obwohl es 09:00 Uhr ist.
  if (zaehler.length) teile.push(`bisher heute (Zwischenstand) ${zaehler.join(", ")}`);

  if (!teile.length) return "";
  // Die Beschriftung sagt die Wahrheit, statt "gerade" zu behaupten.
  return vonHeute
    ? `Laut Garmin gerade: ${teile.join(", ")}`
    : `Letzter Stand deiner Uhr (${snap.date}, NICHT von heute): ${teile.join(", ")}`;
}

