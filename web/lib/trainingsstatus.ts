/**
 * Der Trainingsstatus aus UNSERER Trainingslast — fuer jeden Athleten, egal
 * welches Geraet.
 *
 * Garmin rechnet einen eigenen Status (produktiv, Formerhalt, Formverlust …)
 * aus VO2max-Trend und Last. Der steht nur Garmin-Athleten zur Verfuegung;
 * WHOOP, Oura, Polar, Suunto und Apple Health haben nichts Vergleichbares.
 * Die Zahlenreihe auf dem Dashboard soll aber bei jedem Geraet dieselbe
 * sein. Also kommt der Status aus der CTL/ATL/TSB-Serie, die fuer alle
 * gleich gerechnet wird (lib/trainingLoad.ts) — Garmins Urteil bleibt als
 * Zusatz in der Notiz, wo es eines gibt.
 *
 * Die Regeln stammen aus dem Referenzdokument, nicht aus Garmins Definition:
 *   - 5.1: TSB ist Monitoring, entscheidend ist der TREND ueber 3-5 Tage,
 *     nicht der Absolutwert. Ein steigendes TSB ist ein positives Signal.
 *   - 11.1: Anpassungen nehmen ab ca. 2 Wochen Pause messbar ab — deshalb
 *     ist 14 Tage das Fenster fuer "Fitness faellt", und 14 Tage ohne
 *     Einheit sind ein Formverlust, kein "Erhalt".
 *   - 7: im Taper ist TSB der primaere Steuerwert; die fallende CTL dort ist
 *     beabsichtigt und darf nicht als Formverlust gelesen werden.
 *   - 5.4: die Ueberlastungs-Pruefung (lib/overload.ts, 2-von-3-Regel)
 *     ueberstimmt alles — sie ist das Urteil, das dieses Projekt einmal
 *     uebersehen hat (Form -58, Longrun empfohlen).
 *
 * Reine Funktion, keine Persistenz: der Status wird zur Lesezeit aus der
 * Serie abgeleitet, wie der Soll-Ist-Abgleich — ein gespeicherter Wert waere
 * mit dem naechsten Sync veraltet.
 */

import { tageZwischen } from "./trainingsbogen";

export type StatusSchluessel = "aufbau" | "erhalt" | "erholung" | "formhoch" | "formverlust" | "ueberlastung";
export type StatusTon = "gut" | "warn" | "schlecht" | "neutral";

export type Trainingsstatus =
  | { key: StatusSchluessel; text: string; ton: StatusTon; kurz: string }
  | { key: "zu-wenig-daten"; grund: string };

/** Dieselben Woerter wie Garmins App, damit ein Athlet, der beide sieht, nicht zwei Vokabulare lernt. */
export const STATUS_WORT: Record<StatusSchluessel, { text: string; ton: StatusTon }> = {
  aufbau: { text: "Aufbau", ton: "gut" },
  erhalt: { text: "Formerhalt", ton: "neutral" },
  erholung: { text: "Erholung", ton: "neutral" },
  formhoch: { text: "Formhoch", ton: "gut" },
  formverlust: { text: "Formverlust", ton: "schlecht" },
  ueberlastung: { text: "Überlastung", ton: "schlecht" },
};

/** Fenster fuer den Fitness-Trend (11.1: ab ~2 Wochen messbar). */
export const TREND_TAGE = 14;
/** TSB-Richtung ueber die letzten Tage (5.1: "Delta der letzten 3-5 Tage"). */
export const TSB_TREND_TAGE = 5;
/** Ab so viel CTL-Zuwachs in TREND_TAGE gilt es als Aufbau (~+1.5 %/Woche, deutlich unter der +10 %-Grenze aus 3). */
export const AUFBAU_PCT = 3;
/** Bis so viel Rueckgang gilt die Fitness als gehalten; darunter beginnt Erholung. */
export const FLACH_PCT = -3;
/** Ab so viel Rueckgang in TREND_TAGE ist es ein Formverlust, kein Ausruhen mehr. */
export const VERLUST_PCT = -8;
/** So viele Tage ohne Einheit sind ein Formverlust, egal was die Serie sagt (11.1). */
export const PAUSE_TAGE = 14;

export type StatusPunkt = { date: string; ctl: number; tsb: number };

export function bestimmeTrainingsstatus(p: {
  /** Chronologisch, letzter Eintrag = heute. Aus computeLoadSeries (lib/trainingLoad.ts). */
  serie: StatusPunkt[];
  heute: string;
  ersteAktivitaet: string | null;
  letzteAktivitaet: string | null;
  /** Urteil aus lib/overload.ts. */
  ueberlastung: "ok" | "beobachten" | "reduzieren";
  /** Warum gekuerzt wird, mit der Zahl (OverloadVerdict.grund). */
  grund?: string | null;
  /** Taper fuer ein A/B-Rennen aktiv (raceStatus, Phase != "keiner"). */
  taper: boolean;
}): Trainingsstatus {
  const { serie, heute } = p;
  const heutePunkt = serie.length ? serie[serie.length - 1] : null;

  // Noch keine Grundlage: unter zwei Wochen Historie ist die CTL noch im
  // Anlauf, jeder Trend waere ein Artefakt des Starts.
  if (!p.ersteAktivitaet || !heutePunkt || tageZwischen(p.ersteAktivitaet, heute) < TREND_TAGE || serie.length < TREND_TAGE + 1) {
    return { key: "zu-wenig-daten", grund: "Erst nach zwei Wochen Training" };
  }

  // Pause: 14 Tage ohne Einheit (11.1) — die Serie faellt dann ohnehin, aber
  // der Grund gehoert benannt, nicht als Prozentzahl versteckt.
  if (p.letzteAktivitaet) {
    const pause = tageZwischen(p.letzteAktivitaet, heute);
    if (pause >= PAUSE_TAGE) return status("formverlust", `keine Einheit seit ${pause} Tagen`);
  }

  // Die Ueberlastungs-Pruefung ueberstimmt jeden Trend (5.4).
  if (p.ueberlastung === "reduzieren") return status("ueberlastung", p.grund?.replace(/\.$/, "") ?? "laut Überlastungs-Prüfung");

  const tsbHeute = heutePunkt.tsb;
  const tsbDelta = tsbHeute - punktVor(serie, TSB_TREND_TAGE).tsb;

  // Taper: fallende CTL ist beabsichtigt (7), TSB ist hier der Steuerwert.
  if (p.taper) {
    return tsbHeute > 0
      ? status("formhoch", `Taper, Form ${vorzeichen(tsbHeute)}`)
      : status("erholung", "Taper, Ermüdung baut ab");
  }

  const vor = punktVor(serie, TREND_TAGE).ctl;
  const delta = vor > 0 ? ((heutePunkt.ctl - vor) / vor) * 100 : heutePunkt.ctl > 0 ? 100 : 0;
  const deltaText = `Fitness ${vorzeichen(Math.round(delta))} % in 2 Wochen`;

  if (delta <= VERLUST_PCT) return status("formverlust", deltaText);
  if (delta < FLACH_PCT) {
    // Leichter Rueckgang: Erholung, wenn die Ermuedung dabei abgebaut wird
    // (TSB steigt, 5.1) — sonst ist es der Beginn eines Verlusts.
    return tsbDelta > 0 ? status("erholung", `${deltaText}, Ermüdung baut ab`) : status("formverlust", deltaText);
  }
  if (delta >= AUFBAU_PCT) return status("aufbau", deltaText);
  return status("erhalt", "Fitness stabil über 2 Wochen");
}

function status(key: StatusSchluessel, kurz: string): Trainingsstatus {
  return { key, ...STATUS_WORT[key], kurz };
}

function punktVor(serie: StatusPunkt[], tage: number): StatusPunkt {
  return serie[Math.max(0, serie.length - 1 - tage)];
}

function vorzeichen(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : String(r);
}
