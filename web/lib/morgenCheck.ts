// R-59 / Abschnitt 5.8: die vier subjektiven Kurz-Items des Morgenberichts.
//
// WAS DAS DOKUMENT VERLANGT
// "Zusaetzlich zu den automatischen Werten fragt der Morgenbericht vier
// subjektive Kurz-Items ab (je 1-5): Muedigkeit, Muskelkater, Stress,
// Motivation. Stress speist den bestehenden Stress-Score (15.3), die uebrigen
// Items fliessen als Zusatzsignale in die Mehrsignal-Logik (5.2) ein — KEIN
// neuer eigener Gate-Mechanismus, derselbe Hebel."
//
// Der letzte Halbsatz bestimmt den ganzen Entwurf: hier entsteht kein
// zweites Tor neben lib/gating.ts. Die Items werden zu EINEM weiteren Signal
// in detectOverload, mehr nicht.
//
// IMPORTFREI, damit der Browser und die Tests es ohne Datenbank laden koennen
// — dieselbe Bauform wie lib/geschlecht.ts und lib/restingHrMethod.ts.

import type { MorgenCheck } from "@/db/schema";

/** Gueltiger Bereich aller vier Items. */
export const ITEM_MIN = 1;
export const ITEM_MAX = 5;

/**
 * Ab wann gilt ein Item als auffaellig?
 *
 * Die oberen zwei Stufen bei den Belastungs-Items, die unteren zwei bei der
 * Motivation. Das ist eine SETZUNG, keine Zahl aus dem Dokument — es nennt
 * die Skala, aber keine Schwelle. Gewaehlt, weil "die oberen zwei von fuenf"
 * die natuerlichste Lesart von auffaellig ist und weil es dem Muster der
 * bestehenden Signale folgt (lib/overload.ts arbeitet ueberall mit einer
 * festen Schwelle plus Wiederholung statt mit einer Punkteformel).
 */
export const BELASTUNG_AUFFAELLIG_AB = 4;
export const MOTIVATION_AUFFAELLIG_BIS = 2;

/**
 * Wie viele Tage in Folge, bevor das Signal traegt?
 *
 * Zwei — wie bei HRV, Ruhepuls und Stress. Muskelkater am Tag nach einer
 * harten Einheit ist der Normalfall und kein Warnzeichen; erst die
 * Wiederholung unterscheidet Ermuedung von Nachwirkung.
 */
export const TAGE_IN_FOLGE = 2;

export type ItemName = "muedigkeit" | "muskelkater" | "motivation";

export const ITEM_TEXT: Record<ItemName, string> = {
  muedigkeit: "Muedigkeit",
  muskelkater: "Muskelkater",
  motivation: "Motivation",
};

/** Liegt ueberhaupt eine Angabe vor? */
export function hatMorgenCheck(m: MorgenCheck | null | undefined): boolean {
  if (!m) return false;
  return (
    istItem(m.muedigkeit) ||
    istItem(m.muskelkater) ||
    istItem(m.motivation) ||
    typeof m.cmjCm === "number"
  );
}

/** Ganze Zahl im gueltigen Bereich? */
export function istItem(wert: unknown): wert is number {
  return (
    typeof wert === "number" &&
    Number.isFinite(wert) &&
    Number.isInteger(wert) &&
    wert >= ITEM_MIN &&
    wert <= ITEM_MAX
  );
}

/**
 * Ist dieses Item heute auffaellig?
 *
 * Die Gegenlaeufigkeit der Skalen (5 = schlecht bei Belastung, 5 = gut bei
 * Motivation) wird AUSSCHLIESSLICH hier aufgeloest. Wer anderswo direkt mit
 * den Zahlen rechnet, dreht frueher oder spaeter ein Signal um.
 */
export function itemAuffaellig(name: ItemName, wert: unknown): boolean {
  if (!istItem(wert)) return false;
  if (name === "motivation") return wert <= MOTIVATION_AUFFAELLIG_BIS;
  return wert >= BELASTUNG_AUFFAELLIG_AB;
}

/**
 * Das Stress-Item (1-5) auf die bestehende Stress-Skala (1-10) abbilden.
 *
 * Verdoppeln. Damit trifft die Abbildung die Stufen aus 15.3 sauber:
 *   1 -> 2  (keine Wirkung, Stufe 1-3)
 *   2 -> 4  (leichte Volumenkuerzung, Stufe 4-6)
 *   3 -> 6  (dieselbe Stufe)
 *   4 -> 8  (eine Stufe runter, Stufe 7-8 — loest zugleich das 5.2-Signal aus,
 *            dessen Schwelle bei 7 liegt)
 *   5 -> 10 (Ruhetag anbieten, Stufe 9-10)
 *
 * Eine lineare Streckung auf den vollen Bereich (1 -> 1, 5 -> 10) waere
 * mathematisch naheliegender, traefe die Stufengrenzen aber schlechter: 2
 * laege dann bei 3.25 und damit noch in "keine Wirkung", obwohl der Athlet
 * die zweite von fuenf Stufen gewaehlt hat.
 */
export function stressAusItem(wert: unknown): number | null {
  if (!istItem(wert)) return null;
  return wert * 2;
}

export type MorgenCheckTag = { date: string; check: MorgenCheck | null | undefined };

export type MorgenCheckSignal = {
  /** Welche Items an genuegend Tagen in Folge auffaellig waren. */
  items: ItemName[];
  /** Fertiger Satz fuer den Kontext, leer wenn nichts auffaellig ist. */
  text: string;
};

/**
 * Das 5.2-Zusatzsignal aus den letzten Tagen.
 *
 * Geprueft wird JE ITEM auf Wiederholung, nicht die Summe aller drei: zwei
 * verschiedene Items an zwei Tagen sind zwei einzelne Tage, keine Tendenz.
 * Eine Summenformel waere ausserdem erfundene Wissenschaft — das Dokument
 * nennt die Items einzeln.
 *
 * Erwartet die Tage ABSTEIGEND (neuester zuerst), wie getHealthMetrics sie
 * liefert.
 */
export function morgenCheckSignal(tage: MorgenCheckTag[]): MorgenCheckSignal {
  const items: ItemName[] = [];

  for (const name of ["muedigkeit", "muskelkater", "motivation"] as ItemName[]) {
    let inFolge = 0;
    for (const tag of tage) {
      const wert = tag.check?.[name];
      // Ein Tag ohne Angabe unterbricht die Reihe nicht, er zaehlt nur nicht
      // mit: wer am Sonntag nicht antwortet, soll Samstag und Montag nicht
      // verlieren. Ein Tag MIT unauffaelliger Angabe beendet sie dagegen.
      if (!istItem(wert)) continue;
      if (itemAuffaellig(name, wert)) {
        inFolge++;
        if (inFolge >= TAGE_IN_FOLGE) { items.push(name); break; }
      } else break;
    }
  }

  if (items.length === 0) return { items, text: "" };

  const benannt = items.map((i) => ITEM_TEXT[i]).join(" und ");
  return {
    items,
    text: `${benannt} an ${TAGE_IN_FOLGE} Tagen in Folge auffaellig (eigene Angabe, Skala 1-5)`,
  };
}

/**
 * Die heutigen Werte als Kontext-Zeile — oder "" wenn nichts vorliegt.
 *
 * Der Rohwert gehoert in den Kontext, nicht nur das Urteil: 5.8 verlangt
 * ausdruecklich, dass der Athlet sieht, worauf sich die Einschaetzung
 * stuetzt (R-50). Dieselbe Regel gilt fuer das Modell.
 */
export function morgenCheckZeile(m: MorgenCheck | null | undefined): string {
  if (!hatMorgenCheck(m)) return "";
  const teile: string[] = [];
  if (istItem(m?.muedigkeit)) teile.push(`Muedigkeit ${m!.muedigkeit}/5`);
  if (istItem(m?.muskelkater)) teile.push(`Muskelkater ${m!.muskelkater}/5`);
  if (istItem(m?.motivation)) teile.push(`Motivation ${m!.motivation}/5`);
  if (typeof m?.cmjCm === "number" && Number.isFinite(m.cmjCm)) {
    teile.push(`Sprunghoehe ${m.cmjCm.toFixed(1)} cm`);
  }
  if (teile.length === 0) return "";
  return `Eigene Einschaetzung heute Morgen: ${teile.join(", ")} (1 = wenig, 5 = viel; Motivation umgekehrt)`;
}

/** Plausibler Bereich der Sprunghoehe in cm. */
export const CMJ_MIN_CM = 10;
export const CMJ_MAX_CM = 120;

export type MorgenCheckEingabe = {
  muedigkeit?: number;
  muskelkater?: number;
  stress?: number;
  motivation?: number;
  cmjCm?: number;
};

export type MorgenCheckPruefung =
  | { ok: true; check: MorgenCheck; stressScore: number | null }
  | { ok: false; fehler: string };

/**
 * Eine Eingabe pruefen und in das aufteilen, was gespeichert wird.
 *
 * Zwei Ergebnisse, weil die Werte an ZWEI Orte gehen: die drei Items und der
 * Sprung nach health_metrics.morgen_check, der Stress in die bestehende
 * Spalte stress_score (auf 1-10 gestreckt). Siehe stressAusItem.
 *
 * LEHNT AB statt still zu verwerfen: im Gespraech ist die Rueckfrage
 * moeglich, und ein verschluckter Wert ist fuer den Athleten von einem
 * Fehler nicht zu unterscheiden — dieselbe Regel wie in healthLogTool.
 */
export function pruefeMorgenCheck(e: MorgenCheckEingabe): MorgenCheckPruefung {
  const items: Array<[string, number | undefined]> = [
    ["Muedigkeit", e.muedigkeit],
    ["Muskelkater", e.muskelkater],
    ["Stress", e.stress],
    ["Motivation", e.motivation],
  ];
  for (const [name, wert] of items) {
    if (wert == null) continue;
    if (!istItem(wert)) {
      return {
        ok: false,
        fehler: `${wert} fuer ${name} passt nicht auf die Skala (erwartet eine ganze Zahl von ${ITEM_MIN} bis ${ITEM_MAX}). Frag nochmal nach, bevor ich das eintrage.`,
      };
    }
  }
  if (e.cmjCm != null) {
    const c = e.cmjCm;
    if (typeof c !== "number" || !Number.isFinite(c) || c < CMJ_MIN_CM || c > CMJ_MAX_CM) {
      return {
        ok: false,
        fehler: `${e.cmjCm} cm Sprunghoehe ist unplausibel (erwartet ${CMJ_MIN_CM} bis ${CMJ_MAX_CM} cm). Frag nochmal nach.`,
      };
    }
  }

  const check: MorgenCheck = {};
  if (istItem(e.muedigkeit)) check.muedigkeit = e.muedigkeit;
  if (istItem(e.muskelkater)) check.muskelkater = e.muskelkater;
  if (istItem(e.motivation)) check.motivation = e.motivation;
  if (e.cmjCm != null) check.cmjCm = e.cmjCm;

  return { ok: true, check, stressScore: stressAusItem(e.stress) };
}

/** Mindestzahl Vergleichstage, bevor eine Sprunghoehen-Norm etwas aussagt. */
export const CMJ_MIN_TAGE = 5;

/**
 * Sprunghoehe gegen die eigene Norm — Abweichung in Prozent.
 *
 * OHNE Schwelle, absichtlich: "Keine universelle X-Prozent-Grenze ohne eigene
 * Validierung" (16.4.6). Der Wert wird berichtet, damit der Coach ihn
 * einordnen kann; er loest von sich aus nichts aus.
 */
export function cmjAbweichung(
  heute: number | null | undefined,
  vortage: Array<number | null | undefined>,
): { abweichungPct: number; normCm: number } | null {
  if (typeof heute !== "number" || !Number.isFinite(heute) || heute <= 0) return null;
  const werte = vortage.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
  );
  if (werte.length < CMJ_MIN_TAGE) return null;
  const norm = werte.reduce((a, b) => a + b, 0) / werte.length;
  if (norm <= 0) return null;
  return {
    abweichungPct: Math.round(((heute - norm) / norm) * 1000) / 10,
    normCm: Math.round(norm * 10) / 10,
  };
}
