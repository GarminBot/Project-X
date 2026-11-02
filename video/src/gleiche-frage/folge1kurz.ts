/**
 * Folge 1 als Kurzschnitt (14 s, Ziel: Teilen): dieselben Aufnahmen und
 * Markierungen wie folge1.ts, aber nach der Recherche vom 02.11.2026 als
 * «Meme-Schnitt» — Frage, je Antwort zwei markierte Zeilen, harter Schnitt
 * zwischen Chatbot und Sniixx, ein Satz Fazit, Schluss. Der Beweis im Plan
 * steht nur im langen Schnitt.
 *
 * Fair wie der lange Schnitt: je 10 Schläge, je zwei markierte Stellen, keine
 * Urteile (bei keinem), Zeitraffer angeschrieben, Name des Chatbots abgedeckt.
 */
import { cuesAus, dauer, type Folge } from "./folge.ts";
import { FOLGE1 } from "./folge1.ts";

const [chatPlan, chat50, chat60, chatFrage] = FOLGE1.chatbot.schirm.stellen ?? [];
const [sniixxLocker, sniixxAbsicht] = FOLGE1.sniixx.schirme[0].stellen ?? [];
const nach = (s: NonNullable<typeof chatPlan>, ab: number, bis: number) => ({ ...s, ab, bis });
void chatPlan;

export const FOLGE1KURZ: Folge = {
  ...FOLGE1,
  hinweis: "Gefilmt am So 1.11.2026 · Fynns eigenes Konto",
  teaser: undefined,
  szenen: {
    haken: [0, 3],
    chatbot: [3, 10],
    sniixx: [13, 10],
    plan: [23, 0],
    fazit: [23, 5],
    ende: [28, 2],
  },
  schlaege: 30,
  posen: {
    chatbot: [
      { f: 0, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 30, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 48, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 181, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 182, cx: -700, top: 330, w: 620, rot: 0 }, // harter Schnitt
    ],
    sniixx: [
      { f: 0, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 30, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 46, cx: 1530, top: 620, w: 400, rot: -30 },
      { f: 181, cx: 1700, top: 330, w: 620, rot: 0 },
      { f: 182, cx: 470, top: 330, w: 620, rot: 0 }, // harter Schnitt
      { f: 322, cx: 470, top: 330, w: 620, rot: 0, o: 1 },
      { f: 340, cx: 470, top: 540, w: 500, rot: 0, o: 0.14, blur: 10 },
      { f: 380, cx: 470, top: 560, w: 500, rot: 0, o: 0, blur: 10 },
    ],
  },
  chatbot: {
    ...FOLGE1.chatbot,
    schirm: {
      ...FOLGE1.chatbot.schirm,
      spur: [
        [0, 44.0], // Haken und Chatbot: der erste Absatz steht
        [128, 44.0],
        [136, 57.5], // Zeitraffer bis zum letzten Satz (angeschrieben)
      ],
      flecken: [{ x: 36, y: 2096, b: 820, h: 120, farbe: "#151515", ab: 134 }],
      // Zur Annahme gehört seine eigene Bitte um den echten Umfang (Prüfer 02.11.: sonst wirkt er sorgloser, als er war)
      stellen: [nach(chat50, 60, 128), { ...nach(chat60, 140, 182), zeilen: [...chat60.zeilen, ...chatFrage.zeilen] }],
    },
  },
  sniixx: {
    ...FOLGE1.sniixx,
    wische: [0],
    schirme: [{
      ...FOLGE1.sniixx.schirme[0],
      spur: [[0, 22.5], [250, 22.5], [262, 35.0]], // Zeitraffer zur Begründung (angeschrieben)
      stellen: [nach(sniixxLocker, 184, 250), nach(sniixxAbsicht, 266, 322)],
    }],
  },
  zeitraffer: [[128, 138], [250, 262]],
  zitate: { chatbot: [], sniixx: [] },
  stempel: { chatbot: [], sniixx: [] },
  karten: [{ ...FOLGE1.karten[0], ab: 84, bis: 128 }],
  kamera: [
    { f: 0, x: 540, y: 960, zoom: 1 },
    { f: 52, x: 540, y: 960, zoom: 1 },
    { f: 64, x: 490, y: 904, zoom: 1.7 }, // «… etwa 50 km pro Woche läufst»
    { f: 126, x: 490, y: 904, zoom: 1.7 },
    { f: 134, x: 540, y: 960, zoom: 1 },
    { f: 138, x: 540, y: 960, zoom: 1 },
    { f: 148, x: 490, y: 1100, zoom: 1.6 }, // «Das ergibt ungefähr 57–60 km Laufen», «Schreib mir deinen tatsächlichen Wochenumfang»
    { f: 181, x: 490, y: 1100, zoom: 1.6 },
    { f: 182, x: 450, y: 790, zoom: 2.0 }, // harter Schnitt auf «Entlastungswoche … alle locker»
    { f: 248, x: 450, y: 790, zoom: 2.0 },
    { f: 256, x: 540, y: 960, zoom: 1 },
    { f: 262, x: 540, y: 960, zoom: 1 },
    { f: 272, x: 450, y: 892, zoom: 2.0 }, // «Keine Schwelle, keine HIT. Das ist Absicht …»
    { f: 314, x: 450, y: 892, zoom: 2.0 },
    { f: 324, x: 540, y: 960, zoom: 1 },
  ],
  beweisKopf: { ab: 99999, text: "" },
  zaehler: undefined,
  fazit: [
    { ab: 324, text: "Der Chatbot:", groesse: 56, farbe: "grau", y: 520 },
    { ab: 328, text: "plant neu und schätzt|deinen Umfang.", groesse: 80, y: 590 },
    { ab: 344, text: "Sniixx:", groesse: 56, farbe: "grau", y: 820 },
    { ab: 348, text: "*kennt deinen Plan.*", groesse: 96, y: 890 },
  ],
  ende: { ab: 392, knopf: 99999, bio: 398, frage: "Wer hat besser geantwortet?", frageAb: 364, frageY: 1090 },
};

export const SZENEN = FOLGE1KURZ.szenen;
export const SCHLAEGE = FOLGE1KURZ.schlaege;
export const DAUER = dauer(FOLGE1KURZ);
export const cues = () => cuesAus(FOLGE1KURZ);
