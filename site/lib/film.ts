/**
 * Der Launch-Film auf der Startseite: 67 Sekunden mit Ton, quer ab 768 px
 * (Laptop, iPad), hoch darunter (Handy). Das 30-Sekunden-Reel bleibt
 * Instagram vorbehalten (Entscheid Fynn, 18.10.2026).
 *
 * Gebaut in video/ (Remotion, Worktree launchvideo), fuers Netz neu kodiert
 * aus den Master-Dateien (CRF 16, rund 100 MB) mit video/werkzeug/netzfassung.mjs
 * — in BT.709 im begrenzten Bereich, sonst zeigen Chrome und Edge das
 * Signalrot orange (tests/film.test.mjs liest die Farbangaben aus der Datei).
 *
 * Fassung 4 (22.12.2026) ist Fassung 3 ohne die letzte Zehntelsekunde, ohne
 * neu zu kodieren: Fynn wollte „67 Sekunden“ im Titel, und der Player zeigte
 * 1:08. Jetzt steht dort 1:07 (tests/film.test.mjs liest die Laenge).
 *
 * Die Dateinamen tragen die Fassung: /film/* liefert Vercel mit einem Jahr
 * Cache aus (vercel.json). Eine neue Fassung bekommt eine neue Nummer, sonst
 * sieht ein Besucher, der schon einmal da war, den alten Film.
 *
 * Im Bild eingebrannt, also NICHT aus dem Code gelesen wie jede andere Zahl
 * der Website: Probezeit, Planungshorizont, Anzahl Sportarten und die Geraete
 * in der Szene "Verbinden". tests/film.test.mjs vergleicht sie mit ZAHLEN.
 * Die Geraete sind eine Auswahl: jedes muss sich laut web/lib/geraeteStand.ts
 * heute verbinden lassen, aber nicht jedes verbindbare steht im Film. Faellt
 * der Test, muss der Film neu gerendert werden.
 */
export const FILM = {
  sekunden: 67,
  eingebrannt: {
    probezeit_tage: 14,
    plan_tage: 14,
    sportarten_anzahl: 9,
    geraete: ["Garmin", "Strava", "Apple Health", "Polar", "Kalender", "Telegram", "WhatsApp", "Intervals.icu"],
  },
  quer: { video: "/film/sniixx-film-quer-4.mp4", titel: "/film/sniixx-film-quer-4.webp", breite: 1920, hoehe: 1080 },
  hoch: { video: "/film/sniixx-film-hoch-4.mp4", titel: "/film/sniixx-film-hoch-4.webp", breite: 1080, hoehe: 1920 },
} as const;
