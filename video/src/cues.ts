/**
 * Die Zeitpunkte, an denen im Bild etwas passiert — die EINE Quelle fuer
 * Szenen und Ton. Die Szenen lesen die lokalen Werte, der Tongenerator
 * (ton/baue-ton.mjs) liest `alleCues()` mit absoluten Bildern. Kein React
 * hier, damit Node die Datei direkt laden kann.
 */
import { SCHLAG_F, SZENEN, TAKT_F, von } from "./takt.ts";

/** Der Strich-Uebergang beginnt so viele Bilder vor dem Schlag der neuen Szene. */
export const WISCH = 8;
const B = WISCH;

/* Auftakt */
export const HERZ_PULS = [15, 45, 75, 105];
/** Die drei Zeilen des Aufhakens: die erste steht schon im vierten Bild (Reels entscheiden in der ersten Sekunde). */
export const PULS_ZEILEN = [4, 32, 62];
export const LEBEN_EREIGNISSE = [30, 45, 60, 75, 90];
export const BRUCH_START = TAKT_F * SZENEN.leben[1]; // lokal in "leben", 120
export const FLATLINE = 166; // lokal in "leben"

/* Tag */
/**
 * Die Quellen in der Szene Verbinden, je ein Chip mit Klang. Seit dem 18.10.2026 nur, was
 * im Einsatz ist; seit dem 29.10.2026 dieselbe Liste wie die verfuegbaren Geraete in
 * web/lib/geraeteStand.ts (vorher site/content/start/geraete.md, im_einsatz). Davor
 * sechs in Betrieb und drei vorbereitet. site/tests/film.test.mjs vergleicht site/lib/film.ts
 * mit der Liste; hier aendern heisst: Ton neu bauen (ton/baue-ton.mjs) und neu rendern.
 */
export const QUELLEN_VERBINDEN = ["Garmin", "Strava", "Apple Health", "Polar", "Kalender", "Telegram", "WhatsApp", "Intervals.icu"];
export const ANKUNFT_VERBINDEN = QUELLEN_VERBINDEN.map((_, i) => 7.5 + i * 3.75);
export const MORGEN_MITTEILUNG = B + 16;
export const MORGEN_WECHSEL = B + 52;
export const MORGEN_MARKEN = [MORGEN_WECHSEL + 26, MORGEN_WECHSEL + 33, MORGEN_WECHSEL + 40];
export const UHR_FLUG = B + 8;
export const UHR_ANKUNFT = B + 28;

/* Chat (lokal, Szene beginnt WISCH vor ihrem Schlag; 68, 83 und 98 liegen auf Schlaegen) */
export const CHAT = {
  frage: B + 12,
  tippt: [B + 24, B + 40] as [number, number],
  antwort: B + 40,
  kraftWeg: B + 58,
  radZiehen: B + 60,
  turnier: B + 75,
  longrun: B + 90,
  etiketten: [B + 102, B + 106, B + 110],
  satz: B + 118,
};

/* Daten */
export const ESSEN_KARTEN = [B + 22, B + 30, B + 38];
export const HEUTE_EINGANG = [B + 18, B + 22, B + 26, B + 30, B + 34];
export const HEUTE_ZUG = B + 46;
export const NACHT_ALARM = 58;
export const NACHT_UMSTUFEN = 72;
export const FORM_WISCH = [10, 64] as [number, number];
export const RENNEN_MARKEN = [20, 28, 36, 46, 58];

/* Schluss */
/** Neun Sportarten, je 10 Bilder (drei Schnitte auf zwei Schlaege), dann das Raster. */
export const SPORT_SCHNITT_F = 10;
export const SPORT_SCHNITTE = Array.from({ length: 9 }, (_, i) => i * SPORT_SCHNITT_F);
export const SPORT_RASTER = 9 * SPORT_SCHNITT_F;
/** Der grosse Uhrzeit-Einschlag nur an drei Stellen — sechsmal derselbe Effekt nutzt sich ab. */
export const MIT_BLITZ = { morgen: true, uhr: false, chat: true, essen: false, heute: false } as const;
export const VERTRAUEN_KARTEN = [0, 40, 80];
export const HERZ_AUFBAU = [0, 15, 30, 37.5, 45, 48.75, 52.5, 56.25];
export const FINALE = { einschlag: 60, knopf: 100, herz: [180, 210] };

export type Cue = { bild: number; art: string; wert?: number };

/** Alle Ereignisse in absoluten Bildern, fuer den Ton. */
export function alleCues(): Cue[] {
  const c: Cue[] = [];
  const add = (bild: number, art: string, wert?: number) => c.push({ bild, art, wert });
  const wisch = (n: keyof typeof SZENEN) => von(n) - WISCH;

  HERZ_PULS.forEach((b) => add(von("puls") + b, "herz", 0.8));
  PULS_ZEILEN.forEach((b) => add(von("puls") + b, "text"));
  for (let i = 0; i < 8; i++) add(von("leben") + i * SCHLAG_F, "herz", 0.9);
  LEBEN_EREIGNISSE.forEach((b, i) => add(von("leben") + b, "stempel", i));
  add(von("leben") + BRUCH_START, "fallen");
  for (let i = 0; i < 6; i++) add(von("leben") + BRUCH_START + i * (SCHLAG_F / 2), "herz", 1);
  add(von("leben") + FLATLINE, "flatline");
  add(von("drop"), "einschlag", 1);
  add(von("drop") + 22, "glanz");

  add(von("verbinden"), "whoosh");
  ANKUNFT_VERBINDEN.forEach((b, i) => add(von("verbinden") + b, "chip", i));

  for (const n of ["morgen", "uhr", "chat", "essen", "heute"] as const) {
    add(wisch(n), "wisch");
    add(von(n), MIT_BLITZ[n] ? "zeit" : "zeitLeise");
  }
  add(wisch("morgen") + MORGEN_MITTEILUNG, "mitteilung");
  add(wisch("morgen") + MORGEN_WECHSEL, "oeffnen");
  MORGEN_MARKEN.forEach((b, i) => add(wisch("morgen") + b, "marke", i));
  add(wisch("uhr") + UHR_FLUG, "flug");
  add(wisch("uhr") + UHR_ANKUNFT, "uhr");

  const ch = wisch("chat");
  add(ch + CHAT.frage, "senden");
  for (let t = CHAT.tippt[0]; t < CHAT.tippt[1]; t += 3) add(ch + t, "tippen");
  add(ch + CHAT.antwort, "empfangen");
  add(ch + CHAT.kraftWeg, "gleiten");
  add(ch + CHAT.radZiehen, "heben");
  add(ch + CHAT.radZiehen + 18, "klick");
  add(ch + CHAT.turnier, "stempel", 5);
  add(ch + CHAT.longrun, "schrumpfen");
  CHAT.etiketten.forEach((b, i) => add(ch + b, "pop", i));

  ESSEN_KARTEN.forEach((b, i) => add(wisch("essen") + b, i < 2 ? "ausloeser" : "pop", i));
  HEUTE_EINGANG.forEach((b, i) => add(wisch("heute") + b, "pop", i));
  add(wisch("heute") + HEUTE_ZUG, "sog");
  add(wisch("heute") + HEUTE_ZUG + 16, "klick");

  add(von("nacht"), "whoosh");
  add(von("nacht") + NACHT_ALARM, "alarm");
  add(von("nacht") + NACHT_UMSTUFEN, "runter");
  add(von("nacht") + NACHT_UMSTUFEN + 10, "stempel", 6);

  add(von("form"), "whoosh");
  add(von("form") + FORM_WISCH[0], "zeichnen", FORM_WISCH[1] - FORM_WISCH[0]);
  RENNEN_MARKEN.forEach((b, i) => add(von("rennen") + b, "marke", i + 3));
  add(von("rennen") - 4, "whoosh");
  add(von("rennen"), "zeit");

  SPORT_SCHNITTE.forEach((b, i) => add(von("sport") + b, "schnitt", i));
  add(von("sport") + SPORT_RASTER, "raster");
  VERTRAUEN_KARTEN.forEach((b, i) => add(von("vertrauen") + b, "karte", i));
  HERZ_AUFBAU.forEach((b) => add(von("finale") + b, "herz", 1));
  add(von("finale") + FINALE.einschlag, "einschlag", 2);
  add(von("finale") + FINALE.knopf, "knopf");
  FINALE.herz.forEach((b) => add(von("finale") + b, "herz", 0.9));
  return c.sort((a, b) => a.bild - b.bild);
}
