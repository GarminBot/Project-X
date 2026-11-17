/**
 * R-51 — volumenabhaengige Intensitaetsverteilung (Framework 1.1).
 *
 * "Seilers 80/20 wurde an Hochvolumen-Elitepopulationen (15-25h+/Woche)
 * beobachtet - kein universeller Fixwert. Wenn ein Athlet unabhaengig vom
 * Gesamtvolumen eine FIXE MINDESTANZAHL qualitativ hochwertiger Reize braucht,
 * wird dieser fixe Anteil bei sinkendem Gesamtvolumen automatisch zu einem
 * groesseren Prozentsatz - mathematisch zwingend."
 *
 * DIE STEUERGROESSE IST DIE ANZAHL, NICHT DER PROZENTSATZ. Das Dokument sagt
 * das ausdruecklich: "Statt die Prozentzahl direkt vorzugeben, wird die
 * Mindestanzahl qualitativ unterschiedlicher Reize/Woche gesteuert ... Die
 * Prozentverteilung in der Tabelle ist die KONSEQUENZ dieser fixen
 * Mindestanzahl bei sinkendem Volumen, nicht ein separat vorgegebener
 * Zielwert."
 *
 * Deshalb liefert diese Datei beides, aber in der richtigen Rolle: `reize` ist
 * die Vorgabe, `verhaeltnis` nur die Einordnung dazu.
 *
 * STATUS laut Dokument: "Heuristik, keine validierte Formel" — analog zu
 * anderen duenn belegten Feinsteuerungen im Framework, mit Kalibrierungsbedarf
 * anhand echter Athletendaten. Der Floor bei 65:35 ist ausdruecklich eine
 * Untergrenze: darunter fehlt Evidenz, und in derselben Quelle (Stoeggl &
 * Sperlich) schnitt das schwellenlastige Muster nachweislich SCHLECHTER ab als
 * polarisiert. Weiter absenken waere also nicht nur unbelegt, sondern gegen die
 * Datenlage.
 */

import type { Level, Sport } from "./framework";
import { mitAusdauerkern } from "./grundmodell";

/**
 * Was als QUALITAETSREIZ zaehlt — die Steuergroesse von R-51.
 *
 * Diese Menge stand viermal fast wortgleich im Code (skeleton.ts HART,
 * mehrsport.ts HART, planSanity.ts HARTE_TYPEN und QUALITAETSREIZ). Sie gehoert
 * hierher, weil dieses Modul definiert, WAS ein Qualitaetsreiz ist und wie
 * viele davon eine Woche traegt; alle anderen Stellen zaehlen nur noch.
 *
 * LIT und Kraft stehen bewusst NICHT darin. 16.4.4 sagt es fuer den MX-Fall
 * ausdruecklich: "LIT/Kraft-Einheiten werden vom HIT-Kontingent NICHT erfasst".
 * Genau daran haengt, dass die Zwischentage eines MX-Athleten das Kontingent
 * nicht belasten und deshalb auch nicht gestrichen werden muessen.
 */
export const QUALITAET_SESSION_TYPEN: ReadonlySet<string> = new Set(["hit", "schwelle"]);

export type Intensitaetsverteilung = {
  /** Mindestanzahl qualitativ UNTERSCHIEDLICHER Reize (Z3-Z5) pro Woche. */
  reize: number;
  /** Nur zur Einordnung — nicht die Steuergroesse. */
  verhaeltnis: string;
  /** Woher die Zahl kommt, in einem Satz fuer den Coach. */
  begruendung: string;
  /** Greift R-51 ueberhaupt? Bei Einsteigern nicht (R-03). */
  gilt: boolean;
};

/**
 * Die Tabelle aus Abschnitt 1.1, von oben nach unten geprueft.
 *
 * Die Grenzen sind die des Dokuments (>8-10h / 6-8h / 4-6h / <4h). Wo es eine
 * Spanne nennt ("8-10h"), nehmen wir die untere Grenze — sonst faellt ein
 * Athlet mit 9 h in keine Zeile.
 */
const STUFEN = [
  { abStunden: 8, verhaeltnis: "80:20", einordnung: "nahe an der Ursprungsevidenz (Seiler)" },
  { abStunden: 6, verhaeltnis: "75:25", einordnung: "leichte Verschiebung, noch im validierten Bereich" },
  { abStunden: 4, verhaeltnis: "70:30", einordnung: "deckt sich mit dem Pyramidal-Modell (70-20-10)" },
  { abStunden: 0, verhaeltnis: "65:35", einordnung: "Floor — nicht weiter absenken, darunter fehlt Evidenz" },
] as const;

/** Unterhalb dieser Wochenstunden gilt die angehobene Mindestanzahl. */
export const FUNDAMENT_SCHWELLE_STUNDEN = 6;

/** Was das Dokument als Mindestanzahl nennt: 1 im Normalfall, 2 bei niedrigem Volumen. */
export const REIZE_NORMAL = 1;
export const REIZE_NIEDRIGES_VOLUMEN = 2;

/**
 * Wie viele Qualitaetsreize diese Woche tragen soll — Unter- UND Obergrenze.
 *
 * DER SCHEINBARE WIDERSPRUCH, UND WIE DAS DOKUMENT IHN AUFLOEST. Das
 * Zyklus-Budget (`hartBudget`) gibt einer LIT-Woche EINE harte Einheit,
 * R-51 verlangt bei niedrigem Volumen ZWEI. Nebeneinandergelegt sieht das aus
 * wie ein Konflikt zwischen zwei Regeln desselben Dokuments — ist es aber
 * nicht: Abschnitt 1.1 sagte bis zum 17.11.2026 woertlich "Anknuepfung an die
 * bereits bestehende '1 HIT-/Schwelleneinheit pro LIT-Woche'-Regel oben — bei
 * Volumen unter der Fundament-Schwelle auf 2 unterschiedliche Qualitaetsreize/Woche
 * angehoben". R-51 ERSETZT die Regel also nicht, es hebt sie an. Seither steht in 1.1
 * der Katalog nach Wochenstunden (katalogZeile unten), der fuer die Sportarten mit
 * Ausdauerkern ohne Blockwoche gilt; fuer die uebrigen bleibt diese Herleitung.
 *
 * Daraus folgt beides: die Untergrenze ist R-51s Mindestanzahl, und die
 * Obergrenze ist das Zyklus-Budget — aber nie kleiner als die Untergrenze,
 * sonst waere eine Woche gleichzeitig zu voll und zu leer.
 *
 * BEFUND IM BESTAND, den diese Funktion mitbehebt: `kontingent()` in
 * lib/mehrsport.ts kannte R-51 nicht und meldete einem Mehrsport-Athleten mit
 * 4 h/Woche "2 harte Einheiten — die Woche traegt 1" als Warnung. Ein
 * Fehlalarm gegen genau die Anzahl, die R-51 fuer ihn vorschreibt.
 */
export function reizFenster(
  wochenstunden: number | null | undefined,
  level: Level,
  zyklusBudget: number,
  opts: {
    hartTageMax?: number;
    sport: Sport | string | null | undefined;
    /**
     * Gilt in dieser Woche das Blockmodell (lib/grundmodell.ts blockmodellAm)? Dann das
     * Zyklus-Budget statt des Katalogs — auch fuer Rad/MTB in einer vereinbarten Blockphase.
     * Fehlt = das Grundmodell der Sportart.
     */
    blockmodell?: boolean;
    /**
     * Ist der Double-Threshold-Tag frei (lib/steuergroessen.ts)? false = ueber 10 h hoechstens drei
     * Reize, der vierte gibt es nur als Double-Threshold-Tag. Fehlt = wie bisher (vier).
     */
    doubleThreshold?: boolean;
  },
): { min: number; max: number } {
  // Im Typ Pflicht; zur Laufzeit nachsichtig (Aufrufer ohne TypeScript, alte Tests).
  const iv = intensitaetsverteilung(wochenstunden, level, opts?.sport, { hartTageMax: opts?.hartTageMax, blockmodell: opts?.blockmodell });
  if (iv.gilt && mitAusdauerkern(opts?.sport) && !opts?.blockmodell) {
    const f = katalogFenster(wochenstunden, iv.reize, zyklusBudget, opts?.hartTageMax);
    return opts?.doubleThreshold === false && f.max > 3 ? { min: Math.min(f.min, 3), max: Math.max(3, zyklusBudget) } : f;
  }
  // Greift R-51 nicht (Einsteiger, kein hinterlegtes Volumen), gibt es keine
  // belastbare Untergrenze — dann bleibt es beim Zyklus-Budget allein.
  const min = iv.gilt ? iv.reize : 0;
  // R-83 (Masters), 1.3 Punkt 2: "harte-Tage-Ceiling 1-2/Woche". Das Zyklus-Budget
  // (1 harte Einheit je LIT-Woche) ist die Regel fuer alle; fuer einen Athleten ab
  // ~45 Jahren ist die Obergrenze ausdruecklich 2 — mit 72 h Abstand, das prueft
  // Check 10. Ohne diese Zeile meldete Check 6 jedem Masters-Athleten mit zwei
  // harten Tagen "die Zyklus-Woche traegt 1" als Warnung, in jedes Gespraech
  // hinein, gegen eine Zahl, die sein eigener Regelblock erlaubt (Audit 10.11.2026, F7).
  return { min, max: Math.max(zyklusBudget, opts?.hartTageMax ?? 0, min) };
}

export function intensitaetsverteilung(
  wochenstunden: number | null | undefined,
  level: Level,
  sport: Sport | string | null | undefined,
  /**
   * hartTageMax — Masters (R-83): hoechstens so viele harte Tage, die Zahl und der Text des
   * Katalogs richten sich danach. blockmodell — Rad/MTB in einer vereinbarten Blockphase: dann
   * die Verteilung des Blockmodells statt des Katalogs (lib/grundmodell.ts blockmodellAm).
   */
  opts: {
    hartTageMax?: number;
    blockmodell?: boolean;
    /** Wofuer der Deckel gilt, im Text («Ab 45», «Bei langsamer Erholung», lib/erholungsfaehigkeit.ts). Fehlt = «Ab 45». */
    deckelGrund?: string;
  } = {},
): Intensitaetsverteilung {
  // R-03: fuer Einsteiger gilt R-51 ausdruecklich NICHT ("kein Block-Zyklus,
  // keine Intensitaets-Feinsteuerung dieser Art fuer Einsteiger"). Sie brauchen
  // zuerst ein aerobes Fundament, und eine angehobene Reizzahl waere dort das
  // Gegenteil von hilfreich.
  if (level === "einsteiger") {
    return {
      reize: REIZE_NORMAL,
      verhaeltnis: "80:20",
      begruendung:
        "Einsteiger: R-51 gilt hier nicht (R-03). Erst das aerobe Fundament, keine volumenabhaengige Feinsteuerung.",
      gilt: false,
    };
  }

  // Sportarten mit Ausdauerkern: der Reiz-Mindestkatalog nach Wochenstunden (siehe unten).
  if (mitAusdauerkern(sport) && !opts?.blockmodell) return katalogVerteilung(wochenstunden, opts?.hartTageMax, opts?.deckelGrund);

  // Kein oder offenes Wochenziel (0 heisst "der Coach bestimmt", null heisst
  // "nie gefragt"). Dann gibt es keine Volumenbasis — und eine erfundene waere
  // schlechter als der bisherige Standardwert.
  if (wochenstunden == null || wochenstunden <= 0) {
    return {
      reize: REIZE_NORMAL,
      verhaeltnis: "80:20",
      begruendung:
        "Kein Wochenvolumen hinterlegt — es bleibt beim klassischen Richtwert. Frag nach den verfuegbaren Wochenstunden, dann laesst sich die Verteilung passend setzen (R-51).",
      gilt: false,
    };
  }

  const stufe = STUFEN.find((s) => wochenstunden >= s.abStunden) ?? STUFEN[STUFEN.length - 1];
  const reize = wochenstunden < FUNDAMENT_SCHWELLE_STUNDEN ? REIZE_NIEDRIGES_VOLUMEN : REIZE_NORMAL;

  // ── DER SATZ, DEN DER COACH NACHSPRACH (Audit Erich 10.11.2026, F3) ──────
  //
  // Hier stand "Das ergibt rund 80:20 … die ANZAHL ist die Vorgabe, das Verhaeltnis
  // nur ihre Folge". Gerechnet stimmt das nicht: ein Reiz von 25 Minuten ist bei
  // 8.5 Wochenstunden etwa 5 % der Zeit. Der Coach hat den Satz am 10.11. fast
  // woertlich wiederholt ("ein Reiz pro Woche derselben Logik"), um zu begruenden,
  // warum es nicht mehr gab. Jetzt steht da, was die Zahl IST (eine Untergrenze),
  // was die Tabelle nennt (einen Richtwert, dessen Bezugsgroesse das Dokument
  // offenlaesst) und was der Coach nicht daraus machen darf. Die Zahlen selbst —
  // 1 ab 6 h, 2 darunter — sind unveraendert.
  return {
    reize,
    verhaeltnis: stufe.verhaeltnis,
    begruendung:
      `Bei ${wochenstunden} h/Woche: mindestens ${reize} qualitativ unterschiedliche${reize === 1 ? "r Reiz" : " Reize"} zwischen Z3 und Z5 je Woche, ` +
      `der Rest locker. Das ist die UNTERGRENZE, kein Ziel — wie viele die Woche hoechstens traegt, steht im Wochenvertrag. ` +
      `Richtwert der Tabelle fuer dieses Volumen: ${stufe.verhaeltnis} (${stufe.einordnung}). Ob damit Einheiten oder Minuten gemeint sind, legt das Dokument nicht fest: ` +
      `als Anteil der EINHEITEN kommt die Mindestzahl in die Naehe, als Anteil der TRAININGSZEIT bleibt sie ein einstelliger Prozentwert. ` +
      `Sag deshalb nie, die Mindestzahl "ergebe" ${stufe.verhaeltnis} oder entspreche den Studien (sie stammen aus 15-25 h/Woche), ` +
      `und nenne die Groesse, von der du sprichst. Was tatsaechlich ueber der Schwelle lag, steht gemessen im Block "## Reiz-Bilanz" (R-51).`,
    gilt: true,
  };
}

// ── DER REIZ-MINDESTKATALOG NACH WOCHENSTUNDEN ──────────────────────────────
//
// Fynns Delta vom 14.11.2026 (die Nummer kommt mit dem Register): fuer Sportarten mit
// Ausdauerkern (lib/grundmodell.ts) brauchen Amateur und Elite DIESELBEN Reizarten; die Zahl
// folgt dem Volumen, nicht dem Level. Er ersetzt die Widersprueche zwischen "1 HIT je
// LIT-Woche", der Amateur-Tabelle Laufsport ("1x Schwelle") und "2 Reize bei niedrigem
// Volumen". Die Zahlen sind Mindestwerte; die Obergrenze setzen Erholung, der Abstand harter
// Tage (lib/harteTage.ts) und bei Masters die zwei harten Tage.
//
//   unter 6 h     2   1x Schwelle und 1x VO2max oder wettkampfspezifisch, im Wechsel
//   6 bis 10 h    2-3 1-2x Schwelle (Formate wechseln) und 1x VO2max oder wettkampfspezifisch
//   ueber 10 h    3   2x Schwelle und 1x VO2max oder wettkampfspezifisch
//
// Ohne Wochenstunden gilt die kleinste Zeile: jede Zeile verlangt mindestens zwei. Einsteiger
// behalten ihre lineare Progression (oben, vor diesem Katalog).

export type KatalogZeile = { min: number; max: number; zusammensetzung: string };

/** Die Zeilen von oben nach unten: ueber 10 h, ab 6 h, darunter (die Grenzen stehen in katalogZeile). */
export const MINDESTKATALOG: readonly KatalogZeile[] = [
  // "3 (+1)": der vierte ist ein Double-Threshold-Tag (zwei Schwelleneinheiten am selben Tag),
  // der im Wochenvertrag als zwei Zeilen zaehlt — nur mit mindestens drei Jahren Trainingsalter
  // und sicherer Steuerung (Fynns Delta, B.2).
  { min: 3, max: 4, zusammensetzung: "2x Schwelle und 1x VO2max oder wettkampfspezifisch; ein Double-Threshold-Tag (zwei Schwelleneinheiten am selben Tag) nur mit mindestens drei Jahren Trainingsalter und sicherer Steuerung (Laktat oder bewaehrte Zonen)" },
  { min: 2, max: 3, zusammensetzung: "1-2x Schwelle (Formate wechseln) und 1x VO2max oder wettkampfspezifisch" },
  { min: 2, max: 2, zusammensetzung: "1x Schwelle und 1x VO2max oder wettkampfspezifisch, im Wechsel ueber zwei Wochen" },
];

/** Die Zeile fuer diese Wochenstunden — ohne Angabe die kleinste. */
export function katalogZeile(wochenstunden: number | null | undefined): KatalogZeile {
  const h = typeof wochenstunden === "number" && wochenstunden > 0 ? wochenstunden : 0;
  if (h > 10) return MINDESTKATALOG[0];
  if (h >= 6) return MINDESTKATALOG[1];
  return MINDESTKATALOG[2];
}

function katalogVerteilung(wochenstunden: number | null | undefined, hartTageMax?: number, deckelGrund = "Ab 45"): Intensitaetsverteilung {
  const zeile = katalogZeile(wochenstunden);
  const h = typeof wochenstunden === "number" && wochenstunden > 0 ? wochenstunden : null;
  const stufe = STUFEN.find((s) => (h ?? 0) >= s.abStunden) ?? STUFEN[STUFEN.length - 1];
  // Masters: hoechstens zwei harte Tage (Fynns Delta B.2, "Modifikatoren"). Vorher stand hier fuer
  // einen 52-Jaehrigen mit 12 h "3 Qualitaetsreize … UNTERGRENZE", in der Masters-Zeile darunter
  // "hoechstens 2" (Pruefer-Befund 16.11.2026).
  const max = hartTageMax != null ? Math.min(zeile.max, hartTageMax) : zeile.max;
  const min = Math.min(zeile.min, max);
  const spanne = min === max ? `${min}` : `${min}-${max}`;
  const gedeckelt =
    hartTageMax != null && zeile.max > hartTageMax
      ? ` ${deckelGrund} hoechstens ${hartTageMax} harte Tage: ein weiterer Reiz hoechstens als kurzer Sub-Schwellen-Block (90-95 % LT2, hoechstens 20 Min Arbeitszeit) in einer lockeren Einheit, als lockere Einheit eingetragen — er zaehlt nicht als harter Tag.`
      : "";
  return {
    reize: min,
    verhaeltnis: stufe.verhaeltnis,
    begruendung:
      `${h != null ? `Bei ${h} h/Woche` : "Ohne hinterlegte Wochenstunden (kleinste Zeile)"}: ${spanne} Qualitaetsreize je Woche, jede Woche, ` +
      `zusammengesetzt aus ${zeile.zusammensetzung}; der Rest locker. Dazu jede Woche Steigerungen oder kurze Antritte in einer lockeren Einheit` +
      `${h != null && h >= 6 ? ", und alle zwei Wochen eine lange Einheit mit Belastungsbloecken in der zweiten Haelfte" : ""}. ` +
      `Das ist die UNTERGRENZE, kein Ziel; wie viele die Woche hoechstens traegt, steht im Wochenvertrag, und der Abstand harter Tage geht vor. ` +
      `Ein Reiz zaehlt erst ab der Mindestdosis. Sag nie, die Zahl "ergebe" ${stufe.verhaeltnis} oder entspreche den Studien (sie stammen aus 15-25 h/Woche). ` +
      `Was tatsaechlich ueber der Schwelle lag, steht gemessen im Block "## Reiz-Bilanz".` +
      gedeckelt +
      // Jede Zeile verlangt mindestens zwei — die Untergrenze ist also auch ohne Stunden richtig,
      // die Obergrenze und die Zusammensetzung nicht.
      `${h == null ? " Frag nach den verfuegbaren Wochenstunden, dann steht hier die passende Zeile." : ""}`,
    gilt: true,
  };
}

/**
 * Das Fenster einer Woche fuer eine Sportart mit Ausdauerkern: unten die Zeile des Katalogs,
 * oben ihre Spanne (eine Blockwoche gibt es fuer diese Sportarten nicht). Masters behalten hoechstens
 * zwei harte Tage (ausser in der Blockwoche, die ihre eigene Masters-Regel hat): ein dritter
 * Reiz waere dort nur eine kurze Sub-Schwelle, die nicht als harter Tag zaehlt.
 */
function katalogFenster(wochenstunden: number | null | undefined, min: number, zyklusBudget: number, hartTageMax: number | undefined): { min: number; max: number } {
  let max = Math.max(katalogZeile(wochenstunden).max, min, zyklusBudget);
  let unten = min;
  if (hartTageMax != null && zyklusBudget <= 1) {
    max = Math.min(max, hartTageMax);
    unten = Math.min(unten, max);
  }
  return { min: unten, max };
}
