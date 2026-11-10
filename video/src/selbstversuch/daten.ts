/**
 * Daten des Reels «Selbstversuch: Ich liess einen Chatbot meinen Plan bauen»
 * (SELBSTVERSUCH.md). Bild (Selbstversuch.tsx) und Ton (ton/selbstversuch.js)
 * lesen nur diese Datei. Kein React hier: ton/baue-ton.mjs laedt sie in Node.
 *
 * Zeiten in Bildern des Reels (30 fps). 90 BPM: ein Schlag 20 Bilder, jeder
 * Schnitt liegt auf einem Schlag oder einem halben. Koordinaten in einer
 * Aufnahme in Pixeln der Aufnahme (1180×2556), gemessen am umgewandelten Bild
 * (helle Spalten je Zeile, nicht geschaetzt), alles andere in Pixeln des Reels.
 *
 * Was gezeigt wird, ist so passiert (Aufnahmen vom 8., 9. und 10.11.2026):
 * - Tag 1: ein Auftrag, zurueck kommt ein Plan fuer zwei Wochen. Der Chatbot
 *   sagt selbst, dass die Tempos aus der Zielzeit kommen, und bietet an, die
 *   Laeufe aus Garmin zu holen und Workouts auf die Uhr zu legen.
 * - Tag 2: um 06:17 die Frage «Was steht heute an?» (Ruhetag) und «Ich habe
 *   heute Schule bis 15:30.» (er fragt nach morgen). Sniixx hatte um 06:10
 *   geschrieben: Nacht, Entscheid, Einheit, Wetter, Schule. Die Einheit lag
 *   auf der Uhr (Video 06:21).
 * - Tag 3: um 18:46 «Was steht heute an?» (Schwelle, «auch jetzt am Abend»),
 *   dann die Bitte, das Training auf die Garmin-Uhr zu schicken: er versucht
 *   es, die Verbindung muss neu angemeldet werden, er schreibt auf, wie man
 *   das Workout von Hand anlegt.
 * NICHT im Schnitt: die vierte Aufnahme vom 10.11. Dort hatte Fynn dem Chatbot
 * zuvor «Verwende den garmin konnektor nie mehr.» geschrieben; sein «Nein, das
 * geht nicht» danach ist die Folge dieser Anweisung und waere gestellt.
 */
export const FPS = 30;
export const SCHLAG_F = 20;
export const BPM = (FPS * 60) / SCHLAG_F;
/** Schlag -> Bild. */
export const s = (schlag: number) => Math.round(schlag * SCHLAG_F);

export const QUELLE = { b: 1180, h: 2556 };
export const ORDNER = "selbstversuch";

/** Die Zeitpunkte des Schnitts (Bilder). */
export const T = {
  haken: 0,
  // Tag 1 · Sonntag
  tag1: 80, a1: 100, b1: 160, b1Ende: 236, c1: 250,
  // Tag 2 · Montag
  tag2: 340, a2: 360, b2: 430, wechsel2: 510, c2: 530, d2: 660, uhr2: 700,
  // Tag 3 · Dienstag
  tag3: 760, a3: 780, b3: 860, c3: 920,
  fazit: 1030, pointe: 1150,
  ende: 1230, schluss: 1350,
} as const;
export const DAUER = T.schluss;

export type Seite = "chatbot" | "sniixx";
/** Wer auf diesem Bild antwortet (fuer Etikett, Licht und Klangfarbe). */
export function seite(f: number): Seite | null {
  if (f < T.tag1) return "chatbot";
  if (f >= T.wechsel2 + 8 && f < T.tag3) return "sniixx";
  if (f >= T.fazit) return null;
  return "chatbot";
}

/** Die drei Tage: Kapitel-Einblendung, Chip und Fortschritt. */
export const TAGE = [
  { ab: T.tag1, bis: T.tag2, nr: 1, tag: "Sonntag", zeit: "17:42" },
  { ab: T.tag2, bis: T.tag3, nr: 2, tag: "Montag", zeit: "06:17" },
  { ab: T.tag3, bis: T.fazit, nr: 3, tag: "Dienstag", zeit: "18:46" },
] as const;

/**
 * Die Uhrzeit je Einstellung, gross im Grund: aus der Statusleiste der Aufnahme
 * (17:42, 06:17, 06:19, 18:46, 18:47) bzw. die Sendezeit der Morgennachricht (06:10).
 */
export const UHRZEITEN = [
  { ab: T.a1, bis: T.tag2 - 6, zeit: "17:42" },
  { ab: T.a2, bis: T.wechsel2 + 4, zeit: "06:17" },
  { ab: T.c2 - 4, bis: T.d2, zeit: "06:10", warm: true },
  { ab: T.d2 + 4, bis: T.uhr2 + 10, zeit: "06:19", warm: true },
  { ab: T.a3, bis: T.b3, zeit: "18:46" },
  { ab: T.b3 + 4, bis: T.fazit - 2, zeit: "18:47" },
] as const;

/** Ein Ausschnitt der Aufnahme (Pixel der Aufnahme). */
export type Ausschnitt = { x: number; y: number; b: number; h: number };
/** Markierte Zeilen: [Mitte y, x0, x1] in Pixeln der Aufnahme. */
export type Zeilen = readonly (readonly [number, number, number])[];
export type Stelle = { ab: number; bis: number; zeilen: Zeilen };
/** Deckt den Namen des Chatbots ab (nur den Namen, nichts sonst). */
export type Fleck = { x: number; y: number; b: number; h: number };

/** Text einer Einstellung: gross (`|` bricht, `*…*` rot), darunter klein (mehrere wechseln sich ab). */
export type Spruch = { ab: number; bis: number; gross: string; groesse?: number; klein?: { ab: number; text: string }[] };
/** Ein Chip unter dem Spruch: gut = eine Bestaetigung (gruen), wert = eine Zahl aus der Nachricht. */
export type Chip = { ab: number; text: string; art: "gut" | "wert"; aus?: readonly [number, number] };

export const SPRUECHE: Spruch[] = [
  { ab: T.a1, bis: T.b1, gross: "Mein Auftrag:|*zwei Wochen Plan.*" },
  { ab: T.b1, bis: T.c1, gross: "Zurück kommt|*ein ganzer Plan.*" },
  { ab: T.c1, bis: T.tag2, gross: "Die Tempos?|*Aus der Zielzeit.*", klein: [{ ab: T.c1 + 12, text: "Sagt er selbst." }, { ab: T.c1 + 44, text: "Sein Angebot: Läufe aus Garmin holen." }] },
  { ab: T.a2, bis: T.b2, gross: "Ich frage.|*Er antwortet.*" },
  { ab: T.b2, bis: T.wechsel2, gross: "Was er nicht weiss,|*fragt er nach.*" },
  { ab: T.c2 - 6, bis: T.d2, gross: "Sniixx schrieb|*um 06:10.* Ungefragt." },
  { ab: T.d2, bis: T.tag3, gross: "Und die Einheit?|*Liegt auf der Uhr.*" },
  { ab: T.a3, bis: T.b3, gross: "Er kennt seinen Plan.|*Und die Uhrzeit.*" },
  { ab: T.b3, bis: T.c3, gross: "Ich will es|*auf der Uhr.*", klein: [{ ab: T.b3 + 16, text: "Er versucht es über Garmin." }] },
  {
    ab: T.c3, bis: T.fazit, gross: "«Das hat nicht geklappt»|*Garmin neu anmelden.*", groesse: 70,
    klein: [{ ab: T.c3 + 35, text: "Danach will er es schicken." }, { ab: T.c3 + 70, text: "Bis dahin: Workout von Hand anlegen." }],
  },
];

export const CHIPS: { ab: number; bis: number; chips: Chip[] }[] = [
  { ab: T.b1, bis: T.c1, chips: [{ ab: T.b1 + 30, text: "Tempobereiche", art: "gut" }, { ab: T.b1 + 44, text: "2 Wochen", art: "gut" }, { ab: T.b1 + 58, text: "mit Matchli", art: "gut" }] },
  { ab: T.a2, bis: T.b2, chips: [{ ab: T.a2 + 34, text: "Kennt Datum und Plan", art: "gut" }] },
  { ab: T.b2, bis: T.wechsel2, chips: [{ ab: T.b2 + 40, text: "Fragt nach morgen", art: "gut" }] },
  {
    ab: T.c2, bis: T.d2,
    // `aus`: wo der Wert in der Nachricht steht (Mitte x, y in Pixeln der Aufnahme): von dort fliegt der Chip hoch
    chips: [
      { ab: T.c2 + 22, text: "6.7 h Schlaf", art: "wert", aus: [521, 1066] },
      { ab: T.c2 + 32, text: "Ruhepuls 50", art: "wert", aus: [204, 1134] },
      { ab: T.c2 + 42, text: "HRV 78 ms", art: "wert", aus: [288, 1202] },
      { ab: T.c2 + 90, text: "7 Grad, bedeckt", art: "wert", aus: [868, 1748] },
      { ab: T.c2 + 104, text: "Schule", art: "wert", aus: [245, 1949] },
    ],
  },
  { ab: T.a3, bis: T.b3, chips: [{ ab: T.a3 + 44, text: "Weiss, dass es Abend ist", art: "gut" }] },
];

/** Die Einstellungen mit Aufnahme: welches Bild, welcher Ausschnitt, was markiert ist. */
export const AUFNAHMEN = {
  /** Tag 1: der Auftrag (Bild 9 steht), dann der Plan im Zeitraffer bis zum letzten Absatz (Bild 258 steht). */
  a1: {
    datei: `${ORDNER}/a1.mp4`,
    /** Die Blase ab der zweiten Zeile: ueber der ersten liegt ein Knopf der App. */
    auftrag: { x: 0, y: 305, b: 1180, h: 900 } as Ausschnitt,
    plan: { x: 0, y: 330, b: 1180, h: 1180 } as Ausschnitt,
    schluss: { x: 0, y: 920, b: 1180, h: 1180 } as Ausschnitt,
    auftragBild: 9,
    /** Zeitraffer: Sekunde 0.5 bis 7.7 der Aufnahme in T.b1..T.b1Ende, danach steht Bild 258 (8.6 s, Ruhelage). */
    rafferVon: 0.5, rafferBis: 7.7, schlussBild: 258,
    stellenAuftrag: [{ ab: T.a1 + 14, bis: T.b1, zeilen: [[417, 595, 989], [482, 214, 984]] }] as Stelle[],
    stellenSchluss: [
      // «Die Tempos richten sich nach deiner Zielzeit, nicht nach deinen aktuellen Garmin-Daten.»
      { ab: T.c1 + 8, bis: T.tag2, zeilen: [[1496, 50, 1112], [1572, 50, 1079]] },
      // sein Angebot dazu (Spielregel: was der Chatbot selbst dazu sagt, wird auch markiert)
      { ab: T.c1 + 44, bis: T.tag2, zeilen: [[1657, 49, 1104], [1741, 50, 1091], [1822, 50, 1043], [1898, 49, 148]] },
    ] as Stelle[],
  },
  /** Tag 2, 06:17: zwei Fragen, zwei Antworten (beide Bilder stehen). */
  a2: {
    datei: `${ORDNER}/a2.mp4`,
    frage1: { bild: 240, aus: { x: 0, y: 370, b: 1180, h: 800 } as Ausschnitt, stellen: [{ ab: T.a2 + 12, bis: T.b2, zeilen: [[673, 50, 990], [755, 50, 417]] }] as Stelle[] },
    frage2: {
      bild: 795, aus: { x: 0, y: 370, b: 1180, h: 900 } as Ausschnitt,
      // «Wann hast du morgen Schule aus? Dann kann ich dir sagen, wann du die Schwelleneinheit am besten machst.»
      stellen: [{ ab: T.b2 + 14, bis: T.wechsel2, zeilen: [[1051, 49, 1004], [1133, 50, 794], [1208, 51, 917]] }] as Stelle[],
    },
  },
  /** Tag 2: die Morgennachricht von Sniixx in Telegram (06:10), steht. Ohne das Bild darueber (Ortsname). */
  tg: {
    datei: `${ORDNER}/b2tg.mp4`, bild: 60,
    aus: { x: 0, y: 985, b: 1180, h: 1050 } as Ausschnitt,
    stellen: [
      // die Sendezeit unten rechts in der Blase: 06:10
      { ab: T.c2 + 6, bis: T.c2 + 60, zeilen: [[1966, 928, 1018]] },
      { ab: T.c2 + 18, bis: T.d2, zeilen: [[1066, 390, 652]] },
      { ab: T.c2 + 28, bis: T.d2, zeilen: [[1134, 65, 343]] },
      { ab: T.c2 + 38, bis: T.d2, zeilen: [[1202, 165, 411]] },
      // «ich sehe keinen Grund, heute etwas zu kürzen.»
      { ab: T.c2 + 62, bis: T.d2, zeilen: [[1475, 195, 1001], [1539, 64, 292]] },
      { ab: T.c2 + 86, bis: T.d2, zeilen: [[1748, 753, 982], [1816, 64, 356]] },
      { ab: T.c2 + 100, bis: T.d2, zeilen: [[1949, 64, 426]] },
    ] as Stelle[],
  },
  /** Tag 2: die Einheit im Plan (sniixx.com/plan), Bild 15 steht: die Schritte und «Auf der Uhr». */
  plan: {
    datei: `${ORDNER}/b2plan.mp4`, bild: 15,
    aus: { x: 40, y: 1290, b: 1100, h: 930 } as Ausschnitt,
    stellen: [{ ab: T.d2 + 10, bis: T.uhr2 + 6, zeilen: [[2164, 96, 336]] }] as Stelle[],
    /** Wo «Auf der Uhr» steht: von hier oeffnet sich das Video der Uhr. */
    uhrPunkt: [216, 2164] as const,
  },
  /** Tag 2, 06:21: die Uhr mit dem Workout (Kamera, 1080×1920). Ab Sekunde 8.5: «Warm up 10:00 · 140-155bpm», «Laufen 30:00». */
  uhr: { datei: `${ORDNER}/uhr.mp4`, vonBild: 255, mitte: [545, 1045] as const, radius: 250 },
  /** Tag 3, 18:46: «Was steht heute an?» (Bild 615 steht). */
  a3a: {
    datei: `${ORDNER}/a3a.mp4`, bild: 615,
    oben: { x: 0, y: 370, b: 1180, h: 1100 } as Ausschnitt,
    unten: { x: 0, y: 700, b: 1180, h: 1100 } as Ausschnitt,
    stellen: [
      { ab: T.a3 + 10, bis: T.b3, zeilen: [[814, 50, 1127]] },
      // «Du kannst sie auch jetzt am Abend noch machen.»
      { ab: T.a3 + 38, bis: T.b3, zeilen: [[1432, 50, 1000], [1512, 50, 249]] },
    ] as Stelle[],
  },
  /** Tag 3, 18:47: die Bitte um die Uhr. Erst 2 s in echter Geschwindigkeit (ab Bild 360), dann die Antwort (Bild 645 steht). */
  a3b: {
    datei: `${ORDNER}/a3b.mp4`,
    versuch: {
      vonBild: 360, aus: { x: 0, y: 370, b: 1180, h: 900 } as Ausschnitt,
      // die Statuszeile der App, sobald dort «Fehlgeschlagen: GarminConnect: Authe…» steht (Bild 396 der Aufnahme)
      stellen: [{ ab: T.b3 + 40, bis: T.c3 - 2, zeilen: [[742, 140, 1040]] }] as Stelle[],
    },
    antwort: {
      bild: 645, aus: { x: 0, y: 400, b: 1180, h: 1060 } as Ausschnitt,
      stellen: [
        // «Das hat nicht geklappt: Die Verbindung zu Garmin Connect muss neu angemeldet werden.»
        { ab: T.c3 + 10, bis: T.fazit + 8, zeilen: [[585, 50, 1051], [667, 50, 978], [742, 49, 237]] },
        // «Danach schicke ich dir die Einheit auf die Uhr.»
        { ab: T.c3 + 35, bis: T.fazit + 8, zeilen: [[993, 532, 1065], [1069, 50, 589]] },
        // «Falls du sie vorher schon laufen willst, kannst du sie in der Garmin-Connect-App unter Training → Workouts selbst anlegen:»
        { ab: T.c3 + 70, bis: T.fazit + 8, zeilen: [[1207, 50, 1123], [1291, 50, 1007], [1372, 49, 926]] },
      ] as Stelle[],
      /** In der Antwort steht der Name des Chatbots («auf … wieder an»): abgedeckt, sichtbar als Balken. */
      flecken: [{ x: 128, y: 878, b: 226, h: 56 }] as Fleck[],
    },
  },
} as const;

/** Fazit: was in den drei Tagen zu sehen war. gut = Haken (gruen), sonst ein neutraler Punkt. */
export const FAZIT = {
  titel: "Nach 3 Tagen",
  chatbot: {
    ab: T.fazit + 8,
    zeilen: [
      { ab: T.fazit + 14, text: "Plan aus einem Auftrag", gut: true },
      { ab: T.fazit + 20, text: "Antwortet auf jede Frage", gut: true },
      { ab: T.fazit + 26, text: "Tempos aus der Zielzeit", gut: false },
      { ab: T.fazit + 32, text: "Uhr: Garmin neu anmelden", gut: false },
    ],
  },
  sniixx: {
    ab: T.fazit + 40,
    zeilen: [
      { ab: T.fazit + 46, text: "Schreibt von sich aus", gut: true },
      { ab: T.fazit + 52, text: "Kennt Schlaf, Puls, HRV", gut: true },
      { ab: T.fazit + 58, text: "Einheit lag auf der Uhr", gut: true },
    ],
  },
  /** Was man fuer die Einordnung wissen muss, klein unter den Karten. */
  fussnote: { ab: T.fazit + 64, text: "Garmin war bei beiden verbunden. Beim Chatbot war die Anmeldung abgelaufen." },
  pointe: { ab: T.pointe, text: "Der Chatbot wartet|auf meine Frage.|*Sniixx nicht.*" },
};

export const ENDE = {
  ab: T.ende,
  zeile: "Personal Coaching im Chat.",
  angebot: "14 Tage kostenlos, ohne Karte",
  adresse: "sniixx.com",
  frage: "Chatbot oder Coach:|wem gibst du deinen Plan?",
};

export const HAKEN = {
  gross: "Ich liess einen|*Chatbot* meinen|Trainingsplan|bauen.",
  chip: "Selbstversuch · 3 Tage · echte Aufnahmen",
};

export type Cue = { bild: number; art: string; wert?: number };
/** Alle Ereignisse fuer den Ton, dieselben Bilder wie im Bild. */
export function cues(): Cue[] {
  const c: Cue[] = [];
  const add = (bild: number, art: string, wert?: number) => c.push({ bild, art, wert });
  add(0, "start");
  TAGE.forEach((t) => add(t.ab, "kapitel", t.nr));
  [T.a1, T.a2, T.b2, T.a3, T.b3, T.c3].forEach((f, i) => add(f, "fenster", i));
  add(T.b1, "raffer", T.b1Ende - T.b1);
  add(T.wechsel2, "sniixx");
  add(T.d2, "wisch");
  add(T.uhr2, "uhr");
  const stellen = [
    ...AUFNAHMEN.a1.stellenAuftrag, ...AUFNAHMEN.a1.stellenSchluss, ...AUFNAHMEN.a2.frage1.stellen, ...AUFNAHMEN.a2.frage2.stellen,
    ...AUFNAHMEN.tg.stellen, ...AUFNAHMEN.plan.stellen, ...AUFNAHMEN.a3a.stellen, ...AUFNAHMEN.a3b.versuch.stellen, ...AUFNAHMEN.a3b.antwort.stellen,
  ];
  stellen.forEach((x) => add(x.ab, "marke"));
  CHIPS.forEach((g) => g.chips.forEach((ch, i) => add(ch.ab, ch.art === "gut" ? "gut" : "wert", i)));
  add(T.fazit, "fazit");
  [...FAZIT.chatbot.zeilen, ...FAZIT.sniixx.zeilen].forEach((z, i) => add(z.ab, "zeile", i));
  add(FAZIT.sniixx.ab, "karte");
  add(T.pointe, "pointe");
  add(T.pointe + 30, "pointeRot");
  add(T.ende, "ende");
  return c.sort((a, b) => a.bild - b.bild);
}
