// Wie ein gespeicherter Ruhepuls zustande kam — EINE Definition fuer das
// ganze Projekt (Schema, Sync, Dashboard, /analytics, Ueberlastungspruefung).
//
// WARUM DAS EIN EIGENES MODUL IST: Der Wert wird an fuenf Stellen geschrieben
// und an vier gelesen. Als Zeichenkette an jeder Stelle einzeln haette er
// genau das getan, was hier schon einmal passiert ist — auseinanderdriften.
// Dieses Modul hat bewusst keine Importe, damit es auch die reinen
// Rechenmodule (analyticsReadiness, readiness) nutzen koennen.

/** Der eigene, gerechnete Ruhepuls eines Geraets (Garmin, WHOOP, Apple Health). */
export const RHR_DEVICE = "device";

/**
 * Unsere Naeherung: das Tagesminimum der Herzfrequenzkurve.
 *
 * Sie ist NICHT dasselbe wie ein Ruhepuls — ein einzelner Ausreisser nach
 * unten druckt sie, und an echten Produktionsdaten liegt sie 4-6 bpm unter
 * Garmins eigenem Wert. Als Lueckenfueller brauchbar, als Bestandteil einer
 * Baseline neben echten Werten ist sie die Ursache eines belegten Fehlers
 * (siehe db/schema.ts, health_metrics.resting_hr_method).
 */
export const RHR_ESTIMATED = "estimated_min_hr";

/**
 * Vom Athleten selbst eingetragen (log_health_metric, /profil).
 *
 * Eine eigene Gruppe, weil unbekannt ist, WIE er gemessen hat (morgens im
 * Liegen? aus einer App abgelesen?) — mit Garmins gerechnetem Wert ist das
 * nicht vergleichbar. Der Grund fuer eine eigene Konstante statt `null`:
 * ohne sie fiel ein handgetippter Wert in denselben Topf wie der Altbestand
 * ohne Angabe, und die Trainingsbereitschaft konnte nicht erklaeren, WARUM
 * sie den Ruhepuls an diesem Tag nicht vergleicht.
 */
export const RHR_MANUAL = "manual";

/**
 * Polars naechtlicher Durchschnittspuls (Nightly Recharge `heart_rate_avg`).
 *
 * Eine eigene Gruppe, weil es KEIN Ruhepuls im selben Sinn ist: Polar mittelt
 * laut eigener Spezifikation ueber "a 4-hour period starting at 30 minutes
 * after falling asleep" — ein echter Messwert, aber systematisch anders als
 * Garmins gerechneter Tageswert. Ohne diese Kennung landeten Polar- und
 * Garmin-Tage in derselben Baseline, und das ist exakt der Fehler, der am
 * 03.08. eine Trainingsbereitschaft von 8/100 erzeugt hat (damals durch zwei
 * Ruhepuls-Definitionen aus derselben Quelle).
 *
 * Polars `physical-info.resting_heart_rate` waere kein besserer Kandidat: das
 * ist eine Profileinstellung neben Geburtstag und Maximalpuls, kein Tageswert.
 */
export const RHR_POLAR_NIGHTLY = "polar_nightly_avg";

/**
 * Suuntos Minimalpuls waehrend der Nacht (24/7-Schlafprobe `HRMin`).
 *
 * Wieder eine eigene Gruppe, und zwar aus zwei Gruenden. Erstens ist es ein
 * MINIMUM ueber ein Schlaffenster, nicht Garmins gerechneter Tageswert und
 * auch nicht Polars 4-Stunden-Mittel — drei verschiedene Groessen unter
 * demselben Namen. Zweitens hat dieses Projekt schon zweimal teuer gelernt,
 * was passiert, wenn zwei Definitionen in dieselbe Baseline geraten (zuletzt
 * eine Trainingsbereitschaft von 8/100 aus einem reinen Methodenwechsel).
 *
 * Ein Minimum liegt systematisch unter einem Mittel — die Verwechslung waere
 * hier also nicht zufaellig, sondern gerichtet, und genau solche Verschiebungen
 * sieht die Z-Wert-Rechnung als echte Erholungsaenderung.
 *
 * Suuntos `HRAvg` waere die naehere Entsprechung zu Polar, ist aber ebenfalls
 * nicht mit Garmin vergleichbar; genommen wird `HRMin`, weil es der klassischen
 * Ruhepuls-Definition am naechsten kommt.
 */
export const RHR_SUUNTO_SLEEP_MIN = "suunto_sleep_min";

/**
 * Duerfen zwei Tage in derselben Baseline stehen?
 *
 * Streng: nur gleiche Methode. `null` (Altbestand, WHOOP, Apple Health,
 * manuell) bildet eine eigene Gruppe — das ist die sichere Richtung. Fuer
 * eine Quelle, die IMMER null schreibt, ist die Reihe damit in sich
 * konsistent und die Z-Werte stimmen; nur die gemischte Reihe verliert
 * Vergleichstage, und genau die war kaputt.
 */
export function gleicheRhrMethode(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? null) === (b ?? null);
}
