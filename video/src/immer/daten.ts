/**
 * «Irgendwas ist immer» (IMMER.md): die Taktkarte der 15-Sekunden-Anzeige.
 * 120 BPM bei 30 fps, ein Schlag = 15 Bilder. Jeder Schnitt liegt auf einem
 * Schlag, die Musik (ton/immer.js) liest dieselben Zahlen.
 */
export const FPS = 30;
export const BPM = 120;
export const DAUER = 450;

export const T = {
  haken: 0, // «Samstag Turnier.»
  blick: 30, // «Und mein Longrun?», mit dem Gesicht
  immer: 75, // «Irgendwas ist immer.»: drei Störungen, alle 0.5 bis 0.8 s ein Schnitt
  wechsel: 105, // ab hier wirbelt die Musik in den Stopp
  stopp: 135, // die Musik reisst ab, er sitzt da und tippt
  karte: 150, // die App-Karte fährt ein
  frage: 160, // die Nachricht geht raus
  tippt: 172,
  antwort: 186, // «Erledigt.»
  weg: 200,
  ziehen: 203,
  neu: 216,
  kuerzer: 228,
  etiketten: [238, 243, 248],
  satz: 222, // «Eine Nachricht. Der Plan ist neu.»
  karteWeg: 274, // die Karte geht, er schmunzelt
  lauf: 300, // draussen
  trainierst: 352, // «Du trainierst.»
  schluss: 375,
} as const;

/**
 * Alle Sätze im Bild. Jeder ist durch pruefeText (web/lib/marketing/pruefung.ts).
 * Hellrot trägt nur das Problem (Longrun?), nie die Lösung: Rot heisst nie «gut».
 */
export const TEXT = {
  haken: "Samstag Turnier.",
  frage: "Und mein *Longrun?*",
  immer: "Irgendwas|ist immer.",
  stopp: "Schreib es|deinem Coach.",
  satz: "Eine Nachricht.|Der Plan ist neu.",
  lauf: "Dein Coach|denkt voraus.",
  trainierst: "Du trainierst.",
  knopf: "14 Tage kostenlos testen",
  unten: "Ohne Karte · sniixx.com",
  ki: "Filmszenen: KI-generiert",
  demo: "App-Ansicht aus dem Demo-Konto",
} as const;

/**
 * Die Einstellungen: Filmszene, von, bis (Bild im Film), ab (Bild in der Szene, 30 pro Sekunde, Echtzeit).
 * `nah` schneidet näher heran: Faktor und Mittelpunkt in Prozent. Bild und Originalton lesen dieselbe Liste.
 */
export type Schnitt = { datei: string; von: number; bis: number; ab: number; nah?: [number, number, number] };
export const SCHNITTE: Schnitt[] = [
  { datei: "kick", von: 0, bis: T.blick, ab: 10 },
  { datei: "flur", von: T.blick, bis: T.immer, ab: 42 },
  { datei: "sofa", von: T.immer, bis: 97, ab: 16, nah: [1.36, 0, 24] },
  { datei: "kueche", von: 97, bis: 112, ab: 24, nah: [1.25, 80, 40] },
  { datei: "niesen", von: 112, bis: T.stopp, ab: 27 },
  { datei: "tippen", von: T.stopp, bis: T.lauf, ab: 6 },
  { datei: "strasse", von: T.lauf, bis: 330, ab: 12 },
  { datei: "pfuetze", von: 330, bis: T.trainierst, ab: 5 },
  { datei: "selfie", von: T.trainierst, bis: T.schluss, ab: 80 },
];

/** Klänge zum Bild, für ton/immer.js (Zeit in Bildern). */
export function cues(): { bild: number; art: string; i?: number }[] {
  const r: { bild: number; art: string; i?: number }[] = [{ bild: T.karte, art: "whoosh" }, { bild: T.karteWeg, art: "whoosh" }, { bild: T.frage, art: "senden" }];
  for (let b = T.tippt; b < T.antwort; b += 3) r.push({ bild: b, art: "tippen" });
  r.push({ bild: T.antwort, art: "empfangen" }, { bild: T.weg, art: "whoosh" }, { bild: T.ziehen + 16, art: "klick" }, { bild: T.neu, art: "stempel", i: 1 }, { bild: T.kuerzer, art: "runter" });
  T.etiketten.forEach((b, i) => r.push({ bild: b, art: "pop", i }));
  return r;
}
