// Wo die Erklaerungs-Karte steht — die reine Rechnung hinter components/Erklaerung.tsx.
//
// Eigene Datei, nicht in der Komponente: eine Lage-Rechnung laesst sich ohne
// Browser pruefen, und genau daran fehlte es. Am 17.09.2026 gemeldet: die
// Karte "wird irgendwo angezeigt und ist auf dem Handy teils abgeschnitten".
//
// ZWEI REGELN, beide aus dem gemeldeten Fall:
//
//  1. DIE HOEHE FOLGT DEM PLATZ, nicht einem Anteil des Bildschirms. Vorher
//     stand in der Komponente `max-h-[70vh]`; das hat mit dem Platz, der an
//     der Stelle des Knopfes frei ist, nichts zu tun. Gemessen lief die Karte
//     dadurch 103 px unten aus dem Bild.
//
//  2. AUF SCHMALEN DISPLAYS EIN BLATT AM UNTEREN RAND. Eine schwebende Karte
//     muss dort ohnehin fast die volle Breite einnehmen; sie dann noch am
//     Knopf auszurichten bringt nichts und kostet genau die Raender, an denen
//     sie abgeschnitten wurde. Das Blatt sitzt immer an derselben Stelle und
//     immer im Bild.

export type Lage =
  /** Schmales Display: Blatt am unteren Rand, volle Breite. */
  | { art: "blatt" }
  /** Ab sm: Karte beim Knopf. `maxHoehe` ist der TATSAECHLICH freie Platz. */
  | { art: "karte"; top?: number; bottom?: number; left: number; breite: number; maxHoehe: number };

/** Abstand zum Fensterrand. */
const RAND = 12;
/** Breiter als das wird die Karte nie — laengere Zeilen liest niemand gern. */
const BREITE_MAX = 352;
/** Unter dieser Breite wird die Karte zum Blatt (Tailwinds sm). */
const BLATT_UNTER = 640;
/** Darunter lohnt die Karte nicht mehr — dann lieber das Blatt. */
const MIN_HOEHE = 140;

/** Nur das, was gebraucht wird — so laesst sich die Rechnung ohne DOM pruefen. */
export type KnopfRect = { left: number; top: number; bottom: number };

export function lageFuer(rect: KnopfRect, vw: number, vh: number): Lage {
  if (vw < BLATT_UNTER) return { art: "blatt" };

  const breite = Math.min(BREITE_MAX, vw - 2 * RAND);
  // Linksbuendig unter dem Knopf, aber nie ueber einen der Raender hinaus.
  const left = Math.max(RAND, Math.min(rect.left - 6, vw - breite - RAND));

  const platzUnten = vh - rect.bottom - 6 - RAND;
  const platzOben = rect.top - 6 - RAND;

  // Dorthin, wo mehr Platz ist — und die Hoehe ist genau dieser Platz.
  if (platzUnten >= platzOben) {
    if (platzUnten < MIN_HOEHE) return { art: "blatt" };
    return { art: "karte", top: rect.bottom + 6, left, breite, maxHoehe: platzUnten };
  }
  if (platzOben < MIN_HOEHE) return { art: "blatt" };
  return { art: "karte", bottom: vh - rect.top + 6, left, breite, maxHoehe: platzOben };
}

/** Zwei Lagen sind gleich, wenn jedes Feld gleich ist — spart Renders beim Scrollen. */
export function gleicheLage(a: Lage, b: Lage): boolean {
  if (a.art !== b.art) return false;
  if (a.art === "blatt" || b.art === "blatt") return true;
  return (
    a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.breite === b.breite && a.maxHoehe === b.maxHoehe
  );
}
