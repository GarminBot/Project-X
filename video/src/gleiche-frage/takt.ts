/**
 * Das Raster der Reels «Gleiche Frage» (GLEICHE-FRAGE.md): dasselbe Tempo wie
 * der Launch-Reel, 128.57 BPM, ein Schlag 14 Bilder. Jeder Schnitt liegt auf
 * einem Schlag; die Abschnitte der Musik wechseln mit den Szenen.
 *
 * Kein React hier: ton/baue-ton.mjs laedt die Datei direkt in Node.
 */
export const FPS = 30;
export const SCHLAG_F = 14;
export const BPM = (FPS * 60) / SCHLAG_F;

/** Schlag -> Bild. */
export const s = (schlag: number) => Math.round(schlag * SCHLAG_F);

/** [Bild, Wert]: stueckweise linear, vor dem ersten und nach dem letzten Punkt konstant. */
export type Punkt = readonly [number, number];

export function lies(punkte: readonly Punkt[], f: number): number {
  if (f <= punkte[0][0]) return punkte[0][1];
  for (let i = 0; i < punkte.length - 1; i++) {
    const [a, x] = punkte[i];
    const [b, y] = punkte[i + 1];
    if (f <= b) return b === a ? y : x + ((f - a) / (b - a)) * (y - x);
  }
  return punkte[punkte.length - 1][1];
}

/** Wie stark auf diesem Bild gepumpt wird (1 auf dem Schlag, nach 5 Bildern 0). */
export const pumpe = (f: number) => Math.max(0, 1 - (((f % SCHLAG_F) + SCHLAG_F) % SCHLAG_F) / 5);

export type Cue = { bild: number; art: string; wert?: number };
