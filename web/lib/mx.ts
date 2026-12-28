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
import { istErsatzTitel, istMxErsatzTitel } from "./ersatzTitel";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";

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
/**
 * Wie viele Tage vor dem Wettkampf das Hoehenlager BEGINNT (16.3: Woche -7).
 *
 * Als Konstante und exportiert, weil zwei Module dieselbe Zeitschiene brauchen:
 * die Phasenlage hier und der Eisen-Hinweis (RF-11, lib/eisen.ts), der VOR dem
 * Lager kommen muss. Stuende die 49 zweimal im Code, koennte der Hinweis
 * irgendwann mitten im Lager stehen und "steht an" sagen — genau das war er,
 * bevor diese Konstante existierte.
 */
export const HOEHE_LAGER_AB_TAGE = 49;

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
    if (t > HOEHE_LAGER_AB_TAGE) return null; // vor Woche -7: noch normaler Zyklus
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

// ── 16.4.1 bis 16.4.3 (Fassung v5): MX ist keine Zonen-Sportart ─────────────
//
// Das Dokument beschreibt hier einen BESTAETIGTEN Fehlerfall unserer Engine:
// die generische Downgrade-Logik versuchte, eine MX-Einheit auf "Z1/Z2"
// herunterzustufen ("MX-Technik ganz submaximal, lockeres Warmfahren") — und
// gleichzeitig blieb ein volles Rad-Z1 unangetastet. Beides ist verkehrt:
//
//   - MX-Fahren erzwingt durch Lenker-Haltearbeit, Koerperspannung und
//     Streckencharakteristik entweder Z3-Z4+ oder kurze Vollgas-Abschnitte mit
//     Erholung. Eine "submaximale MX-Einheit" ist keine reale Trainingsform.
//   - Das Rad ist die ERGAENZUNG (R-42). Muss reduziert werden, faellt es
//     zuerst — nicht die Zielsportart.
//
// Deshalb hier eine eigene Downgrade-Leiter, statt die generische zu benutzen.

/**
 * Ist das eine MX-Einheit (Strecke), oder die Rad-/Lauf-Grundlage eines
 * MX-Athleten?
 *
 * Der Unterschied ist die ganze Regel: fuer die Grundlage-Anteile gilt das
 * Zonenmodell und die Powermeter-Prioritaet ganz normal (16.4, 9.3), nur die
 * STRECKENZEIT ist ausgenommen. Wir erkennen sie am Aktivitaets-/Einheitstyp
 * und am Titel, weil keine Datenquelle "Motocross" als eigene Sportart fuehrt.
 */
/**
 * Worte, die eine Einheit eindeutig einer ANDEREN Sportart zuordnen.
 *
 * Nur fuer die Kurzform-Regel unten gebraucht — ohne sie waere ein Plan-Detail
 * wie "lockerer Lauf am Mo" ein MX-Treffer.
 */
const ANDERE_SPORTART = /lauf|run|jog|rad|ride|cycl|bike|velo|schwimm|swim|kraft|strength|yoga|hyrox|fussball|football/;

export function istMxEinheit(typOderTitel: string, detail?: string | null): boolean {
  // Eine Ersatzzeile der Beschwerden-Sperre zitiert den Fahrtag, der ausfaellt, und «MX-Ersatz» nennt ihn (lib/ersatzTitel.ts).
  // Nur am Titel: im Text eines echten Fahrtags steht der Plan B, also auch dort das Wort Ersatz.
  if (istErsatzTitel(typOderTitel) || istMxErsatzTitel(typOderTitel)) return false;
  const t = `${typOderTitel} ${detail ?? ""}`.toLowerCase();
  // "motorrad" bewusst NICHT: ein Pendelweg mit dem Motorrad ist kein Training.
  // "Töff" ist das Schweizer Wort dafuer: ein von Hand erfasstes "Töff-Training"
  // lief sonst als gewoehnliche Einheit durch die Lastrechnung.
  if (/\bmx\b|motocross|enduro|supercross|\bmoto\b|\bmotos\b|fahrtechnik|\bt(?:ö|oe)ff/.test(t)) return true;

  // ── DIE KURZFORM, DIE GARMIN TATSAECHLICH LIEFERT ────────────────────────
  //
  // An den echten Produktionsdaten nachgesehen: die Motos des MX-Athleten
  // heissen durchweg "<Ortsname> Mo" bei `type: "other"` — "Balm bei
  // Guensberg Mo", "Rixheim Mo", "La Chaux Mo". Die Muster oben treffen davon
  // KEINES: sie kennen "moto", nicht "mo". Damit lief R-44/R-49 fuer den
  // einzigen MX-Athleten der Installation komplett ins Leere.
  //
  // Warum die Regel so eng gefasst ist: "Mo" ist auch die deutsche Kurzform
  // fuer Montag. Deshalb drei Bedingungen zugleich — das Wort muss am ENDE
  // stehen, allein stehen, und im Text darf keine andere Sportart vorkommen.
  // An den Produktionsdaten geprueft: 46 von 46 Treffern sind Motos, kein
  // einziger Fehlalarm ueber alle vier Konten.
  // Renn-Zusaetze duerfen nach dem "Mo" stehen ("Rixheim Mo Rennen") — sonst
  // waere ausgerechnet das Rennen, fuer das R-49 den hoeheren Multiplikator
  // vorsieht, der einzige Fall, den die Regel verfehlt.
  return /(^|\s)mo(\s+(rennen|race|wettkampf|gp|meisterschaft|lauf\s*\d+))?\s*$/.test(t.trim()) && !ANDERE_SPORTART.test(t);
}

/**
 * Ist diese AUFZEICHNUNG eine MX-Einheit? Fuer die Lastrechnung (lib/trainingLoad.ts).
 *
 * Der Typ der Quelle geht vor dem Titel: nennt er eine andere Sportart, ist es
 * keine Moto, was auch immer im Titel steht. Ein Lauf mit dem Titel "Lockerer
 * Lauf (Ersatz für MX)" lief bis zum 14.11.2026 als MX durch die Rechnung —
 * istMxEinheit sieht nur die Woerter, nicht, wovon sie handeln. Mit dem
 * Standardwert fuer eine Moto ohne Selbsteinschaetzung (MX_STANDARD_RPE) haette
 * derselbe Lauf die Last einer harten Streckeneinheit bekommen.
 *
 * Sagt der Typ nichts ("other", "Sonstiges"), entscheidet wie bisher der Titel. Eine Aufzeichnung traegt den
 * Titel der Planzeile, also auch «Harte Intervalle – MX-Ersatz» auf dem Ruderergometer.
 */
export function istMxAufzeichnung(type: string, titel?: string | null): boolean {
  const familie = sportFamilie(type);
  if (familie === "mx") return true;
  if (familie != null || istMxErsatzTitel(titel)) return false;
  return istMxEinheit(type, titel);
}

/** Ist es ein MX-RENNEN (R-49: hoeherer Multiplikator als Training)? */
export function istMxRennen(typOderTitel: string, detail?: string | null): boolean {
  if (!istMxEinheit(typOderTitel, detail)) return false;
  const t = `${typOderTitel} ${detail ?? ""}`.toLowerCase();
  return /rennen|race|wettkampf|lauf \d|gp\b|meisterschaft/.test(t);
}

/**
 * R-49: Renn-Aufschlag auf die Session-RPE-Last.
 *
 * Das Dokument nennt "+20-30 %" und sagt im selben Atemzug, das sei "eine
 * praktikable Startannahme, keine belegte Formel". Wir nehmen die Mitte und
 * schreiben den Vorbehalt an die Konstante, statt ihn zu verschweigen.
 */
export const MX_RENNEN_AUFSCHLAG = STARTWERTE.sportProfil.mxRennaufschlag;

/**
 * Die Selbsteinschaetzung, mit der eine MX-Einheit OHNE Angabe gerechnet wird
 * (Lastmethode je Aktivitaetstyp). Konservativ hoch, bis der Athlet seine nennt:
 * lieber einen Tag zu viel Erholung eingeplant als eine Streckeneinheit, die wie
 * eine lockere Ausfahrt zaehlt. Startwert, mit den Daten der Athleten zu eichen.
 */
export const MX_STANDARD_RPE = STARTWERTE.sportProfil.mxRpeOhneAngabe;

/**
 * Welcher Anteil eines GEPLANTEN Fahrtags reine Fahrzeit ist, wenn die Planzeile
 * keine Arbeitszeit nennt (Motos mit Pausen dazwischen). Heuristik, Startwert.
 */
export const MX_FAHRZEIT_ANTEIL = 0.8;

/**
 * 16.4.2 — die realistische Tagesstruktur.
 *
 * "Eine einzelne 30-35-minuetige MX-Einheit ist unrealistisch — MX-Trainings-
 * tage bestehen aus 3-4 Motos a 15-30 Minuten mit Pausen dazwischen", bedingt
 * durch den hohen Vorbereitungsaufwand (Anfahrt, Motorrad, Betreuer).
 */
export const MX_MOTOS = { min: 3, max: 4, minutenMin: 15, minutenMax: 30 } as const;

/**
 * Der Auftrag an den Neuaufbau eines MX-Athleten fuer Wochen ausserhalb einer Rennserie (Fynns Delta
 * vom 14.11.2026, "Qualitaetsreize nach Anzahl MX-Tage"). Gezaehlt wird im Wochenvertrag
 * (lib/planPruefKontext.ts mxFensterFuer); in einer Serienwoche gilt die Schablone der Serie.
 */
export const MX_WOCHE_AUFTRAG =
  `\n\nMX-WOCHE AUSSERHALB EINER RENNSERIE: die Fahrtage zaehlen zuerst, harte Tage insgesamt hoechstens 3. ` +
  `Bei 2-3 Fahrtagen sind Rad und Lauf nur Grundlage. Bei 1 Fahrtag kommt ein Qualitaetsreiz im Rad oder Lauf dazu (Schwelle und VO2max im Wechsel, mit Mindestdosis). ` +
  `Ohne Fahrtag (Bike-Pause, Winter, Verletzung) uebernehmen Rad und Lauf die Reize nach Wochenstunden. Nie ein Qualitaetsreiz am Tag vor einem Fahrtag. Nie Kraft an einem Fahrtag; die Kraft der Woche liegt auf einem Tag ohne Motorrad. ` +
  `Jeder Fahrtag bekommt ein Tagesziel und Bausteine aus der MX-Bibliothek, ueber die Wochen rotierend und an der Schwaeche ausgerichtet; dieselbe Tagesstruktur hoechstens zweimal in Folge.`;

export type MxDowngrade =
  | { art: "support-streichen"; text: string }
  | { art: "motos-reduzieren"; text: string }
  | { art: "tag-aussetzen"; text: string };

/**
 * 16.4.1 / R-47 — die Downgrade-Leiter fuer MX, in dieser Reihenfolge.
 *
 * `staerke` kommt aus der generischen Gating-Matrix (lib/gating.ts): eine
 * Stufe runter, zwei Stufen runter, Ruhetag. Uebersetzt wird sie hier, statt
 * die Matrix selbst mit MX-Sonderfaellen zu durchsetzen — die Matrix bleibt
 * damit gegen die Tabelle im Dokument pruefbar.
 *
 * `hatSupport` ist die Frage aus R-42, seit v5 praeziser gestellt: gibt es in
 * dieser Woche ueberhaupt einen QUALITAETSANTEIL der Ergaenzung (eine geplante
 * Rad-Schwelleneinheit), den man zuerst streichen kann? Ohne ihn faellt Stufe 1
 * weg — sonst empfiehlt die Engine, etwas zu streichen, das gar nicht im Plan
 * steht.
 *
 * WARUM NICHT MEHR "irgendeine Rad-/Lauf-Einheit": R-47 nennt seit v5
 * ausdruecklich die "Intensitaets-/Qualitaetsanteile der Support-Sportart —
 * nicht deren Z1/Z2-Grundlagenvolumen, das bleibt R-10/R-11-geschuetzt".
 * 16.4.4 beschreibt den beobachteten Fehler, den die pauschale Lesart erzeugt
 * hat: die Engine strich zwischen den MX-Tagen die lockere Rad-Grundlage und
 * die Athletiktage — also ausgerechnet den Baustein mit dem geringsten
 * systemischen Stress und dem groessten aeroben Nutzen fuer die MX-Leistung.
 */
export function mxDowngrade(staerke: "eine" | "zwei" | "ruhetag", hatSupport: boolean): MxDowngrade {
  if (staerke === "ruhetag") {
    return {
      art: "tag-aussetzen",
      text: "MX-Tag komplett aussetzen (echter Ruhetag). Eine 'lockere' MX-Einheit gibt es nicht.",
    };
  }
  if (hatSupport) {
    return {
      art: "support-streichen",
      text:
        "Zuerst die INTENSITAETSANTEILE der Rad-/Lauf-Ergaenzung streichen: eine geplante Rad-Schwelleneinheit wird locker oder faellt weg — MX hat Vorrang (R-42). " +
        "Die lockere Grundlage und die Athletiktage der Woche bleiben stehen, sie sind R-10/R-11-geschuetzt (R-47). Nie pauschal alle Zwischentage loeschen.",
    };
  }
  return {
    art: "motos-reduzieren",
    text:
      staerke === "zwei"
        ? `Motos reduzieren: statt ${MX_MOTOS.max} nur ${MX_MOTOS.min - 1}, kuerzer und mit mehr Pause. NICHT die Intensitaet einer einzelnen Moto druecken.`
        : `Eine Moto weniger und laengere Pausen dazwischen. Die Intensitaet der einzelnen Moto bleibt, wie sie ist.`,
  };
}

/** Der Satz fuer den Kontext, wenn eine MX-Einheit heruntergestuft werden soll. */
export function mxDowngradeText(staerke: "eine" | "zwei" | "ruhetag", hatSupport: boolean): string {
  return mxDowngrade(staerke, hatSupport).text;
}
