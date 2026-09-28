import { Easing } from "remotion";

/**
 * Die Farben der Marke, dunkle Fassung ("Signalrot", web/app/globals.css).
 * Das Video spielt ganz auf Russ: Die Screens der App sind dunkel aufgenommen,
 * und so steht Signalrot als einzige Farbe im Bild.
 */
export const F = {
  russ: "#1a0f0e",
  russTief: "#120a09",
  flaeche: "#231715",
  flaeche2: "#2b1e1c",
  linie: "#3a2a28",
  regel: "#4a3835",
  tick: "#7a6663",
  tinte: "#f7efee",
  tinteWeich: "#e2d4d2",
  grau: "#bba9a6",
  blass: "#a69491",
  rot: "#d92b20",
  hellrot: "#ff5a4f",
  toenung: "#3f1c19",
  amber: "#fd9a00",
  gruen: "#22c55e",
  blau: "#38bdf8",
  weiss: "#ffffff",
};

export const SCHRIFT = "'Schibsted Grotesk', system-ui, sans-serif";

/** Die zwei Kurven der Marke. Keine weitere. */
export const AUS = Easing.bezier(0.23, 1, 0.32, 1);
export const INOUT = Easing.bezier(0.77, 0, 0.175, 1);
/** Fuer Einschlaege: schnell rein, hart gebremst. */
export const SCHLAG = Easing.bezier(0.16, 1, 0.3, 1);
