import { T, type Format } from "./daten";
/**
 * Die Aufnahme public/anzeige/app.mp4 (Toolkit, Take 1 vom 30.12.2026, 58.8 s; lokal, nicht im Repo).
 * Quelle in Sekunden: Plan vorher 1.5–3.8 · Chat 5.3–8.8 · tippen 9.7–17.7 · senden 20.4 ·
 * Antwort 21.9–26.7 · Plan nachher 43.8–46.4 · Analyse 55.1–58.7.
 * `tempo` 1 = Echtzeit. Der Coach brauchte in Wirklichkeit 9 s; Warten und Tippen sind gerafft, die Worte unverändert.
 */
export const AUFNAHMEN: { datei: string; bild: number; ab: number; tempo?: number; uhr: string }[] = [
  { datei: "app", bild: T.schon - 2, ab: 5.4, uhr: "12:51" },
  { datei: "app", bild: T.dazwischen, ab: 9.7, tempo: 4.6, uhr: "12:52" },
  { datei: "app", bild: T.senden, ab: 20.3, tempo: 1.6, uhr: "12:52" },
  { datei: "app", bild: T.antwort, ab: 22.6, tempo: 1.2, uhr: "12:52" },
  { datei: "app", bild: T.neu, ab: 1.6, uhr: "12:53" },
  { datei: "app", bild: T.neu + 30, ab: 44, uhr: "12:53" }, // gleicher Ausschnitt, neuer Samstag
  { datei: "app", bild: T.sport, ab: 55.2, uhr: "12:53" },
];
/** Blickpunkt im Bildschirm (390 × 844) und Zoom, je Format. */
type Punkt = { bild: number; x: number; y: number; z: number; dauer?: number };
const WEG: Punkt[] = [
  { bild: 0, x: 195, y: 470, z: 1 },
  { bild: T.nacht, x: 180, y: 470, z: 1.42 }, // «7.7 h Schlaf, Ruhepuls 51»
  { bild: T.dazwischen, x: 200, y: 575, z: 1.4 }, // das Feld
  { bild: T.senden, x: 200, y: 520, z: 1.4, dauer: 14 },
  { bild: T.antwort, x: 180, y: 490, z: 1.44, dauer: 14 }, // «auf 60 Minuten gekürzt»
  { bild: T.neu, x: 195, y: 430, z: 1.4, dauer: 12 }, // Samstag
  { bild: T.sport, x: 195, y: 672, z: 1.4, dauer: 14 }, // Laufen, Rad, Athletik
];
const mal = (m: number): Punkt[] => WEG.map((p) => ({ ...p, z: p.bild === 0 ? p.z : p.z * m }));
export const KAMERA: Record<Format, Punkt[]> = { hoch: mal(1), feed: mal(1.03), quer: mal(0.98) };
/** Schilder nur für echte Planänderungen; y in Bildschirmpunkten. */
export const ZETTEL: { bild: number; y: number; text: string }[] = [{ bild: T.neu + 32, y: 432, text: "60 statt 90 Min" }];
/** Licht auf der Zeile, um die es geht (Bildschirmpunkte); der Rest der App wird dunkler. */
export const LICHT: { von: number; bis: number; x: number; y: number; b: number; h: number }[] = [
  { von: T.nacht + 12, bis: T.dazwischen, x: 14, y: 408, b: 306, h: 57 },
  { von: T.neu + 8, bis: T.sport, x: 6, y: 426, b: 378, h: 83 },
  { von: T.sport + 16, bis: T.schluss + 14, x: 8, y: 687, b: 374, h: 55 },
];
