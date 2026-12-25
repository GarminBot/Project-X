/**
 * Wie viele Testprozesse nebeneinander laufen (tests/lauf.mjs).
 *
 * Ein Kern bleibt fuer den Rest des Rechners frei, wie Node es selbst haelt. Dazu zaehlt der freie Speicher:
 * ein Testprozess braucht in der Spitze rund 220 MB, und 600 MB sollen uebrig bleiben. Auf einem vollen
 * Rechner brachen schon ganze Dateien mit "out of memory" ab. Drei nebeneinander gehen immer.
 */
export function spuren(kerne, freiMb) {
  return Math.min(kerne - 1, Math.max(3, Math.floor((freiMb - 600) / 220)));
}
