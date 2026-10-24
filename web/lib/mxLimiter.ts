// R-58 / Abschnitt 16.4.9: das MX-Limiter-Profil ueber sechs Dimensionen.
//
// WAS ES VON 16.4.8 UNTERSCHEIDET
// Die Muster-Tabelle erkennt AKUTE Session-Muster ("diese Moto sah so aus").
// Dieses Profil erkennt CHRONISCHE Schwaechen ueber Wochen und lenkt den
// Trainingsfokus des naechsten Blocks darauf.
//
// WARUM DAS HIER GEHT, WO R-43 BEWUSST NICHT GERECHNET WIRD
// lib/mehrsport.ts verzichtet ausdruecklich darauf, den Limiter zu bestimmen:
// "solche Normtabellen hat dieses Projekt nicht, und eine erfundene
// Einstufung waere schlechter als keine." Genau dieser Einwand faellt hier
// weg — 16.4.9 verlangt einen "Trend gegen die INDIVIDUELLE Baseline (keine
// Gruppengrenzwerte, Rebelo 2026)". Verglichen wird der Athlet mit sich
// selbst, und dafuer braucht es keine Normtabelle.
//
// WAS DAS PROFIL NICHT TUT
// Aus fehlenden Daten eine Schwaeche machen. Eine Saeule ohne Messwerte ist
// "nicht beurteilbar", nicht "schwach" — sonst waere beim Athleten ohne
// Hand-Dynamometer die Muskulatur dauerhaft der Flaschenhals.

export type SaeulenId =
  | "readiness"
  | "cardio"
  | "kraft"
  | "mx-muskulatur"
  | "mx-leistung"
  | "mx-kontrolle";

export type Saeule = {
  id: SaeulenId;
  name: string;
  /** Woraus sie sich speist — steht im Bericht, damit die Aussage belegt ist. */
  quelle: string;
  /**
   * Trend gegen die eigene Baseline, in Prozent.
   * NEGATIV = schlechter geworden. null = nicht beurteilbar.
   */
  trendPct: number | null;
  /** Warum nicht beurteilbar (nur gesetzt, wenn trendPct null ist). */
  grund?: string;
  /** Was diese Saeule bei Schwaeche braucht (16.4.9, Punkt 3). */
  fokus: string;
};

/**
 * Ab welcher Verschlechterung gilt eine Saeule als auffaellig?
 *
 * SETZUNG. 16.4.9 nennt keine Zahl, sondern nur "die relativ schwaechste bzw.
 * am staerksten negativ abweichende Saeule". Fuenf Prozent ist die Grenze,
 * ab der ein Trend ueber mehrere Wochen nicht mehr Messrauschen ist — dieselbe
 * Groessenordnung wie beim EF-Trend (lib/execution.ts, +/-3 %) und beim Lap
 * Decay. Sie steht als benannte Konstante, damit sie mit echten Daten
 * nachgezogen werden kann.
 */
export const SCHWACH_AB_PCT = -5;

/** Mindestzahl Vergleichspunkte, bevor ein Trend etwas aussagt. */
export const MIN_PUNKTE = 4;

export type LimiterProfil = {
  saeulen: Saeule[];
  /** Die schwaechste beurteilbare Saeule, oder null. */
  schwaechste: Saeule | null;
  /** Fertiger Bericht fuer den Kontext. */
  text: string;
};

/**
 * Trend aus einer Zeitreihe: erste Haelfte gegen zweite.
 *
 * `hoeherIstBesser` dreht das Vorzeichen — bei Griffkraft ist mehr besser,
 * bei Rundenzeit und Streuung weniger. Ohne diesen Schalter wuerde die
 * Haelfte der Saeulen ihr Signal umdrehen, ohne dass etwas kaputtgeht: genau
 * dieselbe Falle wie bei den gegenlaeufigen Skalen im Morgen-Check.
 */
export function trendPct(werte: number[], hoeherIstBesser: boolean): number | null {
  const gueltig = werte.filter((w) => typeof w === "number" && Number.isFinite(w));
  if (gueltig.length < MIN_PUNKTE) return null;
  const mitte = Math.floor(gueltig.length / 2);
  const alt = gueltig.slice(0, mitte);
  const neu = gueltig.slice(gueltig.length - mitte);
  const a = alt.reduce((x, y) => x + y, 0) / alt.length;
  const b = neu.reduce((x, y) => x + y, 0) / neu.length;
  if (a === 0) return null;
  const roh = ((b - a) / Math.abs(a)) * 100;
  return Math.round((hoeherIstBesser ? roh : -roh) * 10) / 10;
}

export type SaeulenEingabe = {
  /** Readiness-Punkte (hoeher = besser), aelteste zuerst. */
  readiness: number[];
  /** Oekonomie der Support-Einheiten (hoeher = besser). */
  cardio: number[];
  /** Krafteinheiten pro Woche bzw. Sprunghoehe (hoeher = besser). */
  kraft: number[];
  /** Griffkraft nach der Moto in Prozent des Ausgangswerts (hoeher = besser). */
  mxMuskulatur: number[];
  /** Lap Decay in Prozent (NIEDRIGER = besser). */
  mxLeistung: number[];
  /** Streuung der Rundenzeiten in Prozent (NIEDRIGER = besser). */
  mxKontrolle: number[];
};

const BESCHREIBUNG: Record<
  SaeulenId,
  { name: string; quelle: string; fokus: string; hoeherIstBesser: boolean }
> = {
  readiness: {
    name: "Readiness",
    quelle: "HRV- und Ruhepuls-Trend, Schlaf, eigene Morgen-Angaben (5.2/5.8)",
    // 16.4.9 ist hier ausdruecklich: Saeule 1 chronisch schwach ist KEIN
    // Trainingsproblem. Deshalb steht hier kein Trainingsbaustein.
    fokus: "keine Trainingsloesung — Erholung und Flaschenhals-Weg (6.4, 12)",
    hoeherIstBesser: true,
  },
  cardio: {
    name: "Cardio",
    quelle: "Oekonomie und Drift der Rad-/Lauf-Einheiten (5.7), Tests (3.2)",
    fokus: "Rad-Grundlage-Anteil betonen (16.4)",
    hoeherIstBesser: true,
  },
  kraft: {
    name: "Kraft und Power",
    quelle: "Athletikeinheiten (8), optional der Sprunghoehen-Trend",
    fokus: "Athletikblock priorisieren (8)",
    hoeherIstBesser: true,
  },
  "mx-muskulatur": {
    name: "MX-Muskulatur",
    quelle: "Griffkraft-Erholung und Arm-Pump (16.4.6)",
    // R-82 / 16.4.10 sagt jetzt, was "lokale Haltearbeit" ist.
    fokus: "MX10 plus lokale Haltearbeit (Arm-Pump-Protokoll 2x/Woche im Kraft-Slot, R-82)",
    hoeherIstBesser: true,
  },
  "mx-leistung": {
    name: "MX-Leistung",
    quelle: "Lap Decay und Rundenzeiten (16.4.8)",
    fokus: "MX07 und MX09",
    hoeherIstBesser: false,
  },
  "mx-kontrolle": {
    name: "MX-Kontrolle",
    quelle: "Streuung der Rundenzeiten, Links/Rechts-Symmetrie (MX02/MX05)",
    fokus: "MX01 bis MX05 und MX12",
    hoeherIstBesser: false,
  },
};

/**
 * Das Profil rechnen.
 *
 * Reine Funktion: sie bekommt die Zeitreihen fertig und entscheidet nur, wie
 * sie zu lesen sind. Woher die Reihen kommen, weiss der Aufrufer.
 */
export function limiterProfil(e: SaeulenEingabe): LimiterProfil {
  const reihen: Record<SaeulenId, number[]> = {
    readiness: e.readiness,
    cardio: e.cardio,
    kraft: e.kraft,
    "mx-muskulatur": e.mxMuskulatur,
    "mx-leistung": e.mxLeistung,
    "mx-kontrolle": e.mxKontrolle,
  };

  const saeulen: Saeule[] = (Object.keys(BESCHREIBUNG) as SaeulenId[]).map((id) => {
    const b = BESCHREIBUNG[id];
    const werte = reihen[id] ?? [];
    const t = trendPct(werte, b.hoeherIstBesser);
    return {
      id,
      name: b.name,
      quelle: b.quelle,
      trendPct: t,
      ...(t == null
        ? {
            grund:
              werte.length === 0
                ? "keine Daten erfasst"
                : `erst ${werte.length} von ${MIN_PUNKTE} noetigen Vergleichspunkten`,
          }
        : {}),
      fokus: b.fokus,
    };
  });

  // Die schwaechste BEURTEILBARE Saeule — eine ohne Daten ist nicht schwach,
  // sondern unbekannt.
  const beurteilbar = saeulen.filter((s) => s.trendPct != null);
  const schwaechste =
    beurteilbar.length > 0
      ? beurteilbar.reduce((a, b) => (a.trendPct! <= b.trendPct! ? a : b))
      : null;

  const zeilen: string[] = [];
  for (const s of saeulen) {
    zeilen.push(
      s.trendPct != null
        ? `- ${s.name}: ${s.trendPct > 0 ? "+" : ""}${s.trendPct} % gegenueber der eigenen Norm (${s.quelle})`
        : `- ${s.name}: nicht beurteilbar — ${s.grund} (${s.quelle})`,
    );
  }

  // Der Befund. IMMER in Hypothesen-Sprache (R-57), und nur wenn die
  // schwaechste Saeule ueberhaupt auffaellig ist — die relativ schwaechste
  // von sechs guten Saeulen ist kein Flaschenhals.
  if (schwaechste && schwaechste.trendPct! <= SCHWACH_AB_PCT) {
    zeilen.push(
      `Am staerksten negativ abweichend: ${schwaechste.name} (${schwaechste.trendPct} %). ` +
        `Das ist der Kandidat fuer den Fokus des naechsten Blocks — ${schwaechste.fokus}. ` +
        "Benenne es im Bericht mitsamt den Daten, auf denen es beruht, und als Beobachtung, " +
        "nicht als Diagnose. Die starken Saeulen werden nicht gestrichen, sondern auf " +
        "Erhaltungsdosis gehalten.",
    );
  } else if (beurteilbar.length > 0) {
    zeilen.push(
      "Keine Saeule weicht deutlich nach unten ab — kein Anlass, den Fokus zu verschieben.",
    );
  }

  return { saeulen, schwaechste, text: zeilen.join("\n") };
}
