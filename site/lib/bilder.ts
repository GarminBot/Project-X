/**
 * Die Bilder unter public/bilder mit ihren Massen — ERZEUGT aus den Dateien
 * (Skript im Scratchpad der Bild-Session), nicht von Hand gepflegt. Jedes
 * Bild gibt es als <name>-hell.webp und <name>-dunkel.webp, beide gleich
 * gross; tests/bilder.test.mjs haelt Liste und Dateien zusammen. Wer ein
 * Bild loescht oder neu schiesst, laesst das Skript laufen — nicht die
 * Zahlen tippen.
 */
export const BILDER = {
  "analyse-heute": { breite: 1200, hoehe: 900 },
  "analyse-last": { breite: 1200, hoehe: 900 },
  "chat-planaenderung": { breite: 1200, hoehe: 749 },
  "chat-zahl": { breite: 1200, hoehe: 320 },
  "coach-chat": { breite: 1200, hoehe: 900 },
  "dashboard-handy": { breite: 780, hoehe: 1386 },
  "dashboard-zahlen": { breite: 1200, hoehe: 332 },
  "einrichten-zeit": { breite: 1200, hoehe: 824 },
  "ernaehrung-heute": { breite: 1200, hoehe: 900 },
  "kalender-freigaben": { breite: 1200, hoehe: 261 },
  "plan-saison": { breite: 1200, hoehe: 900 },
  "plan-woche": { breite: 1200, hoehe: 900 },
  "profil-zyklus": { breite: 1200, hoehe: 288 },
  "verbindungen": { breite: 1200, hoehe: 900 },
} as const;

export type BildName = keyof typeof BILDER;
