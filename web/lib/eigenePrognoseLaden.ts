// Die eigene Wettkampfprognose laden — EINE Stelle fuer die Analyse-Seite und
// jeden Coach-Pfad. Gerechnet wird in lib/eigenePrognose.ts (rein, ohne
// Datenbank); hier steht nur, WELCHE Laeufe dafuer geholt werden.
//
// WARUM DAS FENSTER SO GROSS IST: die Rechnung fuer einen Tag liest bis zu
// HFMAX_TAGE zurueck (Maximalpuls), die Wochenkilometer bis WOCHEN_KM_TAGE.
// Laedt ein Aufrufer weniger, haengt die Zahl davon ab, WER sie geladen hat —
// die Seite (mit 182 Tagen Verlauf) und der Coach (nur heute) saehen dann
// verschiedene Prognosen fuer denselben Tag. Deshalb deckt das Fenster immer
// den aeltesten gerechneten Tag plus das laengste Rueckschau-Fenster ab.

import {
  ANKER_TAGE,
  HFMAX_TAGE,
  WOCHEN_KM_TAGE,
  bereiteLaeufeVor,
  berechneEigenePrognose,
  eigenePrognoseVerlauf,
  type EigenePrognoseKontextDaten,
} from "./eigenePrognose";
import { lauftestsAus } from "./fortschrittspfad";
import type { PrognoseTag } from "./prognoseVerlauf";
import { getLaeufeFuerPrognose, getTestVerlauf, type SichtOpts } from "./repo";
import { shiftIsoDate } from "./time";

/** Der Coach bekommt heute und den Stand von vor 4 Wochen — dieselbe Spanne wie die Kennzahl auf der Seite. */
export const KONTEXT_VERGLEICH_TAGE = 28;

export type { EigenePrognoseKontextDaten };

/** Frühestes Datum, das geladen werden muss, damit jeder Tag ab `heute - zurueckTage` vollständig gerechnet ist. */
export function ladeFensterStart(heute: string, zurueckTage: number): string {
  return shiftIsoDate(heute, -(zurueckTage + Math.max(HFMAX_TAGE, WOCHEN_KM_TAGE, ANKER_TAGE)));
}

/**
 * Heute, vor 4 Wochen und — wenn verlangt — der Verlauf der letzten
 * `verlaufTage` Tage. Eine Abfrage, die Aufbereitung einmal.
 *
 * Die Lauftests holt der Lader selbst, statt sie sich geben zu lassen: ein Aufrufer, der sie
 * vergisst, saehe fuer denselben Tag eine andere Prognose als die Seite.
 */
export async function ladeEigenePrognose(
  userId: string,
  opts: { heute: string; geburtsjahr: number | null; verlaufTage?: number; sicht?: SichtOpts },
): Promise<EigenePrognoseKontextDaten & { verlauf: PrognoseTag[] }> {
  const verlaufTage = opts.verlaufTage ?? 0;
  // Die Sichtgrenze der Seite (lib/sichtgrenze.ts); der Coach gibt keine mit.
  const [laeufe, tests] = await Promise.all([
    getLaeufeFuerPrognose(userId, ladeFensterStart(opts.heute, Math.max(verlaufTage, KONTEXT_VERGLEICH_TAGE)), opts.sicht),
    getTestVerlauf(userId, opts.sicht),
  ]);
  const v = bereiteLaeufeVor(laeufe, opts.geburtsjahr, lauftestsAus(tests));
  return {
    lage: berechneEigenePrognose(v, opts.heute),
    vorVierWochen: berechneEigenePrognose(v, shiftIsoDate(opts.heute, -KONTEXT_VERGLEICH_TAGE)),
    verlauf: verlaufTage > 0 ? eigenePrognoseVerlauf(v, opts.heute, verlaufTage) : [],
  };
}

/**
 * Nur was der Coach braucht — ohne Verlauf.
 *
 * WIRFT NIE. Die Prognose ist eine Nebeninformation; sie steht in denselben
 * Promise.all wie Plan, Gedaechtnis und Gesundheit, und ein Fehler hier
 * (Datenbank-Aussetzer, eine kaputte Zeile) wuerde sonst die ganze Chat-
 * Antwort, den Morgengruss oder den proaktiven Lauf kosten. null heisst
 * dann: der Block fehlt in diesem Zug — dasselbe wie bei Wetter und Kalender.
 */
export async function ladeEigenePrognoseKontext(
  userId: string,
  opts: { heute: string; geburtsjahr: number | null },
): Promise<EigenePrognoseKontextDaten | null> {
  try {
    const { lage, vorVierWochen } = await ladeEigenePrognose(userId, opts);
    return { lage, vorVierWochen };
  } catch (err) {
    console.warn(`Eigene Wettkampfprognose fuer ${userId} nicht ladbar:`, err);
    return null;
  }
}
