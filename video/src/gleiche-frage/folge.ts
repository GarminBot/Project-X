/**
 * Die Daten einer Folge «Gleiche Frage» ab Folge 1 (GLEICHE-FRAGE.md): Bild
 * (Folge.tsx) und Ton (ton/baue-ton.mjs) lesen dieselbe Datei folge<N>.ts.
 * Folge 5 hat noch ihren eigenen Schnitt (GleicheFrage.tsx, folge5.ts).
 *
 * Zeiten in Bildern des Reels (30 fps), Koordinaten auf einem Bildschirm in
 * Pixeln der Aufnahme (`quelle`), alles andere in Pixeln des Reels (1080×1920).
 * Kein React hier.
 */
import type { Quelle } from "./quelle.ts";
import { s, type Cue, type Punkt } from "./takt.ts";

export type Seite = "chatbot" | "sniixx";
export type Szene = "haken" | "chatbot" | "sniixx" | "plan" | "fazit" | "ende";
export type Pose = { f: number; cx: number; top: number; w: number; rot?: number; o?: number; blur?: number };
export type Zitat = { ab: number; bis: number; x: number; y: number; breite: number; text: string; seite: "links" | "rechts" };
export type Stempel = { ab: number; text: string; y: number };
/** Markierte Zeilen einer Antwort: [Mitte y, x0, x1] in Pixeln der Aufnahme. */
export type Stelle = { ab: number; bis: number; zeilen: readonly (readonly [number, number, number])[] };
/** Deckt etwas ab (Name des Chatbots, ein Anzeigefehler), in Pixeln der Aufnahme. */
export type Fleck = { x: number; y: number; b: number; h: number; farbe: string; ab?: number; bis?: number };
/** Ein Rahmen um einen Beleg in der App, mit Etikett daneben. */
export type Rahmen = {
  ab: number; x: number; y: number; b: number; h: number;
  text?: string; art?: "locker" | "kraft" | "wert";
  /** Wo das Etikett steht: rechts neben dem Handy (auf der Hoehe des Rahmens) oder ueber dem Rahmen im Bildschirm. */
  etikett?: "rechts" | "innen";
};
export type Schirm = {
  datei: string; quelle: Quelle;
  /** Bild des Reels -> Sekunde der Aufnahme (fehlt bei einem Standbild). */
  spur?: readonly Punkt[];
  bild?: boolean;
  flecken?: Fleck[]; stellen?: Stelle[]; rahmen?: Rahmen[];
};
/** Eine Faktenkarte: kein Zitat, sondern ein Wert aus der App (mit Quelle). */
export type Karte = { ab: number; bis: number; x: number; y: number; breite: number; titel: string; wert: string; quelle: string };
/** Die Kamera: Zoom auf einen Punkt der Buehne (Pixel des Reels). */
export type Kamera = { f: number; x: number; y: number; zoom: number };

export type Folge = {
  nr: number;
  dachzeile: string;
  /** Die Frage im Haken (`|` bricht, `*…*` rot). */
  frage: string;
  frageKurz: string;
  /** Klein unter der Frage im Haken, z. B. wann gefilmt. */
  hinweis?: string;
  /** Ein Chip im Haken für etwas, das man gleich wissen muss (z. B. was beim Chatbot anders getippt war). */
  hakenHinweis?: string;
  /** Klein unter dem Etikett oben, solange diese Seite antwortet (z. B. was genau getippt wurde). */
  kopfHinweis?: Partial<Record<Seite, string>>;
  /** Wörtliche Ausschnitte unter den Handys im Haken: worauf es hinausläuft. */
  teaser?: Record<Seite, string>;
  szenen: Record<Szene, readonly [number, number]>;
  schlaege: number;
  posen: Record<Seite, Pose[]>;
  chatbot: { schirm: Schirm; zeit: string; status: string };
  /** Der erste Bildschirm ist der Chat, die weiteren die Belege in der App (wischen nacheinander ein). */
  sniixx: { schirme: Schirm[]; wische: number[]; zeiten: string[]; status: string };
  zeitraffer: readonly (readonly [number, number])[];
  zitate: Record<Seite, Zitat[]>;
  stempel: Record<Seite, Stempel[]>;
  karten: Karte[];
  kamera: Kamera[];
  beweisKopf: { ab: number; text: string };
  zaehler?: { ab: number; text: string; y?: number };
  fazit: { ab: number; text: string; groesse: number; farbe?: "grau"; y: number }[];
  /** Schluss ohne Abspann: knopf = die nächste Folge erscheint, bio = sniixx.com; die Frage an die Kommentare steht im Fazit ab frageAb. */
  ende: { ab: number; knopf: number; bio: number; frage?: string; frageAb?: number; frageY?: number; naechste?: string };
};

/** Das «VS» im Haken schlägt auf diesem Bild ein (Bild und Ton). */
export const VS_AB = 22;
export const von = (fo: Folge, n: Szene) => s(fo.szenen[n][0]);
export const bis = (fo: Folge, n: Szene) => s(fo.szenen[n][0] + fo.szenen[n][1]);
export const dauer = (fo: Folge) => s(fo.schlaege);

/** Alle Ereignisse für den Ton — dieselben Bilder wie im Bild. */
export function cuesAus(fo: Folge): Cue[] {
  const c: Cue[] = [];
  const add = (bild: number, art: string, wert?: number) => c.push({ bild, art, wert });
  const v = (n: Szene) => von(fo, n);
  add(0, "start");
  add(VS_AB, "vs");
  add(v("chatbot") - 14, "whoosh");
  add(v("chatbot") + 8, "empfangen");
  fo.zeitraffer.forEach(([a, b]) => add(a, "zeitraffer", b - a));
  (fo.chatbot.schirm.stellen ?? []).forEach((x) => add(x.ab, "zeichnen"));
  fo.zitate.chatbot.forEach((z, i) => add(z.ab, "pop", i));
  fo.stempel.chatbot.forEach((x, i) => add(x.ab, "stempel", i));
  fo.karten.forEach((k) => add(k.ab, "fakt"));
  add(v("sniixx") - 10, "signatur");
  add(v("sniixx") + 10, "empfangen");
  (fo.sniixx.schirme[0].stellen ?? []).forEach((x) => add(x.ab, "zeichnen"));
  fo.zitate.sniixx.forEach((z, i) => add(z.ab, "pop", i + 1));
  fo.stempel.sniixx.forEach((x, i) => add(x.ab, "stempel", i + 2));
  add(fo.beweisKopf.ab, "gleiten");
  fo.sniixx.wische.slice(1).forEach((w) => add(w, "whoosh"));
  fo.sniixx.schirme.slice(1).flatMap((x) => x.rahmen ?? []).forEach((r, i) => add(r.ab, "chip", i));
  if (fo.zaehler) add(fo.zaehler.ab, "pop", 4);
  add(v("fazit"), "sog");
  fo.fazit.filter((_, i) => i !== 0).forEach((z) => add(z.ab, "ein"));
  add(fo.ende.ab, "einschlag");
  add(fo.ende.knopf, "knopf");
  add(fo.ende.bio, "bio");
  return c.sort((a, b) => a.bild - b.bild);
}
