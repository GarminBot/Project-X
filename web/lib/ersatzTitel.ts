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

export const ERSATZ_ANFANG = /^\s*(?:locker\s+(?:aufs\s+rad\s+)?statt|ersatz\s+ohne|pause\s*[—–-])/i;

/** Ist die Zeile ein Ersatz der Beschwerden-Sperre (am Titelanfang erkannt)? */
export function istErsatzTitel(titel: string | null | undefined): boolean {
  return ERSATZ_ANFANG.test(titel ?? "");
}
