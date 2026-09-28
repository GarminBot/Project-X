/**
 * Die Taktkarte. Bild und Ton lesen dieselben Zahlen: 120 BPM bei 30 fps sind
 * 15 Bilder je Schlag und 60 je Takt, jeder Schnitt liegt auf einem Schlag.
 * Die Musik (ton/musik.html) rechnet mit derselben Tabelle.
 */
export const FPS = 30;
export const BPM = 120;
export const SCHLAG_F = (FPS * 60) / BPM; // 15
export const TAKT_F = SCHLAG_F * 4; // 60

/** Takt -> Bild. */
export const t = (takt: number) => Math.round(takt * TAKT_F);
/** Schlag -> Bild. */
export const s = (schlag: number) => Math.round(schlag * SCHLAG_F);

/** Die Szenen in Takten (Anfang, Laenge). */
export const SZENEN = {
  puls: [0, 2],
  leben: [2, 2],
  bruch: [4, 1],
  drop: [5, 2],
  verbinden: [7, 2],
  morgen: [9, 2],
  uhr: [11, 2],
  chat: [13, 3],
  essen: [16, 2],
  heute: [18, 2],
  nacht: [20, 2],
  form: [22, 2],
  rennen: [24, 2],
  sport: [26, 2],
  vertrauen: [28, 2],
  finale: [30, 4],
} as const;

export type SzenenName = keyof typeof SZENEN;
export const TAKTE_GESAMT = 34;
export const DAUER = t(TAKTE_GESAMT);

export const von = (n: SzenenName) => t(SZENEN[n][0]);
export const laenge = (n: SzenenName) => t(SZENEN[n][1]);
