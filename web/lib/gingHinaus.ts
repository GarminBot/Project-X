// Ging in diesem Planlauf schon eine feste Meldung an den Athleten hinaus? Rein.
//
// Jeder Schritt des Planlaufs, der etwas senden kann, gibt eine Zeile fuers Protokoll zurueck, auch
// wenn er NICHTS gesendet hat («wartet aufs Tagesfenster», «ausgesetzt», «schon besprochen»). Bis zum
// 27.12.2026 hielt jede solche Zeile die Fragen danach auf. Sagt der Langzeitwert jeden Mittag
// «nicht gemeldet: der Grund ist bekannt», waere ein neues Konto so nie nach seinem Umfang gefragt
// worden. Es zaehlt der Status am Ende der Zeile (lib/athletenMeldung.ts); ein Fehler ist nicht angekommen.

export const gingHinaus = (...zeilen: readonly (string | null)[]): boolean => zeilen.some((z) => z != null && /\((?:gesendet|nur-chat|schon-gesendet)\)$/.test(z));
