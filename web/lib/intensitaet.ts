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

import type { Level } from "./framework";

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
 * nicht: Abschnitt 1.1 sagt woertlich "Anknuepfung an die bereits bestehende
 * '1 HIT-/Schwelleneinheit pro LIT-Woche'-Regel oben — bei Volumen unter der
 * Fundament-Schwelle auf 2 unterschiedliche Qualitaetsreize/Woche angehoben".
 * R-51 ERSETZT die Regel also nicht, es hebt sie an.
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
  opts: { hartTageMax?: number } = {},
): { min: number; max: number } {
  const iv = intensitaetsverteilung(wochenstunden, level);
  // Greift R-51 nicht (Einsteiger, kein hinterlegtes Volumen), gibt es keine
  // belastbare Untergrenze — dann bleibt es beim Zyklus-Budget allein.
  const min = iv.gilt ? iv.reize : 0;
  // R-83 (Masters), 1.3 Punkt 2: "harte-Tage-Ceiling 1-2/Woche". Das Zyklus-Budget
  // (1 harte Einheit je LIT-Woche) ist die Regel fuer alle; fuer einen Athleten ab
  // ~45 Jahren ist die Obergrenze ausdruecklich 2 — mit 72 h Abstand, das prueft
  // Check 10. Ohne diese Zeile meldete Check 6 jedem Masters-Athleten mit zwei
  // harten Tagen "die Zyklus-Woche traegt 1" als Warnung, in jedes Gespraech
  // hinein, gegen eine Zahl, die sein eigener Regelblock erlaubt (Audit 10.11.2026, F7).
  return { min, max: Math.max(zyklusBudget, opts.hartTageMax ?? 0, min) };
}

export function intensitaetsverteilung(
  wochenstunden: number | null | undefined,
  level: Level,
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

  return {
    reize,
    verhaeltnis: stufe.verhaeltnis,
    begruendung:
      `Bei ${wochenstunden} h/Woche: ${reize} qualitativ unterschiedliche${reize === 1 ? "r Reiz" : " Reize"} zwischen Z3 und Z5, ` +
      `der Rest locker. Das ergibt rund ${stufe.verhaeltnis} (${stufe.einordnung}). ` +
      `Die ANZAHL ist die Vorgabe, das Verhaeltnis nur ihre Folge — 80:20 stammt aus Studien mit 15-25 h/Woche und ist kein Fixwert (R-51).`,
    gilt: true,
  };
}
