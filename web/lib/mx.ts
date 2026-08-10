// Abschnitt 16.3 und 16.4 des Referenzdokuments: die Spezialprofile, die den
// regulaeren Zyklus rueckwaerts vom A-Wettkampf ersetzen.
//
// ACHTUNG BEI DER ABSCHNITTSNUMMER: "16.x" meint hier die Spezialprofile aus
// der v3-Fassung. In lib/gating.ts stehen Kommentare mit "16.1/16.3", die die
// ENGINE-KORREKTUREN der Vorgaengerfassung meinen — die sind jetzt Abschnitt
// 15. Zwei verschiedene Dinge unter derselben Nummer, weil die Umnummerierung
// nicht ueberall nachgezogen wurde.
//
// GEMEINSAMES PRINZIP: beide Profile sind reine Funktionen ueber (Sportart,
// Wettkampfdatum, Prioritaet, Level). Kein Zustand, keine Datenbank, keine
// Migration — die Zeitschiene ergibt sich aus dem Abstand zum Wettkampf, den
// wir ohnehin rechnen. Ein gespeicherter "Phasenzaehler" koennte
// steckenbleiben; ein aus einem Datum abgeleiteter Wert nicht (dieselbe
// Ueberlegung wie bei zyklusLage und currentCycleWeek).

import type { Level, RacePriority, Sport } from "./framework";

/**
 * 16.4 — MX: Sharpening statt Ausdauer-Taper.
 *
 * Das Dokument: "Kurzer technikfokussierter 'Sharpening'-Block statt
 * klassischem Ausdauer-Taper — technische/neuromuskulaere Schaerfe verfaellt
 * schneller als aerobe Basis, deshalb hier bewusst andere Taper-Logik als bei
 * reinen Ausdauersportarten."
 *
 * WAS DAS BEHEBT: der MX-Athlet liest heute im Kontext den generischen
 * Taper-Satz ("Volumen runter, Intensitaet konstant") — fuer seine Sportart
 * die falsche Ansage. Ersetzt wird ausschliesslich dieser SATZ;
 * computeTaper() selbst bleibt unangetastet, weil seine Phase weiterhin fuer
 * die Zyklusphase und die Trainability-Gewichtung gebraucht wird. "Am Renntag
 * frisch sein" gilt fuer MX genauso.
 *
 * EVIDENZ-VORBEHALT, den das Dokument selbst macht: "Es existiert keine
 * MX-spezifische Studienlage — das Folgende ist eine pragmatische
 * Uebertragung unseres Block-Periodisierungsprinzips, keine belegte
 * MX-Trainingswissenschaft." Deshalb steht das auch im ausgegebenen Text.
 *
 * BEWUSST OHNE VOLUMENZAHL: fuer alle anderen Profile nennt das Dokument
 * Richtwerte (+30-50 %, -20...-60 %, 1:2). Fuer Sharpening nennt es keinen.
 * Angesichts des Evidenz-Vorbehalts eine Zahl zu erfinden waere die
 * schlechtere Option.
 *
 * Gibt null zurueck, wenn das Profil nicht greift — dann bleibt der normale
 * Taper-Satz wortgleich stehen.
 */
export function mxSharpening(a: {
  sport: Sport;
  raceSport?: Sport | null;
  priority: RacePriority;
  kind?: string | null;
  daysUntilRace: number;
  level: Level;
}): string | null {
  // Hybrid mit abgedeckt: entweder der Athlet fährt MX, oder der Wettkampf ist
  // einer.
  const istMx = a.sport === "mx" || a.raceSport === "mx";
  if (!istMx) return null;
  // Nur der A-Wettkampf. Ein B-/C-Trainingsrennen behaelt den normalen Satz —
  // sonst schaltet jedes Wochenendrennen die Vorbereitung um.
  if (a.priority !== "A") return null;
  // Ein Trainingslager ist kein Wettkampf, auch wenn es in derselben Tabelle
  // steht. Hier geprueft statt sich auf den Aufrufer zu verlassen.
  if (a.kind === "trainingslager") return null;
  // Einsteiger haben ohnehin keinen Blockzyklus (Abschnitt 1).
  if (a.level === "einsteiger") return null;
  // Fenster wie beim regulaeren Taper: A-Wettkampf, 14 Tage.
  if (a.daysUntilRace < 0 || a.daysUntilRace > 14) return null;

  return (
    "MX-SHARPENING statt Ausdauer-Taper (16.4, ausdruecklich Best Practice, keine belegte " +
    "MX-Studienlage): technische und neuromuskulaere Schaerfe verfaellt schneller als die aerobe " +
    "Basis. Fahrtechnik bleibt die Schluesseleinheit und wird NICHT herausgenommen, die " +
    "Rad-Grundlage faellt auf Erhaltungsdosis. Kein klassischer Volumen-Taper ueber alles, keine " +
    "Kaskade aus Ruhetagen — am Renntag trotzdem frisch sein."
  );
}

/** Die Wochenprofile der MX-Vorbereitung (16.4, Tabelle). */
export type MxWochenTyp = "grundlage" | "fahrtechnik" | "sharpening";

export type MxWoche = {
  typ: MxWochenTyp;
  /** "frueh" | "mittel" | "spaet" | "sharpening" — die Zeile der Tabelle. */
  phase: string;
  text: string;
};

/**
 * 16.4 — welche Art Woche steht an, rueckwaerts vom ersten A-Wettkampf.
 *
 * Die Tabelle im Dokument nennt REIHENFOLGE und VERHAELTNISSE (1 Technik : 2
 * Rad in der mittleren Phase, Technik haeufiger in der spaeten), aber KEINE
 * Wochenzahlen fuer die Phasengrenzen. Die Grenzen unten sind deshalb
 * ausdruecklich unsere Operationalisierung, nicht eine Zahl aus dem Dokument —
 * abgeleitet aus dem, was das Dokument vorgibt: das Sharpening-Fenster ist das
 * Taper-Fenster (14 Tage), und "spaet" ist das, was direkt davor liegt.
 *
 * KEIN GESPEICHERTER WOCHENZAEHLER: der Index ist der Abstand zum Rennen in
 * Wochen. Genau wie bei zyklusLage und vorbereitungsLage kann ein aus einem
 * Datum abgeleiteter Wert nicht steckenbleiben.
 */
//
// GRENZEN IN WOCHEN, NICHT IN TAGEN — beim Verifizieren aufgefallen: mit
// Tagesgrenzen fiel derselbe Wochenindex je nach Abstand in zwei verschiedene
// Phasen (43 Tage -> mittel, 42 Tage -> spaet, beides Woche 6). Da die
// Alternation am Wochenindex haengt, haette dieselbe Kalenderwoche bei zwei
// Neuplanungen drei Tage auseinander unterschiedlich eingestuft werden
// koennen. Mit Wochengrenzen ist die Einstufung pro Woche eindeutig.
const MX_SPAET_AB_WOCHEN = 6; // Woche -6 bis -3: Technik haeufiger
const MX_MITTEL_AB_WOCHEN = 14; // davor reine Grundlage

export function mxWochenprofil(a: {
  sport: Sport;
  raceSport?: Sport | null;
  priority: RacePriority;
  kind?: string | null;
  daysUntilRace: number;
  level: Level;
}): MxWoche | null {
  const istMx = a.sport === "mx" || a.raceSport === "mx";
  if (!istMx) return null;
  if (a.priority !== "A") return null;
  if (a.kind === "trainingslager") return null;
  // Einsteiger haben laut Abschnitt 1 keinen Blockzyklus — dann auch keine
  // alternierenden Blockwochen.
  if (a.level === "einsteiger") return null;
  if (a.daysUntilRace < 0) return null;

  if (a.daysUntilRace <= 14) {
    return {
      typ: "sharpening",
      phase: "sharpening",
      text: "Sharpening-Woche: Fahrtechnik bleibt, Rad nur Erhaltung (siehe Wettkampf-Zeile).",
    };
  }

  // Wochen bis zum Rennen als Index. Rueckwaerts gezaehlt, damit die
  // Abfolge relativ zum Rennen stabil bleibt und sich nicht verschiebt,
  // sobald jemand den Plan neu erstellen laesst.
  const wochen = Math.floor(a.daysUntilRace / 7);

  if (wochen > MX_MITTEL_AB_WOCHEN) {
    return {
      typ: "grundlage",
      phase: "frueh",
      text:
        "Fruehe MX-Vorbereitung (16.4): Rad-Grundlage dominant (rund 70 % des Volumens), wenig MX-spezifische " +
        "Technik, dazu Athletik. Aerobe Basis und Grundkraft aufbauen, ohne die neuromuskulaere Belastung des " +
        "Fahrens selbst. Best Practice, keine belegte MX-Studienlage.",
    };
  }

  if (wochen > MX_SPAET_AB_WOCHEN) {
    // Mittlere Phase: 1 Fahrtechnikwoche auf 2 Rad-Grundlagenwochen.
    const technik = wochen % 3 === 0;
    return {
      typ: technik ? "fahrtechnik" : "grundlage",
      phase: "mittel",
      text: technik
        ? "Mittlere MX-Vorbereitung (16.4), FAHRTECHNIKWOCHE: MX-spezifisch, Rad nur als geringes Zusatzvolumen. " +
          "Rhythmus 1 Technik- auf 2 Grundlagenwochen. Best Practice, keine belegte MX-Studienlage."
        : "Mittlere MX-Vorbereitung (16.4), RAD-GRUNDLAGENWOCHE: aerobe Basis, wenig Technikbelastung. " +
          "Rhythmus 1 Technik- auf 2 Grundlagenwochen. Best Practice, keine belegte MX-Studienlage.",
    };
  }

  // Spaete Phase: Technik haeufiger, Rad nur noch Erhaltungsdosis — das
  // Verhaeltnis kippt gegenueber der mittleren Phase (2 Technik : 1 Rad).
  const grundlage = wochen % 3 === 0;
  return {
    typ: grundlage ? "grundlage" : "fahrtechnik",
    phase: "spaet",
    text: grundlage
      ? "Spaete MX-Vorbereitung (16.4), RAD-ERHALTUNGSWOCHE: die aerobe Basis halten, nicht weiter aufbauen. " +
        "In dieser Phase sind Technikwochen der Regelfall. Best Practice, keine belegte MX-Studienlage."
      : "Spaete MX-Vorbereitung (16.4), FAHRTECHNIKWOCHE: Renn- und Streckennaehe erhoehen, Rad nur noch " +
        "Erhaltungsdosis. Best Practice, keine belegte MX-Studienlage.",
  };
}

/** Die Phasen der Wettkampfvorbereitung mit Hoehen- oder Hitzeblock (16.3). */
export type VorbereitungsPhase = "lager" | "reakklimatisation" | "taper" | "ausserhalb";
export type Vorbereitungstyp = "hoehe" | "hitze_kurz" | "hitze_lang";

export type VorbereitungsLage = {
  typ: Vorbereitungstyp;
  phase: VorbereitungsPhase;
  /**
   * Sind Tests (3.2) und B-Wettkaempfe (10.2) in diesem Fenster gesperrt?
   *
   * Haengt an der PHASE, nicht am Typ: das Dokument sperrt ausdruecklich das
   * Re-Akklimatisationsfenster ("keine Tests/B-Rennen in diesem Fenster"),
   * weil die haematologische und neuromuskulaere Anpassung dort noch nicht
   * abgeschlossen ist — die Werte waeren nicht aussagekraeftig.
   */
  testsGesperrt: boolean;
  text: string;
};

/**
 * 16.3 — Hoehen-/Hitzetraining, rueckwaerts vom A-Wettkampf gerechnet.
 *
 * Zeitschiene Hoehe (Tag 0 = Wettkampf):
 *   Woche -7 bis -4   Hoehenlager, 1600-2500 m
 *   Woche -4 bis -2   Re-Akklimatisation auf Meereshoehe, KEIN Wettkampf, KEIN Test
 *   letzte 1-2 Wochen regulaerer Taper (Abschnitt 7)
 *
 * Hitze, zwei Varianten:
 *   kurzfristig  2-3 Wochen vor Abreise: 7-14 Tage Akklimatisierung,
 *                plus 1 Erhaltungseinheit in der Taper-Woche
 *   langfristig  4-6 Wochen vorher, danach 3-4 Tage Re-Akklimatisation
 *
 * LEVEL-BESCHRAENKUNG aus dem Dokument: nur fuer Elite und ambitionierte
 * Amateure mit entsprechender Wettkampfrelevanz — "fuer Einsteiger ohne
 * Mehrwert und nicht empfehlenswert".
 */
export function vorbereitungsLage(a: {
  typ: Vorbereitungstyp | null | undefined;
  daysUntilRace: number;
  level: Level;
}): VorbereitungsLage | null {
  if (!a.typ) return null;
  if (a.level === "einsteiger") return null;
  const t = a.daysUntilRace;
  if (t < 0) return null;

  if (a.typ === "hoehe") {
    if (t > 49) return null; // vor Woche -7: noch normaler Zyklus
    if (t > 28)
      return {
        typ: a.typ,
        phase: "lager",
        testsGesperrt: false,
        text:
          `Hoehenlager (16.3): 1600-2500 m, Live-High-Train-Low bevorzugt, sonst Live-High-Train-High. ` +
          `Wer zum ersten Mal in der Hoehe trainiert, bleibt eher bei 1600-2000 m. Noch ${t} Tage bis zum Wettkampf.`,
      };
    if (t > 14)
      return {
        typ: a.typ,
        phase: "reakklimatisation",
        testsGesperrt: true,
        text:
          `Re-Akklimatisation auf Meereshoehe (16.3): normales spezifisches Training. In diesem Fenster ` +
          `KEIN Wettkampf und KEIN Test — die haematologische und neuromuskulaere Anpassung ist noch nicht ` +
          `abgeschlossen, Werte waeren nicht aussagekraeftig. Noch ${t} Tage.`,
      };
    return {
      typ: a.typ,
      phase: "taper",
      testsGesperrt: false,
      text: `Taper nach Hoehenlager (16.3 + Abschnitt 7): regulaerer Taper, die Re-Akklimatisation ist abgeschlossen.`,
    };
  }

  // Hitze. Die Zeitschiene bezieht sich im Dokument auf die ABREISE; ohne
  // Abreisedatum im Datenmodell rechnen wir vom Wettkampf — das ist die
  // konservativere Lesart (Akklimatisierung eher zu frueh als zu spaet).
  if (a.typ === "hitze_kurz") {
    if (t > 21) return null;
    if (t > 7)
      return {
        typ: a.typ,
        phase: "lager",
        testsGesperrt: false,
        text: `Hitzeakklimatisierung, kurzfristige Variante (16.3): 7-14 Tage aktive Hitzegewoehnung. Noch ${t} Tage.`,
      };
    return {
      typ: a.typ,
      phase: "taper",
      testsGesperrt: false,
      text: `Taper mit Hitze-Erhaltung (16.3): eine Erhaltungs-Hitzeeinheit in der Taper-Woche, sonst regulaerer Taper.`,
    };
  }

  // hitze_lang
  if (t > 42) return null;
  if (t > 7)
    return {
      typ: a.typ,
      phase: "lager",
      testsGesperrt: false,
      text: `Hitzeakklimatisierung, langfristige Variante (16.3): frueher Akklimatisierungsblock. Noch ${t} Tage.`,
    };
  if (t > 3)
    return {
      typ: a.typ,
      phase: "reakklimatisation",
      testsGesperrt: true,
      text:
        `Kurze Re-Akklimatisation vor der Abreise (16.3), 3-4 Tage. In diesem Fenster kein Test — die Werte ` +
        `waeren nicht aussagekraeftig.`,
    };
  return {
    typ: a.typ,
    phase: "taper",
    testsGesperrt: false,
    text: `Taper nach Hitzeblock (16.3 + Abschnitt 7): regulaerer Taper.`,
  };
}

export function istVorbereitungstyp(v: unknown): v is Vorbereitungstyp {
  return v === "hoehe" || v === "hitze_kurz" || v === "hitze_lang";
}
