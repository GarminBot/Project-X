// R-55 / R-56 / R-57 — Abschnitte 16.4.6 und 16.4.8:
// Griffkraft, Runden-Kennzahlen und die Muster-Interpretation.
//
// WARUM DIESE DREI ZUSAMMEN
// Die Muster-Tabelle aus 16.4.8 liest Lap Decay, Grip Decay und den
// HF-Verlauf GEMEINSAM — ein Muster entsteht erst aus der Kombination. Sie
// getrennt zu rechnen hiesse, die Zusammenfuehrung einem Aufrufer zu
// ueberlassen, und damit gaebe es sie irgendwann zweimal.
//
// IMPORTFREI ausser dem Rundentyp: kein I/O, keine Datenbank, damit die
// Rechnung ohne Umgebung pruefbar ist.

import type { GarminRunde, MxMessung } from "@/db/schema";

export type { MxMessung };

// ── 16.4.6: Griffkraft ────────────────────────────────────────────────────

export type GripAuswertung = {
  /** Kraftverlust in Prozent, je Seite. Positiv = Verlust. */
  decayLinks: number | null;
  decayRechts: number | null;
  /** Erholung nach 10 Minuten, in Prozent des Ausgangswerts. */
  recoveryLinks: number | null;
  recoveryRechts: number | null;
  /** Fertiger Satz fuer den Kontext. */
  text: string;
};

/** Plausible Griffkraft in kg — ein Hand-Dynamometer misst in dieser Spanne. */
export const GRIP_MIN_KG = 5;
export const GRIP_MAX_KG = 120;

function zahl(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= GRIP_MIN_KG && v <= GRIP_MAX_KG ? v : null;
}

/**
 * Grip Decay und Recovery je Seite.
 *
 * BEWUSST OHNE SCHWELLE. Das Dokument ist hier ausdruecklich: keine
 * universelle Schwelle, denn "minus 15 Prozent = schlecht" ist nicht
 * abgesichert — die Engine lernt die INDIVIDUELLE Normalreaktion des Fahrers
 * bei vergleichbaren Motos und flaggt Abweichungen davon. Die Zahl wird also
 * berechnet und berichtet; ob sie auffaellig ist, entscheidet der Vergleich
 * mit seinen eigenen frueheren Motos, nicht ein Grenzwert.
 *
 * Rechts und links getrennt, weil 16.4.6 das so verlangt — eine einseitige
 * Auffaelligkeit ist ein anderer Befund als eine beidseitige.
 */
export function werteGripAus(m: MxMessung | null | undefined): GripAuswertung | null {
  if (!m) return null;

  const seite = (pre?: number, post?: number, plus10?: number) => {
    const a = zahl(pre);
    const b = zahl(post);
    const c = zahl(plus10);
    return {
      decay: a != null && b != null ? Math.round(((a - b) / a) * 1000) / 10 : null,
      recovery: a != null && c != null ? Math.round((c / a) * 1000) / 10 : null,
    };
  };

  const l = seite(m.gripLinksPre, m.gripLinksPost, m.gripLinksPlus10);
  const r = seite(m.gripRechtsPre, m.gripRechtsPost, m.gripRechtsPlus10);
  if (l.decay == null && r.decay == null && l.recovery == null && r.recovery == null) return null;

  const teile: string[] = [];
  if (l.decay != null || r.decay != null) {
    const s = [
      l.decay != null ? `links ${l.decay} %` : null,
      r.decay != null ? `rechts ${r.decay} %` : null,
    ].filter(Boolean);
    teile.push(`Griffkraftverlust ${s.join(", ")}`);
  }
  if (l.recovery != null || r.recovery != null) {
    const s = [
      l.recovery != null ? `links ${l.recovery} %` : null,
      r.recovery != null ? `rechts ${r.recovery} %` : null,
    ].filter(Boolean);
    teile.push(`nach 10 Min wieder ${s.join(", ")} der Ausgangskraft`);
  }
  if (typeof m.armPumpRpe === "number") teile.push(`Arm-Pump-RPE ${m.armPumpRpe}/10`);

  return {
    decayLinks: l.decay,
    decayRechts: r.decay,
    recoveryLinks: l.recovery,
    recoveryRechts: r.recovery,
    text: teile.join(", "),
  };
}

// ── 16.4.8: Runden-Kennzahlen ─────────────────────────────────────────────

export type RundenKennzahlen = {
  anzahl: number;
  /** Schnellste Runde in Sekunden. */
  bestS: number;
  mittelS: number;
  medianS: number;
  /** Variationskoeffizient in Prozent — die Streuung. */
  cvPct: number;
  /**
   * Lap Decay in Prozent: (Schnitt der letzten fuenf minus Schnitt der ersten
   * fuenf) geteilt durch den Schnitt der ersten fuenf, mal hundert. Positiv =
   * die Runden wurden langsamer. Das MX-Pendant zum Decoupling (R-19).
   */
  lapDecayPct: number | null;
  /** Wie viele Runden als Ausreisser markiert wurden (Sturz, Verkehr). */
  markiert: number;
  text: string;
};

/** Fuer Lap Decay nach 16.4.8: der Schnitt der ersten bzw. letzten fuenf. */
export const DECAY_FENSTER = 5;

/**
 * Ab welchem Vielfachen des Medians gilt eine Runde als Ausreisser?
 *
 * SETZUNG, keine Zahl aus dem Dokument — es verlangt nur, dass Sturz-,
 * Verkehrs- und Streckenveraenderungs-Runden "MARKIERT, nicht stillschweigend
 * geloescht" werden, und nennt keine Erkennung. 1.5 ist bewusst grosszuegig:
 * eine um die Haelfte langsamere Runde ist kein Ermuedungseffekt mehr,
 * sondern ein Ereignis. Wer enger schneidet, verliert echte Ermuedung.
 */
export const AUSREISSER_FAKTOR = 1.5;

function median(werte: number[]): number {
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

/**
 * Kennzahlen einer Moto oder eines Drills.
 *
 * Erwartet die Runden in FAHRREIHENFOLGE. Ausreisser werden fuer die
 * Streuung und den Decay ausgeklammert, aber gezaehlt und im Text genannt —
 * "markiert, nicht geloescht" heisst genau das: sie verschwinden nicht,
 * aber sie verfaelschen auch nicht den Trend.
 */
export function rundenKennzahlen(runden: GarminRunde[] | null | undefined): RundenKennzahlen | null {
  const zeiten = (runden ?? [])
    .map((r) => r.sekunden)
    .filter((s): s is number => typeof s === "number" && Number.isFinite(s) && s > 0);
  if (zeiten.length < 3) return null;

  const med = median(zeiten);
  const grenze = med * AUSREISSER_FAKTOR;
  const sauber = zeiten.filter((s) => s <= grenze);
  const markiert = zeiten.length - sauber.length;
  if (sauber.length < 3) return null;

  const mittel = sauber.reduce((a, b) => a + b, 0) / sauber.length;
  const varianz = sauber.reduce((a, b) => a + (b - mittel) ** 2, 0) / sauber.length;
  const cv = mittel > 0 ? (Math.sqrt(varianz) / mittel) * 100 : 0;

  // Lap Decay braucht genug Runden fuer zwei getrennte Fenster.
  let decay: number | null = null;
  if (sauber.length >= DECAY_FENSTER * 2) {
    const ersteN = sauber.slice(0, DECAY_FENSTER);
    const letzteN = sauber.slice(-DECAY_FENSTER);
    const a = ersteN.reduce((x, y) => x + y, 0) / DECAY_FENSTER;
    const b = letzteN.reduce((x, y) => x + y, 0) / DECAY_FENSTER;
    if (a > 0) decay = Math.round(((b - a) / a) * 1000) / 10;
  }

  const mmss = (s: number) => {
    const m = Math.floor(s / 60);
    const rest = Math.round(s - m * 60);
    return `${m}:${String(rest).padStart(2, "0")}`;
  };

  const teile = [
    `${sauber.length} Runden`,
    `beste ${mmss(Math.min(...sauber))}`,
    `Schnitt ${mmss(mittel)}`,
    `Streuung ${Math.round(cv * 10) / 10} %`,
  ];
  if (decay != null) teile.push(`Lap Decay ${decay > 0 ? "+" : ""}${decay} %`);
  if (markiert > 0) {
    teile.push(
      `${markiert} Runde${markiert > 1 ? "n" : ""} als Ausreisser markiert (Sturz/Verkehr?), nicht mitgerechnet`,
    );
  }

  return {
    anzahl: sauber.length,
    bestS: Math.min(...sauber),
    mittelS: Math.round(mittel * 10) / 10,
    medianS: med,
    cvPct: Math.round(cv * 10) / 10,
    lapDecayPct: decay,
    markiert,
    text: teile.join(", "),
  };
}

/**
 * Puls-Verlauf ueber die Runden: steigt er, oder bleibt er stabil?
 *
 * Braucht 16.4.8 fuer die Unterscheidung der Muster A und B. Dieselbe
 * Fenstertechnik wie beim Lap Decay, damit beide dasselbe vergleichen.
 */
export function pulsDrift(runden: GarminRunde[] | null | undefined): number | null {
  const werte = (runden ?? [])
    .map((r) => r.puls)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0);
  if (werte.length < DECAY_FENSTER * 2) return null;
  const a = werte.slice(0, DECAY_FENSTER).reduce((x, y) => x + y, 0) / DECAY_FENSTER;
  const b = werte.slice(-DECAY_FENSTER).reduce((x, y) => x + y, 0) / DECAY_FENSTER;
  return Math.round((b - a) * 10) / 10;
}

// ── 16.4.8: Muster-Interpretation ─────────────────────────────────────────

export type MxMuster = "lokal" | "kardiovaskulaer" | "race-gap" | null;

/**
 * Schwellen der Muster-Tabelle.
 *
 * SETZUNGEN. Das Dokument beschreibt die Muster qualitativ ("Lap Decay hoch
 * + Grip Decay hoch + HF relativ stabil") und nennt ausdruecklich keine
 * Zahlen — es verlangt sogar, die individuelle Normalreaktion zu lernen
 * statt Gruppengrenzwerte anzulegen. Diese Werte sind deshalb der Einstieg,
 * nicht die Wahrheit; sie stehen hier als benannte Konstanten, damit sie
 * sichtbar sind und mit echten Daten nachgezogen werden koennen.
 */
export const LAP_DECAY_HOCH_PCT = 5;
export const GRIP_DECAY_HOCH_PCT = 15;
export const HF_DRIFT_DEUTLICH_BPM = 8;

export type MusterEingabe = {
  lapDecayPct: number | null;
  gripDecayPct: number | null;
  pulsDriftBpm: number | null;
};

export type MusterBefund = { muster: MxMuster; text: string };

/**
 * Welches Muster zeigt diese Einheit?
 *
 * DIE SPRACHE IST TEIL DER REGEL. R-57 verlangt, dass jede Aussage als
 * HYPOTHESE formuliert wird: nie Kausalitaet aus Korrelation, nie ein
 * Overtraining-Urteil aus einem Einzelwert, nie eine Diagnose aus
 * Readiness-Daten. Die Texte hier sind deshalb woertlich die "zulaessigen
 * Aussagen" aus der Tabelle in 16.4.8 — sie sagen, WAS auffaellt, und
 * benennen die Ursache ausdruecklich als offen.
 */
export function erkenneMuster(e: MusterEingabe): MusterBefund {
  const lapHoch = e.lapDecayPct != null && e.lapDecayPct >= LAP_DECAY_HOCH_PCT;
  if (!lapHoch) return { muster: null, text: "" };

  const gripHoch = e.gripDecayPct != null && e.gripDecayPct >= GRIP_DECAY_HOCH_PCT;
  const hfSteigt = e.pulsDriftBpm != null && e.pulsDriftBpm >= HF_DRIFT_DEUTLICH_BPM;

  if (gripHoch && !hfSteigt) {
    return {
      muster: "lokal",
      text:
        "Muster A: der Rundenabfall faellt mit hohem Griffkraftverlust zusammen, waehrend der Puls " +
        "relativ stabil bleibt. Lokale/technische Ermuedung ist als BEGLEITMUSTER auffaellig — die " +
        "Ursache ist damit nicht bewiesen. Naechster Fokus waere MX10 plus lokale Haltearbeit (Arm-Pump-Protokoll im Kraft-Slot, R-82).",
    };
  }
  if (hfSteigt && !gripHoch) {
    return {
      muster: "kardiovaskulaer",
      text:
        "Muster B: der Rundenabfall tritt PARALLEL zu steigender kardiovaskulaerer Belastung auf, " +
        "die Griffkraft ist wenig veraendert. Das ist eine Beobachtung, keine Ursache. Fokus waere " +
        "die aerobe Grundlage auf dem Rad (16.4).",
    };
  }
  return {
    muster: null,
    text:
      "Der Rundenabfall ist auffaellig, das Begleitmuster aber nicht eindeutig (Griffkraft und " +
      "Pulsverlauf zeigen in keine klare Richtung). Nicht auf eine Ursache festlegen.",
  };
}

/**
 * Muster C — Training gegen Rennen.
 *
 * Steht getrennt, weil es zwei EINHEITEN vergleicht, nicht Werte innerhalb
 * einer. Und weil die Grenze klar ist: keine psychologische Diagnose aus
 * diesen Daten.
 */
export function erkenneRaceGap(p: {
  raceBestS: number | null;
  trainingBestS: number | null;
  raceMentalRpe?: number | null;
  trainingMentalRpe?: number | null;
}): MusterBefund {
  if (p.raceBestS == null || p.trainingBestS == null || p.trainingBestS <= 0) {
    return { muster: null, text: "" };
  }
  const gapPct = Math.round(((p.raceBestS - p.trainingBestS) / p.trainingBestS) * 1000) / 10;
  if (gapPct < LAP_DECAY_HOCH_PCT) return { muster: null, text: "" };

  const mental =
    p.raceMentalRpe != null && p.trainingMentalRpe != null && p.raceMentalRpe > p.trainingMentalRpe
      ? ` Die mentale Belastung lag im Rennen hoeher (${p.raceMentalRpe} gegen ${p.trainingMentalRpe}).`
      : "";

  return {
    muster: "race-gap",
    text:
      `Muster C: die Rennpace liegt ${gapPct} % unter der Trainingspace.${mental} ` +
      "Das ist ein Training-vs-Race-Muster — die Ursache gehoert separat untersucht, nicht aus " +
      "diesen Daten abgeleitet. Fokus waeren MX08 und MX07.",
  };
}

/**
 * Die Leitplanken aus 16.4.8, woertlich fuer den Prompt.
 *
 * Eigene Konstante aus demselben Grund wie MX_SICHERHEIT: eine Regel, die
 * nur als Nebensatz mitlaeuft, faellt beim naechsten Kuerzen weg.
 */
export const MX_GUARDRAILS =
  "ZU MX-MUSTERN (R-57): immer als Hypothese formulieren. Nie Kausalitaet aus Korrelation " +
  "(ein gesunkener Griffwert beweist keine schlechte Kurventechnik), nie ein Overtraining-Urteil " +
  "aus einem Einzelwert, nie eine Verletzungs- oder Krankheitsdiagnose aus Readiness-Daten. " +
  "Seine eigenen frueheren Werte schlagen jeden Gruppengrenzwert.";
