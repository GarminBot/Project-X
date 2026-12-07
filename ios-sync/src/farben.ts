// Die Farben der Sync-App: dieselben wie in der App (Design „Signalrot“,
// Tokens in web/app/globals.css). Bis zum 07.12.2026 trug die Sync-App noch
// das Moos-Gruen von vor dem 25.09. — und zwar zweimal, je einmal in App.tsx
// und AppAndroid.tsx. Jetzt eine Datei fuer beide Ansichten;
// web/tests/marke.test.mjs vergleicht jeden Wert mit dem Token der App.
//
// Diese Datei importiert NICHTS: der Waechter in web/ laedt sie direkt.
//
// brand    Rot als Text und Linie. Dunkel ist es Hellrot, Signalrot waere
//          auf Russ zu dunkel.
// flaeche  Die Flaeche eines gefuellten Knopfs: IMMER Signalrot mit weisser
//          Schrift (4.86:1). Weiss auf Hellrot haette 3.1:1 — deshalb ist ein
//          gefuellter Knopf nie `brand`.
// warn     Bernstein fuer Hinweise und fuer „Entkoppeln“. Kein Token der App,
//          bewusst kein Rot: Rot ist hier die Hauptaktion, ein Hinweis
//          daneben soll nicht wie ein Knopf aussehen.

export type Farben = { bg: string; text: string; leise: string; linie: string; brand: string; flaeche: string; warn: string };

export const HELL: Farben = {
  bg: "#faf7f6",
  text: "#1c1414",
  leise: "#62585a",
  linie: "#e8dedc",
  brand: "#d92b20",
  flaeche: "#d92b20",
  warn: "#a4551b",
};

export const DUNKEL: Farben = {
  bg: "#1a0f0e",
  text: "#f7efee",
  leise: "#bba9a6",
  linie: "#3a2a28",
  brand: "#ff5a4f",
  flaeche: "#d92b20",
  warn: "#e0955a",
};
