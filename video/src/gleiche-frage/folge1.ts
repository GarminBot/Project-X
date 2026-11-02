/**
 * Folge 1: «Was steht nächste Woche an?» — gedreht am So 01.11.2026 von Fynn
 * mit seinem eigenen Konto (Originale per Kabel in public/gleiche-frage/f1,
 * nicht versioniert): a = Chatbot (15:46), b = Sniixx im Web-Chat (15:45),
 * c = /plan (15:38, vor der Frage; der Plan blieb bis 15:45 unverändert).
 *
 * Zeiten in Bildern des Reels (30 fps), Koordinaten auf den Bildschirmen in
 * Pixeln der Originale (1180×2556), die Kamera in Pixeln der Bühne (1080×1920,
 * ein Handy in der Mitte: x = 181 + 0.4897·x, y = 351 + 0.4897·y).
 * Kein React hier: der Ton liest dieselbe Datei.
 *
 * Geschnitten nach der Recherche vom 02.11.2026 (GLEICHE-FRAGE.md): die Lage
 * ab Bild 0, je Antwort wenige markierte Zeilen auf dem echten Bildschirm (die
 * Kamera fährt heran, der Rest ist abgedunkelt), eine Wendung (die Annahme des
 * Chatbots gegen den Wert in der App), kein Abspann.
 *
 * Fair nach dem Drehbuch: gleich viel Zeit (je 16 Schläge), gleich viele und
 * gleich lange Urteile, das Warten bei beiden herausgeschnitten (Chatbot 34 s,
 * Sniixx 8 s), Zeitraffer angeschrieben. Name und Modell des Chatbots stehen
 * nur beim Tippen (nicht im Schnitt) und als Fusszeile unter der fertigen
 * Antwort (abgedeckt). Die Faktenkarte ist kein Zitat: ein Wert aus der App.
 */
import { cuesAus, dauer, type Folge } from "./folge.ts";
import { ORIGINAL } from "./quelle.ts";

const CHATBOT_GRUND = "#151515";
const SNIIXX_GRUND = "#181010";

export const FOLGE1: Folge = {
  nr: 1,
  // Ohne Nummer: gepostet wird in anderer Reihenfolge als gedreht (1, 4, 5, 2, 3)
  dachzeile: "Gleiche Frage",
  frage: "Was steht|nächste Woche an?",
  frageKurz: "«Was steht nächste Woche an?»",
  hinweis: "Gefilmt am So 1.11.2026 · Fynns eigenes Konto",
  teaser: {
    chatbot: "Intervalle … Schwelle … 57–60 km Laufen",
    sniixx: "Entlastungswoche … alle locker",
  },
  szenen: {
    haken: [0, 5],
    chatbot: [5, 16],
    sniixx: [21, 16],
    plan: [37, 7],
    fazit: [44, 8],
    ende: [52, 3],
  },
  schlaege: 55,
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
      { f: 538, cx: 460, top: 316, w: 560, rot: 0 },
      { f: 616, cx: 460, top: 316, w: 560, rot: 0, o: 1 },
      { f: 640, cx: 470, top: 540, w: 500, rot: 0, o: 0.16, blur: 10 },
      { f: 700, cx: 470, top: 560, w: 500, rot: 0, o: 0, blur: 10 },
    ],
  },
  chatbot: {
    zeit: "15:47", status: CHATBOT_GRUND,
    schirm: {
      datei: "gleiche-frage/f1/a.mp4", quelle: ORIGINAL,
      spur: [
        [0, 44.0], [79.99, 44.0], // Haken: die Antwort mit Absatz, Mo bis Do
        [80, 42.6], [122, 44.0], // Echtzeit: die Antwort läuft ein (das Warten davor, 34 s, ist herausgeschnitten)
        [214, 44.0], // Halten: der erste Absatz steht ganz im Bild
        [226, 57.5], // Zeitraffer bis zum letzten Satz (13.5 s in 0.4 s, angeschrieben)
      ],
      // Die Fusszeile mit dem Namen der App steht erst unter der fertigen Antwort (ab 57 s)
      // Im Zeitraffer rutscht sie von unten herein: ab 55.5 s Quelle (Bild 222) ein höherer Streifen
      flecken: [{ x: 36, y: 2096, b: 820, h: 120, farbe: CHATBOT_GRUND, ab: 222 }],
      stellen: [
        // «Garmin verlangt weiterhin die Zwei-Faktor-Bestätigung, deshalb habe ich keine geplanten Workouts von dort.
        // Einen Plan für nächste Woche hatten wir auch noch nicht gemacht.» (44.0 s) — mit dem Grund, den er selbst nennt
        { ab: 124, bis: 170, zeilen: [[640.5, 50, 1087], [722.5, 49, 901], [803.5, 51, 1104], [879.5, 50, 1053], [966.5, 51, 264]] },
        // «Ich gehe dabei davon aus, dass du im Moment etwa 50 km pro Woche läufst» (44.0 s)
        { ab: 164, bis: 214, zeilen: [[1048.5, 793, 991], [1127, 50, 1112], [1211, 50, 534]] },
        // «Das ergibt ungefähr 57–60 km Laufen» (57.5 s)
        { ab: 232, bis: 284, zeilen: [[1363, 54, 940]] },
        // «Schreib mir deinen tatsächlichen Wochenumfang» (57.5 s)
        { ab: 250, bis: 284, zeilen: [[1659, 51, 830], [1741, 54, 531]] },
      ],
    },
  },
  sniixx: {
    status: SNIIXX_GRUND, zeiten: ["15:45", "15:38"],
    wische: [0, 518],
    schirme: [
      {
        datei: "gleiche-frage/f1/b.mp4", quelle: ORIGINAL,
        spur: [
          [0, 22.5], [305.99, 22.5], // Haken: Frage oben, Antwort darunter
          [306, 22.0], [319.5, 22.45], // Echtzeit: die Antwort kommt zur Ruhe (das Warten davor, 8 s, ist herausgeschnitten)
          [420, 22.5], // Halten
          [432, 35.0], // Zeitraffer bis zur Begründung (12.5 s in 0.4 s, angeschrieben)
        ],
        stellen: [
          // «Entlastungswoche, komplett ohne Fussball. Sieben Einheiten, rund 5 Stunden — alle locker:» (22.5 s)
          { ab: 312, bis: 414, zeilen: [[830.5, 93, 896], [894, 91, 837], [959, 93, 215]] },
          // «Keine Schwelle, keine HIT. Das ist Absicht: der Block ist zu Ende, du sammelst Erholung und startest am 09.11. den Aufbau» (35.0 s)
          // Die Zeile danach («Richtung Gippingen …», ein Ort) bleibt unmarkiert (Spielregel 5: nichts Privates hervorheben)
          { ab: 436, bis: 512, zeilen: [[1003.5, 93, 879], [1072, 92, 741], [1139.5, 93, 888]] },
        ],
      },
      {
        datei: "gleiche-frage/f1/c.mp4", quelle: ORIGINAL,
        // Echtzeit ab 4.75 s: davor steht oben halb verdeckt ein Ortsname aus der Woche davor (Spielregel 5); ab 5.0 s steht die Liste.
        // Das Typ-Kürzel «[strength_training]» im Titel vom Do 05.11. bleibt sichtbar: ein Anzeigefehler von Sniixx, nicht wegretuschiert.
        spur: [[518, 4.75], [539, 5.45]],
        rahmen: [
          { ab: 548, x: 640, y: 466, b: 440, h: 64, text: "wie im Chat", art: "wert" },
          { ab: 556, x: 14, y: 590, b: 1152, h: 186, text: "locker", art: "locker" },
          { ab: 562, x: 14, y: 832, b: 1152, h: 184, text: "locker", art: "locker" },
          { ab: 568, x: 14, y: 1072, b: 1152, h: 236, text: "locker", art: "locker" },
          { ab: 574, x: 14, y: 1366, b: 1152, h: 186, text: "Kraft", art: "kraft" },
          { ab: 580, x: 14, y: 1607, b: 1152, h: 194, text: "locker", art: "locker" },
          { ab: 586, x: 14, y: 1848, b: 1152, h: 186, text: "locker", art: "locker" },
          { ab: 592, x: 14, y: 2090, b: 1152, h: 186, text: "locker", art: "locker" },
        ],
      },
    ],
  },
  zeitraffer: [[214, 228], [420, 434]],
  zitate: { chatbot: [], sniixx: [] },
  // Gleich viele, gleich lange Urteile (46 und 32 Bilder), auf den Schlägen 17, 18 und 33, 34
  stempel: {
    chatbot: [
      { ab: 238, text: "Macht einen Vorschlag", y: 392 },
      { ab: 252, text: "Fragt nach deinem Umfang", y: 476 },
    ],
    sniixx: [
      { ab: 462, text: "Kennt deinen Plan", y: 392 },
      { ab: 476, text: "Begründet die Woche", y: 476 },
    ],
  },
  karten: [
    // Die Annahme des Chatbots gegen den Wert in der App (Analyse «Woche für Woche», Woche ab 26.10.: Laufen 18.5 km)
    { ab: 182, bis: 222, x: 230, y: 1150, breite: 620, titel: "Gelaufen, 26.10.–1.11.", wert: "18.5 km", quelle: "Sniixx-App · Woche für Woche" },
  ],
  kamera: [
    { f: 0, x: 540, y: 960, zoom: 1 },
    { f: 124, x: 540, y: 960, zoom: 1 },
    { f: 136, x: 490, y: 744, zoom: 1.7 }, // «Garmin verlangt … Einen Plan für nächste Woche …»
    { f: 162, x: 490, y: 744, zoom: 1.7 },
    { f: 172, x: 490, y: 904, zoom: 1.7 }, // «… etwa 50 km pro Woche läufst»
    { f: 212, x: 490, y: 904, zoom: 1.7 },
    { f: 222, x: 540, y: 960, zoom: 1 },
    { f: 230, x: 540, y: 960, zoom: 1 },
    { f: 240, x: 490, y: 1100, zoom: 1.6 }, // «57–60 km Laufen», «Schreib mir deinen tatsächlichen Wochenumfang»
    { f: 278, x: 490, y: 1100, zoom: 1.6 },
    { f: 290, x: 540, y: 960, zoom: 1 },
    { f: 306, x: 540, y: 960, zoom: 1 },
    { f: 318, x: 450, y: 790, zoom: 2.0 }, // «Entlastungswoche … alle locker»
    { f: 410, x: 450, y: 790, zoom: 2.0 },
    { f: 420, x: 540, y: 960, zoom: 1 },
    { f: 432, x: 540, y: 960, zoom: 1 },
    { f: 444, x: 450, y: 892, zoom: 2.0 }, // «Keine Schwelle, keine HIT. Das ist Absicht …»
    { f: 506, x: 450, y: 892, zoom: 2.0 },
    { f: 518, x: 540, y: 960, zoom: 1 },
  ],
  beweisKopf: { ab: 518, text: "Und im Plan: dieselbe Woche." },
  zaehler: { ab: 600, text: "Entlastungswoche: 6× locker · 1× Kraft", y: 392 },
  fazit: [
    { ab: 618, text: "Der Chatbot:", groesse: 56, farbe: "grau", y: 520 },
    { ab: 624, text: "plant neu und schätzt|deinen Umfang.", groesse: 80, y: 590 },
    { ab: 662, text: "Sniixx:", groesse: 56, farbe: "grau", y: 820 },
    { ab: 670, text: "*kennt deinen Plan.*", groesse: 96, y: 890 },
  ],
  ende: {
    ab: 728, knopf: 736, bio: 748,
    frage: "Wer hat besser geantwortet?", frageAb: 696, frageY: 1090,
    naechste: "«Wie viele Kilometer waren es diese Woche?»",
  },
};

// Was der Ton (ton/baue-ton.mjs) von einer Folge liest
export const SZENEN = FOLGE1.szenen;
export const SCHLAEGE = FOLGE1.schlaege;
export const DAUER = dauer(FOLGE1);
export const cues = () => cuesAus(FOLGE1);
