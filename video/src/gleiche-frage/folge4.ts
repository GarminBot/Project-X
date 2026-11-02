/**
 * Folge 4: «Wie viele Kilometer waren es diese Woche?» — gedreht am So
 * 01.11.2026 von Fynn mit seinem eigenen Konto (Originale per Kabel in
 * public/gleiche-frage/f4, nicht versioniert): a = Chatbot (15:53), b = Sniixx
 * im Web-Chat (15:51), c = Dashboard «Letzte 7 Tage» (15:50), d = Analyse
 * «Woche für Woche», Bildschirmfoto (15:55).
 *
 * Gefilmt am Sonntag: «diese Woche» ist für Coach und App 26.10.–1.11. Beim
 * Chatbot hat Fynn «letzte Woche» getippt; der Chatbot rechnet selbst mit
 * 26.10.–1.11. (steht in seiner Antwort). Das steht offen im Bild.
 *
 * Die Wendung: zwei Zahlen, 18,5 und 41 km, und beide stimmen. Der Chatbot
 * zählt die Läufe (und nennt Rad und Fussball dazu), Sniixx alles zusammen;
 * die App zeigt beides (40.5 km in den letzten 7 Tagen, 18.5 + 16.8 + 5.3 =
 * 40.6 km in der Wochenanalyse).
 *
 * Koordinaten wie in Folge 1 (Pixel der Originale, Kamera in Pixeln der Bühne).
 * Fair nach dem Drehbuch: gleich viel Zeit, gleich viele und gleich lange
 * Urteile, das Warten bei beiden herausgeschnitten (Chatbot 2 s, Sniixx 7 s).
 * Name und Modell des Chatbots stehen beim Tippen (nicht im Schnitt) und als
 * Fusszeile unter der Antwort (abgedeckt).
 */
import { cuesAus, dauer, type Folge } from "./folge.ts";
import { ORIGINAL } from "./quelle.ts";

const CHATBOT_GRUND = "#151515";
const SNIIXX_GRUND = "#181010";

export const FOLGE4: Folge = {
  nr: 4,
  // Ohne Nummer: gepostet wird in anderer Reihenfolge als gedreht (1, 4, 5, 2, 3)
  dachzeile: "Gleiche Frage",
  frage: "Wie viele Kilometer|waren es diese Woche?",
  // In Guillemets steht, was getippt wurde (bei Sniixx «Wieviele km waren es diese woche?»)
  frageKurz: "«Wieviele km waren es diese Woche?»",
  hinweis: "Gefilmt am So 1.11.2026 · Fynns eigenes Konto",
  hakenHinweis: "Chatbot: «letzte Woche» getippt, er meint 26.10.–1.11.",
  kopfHinweis: { chatbot: "Getippt: «letzte Woche» · er meint 26.10.–1.11." },
  teaser: {
    chatbot: "… bist du 18,5 km gelaufen …",
    sniixx: "41 km diese Woche …",
  },
  szenen: {
    haken: [0, 5],
    chatbot: [5, 16],
    sniixx: [21, 16],
    plan: [37, 10],
    fazit: [47, 8],
    ende: [55, 3],
  },
  schlaege: 58,
  posen: {
    chatbot: [
      { f: 0, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 56, cx: 268, top: 760, w: 400, rot: 8 },
      { f: 78, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 284, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 302, cx: -430, top: 330, w: 620, rot: -30 },
    ],
    sniixx: [
      { f: 0, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 58, cx: 732, top: 760, w: 400, rot: -8 },
      { f: 76, cx: 1530, top: 620, w: 400, rot: -30 },
      { f: 284, cx: 1530, top: 330, w: 620, rot: 30 },
      { f: 304, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 518, cx: 470, top: 330, w: 620, rot: 0 },
      { f: 538, cx: 400, top: 316, w: 540, rot: 0 },
      { f: 658, cx: 400, top: 316, w: 540, rot: 0, o: 1 },
      { f: 682, cx: 430, top: 540, w: 500, rot: 0, o: 0.16, blur: 10 },
      { f: 742, cx: 430, top: 560, w: 500, rot: 0, o: 0, blur: 10 },
    ],
  },
  chatbot: {
    zeit: "15:53", status: CHATBOT_GRUND,
    schirm: {
      datei: "gleiche-frage/f4/a.mp4", quelle: ORIGINAL,
      spur: [
        [0, 11.5], [79.99, 11.5], // Haken: die fertige Antwort
        [80, 9.9], [113, 11.0], // Echtzeit: die Antwort läuft ein (das Warten davor, 2 s, ist herausgeschnitten)
        [294, 11.5], // sie steht
      ],
      // Die Fusszeile mit dem Namen der App erscheint mit der fertigen Antwort (ab 11.0 s)
      flecken: [{ x: 36, y: 1764, b: 820, h: 56, farbe: CHATBOT_GRUND }],
      stellen: [
        // «Letzte Woche (26. Oktober bis 1. November) bist du 18,5 km gelaufen, verteilt auf drei Läufe:»
        { ab: 126, bis: 192, zeilen: [[669.5, 54, 1086], [755, 53, 1012], [830.5, 54, 194]] },
        // «Dazu kamen 16,8 km auf dem Rad am Freitag und das Fussballtraining am Donnerstag. Dort hat die Uhr 5,3 km aufgezeichnet.»
        { ab: 196, bis: 284, zeilen: [[1369, 49, 1114], [1451, 49, 1028], [1526.5, 54, 958]] },
      ],
    },
  },
  sniixx: {
    status: SNIIXX_GRUND, zeiten: ["15:51", "15:50", "15:55"],
    wische: [0, 518, 588],
    schirme: [
      {
        datei: "gleiche-frage/f4/b.mp4", quelle: ORIGINAL,
        spur: [
          [0, 20.5], [305.99, 20.5], // Haken: die fertige Antwort
          [306, 19.3], [327, 20.0], // Echtzeit: die Antwort kommt zur Ruhe (das Warten davor, 7 s, ist herausgeschnitten)
          [518, 20.5], // sie steht
        ],
        stellen: [
          // «41 km diese Woche, verteilt auf 7 Einheiten und 423 Minuten.»
          { ab: 332, bis: 404, zeilen: [[880.5, 91, 885], [944.5, 93, 411]] },
          // «… ab morgen geht das Volumen in der Entlastungswoche bewusst runter.» Erst ab «ab»: «Damit steht die Woche
          // gut da» bezieht sich auf den Satz davor («bisher höchster Wert … rein laufend 15–39 km»), und der stimmt nicht
          { ab: 414, bis: 512, zeilen: [[1343.5, 742, 785], [1409.5, 93, 694], [1475.5, 93, 732]] },
        ],
      },
      {
        datei: "gleiche-frage/f4/c.mp4", quelle: ORIGINAL,
        spur: [[518, 2.0], [536, 2.6]], // Echtzeit; ab 2.6 s steht «Letzte 7 Tage» mit den Kacheln
        rahmen: [
          // Einheiten 7, Volumen 7 Std 3 Min (= 423 Minuten im Chat)
          { ab: 544, x: 30, y: 1298, b: 1120, h: 222, text: "7 · 423 Min", art: "wert" },
          // Distanz 40.5 km (im Chat gerundet: 41 km)
          { ab: 560, x: 30, y: 1560, b: 520, h: 232, text: "≈ 41 km", art: "wert" },
        ],
      },
      {
        datei: "gleiche-frage/f4/d.png", bild: true, quelle: { b: 1179, h: 2556 },
        // «Woche ab 26.10.: Laufen 18.5 km · Rad 16.8 km · Fussball 5.3 km — zusammen 40.6 km»
        rahmen: [{ ab: 600, x: 30, y: 2002, b: 1110, h: 114, art: "wert" }],
      },
    ],
  },
  zeitraffer: [],
  zitate: { chatbot: [], sniixx: [] },
  // Gleich viele, gleich lange Urteile (46 und 32 Bilder), auf den Schlägen 17, 18 und 33, 34
  stempel: {
    chatbot: [
      { ab: 238, text: "Laufen richtig gezählt", y: 392 },
      { ab: 252, text: "Nennt jede Sportart", y: 476 },
    ],
    sniixx: [
      { ab: 462, text: "Zählt alles zusammen", y: 392 },
      { ab: 476, text: "Weiss, was ab morgen kommt", y: 476 },
    ],
  },
  karten: [],
  kamera: [
    { f: 0, x: 540, y: 960, zoom: 1 },
    { f: 112, x: 540, y: 960, zoom: 1 },
    { f: 124, x: 490, y: 700, zoom: 1.7 }, // Frage und «… 18,5 km gelaufen …»
    { f: 186, x: 490, y: 700, zoom: 1.7 },
    { f: 198, x: 490, y: 1060, zoom: 1.7 }, // «Dazu kamen 16,8 km auf dem Rad …»
    { f: 270, x: 490, y: 1060, zoom: 1.7 },
    { f: 284, x: 540, y: 960, zoom: 1 },
    { f: 318, x: 540, y: 960, zoom: 1 },
    { f: 330, x: 450, y: 750, zoom: 2.0 }, // Frage und «41 km diese Woche …»
    { f: 400, x: 450, y: 750, zoom: 2.0 },
    { f: 412, x: 450, y: 1041, zoom: 2.0 }, // «… ab morgen geht das Volumen … runter»
    { f: 506, x: 450, y: 1041, zoom: 2.0 },
    { f: 518, x: 540, y: 960, zoom: 1 },
  ],
  beweisKopf: { ab: 518, text: "Und in der App: dieselben Zahlen." },
  zaehler: { ab: 612, text: "18.5 + 16.8 + 5.3 = 40.6 km", y: 392 },
  // Beide Seiten mit ihrem Plus (Prüfer 02.11.): der Chatbot schlüsselt nach Sportart auf, Sniixx kennt die Woche danach
  fazit: [
    { ab: 660, text: "Diese Woche zählen:", groesse: 60, farbe: "grau", y: 500 },
    { ab: 666, text: "beide richtig.", groesse: 104, y: 572 },
    { ab: 698, text: "Der Chatbot schlüsselt auf,", groesse: 60, y: 760 },
    { ab: 706, text: "*Sniixx weiss, was ab|morgen kommt.*", groesse: 72, y: 836 },
  ],
  ende: {
    ab: 770, knopf: 778, bio: 790,
    frage: "Wer hat besser geantwortet?", frageAb: 734, frageY: 1060,
    naechste: "«Warum soll ich so viel locker laufen?»",
  },
};

// Was der Ton (ton/baue-ton.mjs) von einer Folge liest
export const SZENEN = FOLGE4.szenen;
export const SCHLAEGE = FOLGE4.schlaege;
export const DAUER = dauer(FOLGE4);
export const cues = () => cuesAus(FOLGE4);
