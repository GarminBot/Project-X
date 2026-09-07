// Erkennt Gedaechtnis-Eintraege, die Zyklusdaten tragen — die Loeschliste beim
// Widerruf der Zyklus-Einwilligung (lib/repo.ts setzeZyklusEinwilligung).
//
// ── WARUM ES DAS BRAUCHT ─────────────────────────────────────────────────────
//
// Der Widerruf loeschte bis zum 07.09.2026 nur health_metrics (ART9_HEALTH_
// FELDER) und den HealthKit-Tresor. Was der Coach nach dem Check-in
// (lib/screeningAngebote.ts, Bereich "Zyklus — Regelmaessigkeit, Veraenderungen,
// Ausbleiben") ueber manage_memory festgehalten hat, blieb in memory_entries
// stehen: "Periode bleibt seit sechs Wochen aus" ist eine besondere Kategorie
// nach Art. 9 DSGVO, egal ob sie als Messwert oder als Satz vorliegt. Eine
// zurueckgezogene Einwilligung, nach der die Saetze liegen bleiben, ist keine.
//
// ── WARUM EINE HEURISTIK UND KEINE SPALTE ────────────────────────────────────
//
// memory_entries hat keine Kategorie, und diese Session aendert kein Schema.
// Was ein Eintrag ist, steht nur in seinem Text. Deshalb Woerter — mit den
// zwei Regeln unten, damit die Heuristik nicht das Falsche trifft.
//
// ── DIE FALLE ────────────────────────────────────────────────────────────────
//
// "Zyklus" heisst in diesem Projekt fast immer der 3:1-TRAININGSZYKLUS:
// "Zyklus-Woche 2", "Mesozyklus", "Deload nach 3 Zyklen", "Blockzyklus".
// Ein Eintrag darueber darf den Widerruf nicht mitreissen. Deshalb zaehlt das
// blosse Wort nur, wenn es NICHT in einer solchen Verbindung steht; die
// eindeutigen Begriffe (Menstruation, Periode, Blutung, Eisprung, ...) zaehlen
// immer. Und "Periode" zaehlt nur als eigenes Wort — "Periodisierung" und
// "Trainingsperiode" sind Trainingsbegriffe.
//
// ── ASYMMETRIE MIT ABSICHT ───────────────────────────────────────────────────
//
// Im Zweifel loeschen. Ein zu Unrecht geloeschter Eintrag ist eine Notiz, die
// die Athletin in einem Satz neu geben kann; ein zu Unrecht behaltener ist eine
// besondere Kategorie nach dem Widerruf. Was NICHT darunterfaellt und deshalb
// bewusst nicht gestrichen wird: die beiden anderen Check-in-Bereiche
// (Verdauung, Verletzungen und Krankheitstage) — sie brauchen keine
// Zyklus-Einwilligung und stehen dem Coach weiter zur Verfuegung.
//
// Importfrei, damit lib/repo.ts es ohne Zyklus einbinden kann.

/**
 * Begriffe, die fuer sich allein Zyklusdaten anzeigen.
 *
 * Umlaute in beiden Schreibweisen ("ae" wie in den Gedaechtnis-Kategorien,
 * "ä" wie der Coach sie schreibt). Teilstring nur bei langen Woertern
 * (Komposita: "Regelblutung", "Zwischenblutung", "Zyklusstoerung"); kurze
 * brauchen eine Wortgrenze ("pms", "pille", "periode").
 */
const EINDEUTIG =
  /menstru|menorrh|blutung|amenorr|eisprung|ovulation|luteal|follikel|\bpms\b|\bperiode\b|\bperioden\w*|zyklusphase|zyklustag|zyklusl(?:ae|ä)nge|zyklusdaten|zyklustracking|zyklus-tracking|zyklus-app|zyklusst(?:oe|ö)rung|zykluskalender|verh(?:ue|ü)tung|antibabypille|\bpille\b|hormonspirale|schwangerschaft|wechseljahr|menopause/i;

/**
 * "Zyklus" im TRAININGS-Sinn — wird vor der Pruefung des blossen Wortes
 * entfernt, damit "Zyklus-Woche 2" und "nach 3 Zyklen" nicht zaehlen.
 */
const TRAININGS_ZYKLUS =
  /(?:meso|makro|mikro|trainings|jahres|block|belastungs|3:1|3-1)[- ]?zykl\w*|zyklus[- ]?(?:woche|wochen|tabelle|budget|periodis\w*|rotation|modell|plan)|\d+\s*zyklen|zyklen[- ]?(?:plan|modell)/gi;

/** Das blosse Wort, nachdem die Trainingsbedeutung entfernt ist. */
const ZYKLUS_BLOSS = /zyklus|zyklen/i;

/**
 * Traegt dieser Gedaechtnis-Eintrag Zyklusdaten?
 *
 * Rein, damit sie ohne Datenbank pruefbar ist (tests/zyklusMemoWiderruf).
 */
export function istZyklusMemo(inhalt: string): boolean {
  const t = (inhalt ?? "").toLowerCase();
  if (!t) return false;
  if (EINDEUTIG.test(t)) return true;
  const ohneTraining = t.replace(TRAININGS_ZYKLUS, " ");
  return ZYKLUS_BLOSS.test(ohneTraining);
}
