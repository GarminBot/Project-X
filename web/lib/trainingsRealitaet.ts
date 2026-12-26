// Was der Athlet TATSAECHLICH trainiert — als Kalibrierung fuer die Planung.
//
// ── WARUM ES DAS BRAUCHT ────────────────────────────────────────────────────
// Abschnitt 6 des Anforderungsdokuments benennt das Kernproblem: der Coach
// wendet die wissenschaftlichen Regeln korrekt an, bezieht aber die
// individuelle Realitaet zu wenig ein — "Trainingspaces, die nicht zum
// tatsaechlichen, seit Jahren etablierten Leistungsniveau passen".
//
// Die Ursache ist strukturell: Zonen kommen aus einer FORMEL (Prozent der
// Schwelle), und eine Formel weiss nicht, was der Athlet wirklich laeuft. Ein
// Testergebnis ist eine Momentaufnahme; die letzten 30 Einheiten sind die
// Wahrheit. Wenn beide auseinandergehen, gewinnt bisher die Formel — lautlos.
//
// Diese Datei rechnet die Wahrheit aus. Sie geht als eigener Block in den
// PLANUNGS-Kontext, damit das Modell gar nicht erst eine Formel-Zone ausgeben
// kann, die der Athlet seit Monaten nicht laeuft.
//
// ── DAS PRINZIP AUS DEM DOKUMENT ────────────────────────────────────────────
// "Die formale Wissenschaft bestimmt die STRUKTUR des Plans, die reale
// Trainingshistorie bestimmt die KALIBRIERUNG der konkreten Zahlen."
//
// Deshalb rechnet diese Datei nur Ist-Werte aus und urteilt NICHT — welche
// Einheit an welchem Tag steht, bleibt Sache des Frameworks.

import { classifySport, type SportBucket } from "./trainingLoad";
import { formatTempo } from "./analyticsShaping";
import { messLage } from "./messbar";
import { zaehltZumUmfang } from "./pistentag";
import type { PerformanceSettings } from "@/db/schema";

/** Wie weit zurueck geschaut wird. Abschnitt 1: "letzte 4-8 Wochen". */
export const REALITAET_TAGE = 56;

/**
 * Wie viele Einheiten mindestens noetig sind, damit ein Median etwas aussagt.
 *
 * Abschnitt 6 nennt "10-15 vergleichbare Sessions". Drei ist die Untergrenze,
 * ab der ein Median ueberhaupt robuster ist als ein Einzelwert — darunter
 * wird die Gruppe bewusst gar nicht ausgewiesen, statt eine Scheingenauigkeit
 * zu erzeugen.
 */
const MIN_EINHEITEN = 3;

/** Intensitaetsband, aus dem Ø-Puls gegen die Schwelle abgeleitet. */
export type Band = "locker" | "moderat" | "hart";

export type BandStatistik = {
  sport: SportBucket;
  band: Band;
  anzahl: number;
  /** Median, nicht Mittelwert: ein einzelner Ausreisser soll nicht ziehen. */
  medianPace: number | null;
  medianHf: number | null;
  medianDauer: number;
  /** Laengste Einheit dieser Gruppe — begrenzt, was als Longrun realistisch ist. */
  maxDauer: number;
  /**
   * Auf welcher Grundlage die Einteilung in locker/moderat/hart entstand.
   *
   * "gemessen" = fuer DIESE Sportart liegt ein Schwellenpuls vor.
   * "ersatz"   = der Schwellenpuls einer ANDEREN Sportart musste einspringen.
   * "keine"    = gar keiner, dann faellt alles in "locker".
   *
   * Nur bei "gemessen" ist der Median dieser Gruppe eine belastbare
   * Vergleichsgroesse fuer eine Zielvorgabe — siehe die Begruendung an
   * pruefePlan (lib/planSanity.ts).
   */
  schwellenBasis: "gemessen" | "ersatz" | "keine";
};

export type TrainingsRealitaet = {
  /** Zeitraum, ueber den gerechnet wurde. */
  tage: number;
  /** Einheiten insgesamt (nach Entdopplung). */
  einheiten: number;
  /** Reale Trainingsminuten pro Woche — die Ausgangslage fuer das Volumen. */
  minutenProWoche: number;
  /** Laengste Einheit ueberhaupt. */
  laengsteEinheitMin: number;
  gruppen: BandStatistik[];
  /** Welche Hardware belegt ist — abgeleitet, nicht behauptet. */
  hardware: { radPowermeter: boolean; laufLeistung: boolean };
};

export type RealitaetsAktivitaet = {
  date: string;
  type: string;
  /** Fuer einen Tag auf der Piste, den nur der Titel so nennt (lib/pistentag.ts). Pflicht, damit ihn keine Rechnung still weglaesst. */
  title: string | null | undefined;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  /** Fuer die Frage, ob er Watt sieht (lib/messbar.ts). */
  avgWatts?: number | null;
  deviceWatts?: boolean | null;
};

const median = (werte: number[]): number | null => {
  const s = werte.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (s.length === 0) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Intensitaetsband aus Ø-Puls und Schwellenpuls.
 *
 * Grenzen bewusst grob (80 % / 95 % der Schwelle): feiner waere Scheingenauigkeit,
 * weil der Ø-Puls einer Einheit Auf- und Abwaermen mitmittelt. Es geht hier
 * nicht um Zonen-Physiologie, sondern darum, "locker" von "hart" zu trennen.
 *
 * Ohne Ø-Puls ODER ohne Schwellenpuls: "locker". Das ist dieselbe Annahme,
 * die lib/trainingLoad.ts fuer die Lastberechnung trifft — zwei verschiedene
 * Annahmen fuer dieselbe Datenlage waeren ein Widerspruch im eigenen System.
 */
function bandVon(avgHr: number | null, schwellenPuls: number | null): Band {
  if (!avgHr || !schwellenPuls || schwellenPuls <= 0) return "locker";
  const anteil = avgHr / schwellenPuls;
  if (anteil >= 0.95) return "hart";
  if (anteil >= 0.8) return "moderat";
  return "locker";
}

function schwelleFuer(
  sport: SportBucket,
  ps: PerformanceSettings | null | undefined,
): { wert: number | null; basis: "gemessen" | "ersatz" | "keine" } {
  const eigen = ps ? (sport === "ride" ? ps.lthrRide : ps.lthrRun) : null;
  if (eigen) return { wert: eigen, basis: "gemessen" };
  // Der Ersatz bleibt fuer die LASTRECHNUNG richtig — ein grober Wert ist dort
  // besser als keiner. Fuer einen Soll-Ist-Vergleich ist er es NICHT, und
  // deshalb wird er hier benannt statt verschwiegen: Rad-Puls liegt bei
  // gleicher relativer Intensitaet systematisch unter Lauf-Puls. Mit dem
  // Lauf-Schwellenwert landen Pendelfahrt, Rekom und Grundlage gemeinsam in
  // "locker", und deren Median ist dann kein Ziel, sondern ein Mischwert.
  const fremd = ps ? (sport === "ride" ? ps.lthrRun : ps.lthrRide) : null;
  if (fremd) return { wert: fremd, basis: "ersatz" };
  return { wert: null, basis: "keine" };
}

/**
 * Reale Trainingsrealitaet aus den Aktivitaeten der letzten Wochen.
 *
 * WICHTIG: die Aktivitaeten muessen bereits ENTDOPPELT sein (ein Training,
 * das Garmin zu Strava hochlaedt, steht sonst zweimal drin und verdoppelt das
 * Wochenvolumen). Der Aufrufer benutzt dieselbe Gruppierung wie /analytics.
 */
export function berechneTrainingsRealitaet(
  aktivitaeten: RealitaetsAktivitaet[],
  ps: PerformanceSettings | null | undefined,
  heuteIso: string,
): TrainingsRealitaet {
  const ab = new Date(`${heuteIso}T00:00:00Z`).getTime() - REALITAET_TAGE * 86400_000;
  const relevant = aktivitaeten.filter((a) => {
    const t = Date.parse(`${a.date}T00:00:00Z`);
    return Number.isFinite(t) && t >= ab && a.durationMin > 0 && zaehltZumUmfang(a);
  });

  const eimer = new Map<string, RealitaetsAktivitaet[]>();
  for (const a of relevant) {
    const sport = classifySport(a.type);
    const band = bandVon(a.avgHr, schwelleFuer(sport, ps).wert);
    const key = `${sport}|${band}`;
    const liste = eimer.get(key) ?? [];
    liste.push(a);
    eimer.set(key, liste);
  }

  const gruppen: BandStatistik[] = [];
  for (const [key, liste] of eimer) {
    if (liste.length < MIN_EINHEITEN) continue;
    const [sport, band] = key.split("|") as [SportBucket, Band];
    gruppen.push({
      sport,
      band,
      anzahl: liste.length,
      medianPace: median(liste.map((a) => a.avgPaceMinPerKm ?? 0)),
      medianHf: median(liste.map((a) => a.avgHr ?? 0)),
      medianDauer: Math.round(median(liste.map((a) => a.durationMin)) ?? 0),
      maxDauer: Math.max(...liste.map((a) => a.durationMin)),
      schwellenBasis: schwelleFuer(sport, ps).basis,
    });
  }
  gruppen.sort((a, b) => b.anzahl - a.anzahl);

  const minuten = relevant.reduce((s, a) => s + a.durationMin, 0);
  return {
    tage: REALITAET_TAGE,
    einheiten: relevant.length,
    minutenProWoche: Math.round((minuten / REALITAET_TAGE) * 7),
    laengsteEinheitMin: relevant.length ? Math.max(...relevant.map((a) => a.durationMin)) : 0,
    gruppen,
    // Abschnitt 2 verlangt "verfuegbare Hardware (Powermeter ja/nein)". Bis zum
    // 23.12.2026 galt eine gesetzte FTP als Beleg — Garmin und Apple schaetzen sie
    // aber auch ohne Leistungsmesser. Jetzt entscheiden seine Angabe und die
    // Aufzeichnungen (lib/messbar.ts); nur wo beides schweigt, zaehlt die FTP.
    hardware: {
      radPowermeter: messLage(ps, aktivitaeten, heuteIso).radWatt ?? Boolean(ps?.ftpWatts && ps.ftpWatts > 0),
      laufLeistung: Boolean(ps?.strydCpWatts && ps.strydCpWatts > 0),
    },
  };
}

const SPORT_TEXT: Record<SportBucket, string> = {
  run: "Laufen",
  ride: "Rad",
  swim: "Schwimmen",
  other: "Sonstige",
};

const BAND_TEXT: Record<Band, string> = {
  locker: "locker",
  moderat: "moderat",
  hart: "hart",
};

/**
 * Der Block fuer den Planungs-Kontext.
 *
 * Bewusst NUR Zahlen, keine Wertung: das Modell soll daran kalibrieren, nicht
 * eine fertige Meinung uebernehmen.
 */
/**
 * Woher die Vorgeschichte kommen DARF.
 *
 * ── DER VORFALL, DER DAS NOETIG MACHT (08.09.2026) ─────────────────────────
 *
 * Ein Konto war zehn Minuten alt, hatte null aufgezeichnete Einheiten — und
 * der erzeugte Plan schrieb woertlich "Erste dokumentierte Einheit NACH DER
 * PAUSE" und "WOCHE 12 deiner Vorbereitung". Beides frei erfunden: es gab
 * weder eine Pause noch elf Wochen davor.
 *
 * Das ist die teuerste Sorte Fehler in diesem Produkt, weil sie nicht wie
 * einer aussieht: der Text liest sich kompetent, und der Athlet glaubt, der
 * Coach kenne seine Vorgeschichte. Ab dann traut er auch den Zahlen, die
 * daneben stehen.
 *
 * Deshalb steht die Datenlage jetzt AUSDRUECKLICH im Kontext — mit den zwei
 * Angaben, aus denen sich eine Vorgeschichte ueberhaupt ableiten liesse.
 */
export type Datenlage = {
  /** Wie lange der Athlet dieses Konto hat. null = unbekannt. */
  mitgliedSeitTagen: number | null;
  /** Datum der aeltesten aufgezeichneten Einheit (ISO). null = es gibt keine. */
  ersteEinheit: string | null;
};

const KEINE_ERFINDUNG =
  "VORGESCHICHTE NUR AUS DIESEN ZAHLEN: Schreib nichts ueber frueheres Training, " +
  "das hier nicht steht. Keine „Pause“, kein „Wiedereinstieg“, keine „Woche X deiner " +
  "Vorbereitung“, kein frueherer Block, keine vergangene Verletzung — ausser es steht " +
  "woertlich im Kontext. Im Zweifel gar keine Aussage ueber die Vergangenheit.";

export function renderTrainingsRealitaet(r: TrainingsRealitaet, lage?: Datenlage): string {
  const dabei =
    lage?.mitgliedSeitTagen != null
      ? `Der Athlet hat dieses Konto seit ${lage.mitgliedSeitTagen} Tag${lage.mitgliedSeitTagen === 1 ? "" : "en"}.`
      : "";
  if (r.einheiten === 0) {
    return [
      "## Reale Trainingsrealitaet",
      `KEINE aufgezeichnete Vorgeschichte: null Einheiten in den letzten 8 Wochen.${dabei ? ` ${dabei}` : ""}`,
      "Es gibt nichts zu kalibrieren. Bleib bei den formalen Zonen und sag dem Athleten offen, dass die Zahlen ohne Daten Richtwerte sind und ihr sie nachzieht, sobald die ersten Einheiten da sind.",
      `Das hier ist seine ERSTE Trainingswoche mit dir — nicht die Fortsetzung von irgendetwas. ${KEINE_ERFINDUNG}`,
    ].join("\n");
  }
  const zeilen = [
    "## Reale Trainingsrealitaet (Kalibrierung, letzte 8 Wochen)",
    [
      `${r.einheiten} Einheiten, ${r.minutenProWoche} Min/Woche im Schnitt, laengste Einheit ${r.laengsteEinheitMin} Min.`,
      lage?.ersteEinheit ? `Aelteste aufgezeichnete Einheit: ${lage.ersteEinheit}.` : "",
      dabei,
    ]
      .filter(Boolean)
      .join(" "),
  ];
  for (const g of r.gruppen) {
    const teile: string[] = [`${g.anzahl}x`];
    // Je Sportart in ihrer Einheit (formatTempo): eine Rad-Gruppe stand hier
    // als "Median-Pace 2:24/km" — eine Fahrt in min/km liest das Modell als
    // Laufband und rechnet Zielbaender daraus (gefunden am 25.10.2026).
    if (g.medianPace) teile.push(`${g.sport === "run" ? "Median-Pace" : "Median-Tempo"} ${formatTempo(g.medianPace, g.sport)}`);
    if (g.medianHf) teile.push(`Median-HF ${g.medianHf} bpm`);
    teile.push(`Median-Dauer ${g.medianDauer} Min`);
    // Die laengste steht da, sobald sie ausserhalb des 10-15-%-Bands liegt: sie ist der
    // Bezug der langen Einheit (Satz unten). Bis zum 16.11.2026 erst ab dem Anderthalbfachen
    // — Fynns 59-Minuten-Lauf neben 43 Min Median waere verschwunden, und der Planung blieb
    // nur der Median als Laenge (Analyse "kein Longrun", 15.11.2026).
    if (g.maxDauer > g.medianDauer * 1.15) teile.push(`laengste ${g.maxDauer} Min`);
    zeilen.push(`- ${SPORT_TEXT[g.sport]} ${BAND_TEXT[g.band]}: ${teile.join(", ")}`);
  }
  zeilen.push(
    "",
    KEINE_ERFINDUNG,
    "SO BENUTZT DU DAS: Die Wissenschaft bestimmt die STRUKTUR (welche Einheit wann), diese Zahlen bestimmen die KALIBRIERUNG (welche Pace, welcher Puls, wie lang eine gewoehnliche Einheit ist).",
    `Ein Zielband (Pace, Puls, Watt), das mehr als 10-15 % von der passenden Median-Zeile abweicht, ist falsch — nimm die reale Zahl oder schlag einen Retest vor (R-39). Gib NIE eine Formel-Zone aus, die der Athlet seit Wochen nicht laeuft.`,
    // Die Median-Dauer hielt jeden lockeren Lauf bei ~43 Min: ein 70-Minuten-Longrun lag
    // 63 % darueber und galt nach dem Satz davor als "falsch" (Analyse 15.11.2026).
    `Die Median-Dauer gilt fuer die gewoehnlichen Einheiten, NICHT fuer die lange Einheit der Woche (Longrun, langer Ride): die richtet sich nach der laengsten ihrer Zeile ("laengste") und waechst von dort hoechstens um 10 %. Dass sie deutlich laenger ist als der Median, ist ihr Zweck.`,
    // Keine zweite Zahl neben dem Wochenumfang (lib/wochenumfang.ts): der Schnitt hier laeuft
    // ueber acht Wochen mit leeren Wochen und Stretching, die Grenze dort ueber die vier ganzen
    // Wochen mit Aufzeichnung — zwei "reale" Schnitte mit je +10 % widersprachen sich im selben
    // Auftrag (Pruefer-Befund 16.11.2026).
    `Das Wochenvolumen knuepft an das an, was der Athlet wirklich trainiert (der gerechnete Wochenumfang nennt Schnitt und Grenze je Woche), nicht an eine Standard-Einstiegswoche.`,
  );
  if (!r.hardware.radPowermeter) zeilen.push("KEIN Radleistungsmesser belegt — keine Watt-Vorgaben fuers Rad, steuere ueber Puls.");
  if (!r.hardware.laufLeistung) zeilen.push("KEIN Laufleistungsmesser belegt — keine Watt-Vorgaben fuers Laufen.");
  return zeilen.join("\n");
}
