// Die Bilder eines Wissensartikels auf sniixx.com/wissen — die feste Liste,
// aus der der SEO-Experte waehlt (Katalog „website.artikel“, Felder bild und
// appBild).
//
// Seit dem 13.10.2026 hat jeder Artikel ein Kopffoto: die ersten zwei standen
// live ohne Bild („das darf nicht passieren“). Die Website fuehrt dieselbe
// Liste (site/lib/wissenBild.ts) und waehlt nach dem Thema, wenn ein Kopf
// keins nennt. tests/marketingWissenBilder.test.mjs haelt beide Listen und die
// Dateien unter site/public/fotos und site/public/bilder gleich — wer ein Foto
// ergaenzt oder loescht, faellt dort auf, nicht erst bei der Freigabe.
//
// Rein: keine Datenbank, kein Netz — der Katalog laedt das im Browser.

/**
 * Die Fotos: Name (wie in site/lib/fotos.ts), was darauf zu sehen ist, und
 * die Breite, in der man es ansehen kann (https://sniixx.com/fotos/<name>-<breite>.webp).
 * Die Breitbilder zuerst: sie fuellen den Kopf auch auf grossen Bildschirmen
 * scharf. Die Sportarten-Fotos sind Hochformat und hoechstens 800 px breit
 * (Laufsport 1200) — im Kopf auf einem grossen Bildschirm etwas weich.
 */
export const ARTIKEL_FOTOS = {
  hero: { motiv: "Läufer in gelber Jacke auf einer Hängebrücke im Berner Oberland, Wald und tief stehende Sonne", breite: 1400 },
  funktionen: { motiv: "Läufer mit Rucksack auf einem Uferweg bei Spiez, daneben Thunersee und Berge", breite: 1400 },
  geraete: { motiv: "Kletterhand an einer Felskante, am Handgelenk eine Sportuhr — nur für Geräte und Daten, nicht für ein Lauf-Thema; am Handy bleibt fast nur Fels", breite: 1400 },
  wissenschaft: { motiv: "Hochspringer über der Latte auf einem Sportplatz (Leistung, Messung, Wissenschaft)", breite: 1400 },
  ueber: { motiv: "Grüne Hügel bei Hirzel im Morgennebel (Ruhe, Erholung, Schlaf)", breite: 1400 },
  panorama: { motiv: "Mountainbiker auf einem schmalen Grat über dem Wolkenmeer", breite: 1400 },
  schluss: { motiv: "Die Tremola am Gotthard von oben, Kehre um Kehre, zwei Radfahrer", breite: 1400 },
  zuerich: { motiv: "Radfahrer am frühen Morgen am Bürkliplatz in Zürich, der See", breite: 1400 },
  problem: { motiv: "Jemand rennt verwischt neben einer S-Bahn in Zürich her (Alltag, Zeitdruck, Stress)", breite: 1400 },
  "sport-laufsport": { motiv: "Eine Läuferin auf dem Uferweg am Zugersee zwischen zwei gestutzten Bäumen, warmes Licht (Hochformat)", breite: 1200 },
  "sport-radsport": { motiv: "Rennvelofahrer im roten Trikot an einer Passstrasse vor einem verschneiten Gipfel (Hochformat)", breite: 800 },
  "sport-mountainbike": { motiv: "Mountainbiker mit Rucksack auf einem Alpentrail, unten ein Bergsee (Hochformat)", breite: 800 },
  "sport-triathlon": { motiv: "Schwimmstart eines Triathlons: dichtes Feld im Wasser, Bojen, Begleitboot (Hochformat)", breite: 800 },
  "sport-hyrox": { motiv: "Athlet macht Ausfallschritte mit einem schweren Sandsack im Wettkampf (Hochformat)", breite: 800 },
  "sport-fitness": { motiv: "Klimmzug an der Stange, von hinten, schwarzweiss (Kraft, Hochformat)", breite: 800 },
  "sport-fussball": { motiv: "Zwei Fussballer sprinten über den Rasen (Hochformat)", breite: 800 },
  "sport-motocross": { motiv: "Motocross-Fahrer legt sich in die Kurve, Erde spritzt (Hochformat)", breite: 800 },
  "sport-langlauf": { motiv: "Langläufer von oben neben der gespurten Loipe, langer Schatten, schwarzweiss (Hochformat)", breite: 800 },
} as const;

export type ArtikelFoto = keyof typeof ARTIKEL_FOTOS;
export const ARTIKEL_FOTO_NAMEN = Object.keys(ARTIKEL_FOTOS) as [ArtikelFoto, ...ArtikelFoto[]];

/**
 * Die App-Ansichten aus dem Demo-Konto (site/public/bilder/<name>-hell.webp),
 * die nach dem ersten Absatz stehen koennen. Ohne chat-zahl und
 * dashboard-zahlen: die zwei sind ein Paar mit derselben Zahl und gehoeren
 * nebeneinander auf die Startseite.
 */
export const ARTIKEL_APP_ANSICHTEN = {
  "plan-saison": "Saison: Phase, Zielwettkampf, Zeitstrahl mit Taper vor dem Halbmarathon, darunter die Woche (Periodisierung, Wettkampf, Tapering)",
  "plan-woche": "Zwei Wochen als Blöcke: Grundlage, Schwelle, Intervalle, Kraft, Ruhetage (Intensitätsverteilung, Wochenplan)",
  "analyse-heute": "Abweichung von der Norm, Verletzungsrisiko, Load Ratio und Rampe, darunter Schwellenpuls und -pace (Überlastung, Zonen)",
  "analyse-last": "Fitness, Ermüdung und Form als Linien über Wochen (Trainingslast, CTL/ATL)",
  "coach-chat": "Chat mit dem Coach: Turnier eintragen, Plan anpassen, Tempo beim Longrun",
  "chat-planaenderung": "Chat-Ausschnitt: der Coach trägt ein Turnier ein und verschiebt die Woche",
  "dashboard-handy": "Dashboard auf dem Handy: Tagesschlagzeile, Bereitschaft, der Tag als Achse (Hochformat)",
  "ernaehrung-heute": "Ernährung heute: Mahlzeiten mit Kalorien, Kohlenhydraten, Protein, Fett",
  "einrichten-zeit": "Einrichtung: Wochenbudget in Stunden und feste Tage",
  verbindungen: "Verbindungen: Strava und Garmin Connect",
  "kalender-freigaben": "Kalender-Abo mit vier Schaltern (Termine im Plan)",
  "profil-zyklus": "Profil: Zyklusdaten einbeziehen (Athletinnen)",
} as const;

export type ArtikelAppAnsicht = keyof typeof ARTIKEL_APP_ANSICHTEN;
export const ARTIKEL_APP_ANSICHT_NAMEN = Object.keys(ARTIKEL_APP_ANSICHTEN) as [ArtikelAppAnsicht, ...ArtikelAppAnsicht[]];

/** Wo man ein Foto ansieht — fuer die Vorschau der Freigabe und die Anleitung der Routine. */
export function artikelFotoUrl(name: string): string | null {
  if (!Object.hasOwn(ARTIKEL_FOTOS, name)) return null;
  return `https://sniixx.com/fotos/${name}-${ARTIKEL_FOTOS[name as ArtikelFoto].breite}.webp`;
}

export function artikelAnsichtUrl(name: string): string | null {
  return Object.hasOwn(ARTIKEL_APP_ANSICHTEN, name) ? `https://sniixx.com/bilder/${name}-hell.webp` : null;
}

/** Die Auswahl als Text fuer die Werkzeugbeschreibung: Name — Motiv. */
export const FOTO_AUSWAHL = ARTIKEL_FOTO_NAMEN.map((n) => `${n} (${ARTIKEL_FOTOS[n].motiv})`).join("; ");
export const ANSICHT_AUSWAHL = ARTIKEL_APP_ANSICHT_NAMEN.map((n) => `${n} (${ARTIKEL_APP_ANSICHTEN[n]})`).join("; ");
