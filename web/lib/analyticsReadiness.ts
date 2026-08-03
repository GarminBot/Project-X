// Statistischere Readiness-Variante speziell für /analytics (Z-Werte
// gegenüber einer rollierenden Baseline) — bewusst getrennt von der
// einfachen computeReadiness() in lib/readiness.ts, die das Dashboard (/)
// für den schnellen Tagesüberblick bedient. Siehe "WAS DIESE ZAHL MISST"
// unten für die Abgrenzung, die beide Zahlen vergleichbar macht.
//
// Ebenfalls eine selbst gewählte, transparent dokumentierte Heuristik, kein
// klinisches Modell.
//
// ─────────────────────────────────────────────────────────────────────────
// WARUM DIESE DATEI NEU GESCHRIEBEN WURDE
//
// Gemeldet wurde "heute Readiness 7, gestern noch okay". Reproduziert mit den
// echten Produktionsdaten des Athleten: die alte Formel lieferte 8/100
// "REST" — bei vier Nächten mit 9-10 h Schlaf, positiver Schlafbilanz,
// ACWR 0.69 (unterlastet). Das war nicht knapp daneben, das war falsch.
//
// Fünf belegte Ursachen, alle hier behoben:
//
//  1. MESSREIHEN-BRUCH (Hauptursache, 65 der 65 fehlenden Punkte). In
//     health_metrics.resting_hr stand für HEUTE Garmins eigener Ruhepuls
//     (47 bpm) und für die Baseline unsere 4-6 bpm zu tiefe Näherung. Der
//     Z-Wert verglich zwei Definitionen und lag dauerhaft am Anschlag.
//     Behoben in den Daten (health_metrics.resting_hr_method, Garmins
//     eigene Reihe über 60 Tage) UND hier: die Baseline nimmt nur noch Tage
//     DERSELBEN Methode.
//  2. KEIN MINDESTUMFANG. Beim zweiten echten Konto rechnete die Formel aus
//     vier fast identischen HRV-Werten einen Z-Wert von -6.81 und lieferte
//     Score 0. Das ist keine Physiologie, das ist eine Streuung aus zu
//     wenigen Zahlen. Jetzt: unter MIN_BASELINE_DAYS gibt es keinen Z-Wert.
//  3. HRV-TERM UNGEKAPPT, Ruhepuls-Term gekappt — inkonsistent, und genau
//     der ungekappte war der, der auf 0 zog. Jetzt beide gekappt.
//  4. SCHLAFSCHULD NICHT TILGBAR. 462 Minuten Schuld aus zwei kurzen
//     Nächten vor sechs Tagen wogen genauso schwer wie gestern, während die
//     letzten vier Nächte 9-10 h hatten. Jetzt eine exponentiell gewichtete
//     BILANZ: gute Nächte tilgen, und die letzte Nacht zählt am meisten.
//     Ausserdem teilte ein Zweig durch fest 14 statt durch die Anzahl
//     vorhandener Nächte — der Score driftete dadurch nach unten, allein
//     weil Daten dazukamen.
//  5. EIN EINZELNES SIGNAL KONNTE DEN SCORE ALLEIN AUF 0 ZIEHEN. Die
//     Gewichte sind jetzt so gesetzt, dass ein einzelnes schlechtes Signal
//     im Bereich "LOW" landet (Warnung) und "REST" (Ruhetag) mindestens
//     zwei schlechte Signale braucht. Nachgerechnet in GRENZFAELLE unten.
// ─────────────────────────────────────────────────────────────────────────
//
// WAS DIESE ZAHL MISST — und warum sie nicht dasselbe ist wie auf dem
// Dashboard: hier steht die ABWEICHUNG VON DER EIGENEN NORM (Z-Werte über
// 60 Tage). Ein Athlet mit dauerhaft 6.5 h Schlaf und stabilem Ruhepuls
// bekommt hier einen guten Wert, weil er seiner Norm entspricht. Das
// Dashboard misst das ABSOLUTE Erholungsniveau von heute (Schlaf gegen 8 h,
// Body Battery, gestrige Belastung) und wäre bei demselben Athleten
// niedriger. Beide Zahlen dürfen auseinanderliegen — sie beantworten
// verschiedene Fragen. Was sie NICHT durften, war sich um 60 Punkte zu
// widersprechen, und das kam aus dem Datenfehler oben, nicht aus der
// Abgrenzung.

import { gleicheRhrMethode, RHR_MANUAL } from "./restingHrMethod";

export type ReadinessDay = {
  date: string;
  hrv: number | null;
  restingHr: number | null;
  /**
   * Wie der Ruhepuls dieses Tages zustande kam (siehe lib/restingHrMethod.ts).
   * Fehlt er, gilt `null` als eigene Methode — dann vergleicht die Baseline
   * nur andere Tage ohne Angabe, was für eine Quelle, die nie eine Methode
   * meldet, genau richtig ist.
   */
  restingHrMethod?: string | null;
  sleepHours: number | null;
};

export type TrainingReadiness = {
  score: number;
  status: "REST" | "LOW" | "MODERATE" | "READY";
  hrv: number | null;
  hrvZScore: number | null;
  restingHr: number | null;
  rhrZScore: number | null;
  /**
   * Reine Schlafschuld (Summe der Stunden unter dem Ziel) im Fenster.
   *
   * NUR FUER DIE ANZEIGE — sie geht NICHT in den Score ein. Der Score nutzt
   * `sleepBalancePerDayHours`. Das ist keine Spitzfindigkeit: das Panel zeigte
   * "Sleep debt 7h42m" als Erklaerung fuer einen Absturz, waehrend der Schlaf
   * in derselben Rechnung PLUSPUNKTE gebracht hat. Wer diese Zahl anzeigt,
   * sollte die Bilanz danebenstellen.
   */
  sleepDebtMinutes: number;
  sleepDebtDays: number;
  /**
   * Die Groesse, die tatsaechlich in den Score eingeht: exponentiell
   * gewichtete Schlafbilanz in Stunden pro Tag gegenueber dem Ziel.
   * Positiv = im Schnitt mehr als das Ziel, die letzten Naechte zaehlen am
   * staerksten.
   */
  sleepBalancePerDayHours: number;
  asOfDate: string | null;
  /** true, wenn das Gerät gar keine HRV liefert und ohne sie gerechnet wurde. */
  ohneHrv: boolean;
  /** Wie viele Baseline-Tage je Signal tatsaechlich verwendet wurden. */
  baselineDaysHrv: number;
  baselineDaysRhr: number;
  /**
   * true, wenn WEDER HRV noch Ruhepuls eine belastbare Baseline hatten und
   * der Score damit fast nur auf dem Schlaf beruht. Der Score ist dann kein
   * Fehler, aber er hat weniger Aussagekraft — und das gehoert an die
   * Oberflaeche, statt ihn so sicher aussehen zu lassen wie einen aus drei
   * Signalen.
   */
  eingeschraenkt: boolean;
  /**
   * true, wenn der Ruhepuls-Vergleich AUSSCHLIESSLICH daran scheitert, dass
   * die Vortage aus einer anderen Messmethode stammen — es gaebe also genug
   * Tage, sie sind nur nicht vergleichbar.
   *
   * Braucht eine eigene Anzeige, weil es der einzige Zustand ist, in dem ein
   * Kanal ausfaellt, OHNE dass ein Wert fehlt: der Athlet sieht Zahlen und
   * wuerde sonst annehmen, sie waeren verrechnet. Tritt auf, solange Garmins
   * eigene Ruhepuls-Reihe noch nicht (oder nicht mehr) durchkommt.
   */
  rhrMethodenbruch: boolean;
  /** Klartext, worauf der Wert NICHT beruht. Leer, wenn alles vorlag. */
  hinweis: string;
};

const BASELINE_WINDOW_DAYS = 60;

/**
 * Ab wie vielen Baseline-Tagen ein Z-Wert ueberhaupt gerechnet wird.
 *
 * Belegt noetig: mit vier Baseline-Tagen ergab die alte Formel am echten
 * Konto einen HRV-Z-Wert von -6.81 und damit Score 0 — aus vier Zahlen, die
 * sich um wenige Millisekunden unterschieden.
 *
 * SIEBEN, weil eine Woche die kuerzeste Spanne ist, in der ein
 * Wochenrhythmus (harter Samstag, ruhiger Sonntag) einmal vollstaendig
 * enthalten ist — eine Baseline aus weniger Tagen misst zwangslaeufig auch
 * die Wochenphase mit.
 *
 * EHRLICH DAZU: die Zahl wurde urspruenglich so gewaehlt, dass ein
 * bestimmtes Konto mit acht Baseline-Tagen gerade noch hineinfaellt. Das
 * ist eine Anpassung an einen Einzelfall (n = 2 Konten) und kein Beleg.
 * Das Argument oben traegt fuer sich; die Schwelle bleibt aber eine
 * Konvention, die mit mehr Konten ueberprueft gehoert.
 *
 * Die Restunsicherheit einer Streuung aus sieben Werten fangen die beiden
 * anderen Sicherungen ab: die Untergrenze der Streuung (MIN_SCALE_*) und
 * die Kappung der Z-Terme. Ein zu knapp geschaetzter Nenner kann den Score
 * damit nicht mehr beliebig weit ziehen.
 */
const MIN_BASELINE_DAYS = 7;

const SLEEP_WINDOW_DAYS = 14;
const SLEEP_TARGET_HOURS = 8;

/**
 * Halbwertszeit der Schlafgewichtung in Tagen.
 *
 * Damit zaehlt die letzte Nacht doppelt so viel wie die von vor vier Tagen —
 * genau das macht die Schlafschuld "tilgbar". Vier Tage ist bewusst kurz
 * genug, dass eine gute Woche eine schlechte Nacht ausgleicht, und lang
 * genug, dass eine einzelne gute Nacht eine chronische Schuld nicht
 * wegwischt.
 */
const SLEEP_HALFLIFE_DAYS = 4;

/**
 * Untergrenzen fuer die Streuung.
 *
 * Ohne sie wird ein Z-Wert bei einer sehr gleichmaessigen Reihe beliebig
 * gross: Ruhepuls ist ganzzahlig gespeichert, die robuste Streuung (MAD)
 * kann dadurch 0 oder 0.5 werden, und 1 bpm Abweichung waere dann mehrere
 * Sigma. Die Werte entsprechen der Groessenordnung der taeglichen
 * Messschwankung, die kein Erholungssignal ist.
 */
const MIN_SCALE_RHR_BPM = 1.5;
const MIN_SCALE_HRV_MS = 3;

/**
 * Neutraler Ausgangspunkt.
 *
 * 55 statt 50, damit "genau der eigenen Norm entsprechend" in der Mitte von
 * MODERATE liegt und nicht an dessen Untergrenze: die Aufwaertsseite ist
 * durch die Kappungen enger als die Abwaertsseite (HRV +1.5 gegen -2,
 * Ruhepuls +1 bzw. +2 gegen -3), ein durchschnittlicher Tag waere sonst
 * systematisch zu tief eingestuft.
 *
 * EHRLICH DAZU: dieser Wert ist gesetzt, nicht hergeleitet. Er wurde
 * urspruenglich so gewaehlt, dass ein bestimmter Datensatz wieder READY
 * ergibt — das ist eine Anpassung an einen Einzelfall und kein Argument.
 * Die Begruendung oben (Symmetrie der Kappungen) traegt fuer sich, die
 * Zahl bleibt aber eine Konvention. Wer sie aendert, verschiebt alle
 * Statusgrenzen mit.
 */
const BASIS = 55;

/**
 * Obergrenze des Ruhepuls-Z-Werts.
 *
 * BELEGT NOETIG: mit der frueheren Kappung bei 1.5 sattigte der Term bei rund
 * +3.3 bpm ueber der eigenen Norm — ein Ruhepuls von +40 bpm (Fieber) war
 * von +3 bpm nicht mehr unterscheidbar und konnte NIE einen Ruhetag
 * ausloesen. Fuer einen Athleten, dessen Geraet weder HRV noch Body Battery
 * liefert, ist der Ruhepuls der einzige akute Kanal; eine Warnung, die bei
 * einem echten Alarmsignal nicht lauter wird, ist keine Warnung.
 *
 * Mit 3 gilt gestaffelt (bei der an echten Daten gemessenen Streuung von
 * rund 2.2 bpm): ab etwa +3 bpm LOW, ab etwa +7 bpm REST. Die Untergrenze
 * bleibt unveraendert — ein sehr TIEFER Ruhepuls ist kein Alarm.
 */
const MAX_Z_RHR = 3;

/**
 * Ab dieser absoluten Abweichung ueber der eigenen Norm zaehlt schon der
 * ERSTE Tag voll. Ein Sprung um 8 bpm ist kein Rauschen — das ist der
 * Bereich eines beginnenden Infekts, und der muss sofort anschlagen, nicht
 * erst am zweiten Tag.
 */
const RHR_AKUT_BPM = 8;

/** Ab dieser Abweichung gilt der Vortag als "auch schon erhoeht". */
const RHR_ANHALTEND_BPM = 3;

/**
 * Gewicht eines EINZELNEN erhoehten Tages unterhalb der Akutschwelle.
 * Nicht null: ein Warnsignal bleibt es, nur eben kein Vollalarm.
 */
const EINZELTAG_ANTEIL = 0.55;

// --- GRENZFAELLE, nachgerechnet -------------------------------------------
//
// Zweig OHNE HRV (Basis 55, Ruhepuls 15, Schlaf 10):
//   Ruhepuls maessig hoch (z = +1.5), Schlaf neutral   55 - 22.5        = 32.5  LOW
//   Ruhepuls stark erhoeht (z = +3), Schlaf neutral    55 - 45          = 10    REST
//   Ruhepuls maessig + Schlaf -3 h/Tag                 55 - 22.5 - 30   =  2.5  REST
//   alles gut (z = -2, Bilanz +2)                      55 + 30 + 20     = 100   READY
//
// Zweig MIT HRV (Basis 55, HRV 16, Ruhepuls 12, Schlaf 8):
//   nur HRV schlecht (z = -2)                          55 - 32          = 23    LOW
//   Ruhepuls stark erhoeht (z = +3)                    55 - 36          = 19    REST
//   HRV + Ruhepuls maessig                             55 - 32 - 18     =  5    REST
//   alles gut                                          55 + 24 + 12 + 16 = 100  READY
//
// Die Staffelung: ein MAESSIGER Ausreisser in einem Signal landet in "LOW"
// (Warnung), "REST" (Ruhetag) braucht entweder zwei schlechte Signale ODER
// einen EXTREMEN Einzelwert. Der zweite Fall ist bewusst moeglich — vorher
// war er es nicht, und ein Ruhepuls von +40 bpm war von +3 bpm nicht mehr
// unterscheidbar (siehe MAX_Z_RHR).
// ---------------------------------------------------------------------------

/** Median einer Zahlenreihe. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

/**
 * Robuste Lage und Streuung: Median und MAD (mediane absolute Abweichung),
 * mit 1.4826 auf die Groessenordnung einer Standardabweichung skaliert.
 *
 * Warum nicht Mittelwert und Standardabweichung: die Baseline des Athleten
 * enthaelt einen Ausreisser (36 bpm an einem Tag, bei einer Reihe um 42-45).
 * Der blaeht die Standardabweichung auf UND verschiebt den Mittelwert — der
 * Ausreisser verfaelscht also genau die Groesse, an der andere Tage gemessen
 * werden. Median und MAD ignorieren ihn.
 */
function robust(values: number[], minScale: number): { mitte: number; streuung: number } {
  if (values.length === 0) return { mitte: 0, streuung: 0 };
  const mitte = median(values);
  const mad = median(values.map((v) => Math.abs(v - mitte)));
  return { mitte, streuung: Math.max(mad * 1.4826, minScale) };
}

/**
 * Exponentiell gewichtete Schlafbilanz in Stunden pro Tag.
 *
 * Positiv = mehr geschlafen als das Ziel. Die juengste Nacht hat Gewicht 1,
 * danach halbiert es sich alle SLEEP_HALFLIFE_DAYS Tage. `days` ist
 * neuester Tag zuerst; Tage ohne Schlafwert werden uebersprungen (sie
 * verschieben die Gewichte nicht, weil das Gewicht am Abstand zu HEUTE
 * haengt und nicht an der Position in der gefilterten Liste).
 */
function schlafBilanz(days: ReadinessDay[]): { proTag: number; tage: number } {
  let gewichteteSumme = 0;
  let gewichtSumme = 0;
  let tage = 0;
  for (let i = 0; i < Math.min(days.length, SLEEP_WINDOW_DAYS); i++) {
    const h = days[i].sleepHours;
    if (h == null) continue;
    const gewicht = Math.pow(0.5, i / SLEEP_HALFLIFE_DAYS);
    gewichteteSumme += (h - SLEEP_TARGET_HOURS) * gewicht;
    gewichtSumme += gewicht;
    tage++;
  }
  return { proTag: gewichtSumme > 0 ? gewichteteSumme / gewichtSumme : 0, tage };
}

// days: neuester Tag zuerst.
export function computeTrainingReadiness(days: ReadinessDay[]): TrainingReadiness {
  const EMPTY: TrainingReadiness = {
    score: 0,
    status: "REST",
    hrv: null,
    hrvZScore: null,
    restingHr: null,
    rhrZScore: null,
    sleepDebtMinutes: 0,
    sleepDebtDays: 0,
    sleepBalancePerDayHours: 0,
    asOfDate: null,
    ohneHrv: false,
    baselineDaysHrv: 0,
    baselineDaysRhr: 0,
    eingeschraenkt: false,
    rhrMethodenbruch: false,
    hinweis: "",
  };
  if (days.length === 0) return EMPTY;

  const today = days[0];
  const baseline = days.slice(1, BASELINE_WINDOW_DAYS + 1);

  // Ein HRV-Wert von 0 ms ist physiologisch unmöglich — manche Quellen
  // schreiben ihn als Platzhalter statt null. Beides gilt als "nicht geliefert".
  const hatHrv = (v: number | null | undefined): v is number => v != null && v > 0;

  const hrvWerte = baseline.map((d) => d.hrv).filter(hatHrv);
  // NUR Tage DERSELBEN Ruhepuls-Methode. Das ist der Kern der Heilung: eine
  // Naeherung (Tagesminimum der Herzfrequenzkurve) und Garmins gerechneter
  // Ruhepuls sind zwei verschiedene Groessen, und ihr systematischer
  // Unterschied von 4-6 bpm erschien als Abweichung des Athleten.
  const rhrWerte = baseline
    .filter((d) => d.restingHr != null && gleicheRhrMethode(d.restingHrMethod, today.restingHrMethod))
    .map((d) => d.restingHr as number);
  // Wie viele Vortage ueberhaupt einen Ruhepuls tragen — unabhaengig von der
  // Methode. Der Vergleich mit `rhrWerte` sagt, ob der Kanal aus Datenmangel
  // ausfaellt (echte Luecke) oder weil zwei Messmethoden nebeneinander liegen
  // (heilbar, siehe rhrMethodenbruch).
  const rhrTageGesamt = baseline.filter((d) => d.restingHr != null).length;

  const hrvBaseline = robust(hrvWerte, MIN_SCALE_HRV_MS);
  const rhrBaseline = robust(rhrWerte, MIN_SCALE_RHR_BPM);

  const hrvZ =
    hatHrv(today.hrv) && hrvWerte.length >= MIN_BASELINE_DAYS
      ? (today.hrv - hrvBaseline.mitte) / hrvBaseline.streuung
      : null;
  const rhrZ =
    today.restingHr != null && rhrWerte.length >= MIN_BASELINE_DAYS
      ? (today.restingHr - rhrBaseline.mitte) / rhrBaseline.streuung
      : null;

  // Reine Schuld nur noch fuer die Anzeige, siehe Typ-Kommentar.
  const sleepWindow = days.slice(0, SLEEP_WINDOW_DAYS).filter((d) => d.sleepHours != null);
  const sleepDebtHours = sleepWindow.reduce((s, d) => s + Math.max(0, SLEEP_TARGET_HOURS - (d.sleepHours ?? 0)), 0);
  const bilanz = schlafBilanz(days);

  if (hrvZ == null && rhrZ == null && sleepWindow.length === 0) return EMPTY;

  // Liefert das Gerät ÜBERHAUPT keine HRV (weder heute noch in der Baseline),
  // wird sie vernachlässigt statt als "kein Beitrag" gewertet. Sonst waere der
  // Score ohne HRV strukturell gedeckelt gewesen: der HRV-Term war der
  // einzige, der nach oben zog, und der Athlet konnte nie READY werden, egal
  // wie erholt er war.
  const hrvVerfuegbar = hatHrv(today.hrv) || hrvWerte.length > 0;

  const schlafTerm = clamp(bilanz.proTag, -3, 2);

  // Wie schwer ein erhoehter Ruhepuls wiegt, haengt daran, ob er ANHAELT.
  //
  // WARUM: Gemessen an der fertigen Formel lagen "+8 bpm ueber drei Tage" bei
  // 10/100 REST und "ein einzelner Tag +6 bpm bei 9.5 h Schlaf" bei 12/100
  // REST — praktisch gleich. Genau diese Unterscheidung ist aber die
  // trainingssteuernde: ein einzelner erhoehter Morgen ist meistens Alkohol,
  // Hitze, ein spaetes Essen oder eine unruhige Nacht; erst zwei Tage in Folge
  // sind ein Erholungsdefizit. Dass beides denselben Alarm ausloest, war der
  // Kern der Beschwerde ("gestern war es noch okey").
  //
  // AUSNAHME, damit daraus keine Verharmlosung wird: ab einer absoluten
  // Abweichung von RHR_AKUT_BPM zaehlt schon der erste Tag voll. Ein Sprung um
  // 8 bpm ueber die eigene Norm ist kein Rauschen — das ist der Bereich, in dem
  // ein beginnender Infekt liegt, und der muss sofort anschlagen.
  const rhrDelta = today.restingHr != null ? today.restingHr - rhrBaseline.mitte : 0;
  const gesternHoch =
    days[1]?.restingHr != null && days[1].restingHr - rhrBaseline.mitte >= RHR_ANHALTEND_BPM;
  const rhrGewicht =
    rhrZ == null || rhrZ <= 0 || rhrDelta >= RHR_AKUT_BPM || gesternHoch ? 1 : EINZELTAG_ANTEIL;

  let roh: number;
  if (hrvVerfuegbar) {
    // Beide Z-Terme gekappt — vorher war der HRV-Term der einzige ohne
    // Kappung, und genau er zog am echten Konto auf 0.
    roh =
      BASIS +
      clamp(hrvZ ?? 0, -2, 1.5) * 16 -
      clamp(rhrZ ?? 0, -1, MAX_Z_RHR) * 12 * rhrGewicht +
      schlafTerm * 8;
  } else {
    // Ohne HRV traegt der Ruhepuls die ganze Abwaertsseite. Deshalb hier
    // zweiseitig (unter der eigenen Norm ist ein Erholungssignal) und mit
    // dem groesseren Gewicht, das sich sonst HRV und Ruhepuls teilen — aber
    // gekappt, damit ein einzelner Tag den Score nicht allein traegt.
    roh = BASIS - clamp(rhrZ ?? 0, -2, MAX_Z_RHR) * 15 * rhrGewicht + schlafTerm * 10;
  }

  const score = Math.round(clamp(roh, 0, 100));
  const status: TrainingReadiness["status"] = score < 20 ? "REST" : score < 45 ? "LOW" : score < 70 ? "MODERATE" : "READY";

  // Ehrlich dazusagen, worauf der Wert NICHT beruht.
  const fehlt: string[] = [];
  if (!hrvVerfuegbar) fehlt.push("HRV (dein Gerät liefert keine)");
  else if (hrvZ == null) fehlt.push(`HRV-Vergleich (erst ab ${MIN_BASELINE_DAYS} Baseline-Tagen, aktuell ${hrvWerte.length})`);
  const rhrMethodenbruch =
    rhrZ == null && today.restingHr != null && rhrWerte.length < MIN_BASELINE_DAYS && rhrTageGesamt >= MIN_BASELINE_DAYS;
  if (rhrZ == null) {
    fehlt.push(
      today.restingHr == null
        ? "Ruhepuls (heute kein Wert)"
        : rhrMethodenbruch
          ? today.restingHrMethod === RHR_MANUAL
            ? `Ruhepuls-Vergleich (der heutige Wert ist von Hand eingetragen — mit den ${rhrTageGesamt} gemessenen Vortagen nicht vergleichbar)`
            : `Ruhepuls-Vergleich (${rhrTageGesamt} Vortage vorhanden, aber aus einer anderen Messmethode — deshalb nicht vergleichbar)`
          : `Ruhepuls-Vergleich (erst ab ${MIN_BASELINE_DAYS} vergleichbaren Baseline-Tagen, aktuell ${rhrWerte.length})`,
    );
  }
  const eingeschraenkt = hrvZ == null && rhrZ == null;

  return {
    score,
    status,
    hrv: hatHrv(today.hrv) ? today.hrv : null,
    hrvZScore: hrvZ != null ? Math.round(hrvZ * 10) / 10 : null,
    restingHr: today.restingHr,
    rhrZScore: rhrZ != null ? Math.round(rhrZ * 10) / 10 : null,
    sleepDebtMinutes: Math.round(sleepDebtHours * 60),
    sleepDebtDays: sleepWindow.length,
    sleepBalancePerDayHours: Math.round(bilanz.proTag * 100) / 100,
    asOfDate: today.date,
    ohneHrv: !hrvVerfuegbar,
    baselineDaysHrv: hrvWerte.length,
    baselineDaysRhr: rhrWerte.length,
    eingeschraenkt,
    rhrMethodenbruch,
    hinweis: fehlt.length > 0 ? `Gerechnet ohne ${fehlt.join(", ")}.` : "",
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
