/**
 * «Irgendwas ist immer» (IMMER.md): die Taktkarte der 15-Sekunden-Anzeige.
 * 120 BPM bei 30 fps, ein Schlag = 15 Bilder. Jeder Schnitt liegt auf einem
 * Schlag, die Musik (ton/immer.js) liest dieselben Zahlen.
 */
export const FPS = 30;
export const BPM = 120;
export const DAUER = 450;

export const T = {
  haken: 0, // die Flut (A) oder das Bett (B), der Satz steht ab Bild 0
  immer: 75, // «Irgendwas ist immer.»
  wechsel: 105, // zweiter Schnitt darin
  stopp: 135, // alles steht, die Musik auch
  frage: 147, // die Nachricht geht raus
  tippt: 165,
  antwort: 186, // «Erledigt.» — ab hier laufen die Bälle zurück
  weg: 200,
  ziehen: 203,
  neu: 216,
  kuerzer: 228,
  etiketten: [238, 243, 248],
  satz: 222, // «Eine Nachricht. Der Plan ist neu.»
  krete: 300,
  schluss: 375,
} as const;

export type Fassung = "a" | "b";

/**
 * Alle Sätze im Bild. Jeder ist durch pruefeText (web/lib/marketing/pruefung.ts).
 * Hellrot trägt nur das Problem (Longrun?, Intervalle?), nie die Lösung: Rot heisst nie «gut».
 */
export const TEXT = {
  a: { haken: "Samstag Turnier.|Und mein *Longrun?*", stopp: "Schreib es|deinem Coach.", satz: "Eine Nachricht.|Der Plan ist neu." },
  b: { haken: "Dritte kurze Nacht.|Heute *Intervalle?*", stopp: "Dein Coach|sieht es.", satz: "Intervalle raus.|Der Plan ist neu." },
  immer: "Irgendwas|ist immer.",
  krete: "Dein Coach|denkt voraus.|Du trainierst.",
  knopf: "14 Tage kostenlos testen",
  unten: "Ohne Karte · sniixx.com",
  ki: "Filmszenen: KI-generiert",
  demo: "App-Ansicht aus dem Demo-Konto",
} as const;

/** Klänge zum Bild, für ton/immer.js (Zeit in Bildern). */
export function cues(fassung: Fassung): { bild: number; art: string; i?: number }[] {
  const r: { bild: number; art: string; i?: number }[] = [{ bild: T.stopp + 2, art: "whoosh" }];
  if (fassung === "a") {
    r.push({ bild: T.frage, art: "senden" });
    for (let b = T.tippt; b < T.antwort; b += 3) r.push({ bild: b, art: "tippen" });
    r.push({ bild: T.antwort, art: "empfangen" }, { bild: T.weg, art: "whoosh" }, { bild: T.ziehen + 16, art: "klick" }, { bild: T.neu, art: "stempel", i: 1 }, { bild: T.kuerzer, art: "runter" });
    T.etiketten.forEach((b, i) => r.push({ bild: b, art: "pop", i }));
  } else {
    r.push({ bild: T.frage, art: "zeichnen", i: T.antwort - T.frage }, { bild: T.antwort, art: "alarm" }, { bild: T.neu, art: "runter" }, { bild: T.kuerzer, art: "stempel", i: 1 }, { bild: T.etiketten[0], art: "pop", i: 1 });
  }
  return r;
}
