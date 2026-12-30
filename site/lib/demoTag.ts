/**
 * Der Dienstag des Demo-Kontos (15.09.2026) in Zahlen — für die weisse Hälfte
 * von components/start/Tag.tsx und die Messwerte im Hero. Abgeschrieben von
 * den Ansichten unter public/bilder (dashboard-handy, coach-chat, plan-woche):
 * dieselben Werte, nur gross gesetzt. Essen, Lauftreff und Belastung zeigt der
 * Tag als Ausschnitt der App selbst (components/start/AppBlick.tsx). Wer das Demo-Konto neu schiesst, gleicht sie hier ab.
 * Die Seite sagt, dass es ein Demo-Konto mit erfundenen Daten ist.
 */
export type Wert = { zahl: string; was: string };

/** Drei Werte, die man ohne Erklaerung versteht: statt HRV die Bereitschaft vom Dashboard (von 100). */
export const NACHT: Wert[] = [
  { zahl: "7.7 h", was: "Schlaf" },
  { zahl: "74", was: "Bereitschaft" },
  { zahl: "51", was: "Ruhepuls" },
];

export const MORGENLAUF: Wert[] = [
  { zahl: "45 Min", was: "lockerer Dauerlauf, flach" },
  { zahl: "145", was: "Puls, höher nicht" },
];

/** Die Antwort auf das Turnier, Wort für Wort aus dem Chat (12:11). */
export const TURNIER_ANTWORT = [
  "Erledigt. Das Turnier steht am Samstag um 14 Uhr im Plan und im Wettkampfkalender.",
  "Die Radtour habe ich auf Freitagabend gelegt, 60 statt 90 Minuten, damit die Beine am Samstag frisch sind. Der Longrun bleibt am Sonntag, aber mit 80 statt 100 Minuten: nach einem Turnier ist das die bessere Dosis. Donnerstag bleiben die Intervalle.",
];

/** Die Frage zum Turnier und die Antwort als Unterhaltung (/funktionen, /wissenschaft). */
export const TURNIER: { von: "coach" | "du"; zeit: string; text: string }[] = [
  { von: "du", zeit: "12:10", text: "Am Samstag ist ein Fussballturnier dazugekommen, 14 Uhr. Passt das mit der Radtour?" },
  { von: "coach", zeit: "12:11", text: TURNIER_ANTWORT.join("\n\n") },
];
