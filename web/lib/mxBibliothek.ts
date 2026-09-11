// R-54 / Abschnitt 16.4.7: die On-Bike-Trainingsbibliothek MX01 bis MX12.
//
// WAS DAS DOKUMENT SAGT
// 16.4.2 definierte bisher nur die Moto-Serien-Struktur, aber keine
// Technik-Session-Typen. Die Bibliothek schliesst diese Luecke — sie ERSETZT
// die Moto-Serie ausdruecklich nicht: "Race Motos (MX09) bleiben der Kern,
// Drills sind Bausteine davor/dazwischen."
//
// WARUM DER KATALOG IM CODE STEHT, OBWOHL ER IM DOKUMENT STEHT
// Die Plan-Erstellung bekommt das Dokument im Volltext und kennt die Tabelle
// dort. Der CHAT bekommt es nicht (das waeren rund 40'000 Tokens pro
// Nachricht) — dort kennt der Coach die Bausteine nur, wenn sie ihm jemand
// nennt. Und die Auswahl-Regel ("bei hoher Cardio-Vorlast Technik statt
// Race Moto") ist eine Entscheidung, die von Daten abhaengt; sie gehoert
// dorthin, wo die Daten liegen.
//
// Ein Waechter haelt diese Liste gegen die Tabelle im Dokument, damit die
// beiden nicht auseinanderlaufen.

export type MxBaustein = {
  id: string;
  name: string;
  /** Kurzprotokoll, wie es im Dokument steht. */
  protokoll: string;
  /** Primaerziel — danach waehlt der Coach. */
  ziel: string;
  /** Was dabei gemessen wird. */
  messung: string;
};

/**
 * Wofuer ein Baustein taugt. Das Dokument nennt die Zuordnung in der
 * Session-Auswahl-Logik: "Technik (MX01-MX05), Speed (MX07), Starts (MX06),
 * Race Endurance (MX09), Schwaeche (MX12), Technik-unter-Ermuedung (MX10)".
 */
export type MxZweck =
  | "technik"
  | "speed"
  | "starts"
  | "race-endurance"
  | "schwaeche"
  | "technik-unter-ermuedung"
  | "race-craft"
  | "ausdauer";

export const MX_BIBLIOTHEK: MxBaustein[] = [
  { id: "MX01", name: "Circle Control", protokoll: "3x3min je Richtung, sitzend/stehend", ziel: "Koerperposition, Balance, Gasgefuehl", messung: "Technik-RPE, Fehler" },
  { id: "MX02", name: "Figure-8 Flow", protokoll: "4x4min, Radius variieren", ziel: "Richtungswechsel, Links/Rechts-Symmetrie", messung: "Zeit/Fehler links vs. rechts" },
  { id: "MX03", name: "Constraint Laps", protokoll: "je 2-3 Runden stehend / feet-up / no-clutch / no-brake", ziel: "Balance, Flow, Momentum", messung: "Lap Time, Fehler, RPE" },
  { id: "MX04", name: "Brake Control", protokoll: "8-12 Brems-/Kurvenwiederholungen", ziel: "Spaetes, stabiles Bremsen", messung: "Sektorzeit, Entry/Exit" },
  { id: "MX05", name: "Corner Repeats", protokoll: "8-12x gleiche Kurve/Sektion", ziel: "Linie, Reproduzierbarkeit", messung: "Best, Oe, CV, Lernkurve" },
  { id: "MX06", name: "Starts", protokoll: "8-12 Starts, 20-50m oder bis Kurve 1", ziel: "Reaktion, Launch, Traktion", messung: "Handzeit, Streuung" },
  { id: "MX07", name: "Qualifying Attack", protokoll: "3x 1 Maximalrunde mit voller Erholung", ziel: "Speed auf Kommando", messung: "Best Lap, Gap zur Trainingspace, HF, Mental-RPE" },
  { id: "MX08", name: "Chase / Pressure", protokoll: "3-4x 3 Runden Leader/Chaser, Rollenwechsel", ziel: "Race Craft unter Druck", messung: "Pace, Fehler, Mental-RPE" },
  { id: "MX09", name: "Race Moto", protokoll: "Start + Renndauer, 1-2 Motos", ziel: "Race Endurance", messung: "Lap Decay, HF, Grip, sRPE" },
  { id: "MX10", name: "Fatigue Technique", protokoll: "3 Technik-Runden, Race Moto, dieselben 3 Runden", ziel: "Technik unter Ermuedung", messung: "Fresh-vs-fatigued-Sektor, Fehler, Grip" },
  { id: "MX11", name: "Standing Endurance", protokoll: "3x3-5 Runden stehend (sichere Abschnitte)", ziel: "Beine/Core/Balance", messung: "Lap Decay, Legs/Arms-RPE" },
  { id: "MX12", name: "Weakness Repeats", protokoll: "8-15x definierte Problemsektion", ziel: "Gezielte Schwaeche", messung: "Sektorzeit, Konsistenz" },
];

/** Zuordnung Zweck -> Bausteine, wie 16.4.7 sie nennt. */
export const MX_ZWECK: Record<MxZweck, string[]> = {
  technik: ["MX01", "MX02", "MX03", "MX04", "MX05"],
  speed: ["MX07"],
  starts: ["MX06"],
  "race-endurance": ["MX09"],
  schwaeche: ["MX12"],
  "technik-unter-ermuedung": ["MX10"],
  "race-craft": ["MX08"],
  ausdauer: ["MX11"],
};

/**
 * DIE SICHERHEITSREGEL — verbindlich, nicht verhandelbar.
 *
 * Wortlaut aus 16.4.7: "Constraint-Drills nur so, dass jederzeit sicher
 * gebremst und kontrolliert werden kann. Die Engine weist NIEMALS an, Brems-
 * oder Kupplungshebel zu entfernen oder Drills zu fahren, die die Kontrolle
 * ueber das Motorrad einschraenken."
 *
 * Sie steht als eigene Konstante, damit sie an jeder Stelle, die Bausteine
 * ausgibt, woertlich mitgeht — und damit ein Test sie festhalten kann. Eine
 * Sicherheitsregel, die nur in einem Prompt-Absatz mitlaeuft, faellt beim
 * naechsten Kuerzen als Erstes weg.
 */
export const MX_SICHERHEIT =
  "SICHERHEIT (verbindlich): Weise NIEMALS an, Brems- oder Kupplungshebel zu entfernen oder " +
  "Drills zu fahren, die die Kontrolle ueber das Motorrad einschraenken. 'no-brake' und " +
  "'no-clutch' in MX03 heissen: bewusst darauf verzichten, bei jederzeit intakter Bremse.";

/** Ab wann gilt die Cardio-Vorlast der letzten Tage als hoch? */
export const CARDIO_VORLAST_TAGE = 3;

/**
 * Der Bibliotheksblock fuer den Prompt.
 *
 * KOMPAKT GEHALTEN: er geht bei einem MX-Athleten in jeden Kontext, neben
 * den bereits 1'714 Zeichen der Zonen-Note. Deshalb eine Zeile je Baustein
 * mit ID, Name und Protokoll — Ziel und Messgroessen stehen im Dokument und
 * sind ueber consult_framework erreichbar.
 */
export function mxBibliothekBlock(): string {
  const zeilen = MX_BIBLIOTHEK.map((b) => `${b.id} ${b.name}: ${b.protokoll}`);
  return [
    "MX-BAUSTEINE (16.4.7, R-54) — waehle nach dem ZIEL der Einheit, nicht nach Gefuehl:",
    zeilen.join(" | "),
    "Zuordnung: Technik MX01-MX05 · Speed MX07 · Starts MX06 · Race Endurance MX09 · " +
      "Race Craft MX08 · Schwaeche MX12 · Technik unter Ermuedung MX10 · Steh-Ausdauer MX11.",
    "Race Motos (MX09) bleiben der KERN — Drills sind Bausteine davor oder dazwischen, kein Ersatz.",
    MX_SICHERHEIT,
  ].join("\n");
}

/**
 * Die eine datenabhaengige Auswahl-Regel aus 16.4.7.
 *
 * "Bei normaler Readiness und hoher Cardio-Vorlast der letzten 48-72h:
 * Technik/Starts statt zusaetzlichem Race Moto."
 *
 * Bewusst NUR dieser eine Fall gerechnet — alles andere waere geraten. Das
 * Dokument nennt keine Schwelle fuer "hohe Vorlast"; gemessen wird deshalb
 * gegen die EIGENE Norm des Athleten (dieselbe Regel wie ueberall sonst:
 * individuelle Baselines vor Gruppengrenzwerten, Rebelo 2026), und zwar nur
 * als HINWEIS an den Coach, nicht als Sperre.
 */
export function mxSessionHinweis(p: {
  /** Trainingslast der letzten Tage (Summe). */
  lastLetzteTage: number;
  /** Seine uebliche Last im gleichen Zeitfenster. */
  normLetzteTage: number;
  /** Urteil der Ueberlastungs-Pruefung. */
  ueberlastung: "ok" | "beobachten" | "reduzieren";
}): string | null {
  // Nur bei NORMALER Readiness — bei "reduzieren" gilt die Downgrade-Leiter
  // aus R-47, und die ist strenger als dieser Hinweis.
  if (p.ueberlastung === "reduzieren") return null;
  if (p.normLetzteTage <= 0) return null;

  const anteil = p.lastLetzteTage / p.normLetzteTage;
  if (anteil < 1.3) return null;

  return (
    `Die Cardio-Vorlast der letzten ${CARDIO_VORLAST_TAGE} Tage liegt ${Math.round((anteil - 1) * 100)} % ueber seiner Norm. ` +
    "Nach 16.4.7 heisst das: Technik oder Starts (MX01-MX06) statt eines ZUSAETZLICHEN Race Moto — " +
    "die geplanten Motos selbst bleiben, das ist keine Reduktion."
  );
}
