/**
 * Produkt-Anzeige «Dein Plan kennt dein Leben nicht» (ANZEIGE.md): Taktkarte und Texte.
 * 120 BPM bei 30 fps, ein Schlag = 15 Bilder. Jeder Schnitt liegt auf einem Schlag,
 * die Musik (ton/anzeige.js) liest dieselben Zahlen.
 */
export const FPS = 30;
export const BPM = 120;
export const DAUER = 600;

export type Format = "hoch" | "feed" | "quer";
export type Haken = "leben" | "montag";

export const MASSE: Record<Format, { b: number; h: number }> = {
  hoch: { b: 1080, h: 1920 },
  feed: { b: 1080, h: 1350 },
  quer: { b: 1920, h: 1080 },
};

export const T = {
  haken: 0,
  zeile2: 20, // die Aussage steht bei 1.2 s ganz
  striche: [45, 60, 75], // drei Dinge kommen dazwischen, je ein Schlag
  schon: 90, // die Musik reisst ab, das Handy kommt
  nacht: 135, // die Morgennachricht
  dazwischen: 210, // die Nachricht wird getippt
  senden: 270,
  antwort: 300, // «Er plant um.»
  neu: 360, // die Planseite
  sport: 450, // Analyse
  schluss: 495,
} as const;

/**
 * Alle Sätze im Bild. Jeder ist durch pruefeText (anzeige/pruefen.mjs).
 * Hellrot trägt nur das Problem, nie die Lösung: Rot heisst nie «gut».
 */
export const TEXT = {
  leben: { a: "Dein|Trainingsplan", b: "kennt dein|*Leben* nicht.", schon: "Dein Coach|schon." },
  montag: { a: "Montag geplant.", b: "Mittwoch|*überholt.*|Kennst du?", schon: "Dein Coach|plant mit." },
  nacht: "Er sieht, wie du|geschlafen hast.",
  dazwischen: "Kommt etwas|dazwischen?",
  schreib: "Schreib es ihm.",
  antwort: "Er plant um.",
  neu: "Und dein|Samstag passt.",
  sport: "Laufen, Rad,|Triathlon.",
  claim: "Training, das in|dein Leben passt.",
  knopf: "14 Tage kostenlos testen",
  unten: "Ohne Karte · sniixx.com",
  demo: "App-Ansicht aus dem Demo-Konto",
} as const;

/** Die Woche im Einstieg: eine erfundene, starre Woche, keine App-Ansicht. */
export const WOCHE = [
  { tag: "Do", titel: "Intervalle", unter: "18:00", dazwischen: "Sitzung bis 19 Uhr" },
  { tag: "Fr", titel: "Kraft", unter: "18:30" },
  { tag: "Sa", titel: "Radtour", unter: "14:00", dazwischen: "Turnier" },
  { tag: "So", titel: "Langer Lauf", unter: "08:30", dazwischen: "Kaum geschlafen" },
] as const;

/**
 * Filme mit Person (ANZEIGE.md): vier erzeugte Szenen um eine echte App-Aufnahme. Die feste Besetzung
 * wechselt sich ab: Lea, Jan, Mia. Alle Filme teilen sich die Taktkarte, jeder hat eigene Sätze.
 */
export const PERSON = {
  dauer: 645,
  T: { ...T, absagen: 90, schreib: 150, app: 204, morgen: 420, feld: 480, sport: 480, schluss: 540 },
  ki: "Filmszenen: KI-generiert",
} as const;
/** Bilder von der Planseite bis zur Änderung. Ab Film D kürzer: das Ergebnis braucht die Zeit, nicht der alte Plan. */
export const WECHSEL = 22;
export type Folge = "lea" | "jan" | "hotel" | "mia";
type Saetze = Record<"auftakt" | "aber" | "frage" | "schreib" | "genuegt" | "antwort" | "neu" | "dann" | "danach", string>;
/** `schlag`: Klang so viele Bilder nach der letzten Szene; `tipp`: Bild, in dem im Chat ein Vorschlag angetippt wird. */
export const FOLGEN: Record<Folge, { id: string; datei: string; text: Saetze; schlag?: number; tipp?: number }> = {
  lea: {
    id: "LeaHoch", datei: "sniixx-anzeige-C-lea-9x16", schlag: 16, // der Schuss
    text: { auftakt: "Samstag:|90 Minuten Rad.", aber: "Und um 14 Uhr|*Turnier.*", frage: "Absagen?|Nein.", schreib: "Schreib es|deinem Coach.", genuegt: "Eine Nachricht|genügt.", antwort: "Er plant um.", neu: "60 statt 90|Minuten.", dann: "Morgens|auf die Rolle.", danach: "Um 14 Uhr|aufs Feld." },
  },
  jan: {
    id: "JanHoch", datei: "sniixx-anzeige-D-jan-9x16", schlag: 30, tipp: 346, // das Licht geht aus
    text: { auftakt: "Heute Abend:|Intervalle.", aber: "Und kaum|*geschlafen.*", frage: "Durchziehen?|Nein.", schreib: "Schreib es|deinem Coach.", genuegt: "Eine Nachricht|genügt.", antwort: "Er schlägt einen|Tausch vor.", neu: "Heute nur|locker.", dann: "Die Intervalle|können warten.", danach: "Und früh|ins Bett." },
  },
  hotel: {
    id: "HotelHoch", datei: "sniixx-anzeige-E-hotel-9x16",
    text: { auftakt: "Samstag steht|Rad im Plan.", aber: "Und das Velo|*ist zu Hause.*", frage: "Ausfallen|lassen? Nein.", schreib: "Schreib es|deinem Coach.", genuegt: "Eine Nachricht|genügt.", antwort: "Er plant um.", neu: "Laufen|statt Rad.", dann: "Schuhe an|und los.", danach: "Das Velo|hat gewartet." },
  },
  mia: {
    id: "MiaHoch", datei: "sniixx-anzeige-F-mia-9x16",
    text: { auftakt: "Diese Woche:|volles Programm.", aber: "Und dann|*erkältet.*", frage: "Trotzdem los?|Nein.", schreib: "Schreib es|deinem Coach.", genuegt: "Eine Nachricht|genügt.", antwort: "Er plant um.", neu: "Heute|ist Pause.", dann: "Das Sofa steht|jetzt im Plan.", danach: "Erst gesund,|dann wieder los." },
  },
};

export type Cue = { bild: number; art: string; i?: number };
/** Klänge zum Bild; Zeiten aus derselben Karte. */
export const cues = (): Cue[] => [
  ...T.striche.map((bild, i) => ({ bild, art: "stempel", i })),
  { bild: T.schon, art: "whoosh" },
  { bild: T.nacht + 2, art: "whoosh" },
  ...Array.from({ length: 11 }, (_, i) => ({ bild: T.dazwischen + 10 + i * 4, art: "tippen" })),
  { bild: T.senden, art: "senden" },
  { bild: T.antwort, art: "empfangen" },
  { bild: T.neu, art: "whoosh" },
  { bild: T.neu + 30, art: "pop", i: 0 },
  { bild: T.sport, art: "whoosh" },
];

export const cuesPerson = (folge: Folge): Cue[] => {
  const t = PERSON.T, { schlag, tipp } = FOLGEN[folge];
  return [
    { bild: t.striche[0], art: "stempel", i: 0 },
    { bild: t.striche[2], art: "stempel", i: 2 },
    { bild: t.absagen, art: "whoosh" },
    ...Array.from({ length: 9 }, (_, i) => ({ bild: t.schreib + 4 + i * 5, art: "tippen" })),
    { bild: t.app, art: "whoosh" },
    ...Array.from({ length: 11 }, (_, i) => ({ bild: t.dazwischen + 10 + i * 4, art: "tippen" })),
    { bild: t.senden, art: "senden" },
    { bild: t.antwort, art: "empfangen" },
    ...(tipp ? [{ bild: tipp, art: "senden" }] : []),
    { bild: t.neu, art: "whoosh" },
    { bild: t.neu + (folge === "lea" ? 30 : WECHSEL), art: "pop", i: 0 },
    { bild: t.morgen, art: "whoosh" },
    { bild: t.feld, art: "whoosh" },
    ...(schlag ? [{ bild: t.feld + schlag, art: "stempel", i: 0 }] : []),
  ];
};
