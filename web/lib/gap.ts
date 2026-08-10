/**
 * Steigungsbereinigte Laufpace (Grade Adjusted Pace) — Grundlage fuer
 * Abschnitt 7.3 (Pacing je Streckenabschnitt) und fuer die Zeitachse, auf der
 * Abschnitt 13.5 seine Verpflegungszeitpunkte verteilt.
 *
 * QUELLE: Minetti AE, Moia C, Roi GS, Susta D, Ferretti G. "Energy cost of
 * walking and running at extreme uphill and downhill slopes." J Appl Physiol
 * 93:1039-1046, 2002. Gemessener Steigungsbereich -0.45 bis +0.45.
 *
 * GEGENGEPRUEFT (nicht uebernommen): Das Polynom reproduziert die im selben
 * Paper unabhaengig berichteten MESSWERTE — 3.40 J/kg/m in der Ebene, Minimum
 * 1.73 bei -20 %, 3.92 bei -45 % — auf 3-6 % genau, und sein Minimum liegt bei
 * -18.1 % (Paper: -20 %). Ein vertauschtes Vorzeichen oder ein falscher
 * Koeffizient wuerde diese Uebereinstimmung sofort zerstoeren. Der Test dazu
 * steht in der Verifikation und gehoert dort hin: er ist die einzige Pruefung,
 * die einen Tippfehler in einer dieser sechs Zahlen ueberhaupt bemerken kann.
 */

/** Gemessener Bereich des Polynoms. Ausserhalb ist es nicht ungenau, sondern falsch. */
export const GRAD_MIN = -0.45;
export const GRAD_MAX = 0.45;

/**
 * Metabolische Kosten des Laufens in J/(kg·m).
 * i = Steigung als Bruch (Hoehe / HORIZONTALdistanz, also Tangens).
 */
export function laufkosten(i: number): number {
  return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6;
}

/**
 * Kosten in der Ebene laut DEMSELBEN Polynom, exakt 3.6.
 *
 * Bewusst NICHT der gemessene Wert 3.40: normierte man auf 3.40, ergaebe eine
 * kerzengerade flache Strecke einen Faktor von 1.059 — also eine 5.9-%-
 * "Steigungskorrektur" auf einer Strecke ohne jede Steigung. Die Normierung
 * muss aus derselben Kurve kommen wie der Zaehler.
 */
const KOSTEN_FLACH = laufkosten(0);

/**
 * Wie viel anstrengender als die Ebene. >1 bergauf, <1 bergab.
 * Ausserhalb des gemessenen Bereichs wird gedeckelt — unterhalb -63.5 % wuerde
 * das Polynom sonst NEGATIVE Kosten liefern (nachgerechnet), also eine negative
 * Zielpace.
 */
export function anstrengungsfaktor(gradient: number): number {
  const i = Math.min(GRAD_MAX, Math.max(GRAD_MIN, gradient));
  return laufkosten(i) / KOSTEN_FLACH;
}

/**
 * Bergab-Deckel — NUR fuer Pacing-Vorgaben, nicht fuer die Fueling-Einteilung.
 *
 * Minetti et al. vergleichen im selben Paper ihre Vorhersage mit echten
 * Bergrennen: bergauf passt sie (Vorhersage/Messung 0.950 ± 0.130), bergab
 * ueberschaetzt sie die reale Rennleistung um den Faktor 3.446 ± 1.324 — das
 * schreiben die Autoren selbst. Eine ungedeckelte Bergab-Zielpace waere fuer
 * einen Athleten schlicht nicht laufbar.
 *
 * Der Deckelwert selbst ist eine bewusste Konstruktionsentscheidung, KEINE
 * Literaturzahl. Deshalb steht er hier benannt und begruendet statt inline.
 */
export const BERGAB_DECKEL_GRADIENT = -0.1;
const BERGAB_DECKEL = anstrengungsfaktor(BERGAB_DECKEL_GRADIENT);

/** Faktor fuer eine Zielpace-Vorgabe: wie oben, aber bergab gedeckelt. */
export function pacingFaktor(gradient: number): number {
  return Math.max(BERGAB_DECKEL, anstrengungsfaktor(gradient));
}

/**
 * Auf 5 s/km runden.
 *
 * Abschnitt 7.3 verlangt ausdruecklich, keine Uebergenauigkeit vorzutaeuschen,
 * und die Groessenordnung dafuer ist belegt: Minettis eigene Standard-
 * abweichungen liegen bei ±21 % (bei -20 %) bzw. ±9 % (bei +45 %). Eine
 * sekundengenaue Vorgabe waere zwei Groessenordnungen genauer, als das Modell
 * hergibt.
 */
export function rundeAufFuenfSekunden(sekProKm: number): number {
  return Math.round(sekProKm / 5) * 5;
}

/** "5:20" aus Sekunden pro Kilometer. */
export function paceText(sekProKm: number): string {
  const s = Math.max(0, Math.round(sekProKm));
  const min = Math.floor(s / 60);
  const rest = s % 60;
  return `${min}:${String(rest).padStart(2, "0")}`;
}

/**
 * Zielpace-BAND fuer einen Abschnitt, in Sekunden pro Kilometer.
 *
 * Bewusst ein Band und kein Punktwert — siehe rundeAufFuenfSekunden. Die Breite
 * (±10 s/km) ist eine Konstruktionsentscheidung: eng genug, um steuernd zu
 * sein, breit genug, um nicht so zu tun, als waere die Sekunde gemeint.
 */
export function zielpaceBand(flachSekProKm: number, gradient: number): { vonSek: number; bisSek: number; text: string } {
  const mitte = flachSekProKm * pacingFaktor(gradient);
  const vonSek = rundeAufFuenfSekunden(mitte - 10);
  const bisSek = rundeAufFuenfSekunden(mitte + 10);
  return { vonSek, bisSek, text: `${paceText(vonSek)}-${paceText(bisSek)}/km` };
}

/**
 * Gilt dieses Modell fuer die Sportart?
 *
 * NUR Laufen. Der Grund ist nicht Bequemlichkeit, sondern steht im Paper:
 * Minetti et al. stellen fest, dass die Kosten pro Meter beim Laufen "quite
 * constant at all running speeds within every single gradient" sind, und nennen
 * das ausdruecklich eine Besonderheit des Laufens. Genau deshalb darf man Pace
 * mit einem reinen Steigungsfaktor multiplizieren.
 *
 * Beim RAD gilt das nicht: der Luftwiderstand skaliert mit v³, die Kosten pro
 * Meter haengen also stark von der Geschwindigkeit ab — ein steigungs-
 * abhaengiger Faktor allein kann das prinzipiell nicht abbilden. Dazu kommt,
 * dass man bergab gar nicht tritt, womit eine "steigungsbereinigte
 * Geschwindigkeit" undefiniert waere. Fuers Rad ist Watt die Steuergroesse —
 * die kennt das Projekt bereits (performanceSettings.ftpWatts).
 */
export function gapGiltFuer(sport: string): boolean {
  return sport === "laufsport" || sport === "triathlon" || sport === "hyrox";
}
