// Abschnitt 16 des Referenzdokuments: "Engine-Korrekturen".
//
// Das Dokument benennt hier ausdrücklich drei Fehler unserer Engine und
// nennt für alle drei dieselbe Denkrichtung: **differenzieren statt pauschal
// gaten**. Diese Datei ist die Umsetzung — reine Funktionen, ohne Datenbank
// und ohne Modell, damit sie einzeln prüfbar sind.
//
// 16.1  Gate-Stärke richtet sich nach dem SESSION-TYP, nicht nach einem
//       globalen TSB-Schwellenwert. Wörtlich: "Z1/Z2-Einheiten dürfen nur
//       durch die in Abschnitt 11 (Return-to-Training) und Abschnitt 12
//       (NFOR-Eskalation) definierten Trigger reduziert werden – niemals
//       durch TSB allein und niemals durch ein einzelnes HRV-Tief."
//
//       Warum das ein echter Fehler war und kein Randfall: Ein negatives TSB
//       ist im Aufbau der ERWARTETE Zustand — CTL steigt nur, wenn ATL
//       zeitweise darüberliegt. Eine Engine, die bei negativem TSB kürzt,
//       sabotiert genau die Anpassung, die sie erzeugen soll. In den echten
//       Daten dieses Projekts lag TSB am 25./26.07. bei -59 und -60; die
//       damalige Regel hätte dort auch jeden lockeren Longrun gestrichen.
//
// 16.2  Trainability statt TSB-Automatismus: die Gewichtung der Signale ist
//       PHASENABHÄNGIG. Im Aufbau trägt TSB ~10 %, im Taper ~60-70 %.
//
// 16.3  Stress ist ein GRADUIERTER Modifikator mit einer Matrix nach
//       Session-Typ — kein binärer Schalter. Ausdrücklich asymmetrisch:
//       lockere Bewegung senkt Stress eher, als dass sie ihn erhöht.
//
// 5.1   TSB-TREND statt Absolutwert: "TSB von -14 auf -8 ist eine Erholung in
//       Gang". Steigendes TSB rechtfertigt für sich allein KEINE zusätzliche
//       Reduktion, unabhängig vom Absolutwert.

import { mxDowngradeText } from "./mx";

/**
 * Intensitätsklasse einer geplanten Einheit.
 *
 * Ohne diese Information MUSS jede Gate-Entscheidung pauschal ausfallen —
 * genau der Fehler aus 16.1. Sie kommt bei neuen Plänen vom Coach selbst
 * (phasePlan.ts) und wird für Altbestand aus dem Text abgeleitet.
 */
export type SessionTyp = "z1z2" | "schwelle" | "hit" | "kraft" | "wettkampf" | "ruhe" | "fix";

export const SESSION_TYPEN: SessionTyp[] = ["z1z2", "schwelle", "hit", "kraft", "wettkampf", "ruhe", "fix"];

export function istSessionTyp(v: unknown): v is SessionTyp {
  return typeof v === "string" && (SESSION_TYPEN as string[]).includes(v);
}

/**
 * Session-Typ aus Titel und Beschreibung ableiten — nur als Rückfall.
 *
 * Für Altbestand und für Einheiten, die über das Chat-Werkzeug ohne
 * ausdrücklichen Typ gesetzt wurden. Die Reihenfolge ist Absicht: die
 * spezifischsten Begriffe zuerst, und "z1z2" als Standard, weil eine
 * unbekannte Ausdauereinheit im Zweifel die lockere ist — ein zu
 * vorsichtiges Gate schadet weniger als ein zu scharfes (16.1).
 */
export function sessionTypAusText(titel: string, detail?: string | null): SessionTyp {
  const t = `${titel} ${detail ?? ""}`.toLowerCase();
  // RUHE sagt der TITEL (oder ein ausdrueckliches "Ruhetag" im Text). Bis zum 10.11.2026 stand
  // hier die ganze Zeichenkette: "90 s Pause" oder "Rest" im detail einer Krafteinheit machte
  // sie zur Ruhezeile, die aus Wochenumfang, Dichte und Paarpruefung fiel (Audit, K-7).
  if (/\bruhetag\b|\bruhe\b|\bpause\b|\brest\b/.test(titel.toLowerCase()) || /\bruhetag\b/.test(t)) return "ruhe";
  if (/\(fix\)|vereinstraining|mannschaftstraining|verein\b|match\b|spiel\b/.test(t)) return "fix";
  if (/wettkampf|rennen|race\b|wettkampftag/.test(t)) return "wettkampf";
  if (/kraft|athletik|gym\b|strength|maximalkraft/.test(t)) return "kraft";
  if (/intervall|vo2|hit\b|bergwiederholung|sprint|anaerob|tabata/.test(t)) return "hit";
  if (/schwelle|threshold|tempo\b|fahrtspiel|ftp-test|lactate/.test(t)) return "schwelle";
  return "z1z2";
}

/**
 * Richtung des TSB über die letzten Tage (5.1).
 *
 * `tsbSeries` ist chronologisch mit dem NEUESTEN Wert an Position 0 — so
 * liefert es lib/trainingLoad.ts computeLoadSeries an alle Aufrufer.
 */
export type TsbTrend = {
  /** Aktueller Wert, oder null wenn keine Daten. */
  aktuell: number | null;
  /** Veränderung über das Fenster: positiv = Form steigt = Erholung läuft. */
  delta: number | null;
  richtung: "steigend" | "fallend" | "stabil" | "unbekannt";
  /** Text für den Coach-Kontext, leer wenn keine Daten. */
  text: string;
};

/** Das Dokument nennt "TSB-Delta der letzten 3–5 Tage". Wir nehmen 4. */
export const TSB_TREND_TAGE = 4;
/** Kleiner als das ist Rauschen, keine Richtung. */
const TSB_STABIL_SCHWELLE = 2;

export function tsbTrend(tsbSeries: number[], fenster = TSB_TREND_TAGE): TsbTrend {
  if (!tsbSeries.length) return { aktuell: null, delta: null, richtung: "unbekannt", text: "" };
  const aktuell = tsbSeries[0];
  const frueher = tsbSeries[Math.min(fenster, tsbSeries.length - 1)];
  if (tsbSeries.length < 2) {
    return { aktuell, delta: null, richtung: "unbekannt", text: `Form ${aktuell.toFixed(0)}` };
  }
  const delta = aktuell - frueher;
  const richtung: TsbTrend["richtung"] =
    delta > TSB_STABIL_SCHWELLE ? "steigend" : delta < -TSB_STABIL_SCHWELLE ? "fallend" : "stabil";
  // Die RICHTUNG gehoert in den Text, nicht nur die Zahl — das ist der
  // eigentliche Punkt von 5.1. "-14 auf -8" liest sich anders als "-8".
  const wort =
    richtung === "steigend"
      ? "steigend (Erholung laeuft)"
      : richtung === "fallend"
        ? "fallend (Ermuedung nimmt zu)"
        : "stabil";
  return {
    aktuell,
    delta,
    richtung,
    text: `Form ${aktuell.toFixed(0)}, ${wort} (${delta > 0 ? "+" : ""}${delta.toFixed(0)} in ${fenster} Tagen)`,
  };
}

// ── 16.2 Trainability-Index ────────────────────────────────────────────────

/**
 * Makrozyklus-Phase, soweit sie für die Gewichtung zählt.
 *
 * Das Dokument unterscheidet in 16.2 nur zwei Modi: Aufbau und Taper. Alles,
 * was kein Taper ist, wird wie Aufbau gewichtet.
 */
export type Zyklusphase = "aufbau" | "taper";

/**
 * Gewichte laut 16.2. Bewusst als Konstanten und nicht inline: das Dokument
 * nennt sie als Richtwerte ("~10%", "~60-70%"), sie gehören also an eine
 * Stelle, an der man sie ohne Suchen wiederfindet.
 */
export const TRAINABILITY_GEWICHTE: Record<Zyklusphase, { tsb: number; erholung: number }> = {
  // Aufbau: TSB nur Trendbeobachtung, die Erholungssignale sind die
  // eigentlichen Fruehwarnzeichen.
  aufbau: { tsb: 0.1, erholung: 0.9 },
  // Taper: TSB ist das Ziel selbst, die Erholungssignale sind nur noch
  // Sicherheitsnetz gegen Uebertaper/Krankheit.
  taper: { tsb: 0.65, erholung: 0.35 },
};

export type TrainabilityEingabe = {
  phase: Zyklusphase;
  /** TSB-Trend aus tsbTrend(). */
  trend: TsbTrend;
  /** 0-100, aus den Erholungssignalen (HRV/RHR/Schlaf/Stress). null = keine Daten. */
  erholungScore: number | null;
};

export type Trainability = {
  /** 0-100. Höher = belastbarer. null, wenn gar nichts vorliegt. */
  score: number | null;
  phase: Zyklusphase;
  /** Was den Wert getragen hat — für /admin und den Kontext. */
  begruendung: string;
};

/**
 * TSB in eine 0-100-Skala übersetzen.
 *
 * Im AUFBAU ist die Skala bewusst flach und um 0 herum wohlwollend: ein TSB
 * von -15 ist dort ein normaler Aufbauzustand und darf den Wert nicht nach
 * unten reissen (16.1/16.2). Im TAPER ist der Zielkorridor 0 bis +15 (16.1,
 * Zeile "Taper"), dort wird also genau dieser Bereich mit 100 bewertet und
 * alles darunter zunehmend abgewertet.
 */
function tsbAlsScore(tsb: number, phase: Zyklusphase): number {
  if (phase === "taper") {
    if (tsb >= 0 && tsb <= 15) return 100;
    if (tsb > 15) return Math.max(60, 100 - (tsb - 15) * 2); // Uebertaper
    return Math.max(0, 100 + tsb * 3); // -10 -> 70, -30 -> 10
  }
  // Aufbau: erst deutlich unter -25 wird es ueberhaupt relevant.
  if (tsb >= -10) return 100;
  return Math.max(30, 100 + (tsb + 10) * 1.5); // -30 -> 70, -50 -> 40
}

export function computeTrainability(e: TrainabilityEingabe): Trainability {
  const g = TRAINABILITY_GEWICHTE[e.phase];
  const teile: { gewicht: number; wert: number; name: string }[] = [];
  if (e.trend.aktuell != null) {
    teile.push({ gewicht: g.tsb, wert: tsbAlsScore(e.trend.aktuell, e.phase), name: "Form" });
  }
  if (e.erholungScore != null) {
    teile.push({ gewicht: g.erholung, wert: e.erholungScore, name: "Erholung" });
  }
  if (teile.length === 0) return { score: null, phase: e.phase, begruendung: "keine Daten" };

  // Auf das tatsaechlich Vorhandene normieren — sonst zoege ein fehlendes
  // Signal den Wert nach unten, statt einfach nicht mitzuzaehlen.
  const summe = teile.reduce((s, t) => s + t.gewicht, 0);
  let score = teile.reduce((s, t) => s + t.gewicht * t.wert, 0) / summe;

  // 5.1: steigendes TSB rechtfertigt fuer sich allein KEINE zusaetzliche
  // Reduktion. Ein Trend nach oben hebt den Wert deshalb leicht an, statt
  // dass ein noch negativer Absolutwert ihn weiter drueckt.
  if (e.trend.richtung === "steigend") score = Math.min(100, score + 5);

  const anteil = (t: { gewicht: number; name: string }) => `${t.name} ${Math.round((t.gewicht / summe) * 100)}%`;
  return {
    score: Math.round(score),
    phase: e.phase,
    begruendung: `${e.phase === "taper" ? "Taper" : "Aufbau"}: ${teile.map(anteil).join(", ")}`,
  };
}

// ── 16.1 Gating-Matrix + 16.3 Stress-Matrix ────────────────────────────────

/** Wie stark eine Einheit heute angefasst werden darf. */
/**
 * Die Regel-ID aus dem Register (Abschnitt 0 des Referenzdokuments).
 *
 * Warum die mitgeführt wird: das Dokument ist seit v3 um nachvollziehbare IDs
 * herum gebaut, und der Architektur-Grundsatz sagt ausdrücklich, dass Abschnitt
 * 0.2 dem Coach als REASONING-GRUNDLAGE dient, nicht als starre if/else-Kette.
 * Damit er abwägen kann, muss er sehen, WELCHE Regel gegriffen hat — ein blosses
 * "eine Stufe runter" ohne Herkunft ist für ihn nicht überprüfbar und für uns
 * nicht auditierbar.
 */
export type RegelId = "R-11" | "R-12" | "R-13" | "R-14" | "R-15" | "R-16" | "R-07" | "R-68";

export type GateWirkung =
  | { art: "unveraendert" }
  | { art: "volumen"; prozent: number; grund: string; regel: RegelId }
  | { art: "eine-stufe-runter"; grund: string; regel: RegelId }
  | { art: "zwei-stufen-runter"; grund: string; regel: RegelId }
  | { art: "ruhetag-anbieten"; grund: string; regel: RegelId }
  /**
   * R-68 / 8.7: bei muskuloskelettalem Injury-Flag wird der Kraft-Slot NICHT
   * gestrichen, sondern sein Praeventionsanteil erhoeht — "Kraft ist in
   * dieser Situation Teil der Loesung, nicht der Last". Eigene Art statt
   * "unveraendert", weil der Coach das dem Athleten SAGEN soll.
   */
  | { art: "praevention-erhoehen"; grund: string; regel: "R-68" };

export type GateEingabe = {
  typ: SessionTyp;
  /** Subjektiver Stress 1-10 (5.2), null wenn nicht erfasst. */
  stress: number | null;
  /**
   * Nur die Trigger, die laut 16.1 Z1/Z2 ueberhaupt anfassen duerfen:
   * Krankheit/Verletzung (Abschnitt 11) oder NFOR-Eskalation (Abschnitt 12).
   */
  returnToTraining: boolean;
  nfor: boolean;
  /** Signalkombination aus 5.2 (HRV UND Ruhepuls auffaellig). */
  erholungssignale: boolean;
  /**
   * R-14: HRV allein, mehr als 1,5 SD unter Baseline, ZWEI Tage in Folge.
   *
   * Bewusst getrennt von `erholungssignale` (das verlangt HRV UND Ruhepuls):
   * R-14 ist im Register ein EIGENSTÄNDIGER Trigger, der für sich allein
   * ausreicht, um eine HIT-Einheit zu ersetzen. Ohne dieses Feld war die
   * Regel nicht umsetzbar — HRV konnte zwei Tage im Keller liegen, und
   * solange der Ruhepuls unauffällig blieb, blieb die harte Einheit stehen.
   */
  hrvZweiTageTief: boolean;
  /**
   * Krankheitszeichen aus Apples Symptom-Protokoll und der Koerpertemperatur
   * (lib/krankheit.ts), 11.2: "unterhalb" des Halses heisst Trainingsstopp,
   * "oberhalb" heisst leicht, ohne Intensitaet. Optional, Vorgabe "keine" —
   * ein Aufrufer ohne Symptomdaten verhaelt sich wie bisher.
   */
  krankheit?: "keine" | "oberhalb" | "unterhalb" | "wiedereinstieg";
  /**
   * R-68: Injury-Risk-Flag (5.4) aktiv UND das Muster ist muskuloskelettal
   * (15.4: der muskuloskelettal gewichtete Volumensprung ist eines der
   * Kriterien). Optional, Vorgabe false — ein Aufrufer ohne den Wert
   * verhaelt sich wie bisher.
   */
  mskFlag?: boolean;
  trend: TsbTrend;
  phase: Zyklusphase;
};

/**
 * Stress-Matrix aus 16.3. Bewusst als Datenstruktur und nicht als
 * if-Kaskade — so ist sie gegen die Tabelle im Dokument prüfbar.
 *
 * Die Asymmetrie ist ausdrücklich gewollt: Z1/Z2 wird auch bei hohem Stress
 * nicht gekürzt ("leichte aerobe Bewegung senkt Stress oft sogar"), erst bei
 * 9-10 wird ein Ruhetag ANGEBOTEN, nicht erzwungen.
 */
function stressWirkung(typ: SessionTyp, stress: number): GateWirkung {
  const lockerOderNeutral = typ === "z1z2" || typ === "ruhe" || typ === "fix" || typ === "wettkampf";
  if (stress <= 3) return { art: "unveraendert" };
  if (stress <= 6) {
    if (lockerOderNeutral) return { art: "unveraendert" };
    if (typ === "schwelle" || typ === "kraft")
      return { art: "volumen", prozent: -10, grund: `Stress ${stress}/10`, regel: "R-15" };
    return { art: "volumen", prozent: -15, grund: `Stress ${stress}/10, Intervalle kuerzen`, regel: "R-15" };
  }
  if (stress <= 8) {
    if (lockerOderNeutral) return { art: "unveraendert" };
    if (typ === "schwelle" || typ === "kraft")
      return { art: "eine-stufe-runter", grund: `Stress ${stress}/10`, regel: "R-15" };
    return { art: "zwei-stufen-runter", grund: `Stress ${stress}/10`, regel: "R-15" };
  }
  // 9-10: auch hier wird bei Z1/Z2 nur ANGEBOTEN, nicht gestrichen.
  return { art: "ruhetag-anbieten", grund: `Stress ${stress}/10`, regel: "R-15" };
}

/**
 * Die Gating-Matrix aus 16.1, angewendet auf EINE geplante Einheit.
 *
 * Der Kern in einem Satz: TSB ist für Z1/Z2 kein Gate, für Schwelle nur
 * zusammen mit Erholungssignalen, für HIT ein Faktor unter mehreren, und
 * erst im Taper der Hauptsteuerwert.
 */
export function gateFuerEinheit(e: GateEingabe): GateWirkung {
  // 1. Was gar nicht unser Hebel ist, wird nicht gegatet.
  //
  // Diese Pruefung stand frueher NACH den beiden Triggern unten — mit drei
  // sinnlosen Ausgaben: ein Ruhetag bekam "eine Stufe runter" (unter Ruhe gibt
  // es keine Stufe), ein fixer Vereinstermin ebenfalls (den kann der Athlet
  // nicht einseitig abschwaechen), und ein Wettkampf wurde wegen Wiedereinstieg
  // heruntergestuft, obwohl ein Renntermin keine Trainingsvorgabe ist.
  //
  // Die Zustandsinformation geht dabei nicht verloren: Wiedereinstieg und
  // Overreaching-Verdacht stehen ohnehin als eigene Bloecke im Kontext, und der
  // Coach kann einen Wettkampf unter NFOR ansprechen. Was hier entfaellt, ist
  // nur die mechanische Vorgabe an einem Tag, auf den sie nicht passt.
  if (e.typ === "ruhe" || e.typ === "fix" || e.typ === "wettkampf") return { art: "unveraendert" };

  // 2a. Krankheit (11.2) — VOR dem Wiedereinstieg, weil sie strenger ist:
  // unterhalb des Halses gibt es kein "eine Stufe runter", sondern Pause bis
  // 48 h symptomfrei. Oberhalb bleibt Z1/Z2 stehen, Intensitaet faellt weg.
  if (e.krankheit === "unterhalb") {
    return { art: "ruhetag-anbieten", grund: "Krankheitszeichen unterhalb des Halses oder Fieber (Abschnitt 11.2) — Pause bis 48 h symptomfrei", regel: "R-07" };
  }
  if (e.krankheit === "oberhalb" && (e.typ === "hit" || e.typ === "schwelle")) {
    return { art: "eine-stufe-runter", grund: "Erkaeltungszeichen oberhalb des Halses (Abschnitt 11.2) — leicht ja, Intensitaet nein", regel: "R-07" };
  }
  // Freigegeben, aber der gestufte Einstieg laeuft noch (R-122): gute Nachtwerte kuerzen ihn nicht.
  if (e.krankheit === "wiedereinstieg" && (e.typ === "hit" || e.typ === "schwelle")) {
    return { art: "eine-stufe-runter", grund: "Wiedereinstieg nach der Krankheit — locker, Intensitaet erst nach Ablauf", regel: "R-07" };
  }

  // 2b. R-68 / 8.7: Kraft unter muskuloskelettalem Injury-Flag.
  //
  // Vor Wiedereinstieg und NFOR, nach der Krankheit: ein Infekt schlaegt alles,
  // aber ein Verletzungsrisiko aus zu schnellem Volumenaufbau ist genau der
  // Fall, in dem das Dokument den Kraft-Slot ERHOEHT statt streicht —
  // Lauersen 2014, die staerkste Praeventionsevidenz ueberhaupt. Fuer alle
  // anderen Session-Typen gilt die normale Matrix weiter.
  if (e.typ === "kraft" && e.mskFlag) {
    return {
      art: "praevention-erhoehen",
      grund: "Injury-Risk-Flag mit muskuloskelettalem Muster (5.4/15.4) — Kraft ist hier Teil der Loesung, nicht der Last",
      regel: "R-68",
    };
  }

  // 2. Die ZWEI Trigger, die laut 16.1 alles anfassen duerfen — auch Z1/Z2.
  if (e.returnToTraining) {
    return { art: "eine-stufe-runter", grund: "Wiedereinstieg nach Pause (Abschnitt 11)", regel: "R-07" };
  }
  if (e.nfor) {
    return { art: "ruhetag-anbieten", grund: "Overreaching-Verdacht (Abschnitt 12)", regel: "R-16" };
  }

  // 3. R-14: HRV zwei Tage unter Baseline — EIGENSTÄNDIGER Trigger für HIT.
  //
  // Das Register führt diese Regel getrennt von R-13 (Gesamtbild aus TSB +
  // HRV + RHR + Schlaf + Stress). Sie greift ALLEIN, ohne dass TSB oder
  // Ruhepuls mitspielen müssen — und sie ist strenger als eine Volumen-
  // kürzung: aus der HIT-Einheit wird eine LIT-Einheit oder ein echter
  // Ruhetag. Der Zusatz "keine 20-30-Min-Alibi-Einheit" steht ausdrücklich im
  // Dokument und gehört deshalb in den Grund, damit der Coach ihn nicht
  // wegformuliert.
  //
  // Vorher war das nicht umsetzbar: der Gate kannte nur `erholungssignale`
  // (HRV UND Ruhepuls). Lag die HRV zwei Tage im Keller, während der Ruhepuls
  // unauffällig blieb, blieb die harte Einheit unangetastet stehen.
  const hrvWirkung: GateWirkung =
    e.hrvZweiTageTief && e.typ === "hit"
      ? {
          art: "eine-stufe-runter",
          grund: "HRV zwei Tage deutlich unter Baseline — LIT-Ersatz oder echter Ruhetag, keine kurze Alibi-Einheit",
          regel: "R-14",
        }
      : { art: "unveraendert" };

  // 4. Stress (15.3) — graduiert und nach Session-Typ.
  const stress = e.stress != null ? stressWirkung(e.typ, e.stress) : ({ art: "unveraendert" } as GateWirkung);

  // 4. TSB — NUR dort, wo 16.1 es erlaubt.
  let tsbWirkung: GateWirkung = { art: "unveraendert" };
  const tsb = e.trend.aktuell;
  // 5.1: ein STEIGENDER Trend rechtfertigt fuer sich allein keine Reduktion —
  // deshalb greift das TSB-Gate nur, wenn die Form nicht ohnehin schon
  // wieder nach oben laeuft.
  const formLaeuftNichtHoch = e.trend.richtung !== "steigend";

  if (e.phase === "taper" && tsb != null) {
    // Taper: TSB ist hier ausdruecklich der PRIMAERE Steuerwert,
    // Zielkorridor 0 bis +15 am Wettkampftag.
    if (tsb < -5)
      tsbWirkung = {
        art: "eine-stufe-runter",
        grund: `Taper: Form ${tsb.toFixed(0)} noch nicht im Zielkorridor`,
        regel: "R-13",
      };
  } else if (e.typ === "hit" && tsb != null && formLaeuftNichtHoch) {
    // HIT: TSB als EIN Faktor unter mehreren — allein reicht er nicht.
    if (tsb < -30 && e.erholungssignale) {
      tsbWirkung = {
        art: "eine-stufe-runter",
        grund: `Form ${tsb.toFixed(0)} und auffaellige Erholungswerte`,
        regel: "R-13",
      };
    }
  } else if (e.typ === "schwelle" && tsb != null && formLaeuftNichtHoch) {
    // Schwelle: nur bei stark negativem TSB UND abweichenden Werten.
    if (tsb < -30 && e.erholungssignale) {
      tsbWirkung = {
        art: "volumen",
        prozent: -10,
        grund: `Form ${tsb.toFixed(0)} und auffaellige Erholungswerte`,
        regel: "R-12",
      };
    }
  }
  // z1z2 und kraft: KEIN TSB-Gate. Das ist der Kern von 15.1 (R-10/R-11).

  // Die staerkste der drei Wirkungen gewinnt.
  return staerkere(staerkere(stress, tsbWirkung), hrvWirkung);
}

const RANG: Record<GateWirkung["art"], number> = {
  unveraendert: 0,
  volumen: 1,
  "eine-stufe-runter": 2,
  "zwei-stufen-runter": 3,
  "ruhetag-anbieten": 4,
  // Kein Downgrade, aber auch kein "unveraendert": der Rang liegt ueber den
  // Volumen-/Stufen-Wirkungen, damit er gegen Stress nicht verloren geht.
  "praevention-erhoehen": 5,
};

function staerkere(a: GateWirkung, b: GateWirkung): GateWirkung {
  if (RANG[a.art] !== RANG[b.art]) return RANG[a.art] > RANG[b.art] ? a : b;
  if (a.art === "volumen" && b.art === "volumen") return a.prozent <= b.prozent ? a : b;
  return a;
}

/** Kurztext für den Coach-Kontext. Leer, wenn nichts zu tun ist. */
/**
 * Die Regel-ID steht MIT im Text.
 *
 * Sie kostet vier Zeichen und macht die Empfehlung nachvollziehbar: der Coach
 * sieht, auf welcher Registerzeile sie beruht, und kann sie im Gespräch
 * begründen statt sie nur zu wiederholen. Für uns ist sie ausserdem der
 * einzige Weg, eine Fehlentscheidung später der richtigen Regel zuzuordnen.
 */
/**
 * Nur fuer MX-Einheiten (16.4.1 / R-47): dort gibt es keine Intensitaetsstufen.
 *
 * `hatSupport` beantwortet R-42 in der v5-Fassung: liegt in derselben Woche
 * ein QUALITAETSANTEIL der Rad-/Lauf-Ergaenzung (eine geplante Schwellen- oder
 * HIT-Einheit), den man ZUERST streichen kann? Ohne ihn empfiehlt die Engine
 * sonst, etwas zu kuerzen, das gar nicht im Plan steht.
 *
 * Die lockere Grundlage zaehlt NICHT dazu: R-47 schuetzt sie ausdruecklich
 * (R-10/R-11), und 16.4.4 fuehrt die pauschale Lesart als beobachteten Fehler.
 */
export type MxKontext = { istMx: boolean; hatSupport: boolean };

export function gateText(w: GateWirkung, mx?: MxKontext): string {
  // ── 16.4.1: eine MX-Einheit kennt kein "eine Stufe runter" ────────────────
  //
  // Das Dokument beschreibt den Fehlerfall woertlich: die generische Logik
  // stufte eine MX-Einheit auf "Z1/Z2 – ganz submaximal, lockeres Warmfahren"
  // herunter und liess gleichzeitig ein volles Rad-Z1 stehen. Beides falsch.
  // Die Matrix oben bleibt unangetastet und damit gegen die Tabelle im
  // Dokument pruefbar — uebersetzt wird erst hier, am Ausgang.
  if (mx?.istMx && (w.art === "eine-stufe-runter" || w.art === "zwei-stufen-runter" || w.art === "ruhetag-anbieten")) {
    const staerke = w.art === "ruhetag-anbieten" ? "ruhetag" : w.art === "zwei-stufen-runter" ? "zwei" : "eine";
    return `${mxDowngradeText(staerke, mx.hatSupport)} (${w.grund}) [${w.regel}, R-47]`;
  }
  switch (w.art) {
    case "unveraendert":
      return "";
    case "volumen":
      return `Volumen ${w.prozent} % (${w.grund}) [${w.regel}]`;
    case "eine-stufe-runter":
      return `eine Intensitaetsstufe runter (${w.grund}) [${w.regel}]`;
    case "zwei-stufen-runter":
      return `zwei Intensitaetsstufen runter (${w.grund}) [${w.regel}]`;
    case "ruhetag-anbieten":
      return `Ruhetag anbieten, nicht erzwingen (${w.grund}) [${w.regel}]`;
    case "praevention-erhoehen":
      return `Kraft-Slot BEHALTEN und den Praeventionsanteil erhoehen (Nordic Hamstring Curls, Rumpf, exzentrische Arbeit) statt zu streichen (${w.grund}) [${w.regel}]`;
  }
}
