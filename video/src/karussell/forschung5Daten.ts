import { APP_HINWEIS, FORSCHUNG, ohne } from "./gemeinsamDaten";

/**
 * Karussell «Was sagt die Forschung? · Folge 5: Vor dem Rennen weniger. Aber
 * nicht lockerer.» (KARUSSELL.md), geplant fuer Mo 23.11.2026, 18:30. Kein
 * React hier.
 *
 * Die Aussagen sind dieselben wie in der Fassung vom 25.10.2026. Sie stehen im
 * Abstract von Bosquet, Montpetit, Arvisais & Mujika 2007 (Meta-Analyse, Med Sci
 * Sports Exerc, PMID 17762369; am 11.11.2026 noch einmal gelesen): 27 Studien;
 * am meisten bringen zwei Wochen, in denen der Umfang exponentiell um 41 bis
 * 60 % sinkt, ohne dass Intensitaet oder Haeufigkeit sich aendern.
 * Die Grafik auf Folie 1 ist ein Schema (14 Tage, Umfang faellt exponentiell auf
 * 45 %), kein Messwert, und so angeschrieben.
 * Was Sniixx daraus macht, steht so in der Beschriftung: Tapering vor A- und
 * B-Wettkaempfen von selbst.
 */
export const VON = 4;

export const FOLIEN = {
  haken: {
    kicker: [FORSCHUNG, "Folge 5"],
    gross: "Vor dem Rennen|weniger. Aber|*nicht lockerer.*",
    unter: "Was eine Meta-Analyse über die letzten zwei Wochen sagt.",
    grafik: { umfang: "Umfang", intensitaet: "Intensität", start: "Noch 14 Tage", ziel: "Rennen", schema: "Schema, nicht massstäblich" },
  },
  zahlen: {
    kicker: ["Meta-Analyse", "27 Studien"],
    gross: "Umfang runter,|*Tempo bleibt.*",
    zeilen: [
      { name: "Dauer", wert: "2 Wochen" },
      { name: "Umfang", wert: "−41 bis −60 %", rot: true },
      { name: "Intensität", wert: "bleibt" },
      { name: "Häufigkeit", wert: "bleibt" },
    ],
    unter: "So brachte Tapering in der Auswertung von 27 Studien am meisten.",
    quelle: "Bosquet et al. 2007 · Med Sci Sports Exerc · Meta-Analyse",
  },
  plan: {
    kicker: ["In der App", "deine Saison"],
    gross: "Das Tapering|*steht im Plan.*",
    unter: "Vor A- und B-Wettkämpfen plant Sniixx es von selbst ein.",
    hinweis: APP_HINWEIS,
  },
  schluss: {
    gross: "Frisch|an den *Start.*",
    unter: "Vor A- und B-Wettkämpfen plant Sniixx das Tapering von selbst ein.",
  },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  const f = FOLIEN;
  return [
    ...f.haken.kicker, ohne(f.haken.gross), f.haken.unter, ...Object.values(f.haken.grafik), "Wischen",
    ...f.zahlen.kicker, ohne(f.zahlen.gross), ...f.zahlen.zeilen.flatMap((z) => [z.name, z.wert]), f.zahlen.unter, f.zahlen.quelle,
    ...f.plan.kicker, ohne(f.plan.gross), f.plan.unter, f.plan.hinweis,
    ohne(f.schluss.gross), f.schluss.unter,
  ];
}
