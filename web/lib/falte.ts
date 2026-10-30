// Kleinschreibung mit "ß" als "ss" — fuer Vergleiche mit gespeicherten Texten.
//
// Plantitel und jeder andere Modelltext an Athleten werden seit dem 30.10.2026
// beim Speichern umgeschrieben (ohneDokumentVerweise in lib/internesWissen.ts,
// Schweizer Schreibweise). Ein Hinweis im Wochenskelett oder ein Titel eines
// gemeinsamen Termins kann "ß" noch tragen ("Fußballtraining 19:30", vom Modell
// geschrieben). Ohne die Faltung auf BEIDEN Seiten passte er nicht mehr zum
// Titel "Fussballtraining": /plan meldete "fehlt im Plan", und der feste Termin
// wurde ein zweites Mal eingetragen (unabhaengige Pruefung, 30.10.).
//
// Ein eigenes Modul ohne Abhaengigkeiten, weil lib/partnerTermine.ts auch im
// Browser laeuft (components/plan/Wochenband.tsx) — ein Import aus
// lib/skeleton.ts zoege dort das Datenbankschema mit.
export function falte(s: string): string {
  return s.toLowerCase().replace(/ß/g, "ss");
}
