// RF-12 (Athletinnen-Framework, Abschnitt 6.3): die Koerperkompositions-
// Anzeige wird ausgeblendet, solange der REDs-Verdachtsweg aktiv ist — bis
// zur aerztlichen Klaerung.
//
// ── WARUM ZWEI ZEITSTEMPEL, NICHT EIN FRISCHES URTEIL ──────────────────────
//
// "Bis zur aerztlichen Klaerung" ist ein Zustand, der das Signal UEBERLEBT:
// klingt die HRV ab, ist der Verdacht damit nicht geklaert (E4 im Auftrag —
// "ein abklingendes Signal ist keine aerztliche Klaerung"). Aus den Tagesdaten
// allein laesst sich also nicht ableiten, ob die Anzeige gerade ausgeblendet
// gehoert. Es braucht die Erinnerung, dass es einen Verdacht GAB
// (athlete_profiles.reds_verdacht_seit), und den Zeitpunkt, an dem die
// Athletin ihn als geklaert gemeldet hat (koerperkomposition_geklaert_am).
//
// Das Urteil selbst entsteht an genau einer Stelle (lib/redsLage.ts); der
// proaktive Lauf BEOBACHTET es fuer jeden Athleten und fuehrt den Marker
// (merkeRedsBeobachtung in lib/repo.ts) nach der Regel in naechsterRedsMarker.
// Diese Datei rechnet nur — sie laedt nichts und ist ohne Datenbank pruefbar.
//
// ── DIE EPISODEN-REGEL ─────────────────────────────────────────────────────
//
// Ohne sie waere die Klaerung wirkungslos: meldet die Athletin "aerztlich
// geklaert", waehrend die Signale noch anstehen, wuerde der naechste Lauf den
// Verdacht als NEU sehen und sofort wieder ausblenden. Deshalb:
//   - Verdacht beobachtet, kein Marker  -> Marker = jetzt (Episode beginnt).
//   - Verdacht beobachtet, Marker da    -> Marker bleibt (Episode laeuft, auch
//                                          wenn sie laengst geklaert ist).
//   - kein Verdacht, Episode geklaert   -> Marker faellt (Episode ist zu Ende).
//   - kein Verdacht, Episode NICHT geklaert -> Marker bleibt: die Anzeige
//                                          bleibt aus, bis die Athletin die
//                                          Klaerung meldet.
// Ein spaeterer Verdacht nach einer beendeten Episode setzt einen neuen Marker
// NACH der Klaerung — und blendet damit zu Recht wieder aus.
import { istAthletin } from "./geschlecht";

export type KoerperkompositionLage = {
  sex: string | null | undefined;
  redsVerdachtSeit: Date | string | null | undefined;
  koerperkompositionGeklaertAm: Date | string | null | undefined;
};

function ms(d: Date | string | null | undefined): number | null {
  if (d == null) return null;
  const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
  return Number.isFinite(t) ? t : null;
}

/**
 * Ist die Koerperkompositions-Anzeige (Gewicht) fuer diesen Athleten
 * ausgeblendet?
 *
 * Nur bei Athletinnen (RF-12 steht im Athletinnen-Dokument); fuer alle anderen
 * ist der Marker reine Diagnose auf /admin. Ein gesetztes Geschlecht ist
 * Voraussetzung — abgeleitet wird es nie (RF-16).
 */
export function koerperkompositionAusgeblendet(l: KoerperkompositionLage): boolean {
  if (!istAthletin(l.sex)) return false;
  const seit = ms(l.redsVerdachtSeit);
  if (seit == null) return false;
  const geklaert = ms(l.koerperkompositionGeklaertAm);
  return geklaert == null || geklaert < seit;
}

/**
 * Der neue Marker nach einer Beobachtung des Screenings.
 *
 * Rein, damit die Regel oben pruefbar ist; merkeRedsBeobachtung schreibt nur,
 * was hier herauskommt. `level` ist RedsVerdict["level"] — als string, damit
 * die Datei importfrei bleibt (reds.ts wird sonst mitgezogen).
 */
export function naechsterRedsMarker(p: {
  level: string;
  seit: Date | null;
  geklaert: Date | null;
  jetzt: Date;
}): Date | null {
  if (p.level === "verdacht") return p.seit ?? p.jetzt;
  if (p.seit && p.geklaert && p.seit.getTime() <= p.geklaert.getTime()) return null;
  return p.seit;
}

/** Der Satz, der an der Stelle des Gewichts steht. Einmal formuliert, ueberall gleich. */
export const KOERPERKOMPOSITION_HINWEIS =
  "Gewicht und Körperzusammensetzung sind ausgeblendet, bis der Energie-Verdacht ärztlich geklärt ist (RF-12). Der Bedarf wird intern weiter damit gerechnet — melde die Klärung dem Coach, dann erscheint die Anzeige wieder.";
