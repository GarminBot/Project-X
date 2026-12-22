/**
 * Der Dienstag des Demo-Kontos (15.09.2026) in Zahlen — für die weisse Hälfte
 * von components/start/Tag.tsx und die Messwerte im Hero. Abgeschrieben von
 * den Ansichten unter public/bilder (dashboard-handy, coach-chat, plan-woche,
 * ernaehrung-heute, analyse-heute): dieselben Werte, nur gross gesetzt statt
 * als Bildschirmfoto. Wer das Demo-Konto neu schiesst, gleicht sie hier ab.
 * Die Seite sagt, dass es ein Demo-Konto mit erfundenen Daten ist.
 */
export type Wert = { zahl: string; was: string };

export const NACHT: Wert[] = [
  { zahl: "7.7 h", was: "Schlaf" },
  { zahl: "68", was: "HRV" },
  { zahl: "51", was: "Ruhepuls" },
];

export const MORGENLAUF: Wert[] = [
  { zahl: "45 Min", was: "lockerer Dauerlauf, flach" },
  { zahl: "Zone 2", was: "Puls unter 145" },
];

/** Die Antwort auf das Turnier, Wort für Wort aus dem Chat (12:11). */
export const TURNIER_ANTWORT = [
  "Erledigt. Das Turnier steht am Samstag um 14 Uhr im Plan und im Wettkampfkalender.",
  "Die Radtour habe ich auf Freitagabend gelegt, 60 statt 90 Minuten, damit die Beine am Samstag frisch sind. Der Longrun bleibt am Sonntag, aber mit 80 statt 100 Minuten: nach einem Turnier ist das die bessere Dosis. Donnerstag bleiben die Intervalle.",
];

export const MITTAGESSEN: Wert[] = [
  { zahl: "720", was: "kcal, Linsen-Curry mit Reis" },
  { zahl: "96 g", was: "Kohlenhydrate" },
  { zahl: "28 g", was: "Protein" },
  { zahl: "22 g", was: "Fett" },
];

/** Aus der Antwort auf „Was war mein Tempo beim Longrun am Sonntag?" (12:40). */
export const LONGRUN: Wert[] = [
  { zahl: "5:30", was: "min/km im Longrun am Sonntag" },
  { zahl: "146", was: "Puls" },
  { zahl: "5:33", was: "dein Schnitt der letzten acht Wochen" },
];

export const BELASTUNG: Wert[] = [
  { zahl: "0.84", was: "Belastungs-Balance heute" },
  { zahl: "0.8–1.3", was: "gilt als sicher" },
];
