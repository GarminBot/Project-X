/**
 * Daten des ersten Motocross-Reels (MX.md). Bild und Ton lesen nur diese Datei.
 *
 * Zeiten in SEKUNDEN der Quelle (25 fps): eine Karte steht von Schnitt zu
 * Schnitt des Filmers oder auf einem Schlag seiner Musik (151 BPM, Raster ab
 * 0.11 s, Drop 6.07 s). Zonen auf echten Videobildern geprueft: keine Karte
 * ueber Helm, Brille, Startnummer oder dem Logo des Filmers (ab 27.92 s mitten
 * im Bild). Alles in der sicheren Box x 76–850, y 230–1440.
 *
 * Zahlen nur aus den Abstracts der Motocross-Studien auf
 * sniixx.com/wissenschaft#quellen (Konttinen 2007, PMID 17497401; Konttinen
 * 2008, PMID 18296976; Simoes 2016, PMID 27625748). Arm Pump hat keine davon
 * gemessen — im Bild steht deshalb nur die Frage neben dem gemessenen
 * Griffkraftverlust, nie "Studien zeigen Arm Pump".
 */
export const FPS = 25;
/** Hochgerechnet aus der Quelle (werkzeug/mx.mjs --vorbereiten=…), nicht versioniert. */
export const VIDEO = "mx/video-1080.mp4";
/** 744 Bilder (29.76 s): Bild 745 der Quelle ist schwarz, in der Schleife flackerte es vor dem Weissblitz von Bild 0. */
export const DAUER = 744;

/** Das Raster der Musik: Schlag 0 bei 0.11 s, 151 BPM. */
export const BPM = 151;
export const ERSTER_SCHLAG = 0.11;
export const SCHLAG_S = 60 / BPM;
export const SCHLAEGE: number[] = Array.from({ length: 76 }, (_, i) => +(ERSTER_SCHLAG + i * SCHLAG_S).toFixed(3));
/** Der Drop und die Phrasen zu vier Takten (Sub-Bass kommt zurueck). */
export const DROP = 6.07;
export const PHRASEN = [6.07, 12.43, 18.79, 25.15];

export type Karte = {
  von: number;
  bis: number;
  /** unten: Unterkante y 1440 (oder je Einstellung aus `lagen`); oben: Oberkante y 230; rechts: rechtsbuendig an x 850 */
  zone: "unten" | "oben";
  rechts?: boolean;
  /** Unterkante je Einstellung (Sekunde des Schnitts → y), nur fuer zone "unten" */
  lagen?: { ab: number; unten: number }[];
  /** `*rot*` faerbt Hellrot, `|` bricht die Zeile, `{z}` ist die hochzaehlende Zahl. */
  gross: string;
  groesse: number;
  zahl?: { wert: number; nach?: string; stellen?: number };
  klein?: string;
  kleinRot?: boolean;
  /** die kleine Zeile erst ab dieser Sekunde ins Layout nehmen (der Kasten waechst dann nach unten) */
  kleinAb?: number;
  quelle?: string;
};

/**
 * In der Einstellung 1.84–4.68 s steht die Nummerntafel unten im Bild: dort sitzt
 * der Kasten hoeher, ueber dem Trikot (Unterkante y 1150), sonst unten (y 1440).
 * Die Karten oben enden, bevor der Helm in ihre Hoehe steigt (12.15 s, 15.50 s),
 * Karte 5 beginnt erst auf dem Schnitt 18.04 (vorher steigt der Helm hinein).
 */
const NUMMERNTAFEL = [{ ab: 0, unten: 1440 }, { ab: 1.84, unten: 1150 }, { ab: 4.68, unten: 1440 }];

export const KARTEN: Karte[] = [
  // Haken ab Bild 0
  { von: 0, bis: 2.89, zone: "unten", lagen: NUMMERNTAFEL, gross: "*Arme zu*|nach dem Lauf?", groesse: 92 },
  // Akkordwechsel 2.89 bis zum Drop. «Ø» traegt das «im Schnitt» in der grossen Zeile
  {
    von: 2.89, bis: 6.07, zone: "unten", lagen: NUMMERNTAFEL, gross: "Ø *{z}* Griffkraft", groesse: 92,
    zahl: { wert: -16, nach: " %" }, klein: "nach 15 Min. Fahrt", quelle: "A-Fahrer · Konttinen et al. 2007",
  },
  // Drop 6.07–9.24 ohne Text
  { von: 9.24, bis: 12.15, zone: "oben", gross: "*Auch Amateure*|verlieren Griffkraft", groesse: 72, quelle: "20 Min. Training · Simões et al. 2016" },
  {
    von: 13.16, bis: 15.5, zone: "oben", gross: "Ø-Puls: *{z}*|vom Maximum", groesse: 72,
    zahl: { wert: 95, nach: " %" }, quelle: "A-Fahrer · Konttinen et al. 2007",
  },
  // «Ausdauer» muss im Bild stehen, sonst weiss niemand, was «beides» auf der naechsten Karte meint.
  // Wer das raet, sagt die Quellenzeile (ohne sie laese sich «Auch Kraft.» wie eine Aussage von Sniixx).
  { von: 18.04, bis: 21.16, zone: "oben", gross: "Nicht nur Ausdauer.|*Auch Kraft.*", groesse: 72, quelle: "Rat der Forscher · Konttinen et al. 2008" },
  // 21.16–23.52 ohne Text (Zuschauer ueberall). Die kleine Zeile erst ab 24.12: davor steigt der Helm auf dem Sprung bis y 407
  { von: 23.52, bis: 26.33, zone: "oben", gross: "Sniixx plant *beides.*", groesse: 72, klein: "Griff inklusive", kleinAb: 24.12 },
  // Schluss rechts oben, so niedrig wie moeglich: das Logo des Filmers steht ab 27.92 in der Mitte, der Helm darunter (ab y 443)
  { von: 26.33, bis: 29.76, zone: "oben", rechts: true, gross: "*Arme zu?*|Link in Bio", groesse: 64 },
];

/** Titelbild (1080×1920): ein scharfes Foto statt eines hochgerechneten Videobilds. */
export const TITEL = {
  bild: "mx/foto-sprung-abend.jpg",
  ausschnitt: "50% 30%",
  gross: "*Arme zu*|nach dem Lauf?",
  klein: "Gemessen: Ø −16 % Griffkraft nach 15 Min.",
  quelle: "A-Fahrer · Konttinen et al. 2007",
};

