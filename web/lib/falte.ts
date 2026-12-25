// Kleinschreibung mit "ß" als "ss" und "ä" als "ae" — fuer Vergleiche mit gespeicherten Texten.
//
// Plantitel und jeder andere Modelltext an Athleten werden seit dem 30.10.2026
// beim Speichern umgeschrieben (ohneDokumentVerweise in lib/internesWissen.ts,
// Schweizer Schreibweise). Ein Hinweis im Wochenskelett oder ein Titel eines
// gemeinsamen Termins kann "ß" noch tragen ("Fußballtraining 19:30", vom Modell
// geschrieben). Ohne die Faltung auf BEIDEN Seiten passte er nicht mehr zum
// Titel "Fussballtraining": /plan meldete "fehlt im Plan", und der feste Termin
// wurde ein zweites Mal eingetragen (unabhaengige Pruefung, 30.10.).
//
// Dasselbe gilt seit dem 25.12.2026 fuer Umlaute: Titel und Beschreibung stehen mit "Hüfte" im Plan
// (lib/umlaute.ts), das Modell oder ein aelterer Hinweis schreibt "Huefte". Eine Mindestlaenge zaehlt
// deshalb am ungefalteten Wort: "für" ist ein Fuellwort, auch wenn "fuer" vier Buchstaben hat.
//
// Ein eigenes Modul ohne Abhaengigkeiten, weil lib/partnerTermine.ts auch im
// Browser laeuft (components/plan/Wochenband.tsx) — ein Import aus
// lib/skeleton.ts zoege dort das Datenbankschema mit.
export function falte(s: string): string {
  return s.toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");
}
