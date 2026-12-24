// Schuhe und Raeder aus Garmin Connect, wie sie in alten Tages-Schnappschuessen
// stehen (garmin_metrics.payload.wochenblock).
//
// Neu kommt nichts mehr dazu: Garmin gibt die Ausruestung ueber die
// Schnittstelle nicht weiter. Gelesen wird sie, solange der neueste Tag eines
// Athleten sie noch traegt.

/** Ein Schuh oder Rad samt Laufleistung. */
export type GarminSchuh = {
  uuid?: string;
  name: string;
  /** Garmins Gattung, z.B. "shoes" oder "bike". */
  typ?: string;
  km?: number;
  stunden?: number;
  ausgemustert?: boolean;
};

/** Der Block traegt mehr (Gewichtstrend, Geraete, Kalender), gelesen wird nur die Ausruestung. */
export type GarminWochenblock = { schuhe: GarminSchuh[] };

/** Ab wann ein Laufschuh als abgelaufen gilt. Bewusst konservativ. */
export const SCHUH_WARNSCHWELLE_KM = 600;

/**
 * Ist dieses Ausruestungsteil ein SCHUH?
 *
 * `block.schuhe` enthaelt alles, was Garmin unter Ausruestung fuehrt — also
 * auch Raeder. Ein Rad mit 8'000 km erzeugte sonst die Meldung "Schuhwechsel
 * faellig: Canyon 8000 km". Die 600-km-Regel gilt fuer die Daempfung eines
 * Laufschuhs und fuer sonst nichts.
 *
 * Fehlt der Typ ganz, gilt das Teil NICHT als Schuh — lieber eine Warnung zu
 * wenig als eine falsche.
 */
export function istSchuh(teil: GarminSchuh): boolean {
  const t = (teil.typ ?? "").toLowerCase();
  return t.includes("shoe") || t.includes("schuh");
}

/**
 * Die EINZIGE Zeile aus dem Block, die es in den Chat-Kontext schafft: eine
 * Warnung, wenn ein aktiver Schuh die Schwelle reisst. Eine Dauerzeile mit allen
 * Kilometerstaenden waere den Token-Preis nicht wert.
 */
export function renderSchuhWarnung(block: GarminWochenblock | null | undefined): string {
  const faellig = (block?.schuhe ?? []).filter(
    (s) => !s.ausgemustert && istSchuh(s) && s.km != null && s.km >= SCHUH_WARNSCHWELLE_KM,
  );
  if (!faellig.length) return "";
  const teile = faellig.slice(0, 3).map((s) => `${s.name} ${s.km} km`);
  return `- Schuhwechsel faellig: ${teile.join(", ")} (ab ${SCHUH_WARNSCHWELLE_KM} km steigt das Verletzungsrisiko)`;
}
