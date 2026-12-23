// Woher eine Planaenderung kommt und welche Stufe der Rangfolge sie hat (lib/planAenderung.ts).
// Eine eigene kleine Datei: das Protokoll (lib/planProtokoll.ts) haengt an lib/repo.ts und darf den
// Validator nicht mitladen.

export type AenderungsQuelle = "athlet" | "trainer" | "krankheit" | "beschwerde" | "coach" | "lastpruefung" | "planer" | "einstellung";

/** 1 Sicherheit · 2 ausdrueckliche Vorgabe · 3 Mindestreize · 4 Lastbegrenzung · 5 Optimierung */
export type Stufe = 1 | 2 | 3 | 4 | 5;

/** Die Stufe, mit der eine Quelle auftritt. Ein hinterlegter Trainer steht innerhalb von Stufe 2 vorn. */
export const STUFE_DER_QUELLE: Record<AenderungsQuelle, Stufe> = {
  krankheit: 1,
  beschwerde: 1,
  trainer: 2,
  athlet: 2,
  einstellung: 2,
  lastpruefung: 4,
  planer: 5,
  coach: 5,
};
