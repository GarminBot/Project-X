// Zonentabellen und Umrechnung zwischen den Steuergroessen — die Grundlage der
// Fallback-Kette in lib/uhr/abbildung.ts.
//
// WARUM HIER UND NICHT IM BAUTEIL: PCT_LTHR lag in
// components/analytics/klartext/ZonenHeute.tsx und wurde von dort in den
// Zonenrechner importiert. Ein .tsx-Modul laesst sich aus lib/ nicht laden,
// ohne JSX in die Serverlogik zu ziehen (und der Test-Loader kann kein JSX).
// Jetzt liegt die Tabelle hier, beide Bauteile lesen sie von hier — eine
// Regel, drei Stellen, keine Kopie.
//
// WARUM UEBER ZONEN UND NICHT UEBER DEN PROZENTSATZ: Puls verhaelt sich nicht
// linear zur Leistung (55 % FTP sind nicht 55 % LTHR, sondern eher 70-75 %).
// Die beiden Zonentabellen sind die kalibrierten Entsprechungen — Coggan fuer
// Watt, %LTHR fuer Puls. Umgerechnet wird deshalb ZONE zu ZONE: das Watt-Band
// wird in seine Zonen eingeordnet, und das Puls-Band ist der Bereich
// derselben Zonen in %LTHR. Grob, aber ehrlich — und jede Umrechnung wird
// dem Athleten als solche gemeldet (lib/uhr/abbildung.ts).

/** Obergrenzen der Pulszonen 1-4 als Anteil der Schwelle (LTHR). Zone 5 liegt darueber. */
export const PCT_LTHR = { z1: 0.81, z2: 0.89, z3: 0.94, z4: 0.99 } as const;

/**
 * Zone 5 hat in %LTHR keine dokumentierte Obergrenze. 1.06 ist UNSERE
 * Operationalisierung fuer ein Zielband, das die Uhr braucht (ein Band ohne
 * Obergrenze kennt kein Geraet). Steht hier als Konstante, nicht als Wissen.
 */
export const HF_Z5_OBERGRENZE = 1.06;
/** Untergrenze von Pulszone 1 — ebenfalls unsere Setzung, aus demselben Grund. */
export const HF_Z1_UNTERGRENZE = 0.6;

/**
 * Pace-Zonen Laufen: die LANGSAMSTE Pace, ab der eine Zone beginnt, als
 * Vielfaches der Schwellenpace (Friel, auf fuenf Zonen zusammengefasst).
 * Zone 1 ist alles ab dem 1.29-Fachen der Schwellenpace (langsamer), Zone 2
 * beginnt beim 1.14-Fachen, Zone 3 beim 1.06-Fachen, Zone 4 beim 0.99-Fachen,
 * schneller ist Zone 5. Eine Pace GENAU auf der Grenze zaehlt zur
 * langsameren Zone — dieselbe Konvention wie hfZone (Grenze zur tieferen).
 *
 * WARUM NICHT DIE WATT-TABELLE AUF DIE PACE ANWENDEN (wie es paceAnteil fuer
 * die Uhr-Ziele tut): Radleistung waechst mit der dritten Potenz der
 * Geschwindigkeit, Laufleistung ungefaehr linear. 55 % FTP sind eine
 * Erholungsfahrt; 55 % der Schwellengeschwindigkeit ist Gehen. Ein lockerer
 * Dauerlauf bei rund 80 % der Schwellengeschwindigkeit stuende nach Coggan
 * in Zone 3 "Tempo" — und die Locker-Quote der Analyse waere systematisch
 * falsch. Als Geschwindigkeits-Anteile gelesen (1/Faktor: 0.78, 0.88, 0.94,
 * 1.01) liegen diese Grenzen nahe an den Pulsgrenzen PCT_LTHR, was kein
 * Zufall ist: beide Tabellen beschreiben dieselben physiologischen Bereiche.
 *
 * Gilt fuer die ANZEIGE (Zonenreihe und Zeit je Zone auf /analytics). Die
 * Umrechnung von Pace-ZIELEN fuer die Uhr (lib/uhr/abbildung.ts) laeuft
 * weiterhin ueber die Watt-Anteile — bewusst hier nicht mit umgebaut, weil
 * sie Ziele veraendert, die auf Geraeten landen.
 */
export const PACE_FAKTOR = { z1: 1.29, z2: 1.14, z3: 1.06, z4: 0.99 } as const;

/** Zone 1..5 fuer eine Pace (min/km) relativ zur Schwellenpace (min/km). */
export function paceZone(paceMinProKm: number, schwellenpace: number): 1 | 2 | 3 | 4 | 5 {
  const f = paceMinProKm / schwellenpace;
  if (f >= PACE_FAKTOR.z1) return 1;
  if (f >= PACE_FAKTOR.z2) return 2;
  if (f >= PACE_FAKTOR.z3) return 3;
  if (f >= PACE_FAKTOR.z4) return 4;
  return 5;
}

/** Coggan-Leistungszonen: Obergrenzen der Zonen 1-6 als Anteil der FTP. Zone 7 liegt darueber. */
export const PCT_FTP = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5] as const;
export const WATT_Z1_UNTERGRENZE = 0.4;
export const WATT_Z7_OBERGRENZE = 2.0;

/** Zone 1..5 fuer einen Anteil an der Schwelle (Puls). */
export function hfZone(anteil: number): 1 | 2 | 3 | 4 | 5 {
  if (anteil <= PCT_LTHR.z1) return 1;
  if (anteil <= PCT_LTHR.z2) return 2;
  if (anteil <= PCT_LTHR.z3) return 3;
  if (anteil <= PCT_LTHR.z4) return 4;
  return 5;
}

/** Zone 1..7 fuer einen Anteil an der Schwelle (Watt, Coggan). */
export function wattZone(anteil: number): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  for (let i = 0; i < PCT_FTP.length; i++) if (anteil <= PCT_FTP[i]) return (i + 1) as 1 | 2 | 3 | 4 | 5 | 6;
  return 7;
}

/** Bereich einer Pulszone als Anteile [unten, oben]. */
export function hfZonenBand(zone: 1 | 2 | 3 | 4 | 5): [number, number] {
  const oben = [PCT_LTHR.z1, PCT_LTHR.z2, PCT_LTHR.z3, PCT_LTHR.z4, HF_Z5_OBERGRENZE];
  const unten = [HF_Z1_UNTERGRENZE, PCT_LTHR.z1, PCT_LTHR.z2, PCT_LTHR.z3, PCT_LTHR.z4];
  return [unten[zone - 1], oben[zone - 1]];
}

/** Bereich einer Coggan-Zone als Anteile [unten, oben]. */
export function wattZonenBand(zone: 1 | 2 | 3 | 4 | 5 | 6 | 7): [number, number] {
  const oben = [...PCT_FTP, WATT_Z7_OBERGRENZE];
  const unten = [WATT_Z1_UNTERGRENZE, ...PCT_FTP];
  return [unten[zone - 1], oben[zone - 1]];
}

/**
 * Die Entsprechung der Zonen: Coggan 1-7 gegen Puls 1-5. Alles ueber Zone 5
 * (anaerob, neuromuskulaer) ist am Puls nicht mehr abgrenzbar — es landet in
 * Zone 5. Das ist ein echter Verlust, und die Abbildung nennt ihn.
 */
export function wattZoneZuHf(zone: 1 | 2 | 3 | 4 | 5 | 6 | 7): 1 | 2 | 3 | 4 | 5 {
  return zone >= 5 ? 5 : (zone as 1 | 2 | 3 | 4);
}
export function hfZoneZuWatt(zone: 1 | 2 | 3 | 4 | 5): 1 | 2 | 3 | 4 | 5 {
  return zone;
}

/**
 * Wie schnell ist ein Tempo relativ zur Schwellenpace? >1 = schneller als die
 * Schwelle. Laufleistung ist auf der Ebene naeherungsweise proportional zur
 * Geschwindigkeit, deshalb wird dieser Anteil wie ein Watt-Anteil behandelt.
 */
export function paceAnteil(paceMinProKm: number, schwellenpace: number): number {
  return schwellenpace / paceMinProKm;
}
export function paceAusAnteil(anteil: number, schwellenpace: number): number {
  return Math.round((schwellenpace / anteil) * 100) / 100;
}
