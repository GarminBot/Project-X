// Abschnitt 5.7 — Execution-Qualitaetsschicht: wurde die geplante Zone in der
// konkreten Einheit tatsaechlich getroffen?
//
// Das Referenzdokument beschreibt drei Steuerungsebenen und stellt ausdruecklich
// fest, dass die dritte bei uns fehlte:
//
//   1. Wochendosierung — CTL/ATL/TSB-Trend      (lib/trainingLoad.ts)
//   2. Tages-Gate      — HRV/RHR/Schlaf/Stress  (lib/overload.ts, lib/gating.ts)
//   3. Execution       — NP/IF/VI/EF            HIER
//
// Der Unterschied ist der Zeitbezug: Ebene 1 fragt "wie viel diese Woche", Ebene
// 2 "heute pushen oder zuruecknehmen", Ebene 3 "war die Einheit von gestern das,
// was auf dem Zettel stand". Ohne sie konnte der Coach eine als locker geplante
// Einheit, die in Wahrheit im Schwellenbereich gelaufen wurde, gar nicht
// bemerken — er sah nur, DASS trainiert wurde.
//
// KEINE NEUEN ABRUFE, KEINE NEUE SPALTE: alles kommt aus dem, was der Sync
// ohnehin schon speichert (activities.normalizedWatts/avgWatts/avgHr und die
// Rundenliste in garminDetail). Das ist der Grund, warum diese Ebene so spaet
// so guenstig nachruestbar ist.

import type { GarminActivityDetail, PerformanceSettings } from "@/db/schema";

/** VI-Bereich, der auf huegeligem Gelaende laut 5.7.1 NORMAL ist. */
export const VI_NORMAL_MAX = 1.15;
/** Ab hier ist die Leistung so unruhig, dass es erklaerungsbeduerftig wird. */
export const VI_AUFFAELLIG = 1.2;
/** 5.7: "Ein Anstieg von >5 % gilt als spuerbare aerobe Drift". */
export const DECOUPLING_SCHWELLE_PCT = 5;

export type ExecutionEingabe = {
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  garminDetail: GarminActivityDetail | null;
};

export type ExecutionKennzahlen = {
  /** NP / FTP — relative Intensitaet gegen die Schwellenleistung. */
  intensityFactor: number | null;
  /** NP / Durchschnittsleistung — wie unruhig die Leistung war. */
  variabilityIndex: number | null;
  /**
   * Leistung (oder Tempo) je Herzschlag. Der Absolutwert sagt fuer sich wenig,
   * erst der Verlauf ueber Wochen ist die Aussage (siehe efTrend).
   */
  efficiencyFactor: number | null;
  /** Woraus der EF gebildet wurde — Watt und Tempo sind NICHT vergleichbar. */
  efBasis: "watt" | "tempo" | null;
  /** Aerobe Drift innerhalb der Einheit, in Prozent. */
  decouplingPct: number | null;
  /** Fertige Einordnung fuer den Kontext. Leer, wenn nichts zu sagen ist. */
  hinweise: string[];
};

function endlich(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Aerobe Drift: erste gegen zweite Haelfte der Einheit.
 *
 * BEWUSST AUS DEN RUNDEN, NICHT AUS EINEM ZEITREIHEN-ABRUF. Garmins
 * Detail-Endpunkt mit den vollen Streams waere ein weiterer Request pro
 * Einheit gegen eine inoffizielle Schnittstelle, deren Anti-Bot-System in
 * diesem Projekt schon zugeschlagen hat. Die Rundenliste liegt bereits vor und
 * traegt Pace und Puls — grob genug fuer eine 5-%-Schwelle, und ehrlich als
 * Naeherung gekennzeichnet.
 *
 * Ohne mindestens vier Runden wird gar nichts gemeldet: bei zwei Runden waere
 * "die Haelfte" eine einzige Messung, und ein einzelner Ausreisser (Ampel,
 * Anstieg) wuerde die Aussage bestimmen.
 */
export function berechneDecoupling(detail: GarminActivityDetail | null | undefined): number | null {
  const runden = detail?.runden;
  if (!runden || runden.length < 4) return null;

  // Nur Runden, die BEIDE Groessen tragen — sonst vergliche man Aepfel mit
  // Birnen, sobald in einer Haelfte der Puls fehlt.
  const brauchbar = runden.filter((r) => endlich(r.puls) != null && endlich(r.paceMinProKm) != null);
  if (brauchbar.length < 4) return null;

  const mitte = Math.floor(brauchbar.length / 2);
  const haelfte = (rs: typeof brauchbar): number | null => {
    // Nach Dauer gewichten, nicht je Runde gleich: eine 20-Minuten-Runde sagt
    // mehr ueber die Haelfte aus als eine von zwei Minuten.
    let gewicht = 0;
    let tempoSumme = 0;
    let pulsSumme = 0;
    for (const r of rs) {
      const g = endlich(r.sekunden) ?? 1;
      // Tempo statt Pace: Geschwindigkeit steht im ZAEHLER des Verhaeltnisses,
      // eine langsamer werdende Einheit ergibt damit einen sinkenden Quotienten
      // — und genau das ist die Drift.
      tempoSumme += (1 / (r.paceMinProKm as number)) * g;
      pulsSumme += (r.puls as number) * g;
      gewicht += g;
    }
    if (gewicht === 0) return null;
    const tempo = tempoSumme / gewicht;
    const puls = pulsSumme / gewicht;
    return puls > 0 ? tempo / puls : null;
  };

  const erste = haelfte(brauchbar.slice(0, mitte));
  const zweite = haelfte(brauchbar.slice(mitte));
  if (erste == null || zweite == null || erste === 0) return null;

  // Positiv = die zweite Haelfte war bei gleichem Puls langsamer, also Drift.
  return Math.round(((erste - zweite) / erste) * 1000) / 10;
}

/**
 * Die Kennzahlen einer einzelnen Einheit.
 *
 * Liefert bewusst null statt eines Ersatzwerts, wo die Grundlage fehlt — ein
 * geschaetzter IF ohne bekannte FTP waere eine erfundene Zahl in einer Groesse,
 * an der Trainingsentscheidungen haengen.
 */
export function berechneExecution(
  a: ExecutionEingabe,
  settings: PerformanceSettings | null,
): ExecutionKennzahlen {
  const np = endlich(a.normalizedWatts);
  const avgW = endlich(a.avgWatts);
  const hr = endlich(a.avgHr);
  const ftp = endlich(settings?.ftpWatts);

  const intensityFactor = np != null && ftp != null ? Math.round((np / ftp) * 100) / 100 : null;
  const variabilityIndex = np != null && avgW != null ? Math.round((np / avgW) * 100) / 100 : null;

  // EF: Watt je Schlag, wo gemessen — sonst Tempo je Schlag. Die Basis MUSS
  // mitgefuehrt werden: 2.1 W/bpm und 0.0069 km/min/bpm sind nicht dieselbe
  // Groesse, und ein Wechsel mitten in der Reihe waere derselbe Fehler wie
  // seinerzeit die zwei Ruhepuls-Definitionen in einer Baseline.
  let efficiencyFactor: number | null = null;
  let efBasis: ExecutionKennzahlen["efBasis"] = null;
  if (hr != null) {
    if (np != null) {
      efficiencyFactor = Math.round((np / hr) * 1000) / 1000;
      efBasis = "watt";
    } else if (a.durationMin > 0 && a.distanceKm > 0) {
      // km/min je Schlag. Klein, aber der Verlauf ist die Aussage.
      efficiencyFactor = Math.round((a.distanceKm / a.durationMin / hr) * 1_000_000) / 1_000_000;
      efBasis = "tempo";
    }
  }

  const decouplingPct = berechneDecoupling(a.garminDetail);

  const hinweise: string[] = [];
  if (variabilityIndex != null) {
    // 5.7.1: der SPIKE ist nicht das Problem. Ein VI von 1.05-1.15 ist auf
    // huegeligem Gelaende erwartbar und ausdruecklich KEIN Fehlverhalten —
    // erhoehter Widerstand erfordert kurzfristig mehr Leistung, um dieselbe
    // Anstrengung zu halten. Erst deutlich darueber, UND zusammen mit einem
    // zweiten Signal, wird es eine Aussage.
    if (variabilityIndex >= VI_AUFFAELLIG) {
      const hoehe = a.garminDetail?.hoehenmeter;
      hinweise.push(
        `Leistung sehr unruhig (VI ${variabilityIndex.toFixed(2)})` +
          (hoehe != null && hoehe > 300
            ? ` — bei ${hoehe} Hoehenmetern aber plausibel, das ist kein Ausfuehrungsfehler.`
            : " — nur zusammen mit steigendem Puls oder RPE ein Warnsignal, der einzelne Wattstoss am Berg nicht."),
      );
    } else if (variabilityIndex > VI_NORMAL_MAX) {
      hinweise.push(`Leistung leicht wellig (VI ${variabilityIndex.toFixed(2)}), fuer welliges Gelaende normal.`);
    }
  }
  if (decouplingPct != null && decouplingPct > DECOUPLING_SCHWELLE_PCT) {
    const wetter = a.garminDetail?.wetter?.tempC;
    hinweise.push(
      `Aerobe Drift ${decouplingPct.toFixed(1)} % (zweite Haelfte langsamer bei gleichem Puls)` +
        (wetter != null && wetter >= 24 ? ` — bei ${wetter} Grad die wahrscheinlichste Ursache.` : " — meist Hitze, Fluessigkeit oder Ermuedung."),
    );
  } else if (decouplingPct != null && decouplingPct <= DECOUPLING_SCHWELLE_PCT && a.durationMin >= 75) {
    // Eine lange Einheit OHNE Drift ist die eigentliche gute Nachricht — laut
    // 5.7 genau das Qualitaetsziel fuer Grundlageneinheiten vor einem
    // Langstreckenwettkampf.
    hinweise.push(`Aerob stabil ueber die ganze Einheit (Drift ${decouplingPct.toFixed(1)} %).`);
  }
  if (intensityFactor != null && intensityFactor >= 0.85) {
    hinweise.push(`Intensitaet ${(intensityFactor * 100).toFixed(0)} % der Schwellenleistung — das war eine harte Einheit.`);
  }

  return { intensityFactor, variabilityIndex, efficiencyFactor, efBasis, decouplingPct, hinweise };
}

/**
 * Der EF-TREND ueber mehrere Wochen — laut 5.7 die eigentliche Aussage.
 *
 * "Steigendes EF ueber Wochen bei gleicher Zone zeigt verbesserte aerobe
 * Oekonomie, unabhaengig vom naechsten Test" — ein Fortschrittssignal zwischen
 * den Testterminen (3.2).
 *
 * Zwei Einschraenkungen sind bewusst hart:
 *   - Nur Einheiten DERSELBEN EF-Basis (Watt gegen Tempo waere Unsinn).
 *   - Nur lockere Einheiten. Bei gleichem Puls in einer Intervalleinheit ist
 *     der EF eine ganz andere Groesse; ein Mix aus beiden ergaebe einen Trend,
 *     der nur die Verteilung der Trainingsarten abbildet.
 */
export function efTrend(
  einheiten: {
    date: string;
    efficiencyFactor: number | null;
    efBasis: ExecutionKennzahlen["efBasis"];
    lockereEinheit: boolean;
  }[],
): { richtung: "steigend" | "stabil" | "fallend"; aenderungPct: number; basis: "watt" | "tempo"; anzahl: number } | null {
  const brauchbar = einheiten
    .filter((e) => e.efficiencyFactor != null && e.efBasis != null && e.lockereEinheit)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (brauchbar.length < 6) return null;

  // Die haeufigere Basis gewinnt; die andere faellt raus statt umgerechnet zu
  // werden (es gibt keine sinnvolle Umrechnung).
  const wattAnzahl = brauchbar.filter((e) => e.efBasis === "watt").length;
  const basis: "watt" | "tempo" = wattAnzahl >= brauchbar.length / 2 ? "watt" : "tempo";
  const reihe = brauchbar.filter((e) => e.efBasis === basis);
  if (reihe.length < 6) return null;

  const mitte = Math.floor(reihe.length / 2);
  const mittel = (rs: typeof reihe) => rs.reduce((s, e) => s + (e.efficiencyFactor as number), 0) / rs.length;
  const frueher = mittel(reihe.slice(0, mitte));
  const spaeter = mittel(reihe.slice(mitte));
  if (frueher === 0) return null;

  const aenderungPct = Math.round(((spaeter - frueher) / frueher) * 1000) / 10;
  // 3 % ist die Grenze, unterhalb derer der Wert im Rauschen von Wetter,
  // Untergrund und Tagesform verschwindet — kein Fortschritt, sondern Zufall.
  const richtung = aenderungPct > 3 ? "steigend" : aenderungPct < -3 ? "fallend" : "stabil";
  return { richtung, aenderungPct, basis, anzahl: reihe.length };
}

/**
 * Abschnitt 6.4 — Flaschenhals-Erkennung.
 *
 * Die Logik des Dokuments in einem Satz: wird der Plan eingehalten UND
 * stagnieren die Werte trotzdem, ist der Trainingsreiz wahrscheinlich nicht das
 * Problem — dann pruefe Ernaehrung und Schlaf, BEVOR du den Plan anfasst.
 *
 * Das ist genau die Reihenfolge, die ein Coach ohne diese Regel falsch
 * herumdreht: die naheliegende Reaktion auf "kein Fortschritt" ist, am Plan zu
 * schrauben. Bei einem Athleten, der seit Wochen zu wenig schlaeft, macht das
 * die Sache schlimmer.
 *
 * Alle drei Bedingungen muessen zusammenkommen — eine einzelne davon ist noch
 * kein Flaschenhals, sondern Alltag.
 */
export const ADHAERENZ_SCHWELLE = 0.85;

export function erkenneFlaschenhals(e: {
  /** Anteil absolvierter geplanter Einheiten, 0-1. */
  adhaerenz: number | null;
  /** Anzahl bewerteter Planeintraege — unter 6 ist die Quote Zufall. */
  geplanteTage: number;
  /** Verlaeuft die aerobe Oekonomie flach oder abwaerts? (efTrend) */
  kpiStagniert: boolean;
  /** Auffaellige Schlaf- oder Ernaehrungssignale im selben Zeitraum. */
  schlafAuffaellig: boolean;
  ernaehrungAuffaellig: boolean;
}): string {
  if (e.adhaerenz == null || e.geplanteTage < 6) return "";
  if (e.adhaerenz < ADHAERENZ_SCHWELLE) return "";
  if (!e.kpiStagniert) return "";
  if (!e.schlafAuffaellig && !e.ernaehrungAuffaellig) return "";

  const ursachen = [e.schlafAuffaellig ? "Schlaf" : null, e.ernaehrungAuffaellig ? "Ernaehrung" : null]
    .filter(Boolean)
    .join(" und ");
  return (
    `Der Plan wird eingehalten (${Math.round(e.adhaerenz * 100)} % der Einheiten), die Werte verbessern sich trotzdem nicht. ` +
    `Auffaellig ist im selben Zeitraum ${ursachen} — sehr wahrscheinlich liegt der limitierende Faktor DORT, nicht im Training. ` +
    `Sprich das an und schlag NICHT als Erstes eine Planaenderung vor.`
  );
}

/** Kurztext fuer den Coach-Kontext. Leer, wenn es nichts Belastbares gibt. */
export function renderEfTrend(t: ReturnType<typeof efTrend>): string {
  if (!t || t.richtung === "stabil") return "";
  const was = t.basis === "watt" ? "Leistung je Herzschlag" : "Tempo je Herzschlag";
  return t.richtung === "steigend"
    ? `Aerobe Oekonomie verbessert sich: ${was} ${t.aenderungPct.toFixed(1)} % hoeher als vor einigen Wochen (${t.anzahl} lockere Einheiten verglichen).`
    : `Aerobe Oekonomie geht zurueck: ${was} ${Math.abs(t.aenderungPct).toFixed(1)} % niedriger als vor einigen Wochen (${t.anzahl} lockere Einheiten). Meist Ermuedung, Hitze oder ein Infekt.`;
}
