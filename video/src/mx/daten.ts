/**
 * Daten des ersten Motocross-Reels (MX.md). Bild und Ton lesen nur diese Datei.
 *
 * Zeiten in SEKUNDEN der Quelle (25 fps): eine Einblendung steht von Schnitt zu
 * Schnitt des Filmers. Zahlen nur aus den Abstracts der fuenf MX-Studien auf
 * sniixx.com/wissenschaft#quellen (Thema Motocross).
 */
export const FPS = 25;
/** Hochgerechnet aus der Quelle (werkzeug/mx.mjs --vorbereiten), nicht versioniert. */
export const VIDEO = "mx/video-1080.mp4";
/** 745 Bilder der Quelle = 29.8 s. */
export const DAUER = 745;

export type Einblendung = {
  von: number;
  bis: number;
  zone: "oben" | "unten";
  /** oben: Oberkante des Blocks, unten: Unterkante (Vorgabe 236 / 1420). */
  y?: number;
  /** "Fakt #/5": # wird zur laufenden Nummer. */
  chip?: string;
  zahl?: { wert: number; vor?: string; nach?: string; stellen?: number; ab?: number; zaehlen?: number; groesse?: number };
  /** `*rot*` faerbt Hellrot, `|` bricht die Zeile. */
  satz: string;
  satzGroesse?: number;
  klein?: string;
  quelle?: string;
  schatten?: number;
  /** steht bis ans Ende, ohne auszublenden */
  bleibt?: boolean;
};

export const EINBLENDUNGEN: Einblendung[] = [];

export const SCHLUSS = { von: 27.0, satz: "", satzGroesse: 76, knopf: "sniixx.com", klein: "" };

export const TITEL = { bild: "mx/titel.jpg", ausschnitt: "50% 50%", satz: "", groesse: 112, klein: "" };

/** Schlaege der Musik in Sekunden (aus der Analyse des Originaltons). */
export const SCHLAEGE: number[] = [];
