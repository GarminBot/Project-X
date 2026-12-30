import { AUFNAHME, AUFNAHME_HOTEL, AUFNAHME_JAN, AUFNAHME_MIA, type Aufnahme } from "./aufnahmen";
import { PERSON, type Folge } from "./daten";

/**
 * Je Film mit Person: die erzeugten Szenen (public/anzeige/<szene>-1.mp4 bis -4.mp4, lokal) und ihre Schnitte,
 * hart auf dem Schlag. Szene, Sekunde in der Quelle, Zoom und Blickpunkt in Prozent. Köpfe bleiben unter dem Titel.
 */
export type Einstellung = { nr: number; von: number; bis: number; ab: number; z: number; x: number; y: number };
export type Drehbuch = { szene: string; vorn: Einstellung[]; hinten: Einstellung[]; film: Aufnahme };
const T = PERSON.T;
/** Die letzte Szene läuft unter der Blende zur Schlusskarte weiter. */
const ENDE = T.schluss + 12;

export const DREHBUCH: Record<Folge, Drehbuch> = {
  lea: {
    szene: "lea", film: AUFNAHME,
    vorn: [
      { nr: 1, von: 0, bis: T.striche[0], ab: 0, z: 1, x: 50, y: 40 },
      { nr: 1, von: T.striche[0], bis: T.striche[2], ab: 1.7, z: 1.3, x: 48, y: 36 },
      { nr: 1, von: T.striche[2], bis: T.absagen, ab: 3.2, z: 1.85, x: 47, y: 32 },
      { nr: 2, von: T.absagen, bis: T.schreib, ab: 0, z: 1, x: 50, y: 50 },
      { nr: 2, von: T.schreib, bis: T.app + 10, ab: 2, z: 1.45, x: 46, y: 20 },
    ],
    hinten: [
      { nr: 3, von: T.morgen, bis: T.feld, ab: 0.3, z: 1.16, x: 50, y: 0 },
      { nr: 4, von: T.feld, bis: T.feld + 20, ab: 0.25, z: 1, x: 50, y: 50 },
      { nr: 4, von: T.feld + 20, bis: ENDE, ab: 1.27, z: 1.3, x: 50, y: 0 },
    ],
  },
  jan: {
    szene: "jan", film: AUFNAHME_JAN,
    vorn: [
      { nr: 1, von: 0, bis: T.striche[0], ab: 0, z: 1, x: 50, y: 40 },
      { nr: 1, von: T.striche[0], bis: T.striche[2], ab: 1.35, z: 1.35, x: 40, y: 22 }, // der Kopf rutscht ab
      { nr: 1, von: T.striche[2], bis: T.absagen, ab: 2.4, z: 1.75, x: 47, y: 25 },
      { nr: 2, von: T.absagen, bis: T.schreib, ab: 0, z: 1.3, x: 50, y: 0 },
      { nr: 2, von: T.schreib, bis: T.app + 10, ab: 1.9, z: 1.6, x: 50, y: 0 }, // gähnt
    ],
    hinten: [
      { nr: 3, von: T.morgen, bis: T.feld, ab: 0.2, z: 1.25, x: 50, y: 15 },
      { nr: 4, von: T.feld, bis: ENDE, ab: 0.04, z: 1.1, x: 50, y: 20 }, // Licht aus nach genau zwei Schlägen
    ],
  },
  hotel: {
    szene: "hotel", film: AUFNAHME_HOTEL,
    vorn: [
      { nr: 1, von: 0, bis: T.striche[0], ab: 0, z: 1.08, x: 50, y: 0 },
      { nr: 1, von: T.striche[0], bis: T.striche[2], ab: 1.4, z: 1.4, x: 48, y: 0 },
      { nr: 1, von: T.striche[2], bis: T.absagen, ab: 3, z: 1.8, x: 52, y: 15 }, // zuckt mit den Schultern
      { nr: 2, von: T.absagen, bis: T.schreib, ab: 0, z: 1.1, x: 40, y: 10 },
      { nr: 2, von: T.schreib, bis: T.app + 10, ab: 2.2, z: 1.5, x: 40, y: 15 },
    ],
    hinten: [
      { nr: 3, von: T.morgen, bis: T.feld, ab: 0.3, z: 1.25, x: 50, y: 10 },
      { nr: 4, von: T.feld, bis: ENDE, ab: 0.4, z: 1.2, x: 40, y: 30 },
    ],
  },
  mia: {
    szene: "mia", film: AUFNAHME_MIA,
    vorn: [
      { nr: 1, von: 0, bis: T.striche[0], ab: 0, z: 1.25, x: 45, y: 0 },
      { nr: 1, von: T.striche[0], bis: T.striche[2], ab: 1.6, z: 1.5, x: 48, y: 0 },
      { nr: 1, von: T.striche[2], bis: T.absagen, ab: 2.7, z: 1.9, x: 50, y: 0 },
      { nr: 2, von: T.absagen, bis: T.schreib, ab: 0, z: 1.05, x: 45, y: 0 },
      { nr: 2, von: T.schreib, bis: T.app + 10, ab: 2.2, z: 1.35, x: 40, y: 5 },
    ],
    hinten: [
      { nr: 3, von: T.morgen, bis: T.feld, ab: 0.3, z: 1.3, x: 25, y: 70 },
      { nr: 4, von: T.feld, bis: ENDE, ab: 0.2, z: 1.2, x: 50, y: 10 },
    ],
  },
};
