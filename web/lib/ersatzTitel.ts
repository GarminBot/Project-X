// Eine Ersatzzeile der Beschwerden-Sperre (lib/beschwerden.ts, seit dem 16.11.2026) erkennt man am
// Anfang ihres Titels: "Locker statt «…»", "Locker aufs Rad statt …", "Ersatz ohne …", "Pause — …".
//
// In «…» steht der ganze alte Titel, also die Einheit, die NICHT stattfindet. Wer eine Planzeile am
// Titel einordnet, liest sonst das Zitat: «Locker statt «Maximalkraft Beine + Intervalle»» galt als
// schwere Beinkraft (das Netz haette daraus Beinarbeit gemacht, waehrend ein Bein schmerzt), als
// Krafteinheit der Woche, «Locker statt «Strecke X: 4x Motos à 15 Min»» als Fahrtag, also als
// harter Tag, und «Locker statt «Feldtest …»» als Leistungstest. Jeder Leser, der am Titel
// entscheidet, fragt deshalb zuerst hier.
//
// Ohne Import, damit auch die Sperre selbst es lesen kann, ohne einen Importkreis.

/**
 * Die Titelanfaenge, die die Sperre selbst schreibt, genau so (mit Leerzeichen), in der
 * Reihenfolge, in der ersatzArt prueft. Die Sperre liest ihre eigenen Zeilen damit (ersatzArt),
 * jeder andere Leser mit dem lockeren istErsatzTitel, das jeden dieser Anfaenge einschliesst.
 */
export const ERSATZ_PRAEFIXE = {
  rad: "Locker aufs Rad statt ",
  ohne: "Ersatz ohne ",
  locker: "Locker statt «",
  pause: "Pause — ",
} as const;

export type ErsatzArt = keyof typeof ERSATZ_PRAEFIXE;

/** Welche Art Ersatz die Sperre geschrieben hat — streng an ihren Anfaengen, sonst null. */
export function ersatzArt(titel: string): ErsatzArt | null {
  for (const art of Object.keys(ERSATZ_PRAEFIXE) as ErsatzArt[]) {
    if (titel.startsWith(ERSATZ_PRAEFIXE[art])) return art;
  }
  return null;
}

/**
 * Die Krafteinheiten, die die Sperre bei einer Beschwerde an den Beinen oder einem Warnzeichen
 * schreibt (lib/beschwerden.ts, seit dem 17.11.2026). Sie sind KEIN Ersatz im Sinn von
 * ERSATZ_PRAEFIXE: es sind echte Krafteinheiten (sie zaehlen in der Woche als Kraft), nur ohne
 * Beine oder mit leichten Beinen. Deshalb stehen sie nicht in ERSATZ_ANFANG, und ihr Titel zitiert
 * die alte Einheit nicht — ein Zitat «Maximalkraft Beine» laese sonst jeder Leser als schwere
 * Beinkraft. Die Sperre liest ihre eigenen Zeilen mit kraftErsatzArt, um sie nicht noch einmal zu
 * ersetzen (oder strenger, wenn die Beschwerde strenger wird).
 */
export const KRAFT_ERSATZ_PRAEFIXE = {
  ohneBeine: "Kraft Oberkörper und Rumpf — ",
  leicht: "Kraft leicht — ",
} as const;

export type KraftErsatzArt = keyof typeof KRAFT_ERSATZ_PRAEFIXE;

/** Welche Krafteinheit der Sperre die Zeile ist — streng am Titelanfang, sonst null. */
export function kraftErsatzArt(titel: string): KraftErsatzArt | null {
  for (const art of Object.keys(KRAFT_ERSATZ_PRAEFIXE) as KraftErsatzArt[]) {
    if (titel.startsWith(KRAFT_ERSATZ_PRAEFIXE[art])) return art;
  }
  return null;
}

/**
 * Locker gelesen fuer alle, die eine Zeile am Titel einordnen: auch ein Titel, den das Modell so
 * schreibt ("Locker statt Intervalle"), ist eine lockere Einheit.
 */
export const ERSATZ_ANFANG = /^\s*(?:locker\s+(?:aufs\s+rad\s+)?statt|ersatz\s+ohne|pause\s*[—–-])/i;

/** Ist die Zeile ein Ersatz der Beschwerden-Sperre (am Titelanfang erkannt)? */
export function istErsatzTitel(titel: string | null | undefined): boolean {
  return ERSATZ_ANFANG.test(titel ?? "");
}
