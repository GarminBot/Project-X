/**
 * Folge 5: «Warum soll ich so viel locker laufen?» — gedreht am 01.11.2026
 * von Fynn mit seinem eigenen Konto (Aufnahmen in public/gleiche-frage/f5,
 * nicht versioniert): a = Chatbot, b = Sniixx im Web-Chat, c = /plan.
 *
 * Alle Zeiten in Bildern des Reels (30 fps), alle Koordinaten in Pixeln der
 * Aufnahme (384×848, die WhatsApp-Fassung; die Originale skalieren gleich).
 * Kein React hier: der Ton (ton/baue-ton.mjs) liest dieselbe Datei.
 *
 * Fair nach dem Drehbuch (GLEICHE-FRAGE.md): beide Antworten ganz im Bild,
 * die Zitate wörtlich (Auslassungen mit «…»), dieselbe Zeit für beide (16
 * Schläge), gleich lange Urteile, das Warten bei beiden herausgeschnitten,
 * Zeitraffer nur angeschrieben. Name und Logo des Chatbots stehen nur beim
 * Tippen und ab 53.9 s im Bild — beides ist nicht im Schnitt.
 * Geprüft von drei unabhängigen Prüfern am 01.11.2026 (Fairness/Recht,
 * Datenschutz/Neutralität, Bild/Ton/Technik), Befunde eingearbeitet.
 */
import { s, type Cue, type Punkt } from "./takt.ts";

export type Pose = { f: number; cx: number; top: number; w: number; rot?: number; o?: number; blur?: number };
export type Zitat = { ab: number; bis: number; x: number; y: number; breite: number; text: string; seite: "links" | "rechts" };
export type Stempel = { ab: number; text: string; y: number };
/** Eine markierte Stelle: Zeilen der Aufnahme (Mitte y, von x0 bis x1). */
export type Stelle = { ab: number; bis: number; zeilen: readonly (readonly [number, number, number])[] };
export type Zeile = { y0: number; y1: number; ab: number; art: "locker" | "kraft"; mitte: number };

export const SZENEN = {
  haken: [0, 6],
  chatbot: [6, 16],
  sniixx: [22, 16],
  plan: [38, 8],
  fazit: [46, 8],
  ende: [54, 6],
} as const;
export type Szene = keyof typeof SZENEN;
export const SCHLAEGE = 60;
export const DAUER = s(SCHLAEGE); // 840 Bilder = 28.0 s
export const von = (n: Szene) => s(SZENEN[n][0]);
export const bis = (n: Szene) => s(SZENEN[n][0] + SZENEN[n][1]);

export const FRAGE = "Warum soll ich|so viel|*locker laufen?*";
export const FRAGE_KURZ = "«Warum soll ich so viel locker laufen?»";

/** Die Handys auf der Bühne (Mitte x, Oberkante, Breite, Drehung um y). */
export const POSEN: Record<"chatbot" | "sniixx", Pose[]> = {
  chatbot: [
    { f: 0, cx: 268, top: 760, w: 400, rot: 14, o: 0.45 },
    { f: 10, cx: 268, top: 690, w: 400, rot: 8, o: 1 },
    { f: 70, cx: 268, top: 690, w: 400, rot: 8 },
    { f: 94, cx: 470, top: 330, w: 620, rot: 0 },
    { f: 298, cx: 470, top: 330, w: 620, rot: 0 },
    { f: 316, cx: -430, top: 330, w: 620, rot: -30 },
  ],
  sniixx: [
    { f: 0, cx: 732, top: 760, w: 400, rot: -14, o: 0.45 },
    { f: 10, cx: 732, top: 690, w: 400, rot: -8, o: 1 },
    { f: 72, cx: 732, top: 690, w: 400, rot: -8 },
    { f: 90, cx: 1530, top: 620, w: 400, rot: -30 },
    { f: 298, cx: 1530, top: 330, w: 620, rot: 30 },
    { f: 318, cx: 470, top: 330, w: 620, rot: 0 },
    { f: 532, cx: 470, top: 330, w: 620, rot: 0 },
    { f: 552, cx: 460, top: 316, w: 560, rot: 0 },
    { f: 644, cx: 460, top: 316, w: 560, rot: 0, o: 1 },
    { f: 668, cx: 470, top: 540, w: 500, rot: 0, o: 0.16, blur: 10 },
    { f: 756, cx: 470, top: 560, w: 500, rot: 0, o: 0, blur: 10 },
  ],
};

/** Welche Sekunde der Aufnahme auf welchem Bild steht (Zeitraffer = steiler). */
export const SPUREN: Record<"chatbot" | "sniixx" | "plan", { datei: string; zeit: string; status: string; spur: readonly Punkt[] }> = {
  chatbot: {
    datei: "gleiche-frage/f5/a.mp4", zeit: "15:36", status: "#141414",
    // Das Warten ist bei BEIDEN herausgeschnitten (Chatbot ~14 s, Sniixx ~10 s): beide steigen
    // mit der Frage oben und der Antwort darunter ein. Schneller als echt laeuft nur das
    // Durchscrollen der langen Chatbot-Antwort, und das steht als Zeitraffer angeschrieben.
    spur: [
      [0, 29.5], [84, 29.5], // Haken: die Antwort steht (wie bei Sniixx)
      [84.01, 26.3], [120, 27.5], // die Antwort erscheint unter der Frage (Echtzeit)
      [270, 53.4], // die ganze Antwort bis zum letzten Satz, im Zeitraffer gescrollt (5.2×)
      // Halten bei 53.4 s: «Übrigens … 4:00/km ergeben 40 Minuten.» steht ganz; ab 53.9 s stünde der Name der App im Bild
    ],
  },
  sniixx: {
    datei: "gleiche-frage/f5/b.mp4", zeit: "15:37", status: "#171012",
    spur: [
      [0, 29.0], [306, 29.0],
      [306.01, 25.0], [321, 25.5], // Frage oben, ganze Antwort darunter (Echtzeit), dann steht sie
    ],
  },
  plan: {
    datei: "gleiche-frage/f5/c.mp4", zeit: "15:39", status: "#171012",
    spur: [[532, 5.5], [562, 6.5]], // Echtzeit; ab 5.0 s steht die Liste
  },
};

/** Zeitraffer-Hinweis an der Aufnahme (von, bis). */
export const ZEITRAFFER: readonly (readonly [number, number])[] = [[120, 270]];

/** Wörtliche Ausschnitte der beiden Antworten. */
export const ZITATE: Record<"chatbot" | "sniixx", Zitat[]> = {
  chatbot: [
    // Zeitlich an die Stelle gelegt, an der die Zeile durchs Bild scrollt (Sekunde 27.5 + 0.1727 × (Bild − 120)).
    // Alle weg, bevor die Antwort am Ende steht (ab Bild 270): der letzte Absatz bleibt frei.
    { ab: 100, bis: 150, x: 40, y: 600, breite: 560, seite: "links", text: "Ein 10er wird zu rund 85–90 % aerob bestritten." },
    { ab: 146, bis: 200, x: 400, y: 820, breite: 530, seite: "rechts", text: "Locker kannst du 50–70 km pro Woche laufen, ohne kaputtzugehen." },
    { ab: 212, bis: 258, x: 40, y: 980, breite: 560, seite: "links", text: "Gut belegt ist die Faustregel 80/20: etwa 80 % locker, 20 % hart." },
    { ab: 236, bis: 264, x: 400, y: 1170, breite: 530, seite: "rechts", text: "„Locker“ heisst bei deinem Ziel ungefähr 4:45–5:30/km …" },
  ],
  sniixx: [
    // Neben die markierten Zeilen gelegt (Bildschirm-y der Stellen: 724, 953–1087, 1185–1219, 1319–1350)
    { ab: 336, bis: 388, x: 400, y: 780, breite: 530, seite: "rechts", text: "Weil Umfang nur locker geht." },
    { ab: 396, bis: 456, x: 40, y: 1110, breite: 600, seite: "links", text: "… deine aerobe Ökonomie ist 6 % gesunken, du läufst im Schnitt 17 km pro Woche." },
    { ab: 428, bis: 460, x: 400, y: 740, breite: 530, seite: "rechts", text: "Das ist zu wenig Menge, nicht zu wenig Härte …" },
    { ab: 466, bis: 530, x: 400, y: 950, breite: 530, seite: "rechts", text: "… der Fussball als Intensitätslieferant fällt ab 11.11. weg." },
    { ab: 496, bis: 530, x: 40, y: 600, breite: 560, seite: "links", text: "Also: viel ruhig, einmal pro Woche richtig hart." },
  ],
};

/** Die Urteile, je zwei, gleich gebaut und gleich lange im Bild (rund 4.3 und 3.7 s). */
export const STEMPEL: Record<"chatbot" | "sniixx", Stempel[]> = {
  chatbot: [
    { ab: 176, text: "Gut erklärt", y: 392 },
    { ab: 196, text: "Kennt dein Ziel", y: 476 },
  ],
  sniixx: [
    { ab: 406, text: "Gut erklärt", y: 392 },
    { ab: 426, text: "Kennt dein Training", y: 476 },
  ],
};

/** Markierte Zeilen der Sniixx-Antwort (b, 25.5 s): [Mitte y, x0, x1]. */
// Wortgrenzen gemessen (helle Spalten je Zeile, scratchpad werk/woerter.cjs) bei 29.0 s; bei 25.5 s
// steht alles 44.5 px tiefer (gemessen: erste Zeile 248 statt 203.5, jede Zeile gleich).
const TIEFER = 44.5;
export const STELLEN: Stelle[] = [
  // «Weil Umfang nur locker geht.»
  { ab: 330, bis: 390, zeilen: [[203, 29, 204]] },
  // «Bei dir ist das kein Prinzip, sondern der Befund: … 17 km pro Woche. Das ist zu wenig Menge, nicht zu wenig Härte»
  { ab: 390, bis: 460, zeilen: [[356.5, 29, 266], [378.5, 29, 270], [400.6, 29, 273], [422.6, 29, 276], [444.7, 29, 101]] },
  // «Und der Fussball als Intensitätslieferant fällt ab 11.11. weg.» und «Also: viel ruhig, einmal pro Woche richtig hart.»
  { ab: 460, bis: 532, zeilen: [[510.4, 29, 295], [532.4, 29, 103], [598.6, 162, 255], [620.6, 29, 212]] },
].map((x) => ({ ...x, zeilen: x.zeilen.map(([y, a, b]) => [y + TIEFER, a, b] as const) }));

/** Die Tage der nächsten Woche (c, 6.5 s): Band y0–y1, Mitte, ab wann markiert. */
export const ZEILEN: Zeile[] = [
  { y0: 198, y1: 269, mitte: 233, ab: 560, art: "locker" },
  { y0: 269, y1: 350, mitte: 309.5, ab: 567, art: "locker" },
  { y0: 350, y1: 447, mitte: 398.5, ab: 574, art: "locker" },
  { y0: 447, y1: 528, mitte: 487.5, ab: 581, art: "kraft" },
  { y0: 528, y1: 608, mitte: 568, ab: 588, art: "locker" },
  { y0: 608, y1: 689, mitte: 648.5, ab: 595, art: "locker" },
  { y0: 689, y1: 786, mitte: 737.5, ab: 602, art: "locker" },
];
/** Das Typ-Kürzel «[strength_training]» im Titel vom Do 05.11. (ein Anzeigefehler der App) deckt ein Fleck im Grund der Zeile ab. */
// Schrift gemessen bei x 92–199, y 483–495; Grund ringsum #160f0e.
export const FLECK = { x: 88, y: 478, b: 117, h: 21, farbe: "#160f0e" };

// Die Woche stand schon vor der Frage (Entlastungswoche, «vom Coach geplant bis 15.11.»): deshalb
// «Und im Plan», nicht «danach», und der Zähler nennt die Entlastungswoche.
export const PLAN_KOPF = { ab: 532, text: "Und im Plan: *die nächste Woche.*" };
export const ZAEHLER = { ab: 616, text: "Entlastungswoche: 6× locker · 1× Kraft" };

export const FAZIT = {
  zeilen: [
    { ab: 646, text: "Erklären:", groesse: 64, farbe: "grau" as const },
    { ab: 652, text: "unentschieden.", groesse: 104 },
    { ab: 686, text: "Sniixx kennt dazu|dein Training", groesse: 80 },
    { ab: 714, text: "*und plant auch so.*", groesse: 92 },
  ],
};

export const ENDE = { ab: 756, knopf: 784, bio: 798 };

/** Alle Ereignisse für den Ton — dieselben Bilder wie im Bild. */
export function cues(): Cue[] {
  const c: Cue[] = [];
  const add = (bild: number, art: string, wert?: number) => c.push({ bild, art, wert });
  add(0, "start");
  add(4, "heben");
  add(28, "vs");
  add(70, "whoosh");
  add(92, "empfangen"); // die Antwort des Chatbots erscheint
  ZEITRAFFER.forEach(([a, b]) => add(a, "zeitraffer", b - a));
  ZITATE.chatbot.forEach((z, i) => add(z.ab, "pop", i));
  STEMPEL.chatbot.forEach((x, i) => add(x.ab, "stempel", i));
  add(298, "whoosh");
  add(322, "empfangen");
  STELLEN.forEach((x) => add(x.ab, "zeichnen"));
  ZITATE.sniixx.forEach((z, i) => add(z.ab, "pop", i + 1));
  STEMPEL.sniixx.forEach((x, i) => add(x.ab, "stempel", i + 2));
  add(PLAN_KOPF.ab, "gleiten");
  ZEILEN.forEach((z, i) => add(z.ab, "chip", i));
  add(ZAEHLER.ab, "pop", 4);
  add(von("fazit"), "sog");
  FAZIT.zeilen.filter((_, i) => i !== 0).forEach((z) => add(z.ab, "ein"));
  add(ENDE.ab, "einschlag");
  add(ENDE.knopf, "knopf");
  add(ENDE.bio, "bio");
  return c.sort((a, b) => a.bild - b.bild);
}
