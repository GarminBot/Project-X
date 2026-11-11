import { APP_HINWEIS, ohne } from "./gemeinsamDaten";

/**
 * Karussell «Dazwischen» (KARUSSELL.md), geplant fuer Mi 25.11.2026, 18:30. Kein
 * React hier.
 *
 * Die Aussagen stehen so in der Beschriftung der ersten Runde (von Marke & Recht
 * geprueft): eine Aenderung sagt man dem Coach im Browser oder auf Telegram, per
 * Text, Sprachnachricht oder Foto; er traegt sie ein und passt die Woche an.
 * Die App-Ansicht auf Folie 2 ist der Chat aus dem Demo-Konto
 * (site/public/bilder/chat-planaenderung): ein Turnier kommt dazu, der Coach
 * antwortet «Erledigt. Das Turnier steht am Samstag um 14 Uhr im Plan und im
 * Wettkampfkalender.»
 */
export const VON = 3;

export const FOLIEN = {
  haken: {
    kicker: ["Dein Plan", "im Alltag"],
    gross: "Was kam bei dir|diese Woche|*dazwischen?*",
    karten: ["Ein Match", "Ein Termin", "Ein Geburtstag"],
    unter: "Eine Woche läuft selten genau so, wie sie geplant war.",
  },
  wege: {
    kicker: ["So sagst du es", "dem Coach"],
    gross: "Schreib, sprich|oder schick|*ein Foto.*",
    chips: ["Text", "Sprachnachricht", "Foto"],
    unter: "Im Browser oder auf Telegram.",
    hinweis: APP_HINWEIS,
  },
  schluss: {
    gross: "Sag es einmal.|*Der Plan|zieht nach.*",
  },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  const f = FOLIEN;
  return [
    ...f.haken.kicker, ohne(f.haken.gross), ...f.haken.karten, f.haken.unter, "Wischen",
    ...f.wege.kicker, ohne(f.wege.gross), ...f.wege.chips, f.wege.unter, f.wege.hinweis,
    ohne(f.schluss.gross),
  ];
}
