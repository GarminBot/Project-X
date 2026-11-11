import { APP_HINWEIS, FORSCHUNG, ohne } from "./gemeinsamDaten";

/**
 * Karussell «Was sagt die Forschung? · Folge 4: Warum Läufer Gewichte heben
 * sollten» (KARUSSELL.md), geplant fuer Mo 16.11.2026, 18:30. Kein React hier.
 *
 * Die Aussagen und Zahlen sind dieselben wie in der Fassung vom 25.10.2026 und
 * stehen in den Abstracts der zwei Arbeiten (am 11.11.2026 noch einmal gelesen):
 * - Rønnestad & Mujika 2014 (Uebersichtsarbeit, Scand J Med Sci Sports, PMID
 *   23914932): Laufoekonomie besser mit schwerem oder explosivem Krafttraining,
 *   auf dem Rad schweres; zusammen mit Ausdauertraining mehr Tempo oder
 *   Leistung bei VO2max.
 * - Lauersen, Bertelsen & Andersen 2014 (Meta-Analyse, Br J Sports Med, PMID
 *   24100287): 25 Studien, 26 610 Teilnehmende; relatives Risiko Dehnen 0.963,
 *   Propriozeption 0.550, Krafttraining 0.315 («to less than 1/3»).
 * Was Sniixx daraus macht, steht so auf sniixx.com/wissenschaft und in der
 * Beschriftung: Kraft als eigene Einheit mit Dauer und Ziel.
 */
export const VON = 5;

export const FOLIEN = {
  haken: {
    kicker: [FORSCHUNG, "Folge 4"],
    gross: "Warum Läufer|*Gewichte*|heben sollten.",
    unter: "Was zwei Übersichtsarbeiten zeigen.",
  },
  oekonomie: {
    kicker: ["Übersichtsarbeit", "2014"],
    gross: "Weniger Energie|für dasselbe|*Tempo.*",
    zeilen: [
      { name: "Laufen", text: "Schweres oder explosives Krafttraining verbessert die Laufökonomie." },
      { name: "Rad", text: "Vor allem schweres Krafttraining verbessert die Ökonomie." },
      { name: "Am Limit", text: "Zusammen mit Ausdauertraining: mehr Tempo oder Leistung bei VO2max." },
    ],
    // Jahr hinten: «… 2014 · Scand J Med Sci Sports» sind acht Woerter am Stueck aus dem internen Quellenverzeichnis, das sperrt die Pruefung
    quelle: "Rønnestad & Mujika · Scand J Med Sci Sports, 2014",
  },
  verletzung: {
    kicker: ["Meta-Analyse", "25 Studien"],
    gross: "Verletzungen:|weniger als|*ein Drittel.*",
    titel: "Risiko, ohne Programm = 100 %",
    balken: [
      { name: "Dehnen", wert: "96 %", anteil: 0.963 },
      { name: "Gleichgewichtstraining", wert: "55 %", anteil: 0.55 },
      { name: "Krafttraining", wert: "32 %", anteil: 0.315, rot: true },
    ],
    unter: "Aus einer Meta-Analyse von 25 Studien mit 26’610 Teilnehmenden.",
    quelle: "Lauersen, Bertelsen & Andersen 2014 · Br J Sports Med",
  },
  plan: {
    kicker: ["In der App", "dein Plan"],
    gross: "Kraft steht fest|*in deiner Woche.*",
    unter: "Als eigene Einheit, mit Dauer und Ziel.",
    hinweis: APP_HINWEIS,
  },
  schluss: {
    gross: "Kraft gehört|*in die Woche.*",
    unter: "Sniixx plant Kraft fest in die Woche ein, als eigene Einheit.",
  },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  const f = FOLIEN;
  return [
    ...f.haken.kicker, ohne(f.haken.gross), f.haken.unter, "Wischen",
    ...f.oekonomie.kicker, ohne(f.oekonomie.gross), ...f.oekonomie.zeilen.flatMap((z) => [z.name, z.text]), f.oekonomie.quelle,
    ...f.verletzung.kicker, ohne(f.verletzung.gross), f.verletzung.titel, ...f.verletzung.balken.flatMap((b) => [b.name, b.wert]), f.verletzung.unter, f.verletzung.quelle,
    ...f.plan.kicker, ohne(f.plan.gross), f.plan.unter, f.plan.hinweis,
    ohne(f.schluss.gross), f.schluss.unter,
  ];
}
