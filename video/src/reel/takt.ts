/**
 * Die Taktkarte des Reels (30 s, Instagram). Eigene Zahlen, damit die lange
 * Fassung (../takt.ts) unveraendert bleibt.
 *
 * 128.57 BPM bei 30 fps: ein Schlag sind genau 14 Bilder, ein Takt 56. Die
 * Szenen stehen in SCHLAEGEN (nicht in Takten), damit ein Schnitt auch mitten
 * im Takt auf einem Schlag liegen kann.
 */
export const FPS = 30;
export const SCHLAG_F = 14;
export const TAKT_F = SCHLAG_F * 4; // 56
export const BPM = (FPS * 60) / SCHLAG_F; // 128.571...

/** Schlag -> Bild. */
export const s = (schlag: number) => Math.round(schlag * SCHLAG_F);

/** Die Szenen in Schlaegen (Anfang, Laenge). */
export const SZENEN = {
  haken: [0, 6],
  leben: [6, 6],
  drop: [12, 7],
  verbinden: [19, 6],
  chat: [25, 11],
  nacht: [36, 7],
  sport: [43, 9],
  finale: [52, 12],
} as const;

export type ReelSzene = keyof typeof SZENEN;
export const SCHLAEGE_GESAMT = 64;
export const DAUER = s(SCHLAEGE_GESAMT); // 896 Bilder = 29.87 s

export const von = (n: ReelSzene) => s(SZENEN[n][0]);
export const laenge = (n: ReelSzene) => s(SZENEN[n][1]);

/**
 * Die Zeitkarten: welches Bild der langen Fassung an welchem Bild des Reels
 * steht, je Szene lokal ([Reel-Bild, Bild der langen Szene], stueckweise
 * linear). Die Ereignisse der langen Fassung liegen so auf Schlaegen des
 * Reels — und der Ton rechnet mit derselben Karte (cues.ts).
 */
export type Karte = readonly (readonly [number, number])[];
export const KARTEN: Partial<Record<ReelSzene, Karte>> = {
  // Die Woche steht schon im ersten Bild (kein Einblenden auf dem Schlag), der erste
  // Stempel "4 h Schlaf" schlaegt auf den Schnitt, die weiteren auf Achteln bis Schlag 2:
  // so steht auch der letzte ("Regen") eine Sekunde, bevor auf Schlag 4 alles faellt.
  // Auf Schlag 5 steht die Nulllinie bis zum Drop.
  leben: [[0, 30], [28, 90], [56, 120], [70, 166], [84, 175]],
  // Einschlag etwas schneller als in Echtzeit, der Satz ab Schlag 2, danach steht er
  drop: [[0, 0], [28, 40], [98, 109]],
  // Ein Schlag der langen Fassung (15) auf einen des Reels (14): die Chips landen auf Sechzehnteln.
  // Ab Bild 7.5 der langen Szene: der erste Chip fliegt auf dem Schnitt los, Zeichen und Titel stehen schon.
  verbinden: [[0, 7.5], [84, 97.5]],
  // Frage auf Schlag 1, "Erledigt." auf Schlag 3, dann je Schlag eine Aenderung, Etiketten auf 7 und 7.5
  chat: [[0, 10], [14, 20], [42, 48], [56, 66], [70, 83], [84, 98], [98, 110], [105, 118], [154, 140]],
  // Kurve in zwei Schlaegen, Alarm auf Schlag 2, Zurueckstufen auf Schlag 3, der Stempel
  // "zurueckgestuft" schlaegt auf Schlag 4 ein (lang 82) und sitzt sieben Bilder spaeter;
  // danach stehen Pointe und neue Einheit drei Schlaege (1.4 s) bis zum Schnitt.
  // Ab Bild 8 der langen Szene: auf dem Schnitt stehen Dachzeile und Titelanfang schon.
  nacht: [[0, 8], [28, 58], [42, 72], [56, 82], [63, 88], [98, 100]],
  // Neun Schnitte auf Achteln (10 -> 7 Bilder). Je Schnitt springt das erste Reel-Bild
  // gleich fuenf Bilder weit, damit der Name schon steht — sonst waere er bei
  // sieben Bildern je Sportart kaum zu lesen. Dann das Raster: Kacheln und
  // Abdunkelung schnell, damit der Satz nicht ueber hellen Fotos steht, dann ruhig.
  sport: [
    ...Array.from({ length: 9 }, (_, k): [number, number][] => [[k * 7, k * 10], [k * 7 + 1, k * 10 + 5]]).flat(),
    [63, 90], [70, 108], [126, 111],
  ],
  // Ab dem Einschlag der langen Fassung (60), fast in Echtzeit: der Knopf auf Schlag 3,
  // "Link in Bio" auf Schlag 4, die zwei Herzschlaege auf Schlag 9 und 11
  finale: [[0, 60], [42, 100], [56, 114], [126, 180], [154, 210], [168, 224]],
};

/** Reel-Bild (lokal) -> Bild der langen Szene. */
export function innen(karte: Karte, f: number) {
  if (f <= karte[0][0]) return karte[0][1] + (f - karte[0][0]) * rate(karte, 0);
  for (let i = 0; i < karte.length - 1; i++) {
    const [a, x] = karte[i];
    const [b, y] = karte[i + 1];
    if (f <= b) return x + ((f - a) / (b - a)) * (y - x);
  }
  const n = karte.length - 1;
  return karte[n][1] + (f - karte[n][0]) * rate(karte, n - 1);
}

/** Bild der langen Szene -> Reel-Bild (lokal), oder null, wenn es nicht vorkommt. */
export function aussen(karte: Karte, g: number): number | null {
  for (let i = 0; i < karte.length - 1; i++) {
    const [a, x] = karte[i];
    const [b, y] = karte[i + 1];
    if (g >= x && g <= y && y > x) return a + ((g - x) / (y - x)) * (b - a);
  }
  return null;
}

function rate(karte: Karte, i: number) {
  const [a, x] = karte[i];
  const [b, y] = karte[i + 1];
  return (y - x) / (b - a);
}
