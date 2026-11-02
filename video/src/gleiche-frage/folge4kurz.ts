/**
 * Folge 4 als Kurzschnitt (15 s, Ziel: Teilen): dieselben Aufnahmen und
 * Markierungen wie folge4.ts. Frage, je Antwort zwei markierte Zeilen, harter
 * Schnitt, dann die Auflösung in der App (18.5 + 16.8 + 5.3 = 40.6 km) und
 * «beide richtig». Das Dashboard steht nur im langen Schnitt.
 *
 * Fair wie der lange Schnitt: je 9 Schläge, je zwei markierte Stellen, keine
 * Urteile (bei keinem), «letzte Woche» beim Chatbot offen angeschrieben.
 */
import { cuesAus, dauer, type Folge } from "./folge.ts";
import { FOLGE4 } from "./folge4.ts";

const [chat185, chatRad] = FOLGE4.chatbot.schirm.stellen ?? [];
const [sniixx41, sniixxMorgen] = FOLGE4.sniixx.schirme[0].stellen ?? [];
const nach = (s: NonNullable<typeof chat185>, ab: number, bis: number) => ({ ...s, ab, bis });

export const FOLGE4KURZ: Folge = {
  ...FOLGE4,
  teaser: undefined,
  szenen: {
    haken: [0, 3],
    chatbot: [3, 9],
    sniixx: [12, 9],
    plan: [21, 5],
    fazit: [26, 4],
    ende: [30, 2],
  },
  schlaege: 32,
  posen: {
    chatbot: [
      { f: 0, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 30, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 48, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 167, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 168, cx: -700, top: 330, w: 620, rot: 0 }, // harter Schnitt
    ],
    sniixx: [
      { f: 0, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 30, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 46, cx: 1530, top: 620, w: 400, rot: -30 },
      { f: 167, cx: 1700, top: 330, w: 620, rot: 0 },
      { f: 168, cx: 470, top: 330, w: 620, rot: 0 }, // harter Schnitt
      { f: 364, cx: 470, top: 330, w: 620, rot: 0, o: 1 },
      { f: 382, cx: 470, top: 540, w: 500, rot: 0, o: 0.14, blur: 10 },
      { f: 420, cx: 470, top: 560, w: 500, rot: 0, o: 0, blur: 10 },
    ],
  },
  chatbot: {
    ...FOLGE4.chatbot,
    schirm: { ...FOLGE4.chatbot.schirm, spur: [[0, 11.5]], stellen: [nach(chat185, 60, 114), nach(chatRad, 116, 168)] },
  },
  sniixx: {
    ...FOLGE4.sniixx,
    zeiten: ["15:51", "15:55"],
    wische: [0, 294],
    schirme: [
      { ...FOLGE4.sniixx.schirme[0], spur: [[0, 20.5]], stellen: [nach(sniixx41, 170, 234), nach(sniixxMorgen, 236, 294)] },
      { ...FOLGE4.sniixx.schirme[2], rahmen: [{ ab: 306, x: 30, y: 2002, b: 1110, h: 114, art: "wert" }] },
    ],
  },
  zeitraffer: [],
  zitate: { chatbot: [], sniixx: [] },
  stempel: { chatbot: [], sniixx: [] },
  karten: [],
  kamera: [
    { f: 0, x: 540, y: 960, zoom: 1 },
    { f: 52, x: 540, y: 960, zoom: 1 },
    { f: 64, x: 490, y: 700, zoom: 1.7 }, // Frage und «… 18,5 km gelaufen …»
    { f: 108, x: 490, y: 700, zoom: 1.7 },
    { f: 120, x: 490, y: 1060, zoom: 1.7 }, // «Dazu kamen 16,8 km auf dem Rad …»
    { f: 167, x: 490, y: 1060, zoom: 1.7 },
    { f: 168, x: 450, y: 750, zoom: 2.0 }, // harter Schnitt auf «41 km diese Woche …»
    { f: 226, x: 450, y: 750, zoom: 2.0 },
    { f: 238, x: 450, y: 1041, zoom: 2.0 }, // «… ab morgen geht das Volumen … runter»
    { f: 286, x: 450, y: 1041, zoom: 2.0 },
    { f: 298, x: 540, y: 960, zoom: 1 },
    { f: 306, x: 540, y: 960, zoom: 1 },
    { f: 318, x: 490, y: 1240, zoom: 1.5 }, // «… Laufen 18.5 km · Rad 16.8 km · Fussball 5.3 km — zusammen 40.6 km»
    { f: 356, x: 490, y: 1240, zoom: 1.5 },
    { f: 366, x: 540, y: 960, zoom: 1 },
  ],
  beweisKopf: { ab: 294, text: "In der App: beides stimmt." },
  zaehler: { ab: 318, text: "18.5 + 16.8 + 5.3 = 40.6 km", y: 392 },
  fazit: [
    { ab: 366, text: "Diese Woche zählen:", groesse: 60, farbe: "grau", y: 560 },
    { ab: 372, text: "beide richtig.", groesse: 104, y: 640 },
  ],
  ende: { ab: 420, knopf: 99999, bio: 426, frage: "Wer hat besser geantwortet?", frageAb: 392, frageY: 860 },
};

export const SZENEN = FOLGE4KURZ.szenen;
export const SCHLAEGE = FOLGE4KURZ.schlaege;
export const DAUER = dauer(FOLGE4KURZ);
export const cues = () => cuesAus(FOLGE4KURZ);
