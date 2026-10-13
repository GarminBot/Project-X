/**
 * Die Ereignisse des Reels — die EINE Quelle fuer Bild und Ton des Reels.
 * Was aus einer Szene der langen Fassung kommt, steht dort in ../cues.ts in
 * Bildern der langen Szene und wird hier ueber dieselbe Zeitkarte
 * (takt.ts KARTEN) auf das Reel umgerechnet, mit der die Szene auch
 * abgespielt wird. Kein React hier, damit Node die Datei direkt laden kann.
 */
import {
  ANKUNFT_VERBINDEN, BRUCH_START, CHAT, FINALE, FLATLINE, LEBEN_EREIGNISSE, NACHT_ALARM, NACHT_UMSTUFEN,
  SPORT_RASTER, SPORT_SCHNITTE, type Cue,
} from "../cues.ts";
import { aussen, KARTEN, SCHLAG_F, von, type ReelSzene } from "./takt.ts";

/** Haken: die EKG-Linie schlaegt auf jedem Schlag, ab Bild 0. */
export const HAKEN_HERZ = [0, 1, 2, 3, 4, 5].map((i) => i * SCHLAG_F);
/** Finale: so viele Bilder (der langen Szene) nach dem Knopf erscheint "Link in Bio". */
export const FINALE_BIO = 14;

export type { Cue };

/** Alle Ereignisse des Reels in absoluten Bildern, fuer den Ton. */
export function alleReelCues(): Cue[] {
  const c: Cue[] = [];
  const add = (bild: number, art: string, wert?: number) => c.push({ bild, art, wert });
  /** Ein Ereignis der langen Szene (in deren Bildern) auf das Reel legen — faellt weg, wenn die Karte das Bild nicht zeigt. */
  const lang = (n: ReelSzene, g: number, art: string, wert?: number) => {
    const lokal = aussen(KARTEN[n]!, g);
    if (lokal !== null) add(von(n) + lokal, art, wert);
  };

  HAKEN_HERZ.forEach((b) => add(von("haken") + b, "herz", 0.75));

  add(von("leben"), "ein");
  LEBEN_EREIGNISSE.forEach((b, i) => lang("leben", b, "stempel", i));
  lang("leben", BRUCH_START, "fallen");
  lang("leben", FLATLINE, "flatline");

  add(von("drop"), "drop");
  lang("drop", 22, "glanz");

  add(von("verbinden"), "whoosh");
  ANKUNFT_VERBINDEN.forEach((b, i) => lang("verbinden", b, "chip", i));

  add(von("chat"), "whoosh");
  lang("chat", CHAT.frage, "senden");
  for (let t = CHAT.tippt[0]; t < CHAT.tippt[1]; t += 3) lang("chat", t, "tippen");
  lang("chat", CHAT.antwort, "empfangen");
  lang("chat", CHAT.kraftWeg, "gleiten");
  lang("chat", CHAT.radZiehen, "heben");
  lang("chat", CHAT.radZiehen + 18, "klick");
  lang("chat", CHAT.turnier, "stempel", 5);
  lang("chat", CHAT.longrun, "schrumpfen");
  CHAT.etiketten.forEach((b, i) => lang("chat", b, "pop", i));

  add(von("nacht"), "whoosh");
  lang("nacht", NACHT_ALARM, "alarm");
  lang("nacht", NACHT_UMSTUFEN, "runter");
  lang("nacht", NACHT_UMSTUFEN + 10, "stempel", 6);

  SPORT_SCHNITTE.forEach((b, i) => lang("sport", b, "schnitt", i));
  lang("sport", SPORT_RASTER, "raster");

  lang("finale", FINALE.einschlag, "einschlag");
  lang("finale", FINALE.knopf, "knopf");
  lang("finale", FINALE.knopf + FINALE_BIO, "bio");
  FINALE.herz.forEach((b) => lang("finale", b, "herz", 1.3));
  return c.map((x) => ({ ...x, bild: Math.round(x.bild * 1000) / 1000 })).sort((a, b) => a.bild - b.bild);
}
