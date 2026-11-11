import type React from "react";
import { DAZWISCHEN } from "./Dazwischen";
import { ERNAEHRUNG } from "./Ernaehrung";
import { FORSCHUNG4 } from "./Forschung4";
import { FORSCHUNG5 } from "./Forschung5";
import { GLEICHE_FRAGE_TITEL } from "./GleicheFrageTitel";
import { MYTHEN } from "./Mythen";

/**
 * Alle Karussells (KARUSSELL.md). Der Name steht in der Kennung der Komposition
 * (`Karussell-<Name>-<Nummer>`, src/Root.tsx) und klein geschrieben im Dateinamen
 * (`node werkzeug/karussell.mjs <Name>`). `hoehe` nur, wenn es keine 4:5-Folien sind.
 */
export const KARUSSELLS: { name: string; folien: React.FC[]; hoehe?: number }[] = [
  { name: "Ernaehrung", folien: ERNAEHRUNG },
  { name: "Forschung-4", folien: FORSCHUNG4 },
  { name: "Mythen", folien: MYTHEN },
  { name: "Forschung-5", folien: FORSCHUNG5 },
  { name: "Dazwischen", folien: DAZWISCHEN },
  // Titelbilder der Reel-Serie (1 bis 5) und ihre Schlusskarte (6), im Hochformat der Reels
  { name: "Gleiche-Frage-Titel", folien: GLEICHE_FRAGE_TITEL, hoehe: 1920 },
];
