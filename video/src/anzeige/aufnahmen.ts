import { T, WECHSEL, type Format } from "./daten";
/**
 * Die Aufnahme public/anzeige/app.mp4 (Toolkit, Take 1 vom 30.12.2026, 58.8 s; lokal, nicht im Repo).
 * Quelle in Sekunden: Plan vorher 1.5–3.8 · Chat 5.3–8.8 · tippen 9.7–17.7 · senden 20.4 ·
 * Antwort 21.9–26.7 · Plan nachher 43.8–46.4 · Analyse 55.1–58.7.
 * `tempo` 1 = Echtzeit. Der Coach brauchte in Wirklichkeit 9 s; Warten und Tippen sind gerafft, die Worte unverändert.
 */
export type Stueck = { datei: string; bild: number; ab: number; tempo?: number; uhr: string };
const AUFNAHMEN: Stueck[] = [
  { datei: "app", bild: T.schon - 2, ab: 5.4, uhr: "12:51" },
  { datei: "app", bild: T.dazwischen, ab: 9.7, tempo: 4.6, uhr: "12:52" },
  { datei: "app", bild: T.senden, ab: 20.3, tempo: 1.6, uhr: "12:52" },
  { datei: "app", bild: T.antwort, ab: 22.6, tempo: 1.2, uhr: "12:52" },
  { datei: "app", bild: T.neu, ab: 1.6, uhr: "12:53" },
  { datei: "app", bild: T.neu + 30, ab: 44, uhr: "12:53" }, // gleicher Ausschnitt, neuer Samstag
  { datei: "app", bild: T.sport, ab: 55.2, uhr: "12:53" },
];
/** Blickpunkt im Bildschirm (390 × 844) und Zoom, je Format. */
export type Punkt = { bild: number; x: number; y: number; z: number; dauer?: number };
const WEG: Punkt[] = [
  { bild: 0, x: 195, y: 470, z: 1 },
  { bild: T.nacht, x: 180, y: 470, z: 1.42 }, // «7.7 h Schlaf, Ruhepuls 51»
  { bild: T.dazwischen, x: 200, y: 575, z: 1.4 }, // das Feld
  { bild: T.senden, x: 200, y: 520, z: 1.4, dauer: 14 },
  { bild: T.antwort, x: 180, y: 490, z: 1.44, dauer: 14 }, // «auf 60 Minuten gekürzt»
  { bild: T.neu, x: 195, y: 430, z: 1.4, dauer: 12 }, // Samstag
  { bild: T.sport, x: 195, y: 672, z: 1.4, dauer: 14 }, // Laufen, Rad, Athletik
];
const mal = (weg: Punkt[], m: number): Punkt[] => weg.map((p) => ({ ...p, z: p.bild === 0 ? p.z : p.z * m }));
export const wege = (weg: Punkt[]): Record<Format, Punkt[]> => ({ hoch: weg, feed: mal(weg, 1.03), quer: mal(weg, 0.98) });
/** Schilder nur für echte Planänderungen; y in Bildschirmpunkten. */
type Zettel = { bild: number; y: number; text: string };
const ZETTEL: Zettel[] = [{ bild: T.neu + 32, y: 432, text: "60 statt 90 Min" }];
/** Licht auf der Zeile, um die es geht (Bildschirmpunkte); der Rest der App wird dunkler. */
type Licht = { von: number; bis: number; x: number; y: number; b: number; h: number; ein?: number; aus?: number }; // Blende in Bildern, ohne Angabe 9 und 4
const LICHT: Licht[] = [
  { von: T.nacht + 12, bis: T.dazwischen, x: 14, y: 408, b: 306, h: 57 },
  { von: T.neu + 8, bis: T.sport, x: 6, y: 426, b: 378, h: 83 },
  { von: T.sport + 16, bis: T.schluss + 14, x: 8, y: 687, b: 374, h: 55 },
];

export type Aufnahme = { stuecke: Stueck[]; kamera: Record<Format, Punkt[]>; zettel: Zettel[]; licht: Licht[] };
/** Produkt-Anzeige A/B und Film C (Lea, Turnier). */
export const AUFNAHME: Aufnahme = { stuecke: AUFNAHMEN, kamera: wege(WEG), zettel: ZETTEL, licht: LICHT };

/** Je Film mit Person eine eigene Aufnahme (public/anzeige/app-<folge>.mp4, 30.12.2026): derselbe Ablauf, andere Zeiten in der Quelle. */
type Quelle = { tippen: [ab: number, tempo: number]; senden: number; antwort: number; vorher: number; nachher: number; uhr: string; danach: string };
const stuecke = (folge: string, q: Quelle, tipp?: { bild: number; ab: number }): Stueck[] => {
  const datei = `app-${folge}`;
  return [
    { datei, bild: T.schon - 2, ab: q.tippen[0] - 0.3, uhr: q.uhr },
    { datei, bild: T.dazwischen, ab: q.tippen[0], tempo: q.tippen[1], uhr: q.uhr },
    { datei, bild: T.senden, ab: q.senden, tempo: 1.6, uhr: q.uhr },
    { datei, bild: T.antwort, ab: q.antwort, tempo: tipp ? 1.6 : 1.2, uhr: q.uhr },
    ...(tipp ? [{ datei, ...tipp, uhr: q.uhr }] : []),
    { datei, bild: T.neu, ab: q.vorher, uhr: q.danach },
    { datei, bild: T.neu + WECHSEL, ab: q.nachher, uhr: q.danach },
  ];
};
/** Feld, Nachricht, Antwort sind überall gleich; `antwort` und `plan` sind die Höhe, um die es dort geht. */
const weg = (antwort: number, plan: number): Punkt[] => [
  { bild: 0, x: 200, y: 575, z: 1.4 },
  { bild: T.senden, x: 200, y: 520, z: 1.4, dauer: 14 },
  { bild: T.antwort, x: 180, y: antwort, z: 1.44, dauer: 14 },
  { bild: T.neu - 1, x: 195, y: plan, z: 1.4, dauer: 1 }, // harter Schnitt: sofort der Tag, um den es geht
];
/** Jan: Der Coach schlägt vor, Intervalle und lockeren Lauf zu tauschen; ein Tipp auf «Ja, tauschen». */
export const AUFNAHME_JAN: Aufnahme = {
  stuecke: stuecke("jan", { tippen: [10.8, 4.4], senden: 22.3, antwort: 24.2, vorher: 2.6, nachher: 50.6, uhr: "07:04", danach: "07:05" }, { bild: T.antwort + 24, ab: 37.65 }),
  kamera: wege(weg(525, 300)),
  zettel: [{ bild: T.neu + WECHSEL + 2, y: 195, text: "getauscht" }, { bild: T.neu + WECHSEL + 7, y: 330, text: "2 Tage später" }],
  licht: [
    { von: T.antwort + 28, bis: T.antwort + 46, x: 8, y: 521, b: 107, h: 43, ein: 5, aus: 1 }, // «Ja, tauschen»
    { von: T.neu + 2, bis: T.sport, x: 6, y: 185, b: 378, h: 211 },
  ],
};
/** Lea im Hotel: aus 90 Minuten Rad werden 60 Minuten Laufen. */
export const AUFNAHME_HOTEL: Aufnahme = {
  stuecke: stuecke("hotel", { tippen: [11, 5.2], senden: 23.85, antwort: 25.4, vorher: 2.7, nachher: 41.5, uhr: "07:02", danach: "07:03" }),
  kamera: wege(weg(510, 432)),
  zettel: [{ bild: T.neu + WECHSEL + 2, y: 408, text: "statt 90 Min Rad" }],
  licht: [{ von: T.neu + 2, bis: T.sport, x: 6, y: 397, b: 378, h: 77 }],
};
/** Mia ist erkältet: beide Läufe von heute fallen weg. Danach ist der Tag kürzer, das Licht springt mit. */
export const AUFNAHME_MIA: Aufnahme = {
  stuecke: stuecke("mia", { tippen: [10, 4.1], senden: 20.35, antwort: 21.9, vorher: 2.2, nachher: 41.3, uhr: "07:03", danach: "07:04" }),
  kamera: wege(weg(515, 300)),
  zettel: [{ bild: T.neu + WECHSEL + 2, y: 175, text: "statt zwei Läufen" }],
  licht: [{ von: T.neu + 2, bis: T.neu + WECHSEL, x: 6, y: 185, b: 378, h: 150, aus: 1 }, { von: T.neu + WECHSEL - 1, bis: T.sport, x: 6, y: 167, b: 378, h: 62, ein: 1 }],
};
