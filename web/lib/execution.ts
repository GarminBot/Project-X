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
import { frequenzName } from "./einheitDetail";
import { kadenzGesamt, pulsStand, type PulsStand } from "./pulsPruefung";
import { disziplinDerEinheit, schwellenleistungFuer } from "./sportreihe";
import { STARTWERTE } from "./startwerte";
import { classifySport, type SportBucket } from "./trainingLoad";
import { tageNachBelastenderAbfahrt } from "./gelaendeRegeln";
import { temperaturDerEinheit } from "./wetterPlausibel";

/** VI-Bereich, der auf huegeligem Gelaende laut 5.7.1 NORMAL ist. */
export const VI_NORMAL_MAX = 1.15;
/** Ab hier ist die Leistung so unruhig, dass es erklaerungsbeduerftig wird. */
export const VI_AUFFAELLIG = 1.2;
/** 5.7: "Ein Anstieg von >5 % gilt als spuerbare aerobe Drift". */
export const DECOUPLING_SCHWELLE_PCT = 5;

// ── R-80 (19.12): Tempo je Herzschlag und Drift nur aus flachen Einheiten ──
//
// Beide Groessen haengen am Tempo, und das Tempo sieht das Gelaende nicht: am
// Berg kostet jeder Meter mehr (Minetti 2002), der Quotient faellt, ohne dass
// sich die Form geaendert hat. Gemessen am 24.09.2026 in Produktion (nur
// lesend): beim Trail-Athleten lagen huegelige lockere Laeufe (ab 25 Hm/km)
// 21 % unter den flachen, der Oekonomie-Trend stand deshalb auf "fallend
// -18.7 %" — und genau dieser Trend speist den Flaschenhals (6.4), RF-11
// (Eisen) und die RED-S-Lage. Ohne diese Grenze meldete ausgerechnet der
// Hoehenmeter-Aufbau aus Abschnitt 19 "Oekonomie faellt — Ermuedung, Infekt".
//
// Watt rechnen die Steigung mit ein; der Watt-Trend bleibt deshalb, wie er
// ist. Die 10 Hm/km sind gesetzt, wie die 3-%-Rauschgrenze im Trend.
export const FLACH_BIS_HM_PRO_KM = 10;

/** Hoehenmeter je Kilometer, oder null ohne Hoehe oder Distanz. */
export function hmProKm(hoehenmeter: number | null | undefined, distanceKm: number): number | null {
  if (hoehenmeter == null || !Number.isFinite(hoehenmeter) || hoehenmeter < 0 || !(distanceKm > 0)) return null;
  return hoehenmeter / distanceKm;
}

/**
 * Zu huegelig fuer eine Aussage aus dem Tempo (EF auf Tempo-Basis, Drift)?
 *
 * Unbekannte Hoehe zaehlt als flach: sonst fiele bei Quellen ohne Hoehenmeter
 * der ganze Trend weg, und die flachen Laeufe waren nie das Problem.
 */
export function zuHuegeligFuerTempo(hoehenmeter: number | null | undefined, distanceKm: number): boolean {
  const q = hmProKm(hoehenmeter, distanceKm);
  return q != null && q >= FLACH_BIS_HM_PRO_KM;
}

export type ExecutionEingabe = {
  /** Fuer «seit wann traegt er einen Gurt» (lib/pulsPruefung.ts). */
  date?: string;
  type: string;
  /** Sagt mit, ob die Einheit locker war (istLockereEinheit): nur dann traegt sie eine Drift. */
  title: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgWatts: number | null;
  normalizedWatts: number | null;
  garminDetail: GarminActivityDetail | null;
  /**
   * Hoehenmeter aus der Spalte (activities.elevation_gain_m). Gewinnt vor
   * garminDetail.hoehenmeter — ein reines Strava-Konto hat kein Detail, und
   * ohne die Spalte griffe die 5.7.1-Ausnahme am Berg dort nie.
   */
  hoehenmeter?: number | null;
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
  /**
   * Warum Effizienz und Drift fehlen, obwohl Puls und Tempo (oder Watt) da sind: der Puls ist nicht
   * geprueft (lib/pulsPruefung.ts, R-130). null, wenn er ein Urteil traegt oder gar keiner da ist.
   */
  pulsZweifel: PulsStand | null;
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
 *
 * ── HALB HEISST NACH ZEIT (28.12.2026) ─────────────────────────────────────
 * Geteilt wurde nach der ANZAHL Runden. Bei einer Radgrundlage mit einer Runde
 * von 58 Minuten und neun kurzen fuer Antritte und Ausrollen standen so 60 gegen
 * 5 Minuten: 25 % "Drift", die in Wahrheit das Ausrollen war. Geteilt wird jetzt
 * an der Rundengrenze, die der halben Zeit am naechsten liegt, und ohne zwei
 * vergleichbare Teile gibt es keine Zahl.
 */
export function berechneDecoupling(detail: GarminActivityDetail | null | undefined): number | null {
  const runden = detail?.runden;
  if (!runden || runden.length < 4) return null;

  // Nur Runden, die BEIDE Groessen tragen — sonst vergliche man Aepfel mit
  // Birnen, sobald in einer Haelfte der Puls fehlt.
  const brauchbar = runden.filter((r) => endlich(r.puls) != null && endlich(r.paceMinProKm) != null);
  if (brauchbar.length < 4) return null;

  const sekunden = brauchbar.map((r) => endlich(r.sekunden) ?? 1);
  const gesamt = sekunden.reduce((s, x) => s + x, 0);
  let mitte = 1;
  let erster = sekunden[0];
  for (let i = 2, bisher = sekunden[0]; i < sekunden.length; i++) {
    bisher += sekunden[i - 1];
    if (Math.abs(bisher - gesamt / 2) < Math.abs(erster - gesamt / 2)) {
      mitte = i;
      erster = bisher;
    }
  }
  if (Math.min(erster, gesamt - erster) < gesamt * STARTWERTE.drift.haelfteMindestens) return null;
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
// ── 2.1: Trittfrequenz als zusaetzlicher Zonenparameter ────────────────────
//
// Das Dokument fuehrt sie ausdruecklich (Abschnitt 2.1, R-32) und verlangt
// woertlich: "Kadenz-Zielband als Teil der Session-Vorgabe ausgeben ... und
// bei der Execution-Auswertung (5.7) mit beruecksichtigen." Geschrieben wurde
// sie seit jeher (garminActivityDetail.ts), gelesen hat sie niemand.
//
// NUR NACH UNTEN: die Begruendung im Dokument ist einseitig — eine niedrige
// Kadenz verlagert die Belastung auf die Muskulatur. Eine hohe ist kein
// Problem, also gibt es dafuer auch keinen Hinweis.
const KADENZ_ZIEL = {
  rad: { min: 85, label: "85-95 U/min" },
  lauf: { min: 170, label: "170-180 Schritte/min" },
};

export function berechneExecution(
  a: ExecutionEingabe,
  settings: PerformanceSettings | null,
): ExecutionKennzahlen {
  const np = endlich(a.normalizedWatts);
  const avgW = endlich(a.avgWatts);
  const hr = endlich(a.avgHr);
  // Die Schwelle gehoert zur SPORTART der Einheit, nicht zum Athleten: ein
  // Lauf mit Stryd-Watt gegen die Rad-FTP ergab bei einem echten Konto
  // IF 1.72 ("172 % der Schwellenleistung — harte Einheit") fuer einen
  // lockeren Grundlagenlauf. Siehe lib/sportreihe.ts.
  const ftp = schwellenleistungFuer(a.type, settings).watt;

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
  // R-130: ein ungepruefter Puls traegt weder Effizienz noch Drift.
  const puls = efBasis != null ? pulsStand(a, settings) : null;
  const pulsZweifel = puls?.grund ? puls : null;
  if (pulsZweifel) efficiencyFactor = null;

  // R-80: am Berg sagt die Drift aus Pace und Puls nichts ueber die Form. Liegt
  // der Anstieg in der zweiten Haelfte, "driftet" jede Einheit.
  const hoehe = a.hoehenmeter ?? a.garminDetail?.hoehenmeter ?? null;
  const gelaende = zuHuegeligFuerTempo(hoehe, a.distanceKm);
  // Nur aus langen lockeren Einheiten (R-19, 5.12: «nur bei langen Einheiten, sonst weglassen»). Bis
  // zum 28.12.2026 galt das bloss fuer die Nachricht nach der Einheit: in der Karte und im Chat stand
  // die Drift an jeder. Gemessen seit dem 1.10.: 23-mal «meist Hitze, Fluessigkeit oder Ermuedung»,
  // kein einziges Mal an einer lockeren Einheit ab 90 Minuten, 19-mal an einer unter 75.
  const traegtDrift = a.durationMin >= STARTWERTE.drift.abMin && istLockereEinheit(a);
  const drift = pulsZweifel || !traegtDrift ? null : berechneDecoupling(a.garminDetail);
  const decouplingPct = gelaende ? null : drift;

  // Der Athlet liest sie in der Karte der Einheit (components/ActivitiesPanel.tsx): mit Umlauten, ohne Regelnummern.
  const hinweise: string[] = [];
  if (gelaende && drift != null) {
    const q = Math.round(hmProKm(hoehe, a.distanceKm) ?? 0);
    hinweise.push(
      `Aerobe Drift bei ${q} Hm/km nicht bewertet — im Gelände sagt Tempo je Herzschlag nichts über die Form.`,
    );
  }
  if (variabilityIndex != null) {
    // 5.7.1: der SPIKE ist nicht das Problem. Ein VI von 1.05-1.15 ist auf
    // huegeligem Gelaende erwartbar und ausdruecklich KEIN Fehlverhalten —
    // erhoehter Widerstand erfordert kurzfristig mehr Leistung, um dieselbe
    // Anstrengung zu halten. Erst deutlich darueber, UND zusammen mit einem
    // zweiten Signal, wird es eine Aussage.
    if (variabilityIndex >= VI_AUFFAELLIG) {
      hinweise.push(
        `Leistung sehr unruhig (VI ${variabilityIndex.toFixed(2)})` +
          (hoehe != null && hoehe > 300
            ? ` — bei ${hoehe} Höhenmetern aber plausibel, das ist kein Ausführungsfehler.`
            : " — nur zusammen mit steigendem Puls oder hoher Anstrengung ein Warnsignal, der einzelne Wattstoss am Berg nicht."),
      );
    } else if (variabilityIndex > VI_NORMAL_MAX) {
      hinweise.push(`Leistung leicht wellig (VI ${variabilityIndex.toFixed(2)}), für welliges Gelände normal.`);
    }
  }
  if (decouplingPct != null && decouplingPct > DECOUPLING_SCHWELLE_PCT) {
    // Nie den Rohwert: im Dezember 2026 stand hier «bei 33 Grad die wahrscheinlichste
    // Ursache» fuer einen Lauf bei 1 °C (lib/wetterPlausibel.ts).
    const wetter = temperaturDerEinheit(a);
    hinweise.push(
      `Aerobe Drift ${decouplingPct.toFixed(1)} % (zweite Hälfte langsamer bei gleichem Puls)` +
        (wetter != null && wetter >= 24 ? ` — bei ${wetter} Grad die wahrscheinlichste Ursache.` : " — meist Hitze, Flüssigkeit oder Ermüdung."),
    );
  } else if (decouplingPct != null) {
    // Eine lange Einheit OHNE Drift ist die eigentliche gute Nachricht — laut
    // 5.7 genau das Qualitaetsziel fuer Grundlageneinheiten vor einem
    // Langstreckenwettkampf.
    hinweise.push(`Aerob stabil über die ganze Einheit (Drift ${decouplingPct.toFixed(1)} %).`);
  }
  if (intensityFactor != null && intensityFactor >= 0.85) {
    hinweise.push(`Intensität ${(intensityFactor * 100).toFixed(0)} % der Schwellenleistung — das war eine harte Einheit.`);
  }

  // ── 2.1: Kadenz, aber NUR bei einer belegt lockeren Einheit ─────────────
  //
  // Die Zielbaender gelten laut Tabelle ausdruecklich fuer Z1/Z2. Bei einer
  // Intervalleinheit ist ein Kadenz-DURCHSCHNITT ein Mischwert ohne Aussage.
  //
  // Die Bedingung haengt am trainingseffektAnaerob und nicht an einer
  // Titel-Heuristik: lib/reds.ts haelt fest, dass ohne dieses Feld JEDE
  // Einheit ausser Titel-Treffern als locker gilt. Der Hinweis waere dann
  // ausgerechnet bei der Intervalleinheit ohne passenden Titel gefeuert — in
  // genau dem Fall, den er ausschliessen soll. Kein Trainingseffekt, kein
  // Hinweis.
  const anaerob = a.garminDetail?.trainingseffektAnaerob;
  const kadenz = a.garminDetail?.trittfrequenz;
  if (anaerob != null && anaerob < 1.5 && kadenz != null && kadenz > 0) {
    const istRad = /rad|ride|cycl|bike|velo|mtb/i.test(a.type);
    const istLauf = /lauf|run|jog/i.test(a.type);
    const ziel = istRad ? KADENZ_ZIEL.rad : istLauf ? KADENZ_ZIEL.lauf : null;
    if (ziel) {
      const wert = istLauf ? kadenzGesamt(kadenz) : kadenz;
      if (wert < ziel.min) {
        hinweise.push(
          `${frequenzName(a.type)} ${wert}/min bei lockerer Einheit — unter dem Zielband ${ziel.label} ` +
            `(niedrige Kadenz verlagert die Belastung auf die Muskulatur).`,
        );
      }
    }
  }

  return { intensityFactor, variabilityIndex, efficiencyFactor, efBasis, decouplingPct, pulsZweifel, hinweise };
}

/** Die Eintraege, ueber die ein Vergleich etwas sagt: EINE Sportart, EINE Basis, nur lockere, aelteste zuerst. */
export function efVergleichsreihe<T extends EfTrendEintrag>(einheiten: readonly T[], bevorzugt?: SportBucket): T[] {
  const brauchbar = einheiten
    .filter((e) => e.efficiencyFactor != null && e.efBasis != null && e.lockereEinheit)
    .sort((a, b) => a.date.localeCompare(b.date));
  // Sportart zuerst: die bevorzugte, wenn sie ueberhaupt Einheiten hat, sonst
  // die mit den meisten brauchbaren Einheiten. Nie zwei zusammen.
  const proSport = new Map<SportBucket, number>();
  for (const e of brauchbar) proSport.set(e.sport, (proSport.get(e.sport) ?? 0) + 1);
  const haeufigste = [...proSport.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const sport = bevorzugt && proSport.has(bevorzugt) ? bevorzugt : haeufigste;
  const eine = brauchbar.filter((e) => e.sport === sport);
  // Die haeufigere Basis gewinnt; die andere faellt raus statt umgerechnet zu
  // werden (es gibt keine sinnvolle Umrechnung).
  const basis = eine.filter((e) => e.efBasis === "watt").length >= eine.length / 2 ? "watt" : "tempo";
  return eine.filter((e) => e.efBasis === basis);
}

/** Was der Trend von einer Einheit braucht. */
export type EfTrendEintrag = {
  date: string;
  sport: SportBucket;
  efficiencyFactor: number | null;
  efBasis: ExecutionKennzahlen["efBasis"];
  lockereEinheit: boolean;
};

/**
 * Der EF-TREND ueber mehrere Wochen — laut 5.7 die eigentliche Aussage.
 *
 * "Steigendes EF ueber Wochen bei gleicher Zone zeigt verbesserte aerobe
 * Oekonomie, unabhaengig vom naechsten Test" — ein Fortschrittssignal zwischen
 * den Testterminen (3.2).
 *
 * Drei Einschraenkungen sind bewusst hart:
 *   - Nur Einheiten DERSELBEN SPORTART. 2.4 W je Schlag beim Laufen und
 *     1.1 W je Schlag auf dem Rad sind keine Reihe, sondern zwei — ein Athlet,
 *     der im August mehr Rad faehrt als im Juli, bekaeme sonst eine "fallende
 *     Oekonomie", die nur seinen Trainingsmix abbildet. Bei mehreren
 *     Sportarten entscheidet `bevorzugt` (die Hauptsportart des Profils),
 *     sonst die Mehrheit der brauchbaren Einheiten.
 *   - Nur Einheiten DERSELBEN EF-Basis (Watt gegen Tempo waere Unsinn).
 *   - Nur lockere Einheiten. Bei gleichem Puls in einer Intervalleinheit ist
 *     der EF eine ganz andere Groesse; ein Mix aus beiden ergaebe einen Trend,
 *     der nur die Verteilung der Trainingsarten abbildet.
 */
export function efTrend(
  einheiten: readonly EfTrendEintrag[],
  bevorzugt?: SportBucket,
): {
  richtung: "steigend" | "stabil" | "fallend";
  aenderungPct: number;
  basis: "watt" | "tempo";
  /** Die eine Sportart, ueber die der Trend laeuft. */
  sport: SportBucket;
  anzahl: number;
  /**
   * Der Zeitraum, ueber den der Trend tatsaechlich laeuft.
   *
   * `anzahl` allein sagt das nicht: sechs brauchbare Einheiten koennen zehn
   * Tage oder ein halbes Jahr abdecken, je nachdem wie viele Einheiten Puls
   * oder Watt mitgebracht haben. Abschnitt 6.1 Zeile 2 nennt aber ausdruecklich
   * einen ZEITRAUM ("> 3-4 Wochen"), keine Anzahl.
   *
   * Bewusst hier und nicht beim Aufrufer: die Reihe wird oben schon sortiert
   * und gefiltert; sie draussen ein zweites Mal aufzubauen koennte von `anzahl`
   * abweichen, ohne dass es jemandem auffaellt.
   */
  vonDatum: string;
  bisDatum: string;
} | null {
  const reihe = efVergleichsreihe(einheiten, bevorzugt);
  if (reihe.length < 6) return null;
  const { sport } = reihe[0];
  const basis = reihe[0].efBasis as "watt" | "tempo";

  const mitte = Math.floor(reihe.length / 2);
  const mittel = (rs: typeof reihe) => rs.reduce((s, e) => s + (e.efficiencyFactor as number), 0) / rs.length;
  const frueher = mittel(reihe.slice(0, mitte));
  const spaeter = mittel(reihe.slice(mitte));
  if (frueher === 0) return null;

  const aenderungPct = Math.round(((spaeter - frueher) / frueher) * 1000) / 10;
  // 3 % ist die Grenze, unterhalb derer der Wert im Rauschen von Wetter,
  // Untergrund und Tagesform verschwindet — kein Fortschritt, sondern Zufall.
  const richtung = aenderungPct > 3 ? "steigend" : aenderungPct < -3 ? "fallend" : "stabil";
  return {
    richtung,
    aenderungPct,
    basis,
    sport,
    anzahl: reihe.length,
    vonDatum: reihe[0].date,
    bisDatum: reihe[reihe.length - 1].date,
  };
}

/** Was efReihe von einer Einheit braucht — die Spalten, die jeder Aufrufer ohnehin hat. */
export type EfAktivitaet = {
  date: string;
  type: string;
  title: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgWatts?: number | null;
  normalizedWatts?: number | null;
  garminDetail?: GarminActivityDetail | null;
  /** activities.elevation_gain_m — ohne sie greift R-80 nur mit Garmins Detail. */
  elevationGainM?: number | null;
  /** Abstieg und Spur fuer die Tage nach einer belastenden Abfahrt (R-74, lib/gelaendeRegeln.ts). */
  elevationLossM?: number | null;
  routeStartZielM?: number | null;
  hatSpur?: boolean | null;
};

/**
 * "Locker" fuer den EF-Trend und die Drift: kein hoher Trainingseffekt und kein
 * Intervall-Titel. Ohne Garmins Trainingseffekt entscheidet der Titel allein.
 */
export function istLockereEinheit(a: Pick<EfAktivitaet, "title" | "garminDetail">): boolean {
  return (a.garminDetail?.trainingseffektAnaerob ?? 0) < 1.5 && !/interval|tempo|schwelle|hit|vo2|wettkampf|rennen/i.test(a.title);
}

/** Ein Eintrag der Reihe — efTrend liest davon nur die ersten fuenf Felder. */
export type EfReiheEintrag = EfTrendEintrag & {
  /** Warum der EF fehlt, obwohl er rechenbar waere (R-80, R-74c, R-130). */
  ausgeschlossen?: "gelaende" | "nachAbfahrt" | "puls" | "sportart";
  /** Niemand hat gesagt, ob er einen Gurt traegt (lib/pulsPruefung.ts). */
  gurtUnbekannt?: boolean;
};

/**
 * Kein Trend, WEIL das Gelaende die Reihe leert — das gehoert gesagt.
 *
 * Ohne diesen Satz saehe der Coach bei einem Trail-Athleten gar nichts zur
 * Oekonomie und rechnete womoeglich selbst aus den Runden einen Trend, genau
 * den, den R-80 verhindert. Nur wenn es ohne die Grenze eine Reihe gegeben
 * haette (mindestens sechs lockere Einheiten mit EF) und mindestens eine
 * wegen des Gelaendes fehlt.
 */
export function renderEfOhneTrend(t: ReturnType<typeof efTrend>, reihe: readonly EfReiheEintrag[]): string {
  if (t) return "";
  const locker = reihe.filter((e) => e.lockereEinheit && e.efBasis != null && e.ausgeschlossen !== "sportart" && (e.efficiencyFactor != null || e.ausgeschlossen));
  const gelaende = locker.filter((e) => e.ausgeschlossen === "gelaende").length;
  const puls = locker.filter((e) => e.ausgeschlossen === "puls");
  if (locker.length < 6 || gelaende + puls.length === 0) return "";
  if (gelaende >= puls.length) {
    return (
      `Oekonomie-Trend: keiner — zu wenig flache lockere Laeufe (${gelaende} von ${locker.length} ab ${FLACH_BIS_HM_PRO_KM} Hm/km). ` +
      `Am Berg sagt Tempo je Herzschlag nichts ueber die Form (19.12, R-80); rechne keinen eigenen Trend aus huegeligen Einheiten.`
    );
  }
  return (
    `Oekonomie-Trend: keiner — bei ${puls.length} von ${locker.length} lockeren Einheiten ist der Puls nicht geprueft (kein Brustgurt, und die Runden sichern ihn nicht ab). ` +
    `Rechne keinen eigenen Trend daraus und sprich es nur an, wenn er danach fragt.` +
    (puls.some((e) => e.gurtUnbekannt) ? ` Dann frag, ob er einen Brustgurt traegt, und halt die Antwort fest (update_performance_settings, pulsmessung).` : "")
  );
}

/**
 * Die Eingabe fuer efTrend — EINE Stelle fuer Kontext, Flaschenhals, RED-S
 * und /analytics.
 *
 * Vorher baute jeder der vier Aufrufer die Reihe selbst, fast wortgleich. Die
 * Gelaende-Grenze aus R-80 haette dann viermal eingebaut werden muessen, und
 * wer eine Stelle vergisst, bekommt zwei Oekonomie-Trends fuer denselben
 * Athleten — auf der Seite einen anderen als im Coach.
 *
 * Eine huegelige Einheit auf Tempo-Basis bekommt hier keinen EF; efTrend
 * laesst sie dann aus, statt sie mit den flachen zu mitteln. Dasselbe gilt fuer
 * die Tage in `ohneTage` (19.7, R-74c: 1-3 Tage nach einer muskulaer
 * belastenden Abfahrt ist das Laufen messbar teurer, Chen et al. 2007), fuer
 * einen ungeprueften Puls (R-130) und fuer alles, was weder Laufen, Rad,
 * Schwimmen noch Langlauf ist: Wandern, Padel und Motocross in einem Topf
 * ergaben bei einem Konto «Oekonomie −53 %» (gemessen 24.12.2026).
 */
export function efReihe(
  einheiten: readonly EfAktivitaet[],
  settings: PerformanceSettings | null,
  opts: {
    /** Nur Tempo-Basis — /analytics vergleicht mit der Geraete-VO2max. */
    ohneWatt?: boolean;
    ohneTage?: ReadonlySet<string>;
  } = {},
): EfReiheEintrag[] {
  // Ohne Vorgabe rechnet die Reihe die Tage selbst — aus denselben Einheiten,
  // damit kein Aufrufer sie vergessen kann (R-74c, R-80).
  const ohneTage = opts.ohneTage ?? tageNachBelastenderAbfahrt(einheiten);
  return einheiten.map((a) => {
    const k = berechneExecution(
      {
        date: a.date,
        type: a.type,
        title: a.title,
        durationMin: a.durationMin,
        distanceKm: a.distanceKm,
        avgHr: a.avgHr,
        avgWatts: opts.ohneWatt ? null : (a.avgWatts ?? null),
        normalizedWatts: opts.ohneWatt ? null : (a.normalizedWatts ?? null),
        garminDetail: a.garminDetail ?? null,
        hoehenmeter: a.elevationGainM ?? null,
      },
      settings,
    );
    const gelaende =
      k.efBasis === "tempo" && zuHuegeligFuerTempo(a.elevationGainM ?? a.garminDetail?.hoehenmeter ?? null, a.distanceKm);
    const ausgeschlossen =
      classifySport(a.type) === "other" && disziplinDerEinheit(a) !== "ski"
        ? ("sportart" as const)
        : gelaende
          ? ("gelaende" as const)
          : ohneTage.has(a.date)
            ? ("nachAbfahrt" as const)
            : k.pulsZweifel
              ? ("puls" as const)
              : undefined;
    return {
      date: a.date,
      sport: classifySport(a.type),
      efficiencyFactor: ausgeschlossen ? null : k.efficiencyFactor,
      efBasis: k.efBasis,
      lockereEinheit: istLockereEinheit(a),
      ausgeschlossen,
      gurtUnbekannt: k.pulsZweifel?.gurtUnbekannt,
    };
  });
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

/**
 * "Haelt sich an den Plan, wird trotzdem nicht besser" — die drei Bedingungen
 * von Abschnitt 6.4, OHNE die Ursachen-Bedingung.
 *
 * Eigene Funktion, weil dieselbe Lage zwei Auswertungen speist: den
 * Flaschenhals-Hinweis unten (Ursache Schlaf oder Ernaehrung) und RF-11
 * (Ursache Eisen, lib/eisen.ts). Stuende sie zweimal im Code, koennten die
 * Schwellen auseinanderlaufen und der Athlet bekaeme zwei widersprechende
 * Aussagen ueber dieselbe Datenlage.
 */
export function stagniertTrotzAdhaerenz(e: {
  adhaerenz: number | null;
  geplanteTage: number;
  kpiStagniert: boolean;
}): boolean {
  if (e.adhaerenz == null || e.geplanteTage < 6) return false;
  if (e.adhaerenz < ADHAERENZ_SCHWELLE) return false;
  return e.kpiStagniert;
}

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
  if (!stagniertTrotzAdhaerenz(e)) return "";
  if (!e.schlafAuffaellig && !e.ernaehrungAuffaellig) return "";

  const ursachen = [e.schlafAuffaellig ? "Schlaf" : null, e.ernaehrungAuffaellig ? "Ernaehrung" : null]
    .filter(Boolean)
    .join(" und ");
  // stagniertTrotzAdhaerenz hat den null-Fall bereits ausgeschlossen; der
  // Compiler sieht das durch den Funktionsaufruf hindurch nicht. Ein zweites
  // if waere ein Zweig, den nie jemand erreicht — der Ersatzwert ist ehrlicher.
  const quote = e.adhaerenz ?? 0;
  return (
    `Der Plan wird eingehalten (${Math.round(quote * 100)} % der Einheiten), die Werte verbessern sich trotzdem nicht. ` +
    `Auffaellig ist im selben Zeitraum ${ursachen} — sehr wahrscheinlich liegt der limitierende Faktor DORT, nicht im Training. ` +
    `Sprich das an und schlag NICHT als Erstes eine Planaenderung vor.`
  );
}

/** Kurztext fuer den Coach-Kontext. Leer, wenn es nichts Belastbares gibt. */
export function renderEfTrend(t: ReturnType<typeof efTrend>): string {
  if (!t || t.richtung === "stabil") return "";
  const was = t.basis === "watt" ? "Leistung je Herzschlag" : "Tempo je Herzschlag";
  // Die Sportart gehoert in den Satz: der Trend gilt fuer GENAU eine, und der
  // Coach soll ihn nicht auf die andere uebertragen.
  const wo = t.sport === "ride" ? " auf dem Rad" : t.sport === "run" ? " beim Laufen" : t.sport === "swim" ? " im Wasser" : "";
  return t.richtung === "steigend"
    ? `Aerobe Oekonomie${wo} verbessert sich: ${was} ${t.aenderungPct.toFixed(1)} % hoeher als vor einigen Wochen (${t.anzahl} lockere Einheiten verglichen).`
    : `Aerobe Oekonomie${wo} geht zurueck: ${was} ${Math.abs(t.aenderungPct).toFixed(1)} % niedriger als vor einigen Wochen (${t.anzahl} lockere Einheiten). Meist Ermuedung, Hitze oder ein Infekt.`;
}

// ─────────────────────────────────────────────────────────────────────────
// R-40 / Abschnitt 5.7.2 — Autonomic-Konsistenz-Check
// ─────────────────────────────────────────────────────────────────────────
//
// Die Luecke, die der Abschnitt schliesst: HRV und Ruhepuls am Morgen (5.2)
// und das Puls-Verhalten IM Training (5.7) liefen unverbunden nebeneinander.
// Es gab keinen Abgleich, ob sich ein auffaelliges Morgensignal in der Einheit
// tatsaechlich bestaetigt.
//
// Beide Richtungen zaehlen, und das ist der eigentliche Inhalt der Regel:
//   - Puls ERHOEHT bei gleichem Tempo  -> EF faellt  -> klassischer Drift,
//     der haeufigere und gut belegte Overreaching-Marker.
//   - Puls UNTERDRUECKT bei gleichem Tempo trotz schlechter Morgenwerte ->
//     EF steigt -> autonome Dysregulation, in der Literatur mit
//     fortgeschrittenerer Ermuedung assoziiert; seltener und ausdruecklich
//     "nicht aus einem Einzeltag sicher ableitbar".

/**
 * Ab wieviel Prozent Abweichung vom eigenen Schnitt eine Einheit auffaellig
 * ist.
 *
 * UNSERE Operationalisierung, nicht aus dem Dokument (dort steht nur
 * "deutlich"). Bewusst hoeher als die 3 % der Trendauswertung: dort mitteln
 * sich Wetter, Untergrund und Tagesform ueber viele Einheiten heraus, hier
 * traegt eine einzige Einheit die ganze Aussage.
 */
export const AUTONOM_ABWEICHUNG_PCT = 8;

/** Ab so vielen Einheiten in Folge darf die Formulierung bestimmter werden (12.2). */
export const AUTONOM_WIEDERHOLUNG = 3;

/**
 * Individueller EF-Schnitt als Vergleichsgrundlage.
 *
 * Nur lockere Einheiten, nur eine Basis (Watt und Tempo sind nicht
 * vergleichbar), mindestens fuenf davon — mit weniger ist der "Schnitt" eine
 * Meinung. Die zu bewertende Einheit gehoert NICHT hinein, sonst zieht sie
 * ihre eigene Vergleichsgrundlage mit.
 */
export function efBaseline(
  einheiten: { date: string; efficiencyFactor: number | null; efBasis: ExecutionKennzahlen["efBasis"]; lockereEinheit: boolean }[],
  ausser?: string,
): { wert: number; basis: "watt" | "tempo"; anzahl: number } | null {
  const brauchbar = einheiten.filter(
    (e) => e.date !== ausser && e.lockereEinheit && e.efficiencyFactor != null && e.efBasis != null,
  );
  if (brauchbar.length < 5) return null;
  const wattAnzahl = brauchbar.filter((e) => e.efBasis === "watt").length;
  const basis: "watt" | "tempo" = wattAnzahl >= brauchbar.length / 2 ? "watt" : "tempo";
  const reihe = brauchbar.filter((e) => e.efBasis === basis);
  if (reihe.length < 5) return null;
  const wert = reihe.reduce((s, e) => s + (e.efficiencyFactor as number), 0) / reihe.length;
  return wert > 0 ? { wert, basis, anzahl: reihe.length } : null;
}

export type AutonomBefund = {
  richtung: "puls-erhoeht" | "puls-unterdrueckt";
  abweichungPct: number;
  wiederholt: boolean;
  /** Fertiger Satz fuer den Post-Training-Bericht. */
  text: string;
};

/**
 * Der Abgleich selbst. Gibt nur dann etwas zurueck, wenn BEIDE Bedingungen
 * erfuellt sind — ein auffaelliger Morgen allein ist 5.2 und steht dort
 * schon, eine auffaellige Einheit allein ist 5.7.
 *
 * Die Sprachregel ist Teil der Regel, nicht Kosmetik: das Dokument verbietet
 * ausdruecklich "das ist kein Zufall" oder "Sparmodus" und verlangt "spricht
 * fuer". Deshalb steht der Satz hier fertig formuliert und wird nicht dem
 * Modell ueberlassen.
 */
export function autonomKonsistenz(p: {
  hrvUnterBaseline: boolean;
  rhrUeberBaseline: boolean;
  ef: number | null;
  efBasis: ExecutionKennzahlen["efBasis"];
  baseline: { wert: number; basis: "watt" | "tempo" } | null;
  /** Wie viele Einheiten in Folge dasselbe Bild zeigen, inkl. dieser. */
  wiederholungen?: number;
}): AutonomBefund | null {
  if (!p.hrvUnterBaseline || !p.rhrUeberBaseline) return null;
  if (p.ef == null || p.efBasis == null || !p.baseline) return null;
  // Watt-EF gegen Tempo-EF zu vergleichen waere eine Zahl ohne Bedeutung.
  if (p.efBasis !== p.baseline.basis || p.baseline.wert <= 0) return null;

  const abweichungPct = Math.round(((p.ef - p.baseline.wert) / p.baseline.wert) * 1000) / 10;
  if (Math.abs(abweichungPct) < AUTONOM_ABWEICHUNG_PCT) return null;

  const richtung = abweichungPct < 0 ? "puls-erhoeht" : "puls-unterdrueckt";
  const wiederholt = (p.wiederholungen ?? 1) >= AUTONOM_WIEDERHOLUNG;
  const was =
    richtung === "puls-erhoeht"
      ? "sein Puls lag bei gleichem Tempo hoeher als sonst"
      : "sein Puls lag bei gleichem Tempo tiefer als sonst";

  const text = wiederholt
    ? `Konvergentes Signal (5.7.2), jetzt zum ${p.wiederholungen}. Mal in Folge: HRV unter und Ruhepuls ueber seiner Baseline, und ${was} (${Math.abs(abweichungPct).toFixed(1)} % vom eigenen Schnitt). Das darfst du jetzt bestimmter ansprechen und eine ruhigere Woche vorschlagen — aber weiterhin als Beobachtung, nicht als Diagnose.`
    : `Konvergentes Signal (5.7.2): HRV unter und Ruhepuls ueber seiner Baseline heute Morgen, und ${was} (${Math.abs(abweichungPct).toFixed(1)} % vom eigenen Schnitt). Formuliere das VORSICHTIG — "das spricht fuer", nicht "das ist". Ein einzelner Tag ist kein Muster; sag ausdruecklich dazu, dass es keins sein muss.`;

  return { richtung, abweichungPct, wiederholt, text };
}

/** Was der Abgleich nach einer Einheit von ihr und den bisherigen braucht. */
type AutonomEinheit = {
  type: string;
  date: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  elevationGainM?: number | null;
  garminDetail?: GarminActivityDetail | null;
};

/**
 * R-40 / 5.7.2 nach einer Einheit: ihr EF (Tempo je Herzschlag) gegen den
 * eigenen Schnitt DERSELBEN Sportart. Der Aufrufer hat HRV und Ruhepuls schon
 * geprueft; hier geht es nur noch um die Einheit.
 *
 * R-80: Eine Einheit am Berg hat bei gleichem Puls ein tieferes Tempo, ohne
 * dass etwas mit dem Athleten ist. Sie wird deshalb gar nicht bewertet, und
 * die Vergleichsgrundlage besteht nur aus flachen Einheiten — sonst zoege ein
 * Trail-Wochenende den Schnitt nach unten und liesse den naechsten flachen
 * Lauf "unterdrueckt" aussehen.
 */
export function autonomBefundNachEinheit(p: {
  einheit: AutonomEinheit;
  /** Die bisherigen Einheiten, neueste zuerst (wie der Athleten-Zustand sie fuehrt). */
  bisher: readonly AutonomEinheit[];
  settings: PerformanceSettings | null;
}): AutonomBefund | null {
  const huegelig = (a: AutonomEinheit) =>
    zuHuegeligFuerTempo(a.elevationGainM ?? a.garminDetail?.hoehenmeter ?? null, a.distanceKm);
  if (huegelig(p.einheit)) return null;
  const efVon = (a: AutonomEinheit) =>
    berechneExecution(
      // Hier zaehlt nur die Effizienz, die Drift liest niemand: der Titel bleibt leer.
      { date: a.date, type: a.type, title: "", durationMin: a.durationMin, distanceKm: a.distanceKm, avgHr: a.avgHr, avgWatts: null, normalizedWatts: null, garminDetail: a.garminDetail ?? null },
      p.settings,
    );
  const heute = efVon(p.einheit);
  // Vergleichsgrundlage nur aus DERSELBEN Sportart — ein Lauf-EF gegen einen
  // Rad-EF waere eine Zahl ohne Bedeutung, unabhaengig von der Basis.
  const vergleich = p.bisher
    .filter((a) => a.type === p.einheit.type && a.date !== p.einheit.date && a.avgHr && a.durationMin > 20 && !huegelig(a))
    .slice(0, 20)
    .map((a) => {
      const e = efVon(a);
      return { date: a.date, efficiencyFactor: e.efficiencyFactor, efBasis: e.efBasis, lockereEinheit: true };
    });
  const basis = efBaseline(vergleich);
  return autonomKonsistenz({
    hrvUnterBaseline: true,
    rhrUeberBaseline: true,
    ef: heute.efficiencyFactor,
    efBasis: heute.efBasis,
    baseline: basis ? { wert: basis.wert, basis: basis.basis } : null,
  });
}

// ─────────────────────────────────────────────────────────────────────────
// Abschnitt 5.13 — Geraete-VO2max gegen den eigenen EF-Trend
// ─────────────────────────────────────────────────────────────────────────
//
// Die erste Haelfte des Abschnitts (VO2max GETRENNT pro Sportart statt als
// ein Gesamtwert) erfuellt die Anzeige bereits. Was fehlte, ist die zweite:
// laufen der geraeteseitige VO2max-Trend und der aus unseren eigenen Daten
// gerechnete EF-Trend fuer DIESELBE Sportart deutlich auseinander, ist das
// ein PRUEFHINWEIS — moeglicherweise ist ein Test faellig (3.2).
//
// Ausdruecklich KEINE Quellenwertung: das Dokument verbietet, eine der beiden
// Seiten automatisch als falsch zu verwerfen. Beide messen etwas anderes —
// Garmin schaetzt aus Puls und Tempo unter Standardbedingungen, unser EF
// mittelt ueber die tatsaechlich gelaufenen lockeren Einheiten.

/** Ab wieviel Prozent Aenderung der Geraete-VO2max als Trend gilt. */
export const VO2_TREND_PCT = 3;

/**
 * Der Trend der Geraete-VO2max — EINE Rechnung fuer den Pruefhinweis hier und fuer
 * den Masters-Block (R-83, Anzeichen fuer einen Entwicklungsblock, lib/masters.ts).
 *
 * `vo2Reihe` ist absteigend nach Datum erwartet (neueste zuerst), so wie die
 * Schnappschuesse aus der Datenbank kommen: die juengere Haelfte gegen die aeltere,
 * ab VO2_TREND_PCT Prozent ein Trend. Weniger als sechs Werte ergeben keinen —
 * Garmin schreibt den Wert nur wenige Male pro Woche fort.
 */
export function vo2Trend(vo2Reihe: readonly (number | null | undefined)[]): { richtung: "steigend" | "fallend" | "stabil"; pct: number } | null {
  const werte = vo2Reihe.filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (werte.length < 6) return null;
  const mitte = Math.floor(werte.length / 2);
  const m = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const jung = m(werte.slice(0, mitte));
  const alt = m(werte.slice(mitte));
  if (alt <= 0) return null;
  const pct = ((jung - alt) / alt) * 100;
  return { richtung: pct > VO2_TREND_PCT ? "steigend" : pct < -VO2_TREND_PCT ? "fallend" : "stabil", pct };
}

/**
 * Vergleicht die beiden Trends (Reihe wie bei vo2Trend: neueste zuerst).
 */
export function vo2VsEfDivergenz(
  vo2Reihe: (number | null | undefined)[],
  ef: ReturnType<typeof efTrend>,
  sportLabel = "",
): string | null {
  if (!ef || ef.richtung === "stabil") return null;
  const t = vo2Trend(vo2Reihe);
  if (!t) return null;
  const pct = t.pct;
  const vo2Richtung = t.richtung;
  if (vo2Richtung === "stabil" || vo2Richtung === ef.richtung) return null;

  return (
    `Pruefhinweis (5.13)${sportLabel ? ` fuer ${sportLabel}` : ""}: Garmins VO2max geht ${vo2Richtung === "steigend" ? "hoch" : "runter"} ` +
    `(${pct > 0 ? "+" : ""}${pct.toFixed(1)} %), die selbst gerechnete aerobe Oekonomie in die andere Richtung ` +
    `(${ef.aenderungPct > 0 ? "+" : ""}${ef.aenderungPct.toFixed(1)} %). Beide messen Unterschiedliches — keine der ` +
    `beiden Zahlen ist damit falsch. Ein Test waere der Weg, das aufzuloesen (3.2).`
  );
}
