/**
 * R-52 — Rotation des Schwellen-Formats (Framework 1.2).
 *
 * "Bei aufeinanderfolgenden HIT-Blockwochen wird das Schwellen-Format NICHT
 * identisch wiederholt - die Engine rotiert zwischen den drei Format-Varianten
 * und variiert Intensitaetsband/Pausenlaenge zyklusuebergreifend, statt jedes
 * Mal dasselbe Intervall-Schema mit nur leicht gestiegenen Zielwerten
 * auszugeben."
 *
 * WARUM DAS EINE ENGINE-REGEL IST UND KEINE BITTE IM PROMPT.
 *
 * Die naheliegende Umsetzung waere: dem Modell die letzten Wochen zeigen und es
 * bitten, etwas anderes zu waehlen. Das scheitert an zwei Dingen. Erstens steht
 * das verwendete Format nirgends strukturiert — es steckt im Fliesstext des
 * `detail`-Felds, und der Rueckblick reicht ohnehin nur 14 Tage. Zweitens ist
 * "waehle etwas anderes als letztes Mal" eine Aufgabe, die ein Modell bei jeder
 * Generierung neu und ohne Gedaechtnis loesen muesste.
 *
 * Eine GERECHNETE Rotation dreht das um: sie liest nicht nach, was zuletzt war,
 * sondern GIBT VOR, was diesmal dran ist. Damit braucht sie keine Historie,
 * keine zusaetzliche Spalte und keinen laengeren Kontext — und sie kann per
 * Konstruktion nicht zweimal dasselbe liefern.
 *
 * Abgeleitet wird sie aus derselben Quelle wie der Zyklus selbst: dem
 * Anmeldedatum. Dieselbe Entscheidung wie bei zyklusLage und currentCycleWeek,
 * aus demselben Grund — ein aus einem Datum abgeleiteter Wert kann nicht
 * steckenbleiben, ein Zaehler in der Datenbank schon (mesocycle_week stand bei
 * jedem Nutzer dauerhaft auf 1, weil niemand ihn fortschrieb).
 */

import type { Level, Sport } from "./framework";
import { zyklusLage } from "./zyklus";
import { schwellenZusatz } from "./einheitenFamilien";

export type SchwellenFormat = {
  /** Kurzname der Variante, fuer die Anzeige. */
  name: string;
  /** Wie die Einheit aussieht — direkt verwendbar im Plan-Prompt. */
  struktur: string;
  /** Welches Intensitaetsband diesmal gilt. */
  band: string;
  /** Pausenlaenge als eigener Steuerhebel. */
  pause: string;
  /** Wofuer diese Variante gut ist (Abschnitt 1.2, Spalte "Zweck"). */
  zweck: string;
};

/**
 * Die drei Rotationsachsen aus Abschnitt 1.2.
 *
 * Reihenfolge und Inhalt stammen woertlich aus der Tabelle dort. Band und
 * Pausenlaenge rotieren MIT dem Format statt unabhaengig davon — das Dokument
 * fuehrt sie als eigene Achsen, aber eine dreifach unabhaengige Rotation ergaebe
 * 27 Kombinationen, von denen viele fachlich unsinnig waeren (kurze
 * Bakken-Intervalle mit fuenf Minuten Pause). Die Kopplung haelt jede Variante
 * in sich stimmig; die Variation ueber Zyklen bleibt erhalten.
 */
const VARIANTEN: readonly SchwellenFormat[] = [
  {
    name: "Bakken-Style, kurze Intervalle",
    struktur: "5×6 min an der Schwelle",
    band: "an der Schwelle (100 % LT2)",
    pause: "1 min — kurz, Puls und Laktat bleiben erhoeht",
    zweck: "hochfrequenter submaximaler Reiz; die kurze Pause trainiert Steady-State-Toleranz bei erhoehter Belastung",
  },
  {
    name: "laengere Sub-Schwellen-Intervalle",
    struktur: "2-3×12-15 min",
    band: "leicht sub-schwellig (90-95 % LT2)",
    pause: "2-3 min",
    zweck: "aerobe Kapazitaet und Durability — die laengeren Blocklaengen sind der Reiz, nicht die Intensitaet",
  },
  {
    name: "Ueber-Schwellen-Mikrointervalle",
    struktur: "8-10×3 min (alternativ 30/30)",
    band: "leicht supra-schwellig (105-110 % LT2)",
    pause: "1 min",
    zweck: "Toleranz gegenueber schwankender Intensitaet — relevant fuer huegeliges Terrain und Renn-Surges (7.3)",
  },
] as const;

export type FormatLage =
  | { gilt: false; grund: string }
  | { gilt: true; format: SchwellenFormat; blockwoche: number; naechstes: string };

/**
 * Welches Schwellen-Format ist in dieser Woche dran?
 *
 * `gilt: false` heisst, dass R-52 hier nicht greift — dann soll der Coach
 * nichts vorgegeben bekommen, statt eine Variante zu erzwingen, die nicht passt.
 */
export function schwellenFormat(memberSince: Date, heute: string, level: Level, sport?: Sport | string | null): FormatLage {
  // "bei Einsteigern (kein Double-Threshold-Format) nicht relevant" — sie
  // bekommen ueberhaupt keine strukturierte Schwellenarbeit, eine Rotation
  // waere gegenstandslos.
  if (level === "einsteiger") {
    return { gilt: false, grund: "Einsteiger: keine strukturierte Schwellenarbeit, R-52 greift nicht." };
  }

  const lage = zyklusLage(memberSince, heute, level);

  // In der Deload-/Testwoche wird nicht rotiert: dort steht der Test oder die
  // Erholung im Vordergrund, und eine vorgegebene Intervallform waere ein
  // zusaetzlicher Reiz genau in der Woche, die keinen haben soll.
  if (lage.testwoche) {
    return { gilt: false, grund: "Test- und Deloadwoche: kein Schwellenformat vorgeben." };
  }

  // Fortlaufend ueber ALLE Zyklen zaehlen, nicht innerhalb eines Zyklus: R-52
  // verlangt Variation "zyklusuebergreifend". Waehlte man die Variante nach der
  // Woche IM Zyklus, bekaeme jede erste Blockwoche fuer immer dieselbe Form.
  const blockwoche = (lage.zyklus - 1) * 4 + lage.wocheImZyklus;
  // Die Einheitenfamilien (lib/einheitenFamilien.ts): Laufen und Rad haben zwei Formen mehr
  // (Tempodauerlauf und Cruise-Intervalle, Sweet Spot und Over-Unders). Sie stehen hinter den drei
  // Formaten in derselben Rotation — fuenf Formen, Woche fuer Woche eine andere.
  const pool = [...VARIANTEN, ...schwellenZusatz(sport)];
  const i = (blockwoche - 1) % pool.length;
  const format = pool[i];

  return {
    gilt: true,
    format,
    blockwoche,
    naechstes: pool[blockwoche % pool.length].name,
  };
}

/** Die Zeile fuer den Plan-Prompt. Leer, wenn R-52 nicht greift. */
export function schwellenFormatText(lage: FormatLage): string {
  if (!lage.gilt) return "";
  const f = lage.format;
  return (
    `## Schwellen-Format dieser Woche (R-52)\n` +
    `${f.name}: ${f.struktur}, ${f.band}, Pause ${f.pause}.\n` +
    `Zweck: ${f.zweck}\n` +
    `Nimm GENAU diese Form fuer die (erste) Schwelleneinheit der Woche — nicht das Schema der Vorwoche mit hoeheren Zielwerten; eine zweite Schwelleneinheit in derselben Woche nimmt ein anderes Format. ` +
    `Das Format rotiert bewusst von Woche zu Woche (naechste Woche: ${lage.naechstes}), damit sich der Reiz nicht abnutzt. ` +
    // Seit R-84 (4.2) haben lockere und VO2max-Einheiten eine eigene
    // Rotation. Hier stand "lockere Einheiten bleiben unberuehrt" — das
    // stimmt nicht mehr, die Eingrenzung schon: dieses Format gehoert nur in
    // die Schwelleneinheit.
    `Betrifft nur die Schwelleneinheit — lockere und VO2max-Einheiten gestaltest du nach den Session-Varianten (R-84), nicht nach diesem Format.`
  );
}
