// Makro-/Saisonebene — Abschnitt 10.1/10.2 des Referenzdokuments.
//
// ── DIE LUECKE, DIE DAS SCHLIESST ──────────────────────────────────────────
// Zwischen dem 14-Tage-Plan und einem A-Wettkampf in 135 Tagen lag bisher
// NICHTS ausser dem auf drei bis vier Wochen begrenzten, gespeicherten
// Ausblick. Abschnitt 10 sagt im ersten Satz selbst, warum das fehlt: "Der
// 3:1-Mesozyklus (Abschnitt 1) definiert *wie* trainiert wird, aber nicht
// *wann welche Phase im Jahr* ueberhaupt greift. Ohne Makrozyklus weiss die
// Engine nicht, ob gerade Grundlagen- oder Wettkampfperiode ist."
//
// Das erklaert auch den Nachbarbefund: computeTaper deckt hoechstens 21 Tage
// ab, ein A-Wettkampf steuerte also 94 % der Zeit ueberhaupt nichts.
//
// ── ABGELEITET, NICHT GESPEICHERT ──────────────────────────────────────────
// Kein Feld, keine Tabelle, keine Migration. Der Grund steht in der
// Projektgeschichte: athlete_profiles.mesocycle_week wurde nirgends
// fortgeschrieben und stand jahrelang fuer JEDEN Athleten auf 1 — die gesamte
// 3:1-Periodisierung fand faktisch nie statt. Ein gespeicherter Phasenzaehler
// ist deshalb hoch verdaechtig.
//
// Die Saisonphase hat zwei Anker, die beide von selbst laufen: das Renndatum
// und `today`. Sie kann damit nicht steckenbleiben.
//
// ── KEINE GERECHNETE CTL-ZAHL ──────────────────────────────────────────────
// Dieses Modul gibt bewusst KEINE Fitness-Prognose aus. 10.3.2 verlangt
// woertlich "Du liegst aktuell im Plan" statt einer scheinbar exakten Aussage,
// und 10.3 Punkt 1 nennt die Ziel-CTL-Schaetzung selbst "keine exakte
// Wissenschaft". Eine Zieltabelle nach Distanz und Zielzeit steht NIRGENDS im
// Dokument — sie zu erfinden hiesse, die Volumenplanung mit einer ausgedachten
// Zahl zu steuern. Was hier steht, ist reine Kalenderarithmetik.

import { type Level, type RacePriority, type Sport, taperFensterTage } from "./framework";
import { shiftIsoDate } from "./time";
import { BLOCK_OPTION_SPORTARTEN, grundmodell } from "./grundmodell";

/**
 * Alle FUENF Phasen der Tabelle 10.1 (Uebergang, Vorbereitung allgemein,
 * Vorbereitung spezifisch, Wettkampfperiode, Transition), plus die zwei
 * Taper-Stufen aus 7.2 und zwei Randzustaende.
 *
 * ZEITZONE: alle Grenzen werden gegen `today` gerechnet, und das kommt vom
 * Aufrufer — im Coach-Kontext ist das die Zeitzone des Athleten. Hier wird
 * nirgends selbst auf die Uhr gesehen.
 */
export type SaisonPhase =
  | "vor-saison"
  | "uebergang"
  | "vorbereitung-allgemein"
  | "vorbereitung-spezifisch"
  | "wettkampfperiode"
  | "pre-taper"
  | "taper"
  | "wettkampftag"
  | "transition";

export type SaisonRennen = {
  id?: string;
  name: string;
  date: string;
  endDate?: string | null;
  priority: RacePriority;
  kind?: string | null;
  sport?: Sport | null;
};

export type SaisonLage = {
  phase: SaisonPhase;
  label: string;
  /**
   * Woertlich aus der Tabelle 10.1, LEVELABHAENGIG — null bei MX und in den
   * Randzustaenden.
   */
  inhalt: string | null;
  anker: SaisonRennen;
  /** Tage bis zum Renntag (negativ = danach). */
  tageZumRenntag: number;
  wocheInPhase: number;
  naechstePhase: SaisonPhase | null;
  /** ISO-Datum, ab dem die naechste Phase gilt. null im Randzustand. */
  naechstePhaseAb: string | null;
  /** ISO-Datum, ab dem Taper bzw. bei MX das Sharpening laeuft. */
  entlastungAb: string | null;
  /** Volle Wochen, in denen ueberhaupt noch aufgebaut werden kann. */
  aufbauWochen: number;
  /** Im Kalender war nie Platz fuer eine volle allgemeine Vorbereitung. */
  basisUnsicher: boolean;
  /** 10.2: weitere kuenftige A-Termine nach dem Anker (Mehrfach-Peaks). */
  weiterePeaks: number;
};

// ── Fenstergrenzen ─────────────────────────────────────────────────────────
//
// OPERATIONALISIERUNG, und das steht hier ausdruecklich: die Tabelle 10.1 gibt
// SPANNEN ("6-12 Wochen", "6-10 Wochen"), keine Schnittpunkte, und nennt keine
// Auswahlregel. Wir nehmen die allgemeine Vorbereitung an der OBERGRENZE und
// die spezifische an der UNTERGRENZE.
//
// Sachliche Begruendung, ohne Belegstelle: eine zu frueh gesetzte spezifische
// Phase steigert die Intensitaet ohne Basis, und Verletzungspraevention
// (Abschnitt 3) ist der teurere Fehler als etwas verschenkter Formzuwachs.
//
// BEWUSST BENANNTE NEBENWIRKUNG: das ergibt ein Verhaeltnis von 2:1 und ist
// damit die einseitigste im Dokument zulaessige Wahl. Wer sie revidieren will,
// aendert genau diese zwei Zahlen.
const SPEZIFISCH_TAGE = 42; // 6 Wochen — Untergrenze von "6-10" (Z.745)
const ALLGEMEIN_TAGE = 84; // 12 Wochen — Obergrenze von "6-12" (Z.744)
const TRANSITION_TAGE = 14; // "1-2 Wochen" (Z.747), Obergrenze
const UEBERGANG_TAGE = 28; // "2-4 Wochen" (Z.743), Obergrenze
/** Die Nachbereitung eines A-Rennens: Transition und Uebergang — ohne strukturierten Zyklus. */
export const NACHBEREITUNG_TAGE = TRANSITION_TAGE + UEBERGANG_TAGE;

/**
 * Vorstufe zum Taper.
 *
 * GEERBT aus lib/framework.ts (dort `taperDays + 7`), nicht aus dem Dokument
 * belegt: 7.2 nennt "1-2 Wochen davor" in einer Spalte "Zeitpunkt vor
 * A-Wettkampf" und meint damit 7-14 Tage VOR dem Rennen, was der Zeile
 * darunter widerspricht. Konsistenz mit dem bestehenden computeTaper schlaegt
 * hier Doku-Woertlichkeit — sonst saehe der Athlet zwei verschiedene
 * Taper-Starts.
 */
function preTaperTage(level: Level): number {
  return taperFensterTage(level) + 7;
}

/** 16.4/R-31: bei MX ersetzt das Sharpening den Ausdauer-Taper. Aus lib/mx.ts. */
const MX_SHARPENING_TAGE = 14;

const LABEL: Record<SaisonPhase, string> = {
  "vor-saison": "Vor der Saison",
  uebergang: "Uebergangsperiode",
  "vorbereitung-allgemein": "Allgemeine Vorbereitung",
  "vorbereitung-spezifisch": "Spezifische Vorbereitung",
  wettkampfperiode: "Wettkampfperiode",
  "pre-taper": "Letzte Aufbauwoche vor dem Taper",
  taper: "Taper",
  wettkampftag: "Wettkampftag",
  transition: "Transition",
};

/**
 * Die Inhalte aus der Tabelle 10.1, levelabhaengig.
 *
 * R-03 (Z.32) schliesst den Blockzyklus fuer Einsteiger ausdruecklich aus — die
 * woertlich uebernommenen Zeilen ("3:1-Zyklus mit HIT-Wochen konservativer
 * dosiert", "volle 3:1-Anwendung") duerfen also nicht fuer alle gelten.
 *
 * Seit dem 16.11.2026 auch nicht fuer die Sportarten mit Ausdauerkern: sie planen
 * kontinuierlich, ohne Blockwoche (lib/grundmodell.ts). Fuer sie sagen die Zeilen,
 * was die Phase an der Intensitaet aendert, statt einen Blockzyklus anzukuendigen.
 */
function inhaltFuer(phase: SaisonPhase, level: Level, sport: Sport | null | undefined): string | null {
  const einsteiger = level === "einsteiger";
  const kontinuierlich = grundmodell(sport) === "kontinuierlich";
  switch (phase) {
    case "uebergang":
      return "Aktive Erholung, kein strukturierter Zyklus, Grundlagenbewegung frei waehlbar.";
    case "vorbereitung-allgemein":
      return einsteiger
        ? "Aerobe Basis, Techniktraining, Kraftaufbau (Abschnitt 8). Lineare Progression, hoechstens +10 % pro Woche (R-03)."
        : kontinuierlich
          ? "Aerobe Basis, Techniktraining, Kraftaufbau (Abschnitt 8). Qualitaetsreize jede Woche nach Wochenstunden, Formate eher an und unter der Schwelle."
          : "Aerobe Basis, Techniktraining, Kraftaufbau (Abschnitt 8). 3:1-Zyklus mit HIT-Wochen konservativer dosiert.";
    case "vorbereitung-spezifisch":
      return einsteiger
        ? "Sportartspezifische Intensitaet steigt vorsichtig. Weiter lineare Progression, kein Blockzyklus (R-03)."
        : kontinuierlich
          ? "Sportartspezifische Intensitaet steigt: VO2max und Wettkampftempo bekommen mehr Gewicht, Double-Threshold nur mit sicherer Steuerung." +
            // Das Delta vom 14.11.2026: fuer Rad und MTB ist hier die Blockwoche eine Option (lib/grundmodell.ts).
            (sport && BLOCK_OPTION_SPORTARTEN.has(sport)
              ? " Fuer das Rad ist hier eine Blockphase moeglich (4-12 Wochen im Blockmodell, Abschnitt 1) — vorschlagen darfst du sie, gelten tut sie erst mit seinem Ja (update_athlete_settings, Wochenregel block)."
              : "")
          : "Sportartspezifische Intensitaet steigt, Double-Threshold-Format etabliert sich. Volle 3:1-Anwendung (Abschnitt 1).";
    case "wettkampfperiode":
      return (
        (einsteiger ? "Lineare Progression laeuft weiter" : kontinuierlich ? "Der Wochenrhythmus laeuft weiter" : "3:1-Zyklen laufen weiter") +
        ", unterbrochen von B-/C-Rennen. B-Wettkampf: Mini-Taper 3-5 Tage, Volumen -30 %, Intensitaet unveraendert. " +
        "C-Wettkampf: kein Taper, als harte Einheit in den laufenden Zyklus integrieren (10.2)."
      );
    case "transition":
      return "Volumen- und Intensitaetsabbau nach dem Saisonhoehepunkt (1-2 Wochen).";
    default:
      // Taper, Pre-Taper, Wettkampftag und "vor-saison" haben ihre eigenen
      // Bloecke im Kontext (Abschnitt 7 bzw. der Framework-Block) — hier waere
      // es eine zweite, moeglicherweise abweichende Aussage.
      return null;
  }
}

function tageZwischen(vonIso: string, bisIso: string): number {
  return Math.round(
    (new Date(`${bisIso}T00:00:00Z`).getTime() - new Date(`${vonIso}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Letzter Tag eines Termins — mehrtaegige Turniere haben ein endDate. */
function ende(r: SaisonRennen): string {
  return r.endDate ?? r.date;
}

/**
 * Der Termin, an dem die Saison haengt.
 *
 * DREISTUFIG, und der Grund ist ein echter Fehler des ersten Entwurfs: mit
 * "der naechste kuenftige A-Termin" ist ein GERADE ABSOLVIERTER A-Wettkampf ab
 * dem Folgetag unsichtbar, sobald irgendein weiterer A-Termin existiert. Ein
 * Athlet mit zwei Peaks im Abstand von 100 Tagen waere am Tag nach Rennen 1 in
 * "vorbereitung-allgemein" — die Transition (Z.747, "Volumen-/Intensitaetsabbau
 * nach Saisonende") fiele ersatzlos aus, und zwar in genau dem Fall, den Z.759
 * beschreibt.
 */
function ankerFuer(races: SaisonRennen[], level: Level, today: string): SaisonRennen | null {
  const aKandidaten = races.filter((r) => r.priority === "A" && r.kind !== "trainingslager");
  if (aKandidaten.length === 0) return null;

  // Stufe 0: ein kuenftiger A-Termin im Pre-Taper-Fenster gewinnt immer. Der
  // Taper auf den naechsten Peak schlaegt die Transition vom letzten — damit
  // ist der Ueberlappungsfall ausdruecklich entschieden.
  const p = preTaperTage(level);
  const imFenster = aKandidaten
    .filter((r) => r.date >= today && tageZwischen(today, r.date) <= p)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (imFenster) return imFenster;

  // Stufe 1: ein Termin, dessen Ende in der Nachbereitung liegt.
  const nachbereitung = NACHBEREITUNG_TAGE;
  const gerade = aKandidaten
    .filter((r) => ende(r) < today && tageZwischen(ende(r), today) <= nachbereitung)
    .sort((a, b) => ende(b).localeCompare(ende(a)))[0];
  if (gerade) return gerade;

  // Stufe 2: der naechste noch nicht vorbeigezogene Termin.
  return (
    aKandidaten.filter((r) => ende(r) >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  );
}

/**
 * In welcher Phase des Makrozyklus steht der Athlet?
 *
 * @returns null, wenn es gar keinen A-Wettkampf gibt. Dann wird NICHTS
 *   gerendert: alle Phasen aus 10.1 sind relativ zu einem Wettkampf definiert,
 *   ohne Ziel gibt es keine Saison, sondern nur den Mesozyklus. Ein B- oder
 *   C-Termin macht daraus keine Saison; er behaelt seinen Mini-Taper ueber
 *   computeTaper (10.2).
 */
export function saisonLage(p: {
  races: SaisonRennen[];
  sport: Sport;
  level: Level;
  memberSince: Date | string;
  today: string;
}): SaisonLage | null {
  const anker = ankerFuer(p.races, p.level, p.today);
  if (!anker) return null;

  const tage = tageZwischen(p.today, anker.date);
  const T = taperFensterTage(p.level);
  const P = preTaperTage(p.level);

  // MX wird NICHT ueber Zonen gesteuert (R-49/16.4.3). Die Entscheidung faellt
  // hier und nicht beim Rendern: mxWochenprofil hat vier eigene Guards und
  // bekommt seine Prioritaet von einem ANDEREN Anker — ein MX-Einsteiger oder
  // ein MX-Athlet mit vorgelagertem C-Rennen haette sonst die Zonen-Inhalte
  // aus 10.1 gelesen.
  const istMx = p.sport === "mx" || anker.sport === "mx";

  const entlastungsFenster = istMx ? MX_SHARPENING_TAGE : T;
  const entlastungAb = tage >= entlastungsFenster ? shiftIsoDate(anker.date, -entlastungsFenster) : null;
  const aufbauWochen = Math.max(0, Math.floor((tage - entlastungsFenster) / 7));

  // Weitere A-Termine NACH dem Anker (10.2: Mehrfach-Periodisierung).
  const weiterePeaks = p.races.filter(
    (r) => r.priority === "A" && r.kind !== "trainingslager" && r.date > anker.date,
  ).length;

  // Ein B-/C-Termin zwischen heute und dem Anker macht aus der spezifischen
  // Vorbereitung die Wettkampfperiode (Z.746). Die zweite Bedingung haelt ein
  // einzelnes B-Rennen mitten in der Grundlagenphase davon ab, sie
  // umzudeklarieren.
  const zwischenrennen = p.races.some(
    (r) =>
      (r.priority === "B" || r.priority === "C") &&
      r.kind !== "trainingslager" &&
      r.date > p.today &&
      r.date < anker.date,
  );

  let phase: SaisonPhase;
  let wocheInPhase: number;
  let naechstePhase: SaisonPhase | null = null;
  let naechstePhaseAb: string | null = null;

  if (p.today >= anker.date && p.today <= ende(anker)) {
    // Mehrtaegiges Turnier: Tag 2 darf nicht in "Transition — Abbau nach
    // Saisonende" kippen, waehrend der Athlet noch im Wettkampf steht.
    phase = "wettkampftag";
    wocheInPhase = 1;
  } else if (tage < 0) {
    const seit = tageZwischen(ende(anker), p.today);
    if (seit <= TRANSITION_TAGE) {
      phase = "transition";
      wocheInPhase = Math.floor((seit - 1) / 7) + 1;
      naechstePhase = "uebergang";
      naechstePhaseAb = shiftIsoDate(ende(anker), TRANSITION_TAGE + 1);
    } else {
      phase = "uebergang";
      wocheInPhase = Math.floor((seit - TRANSITION_TAGE - 1) / 7) + 1;
    }
  } else if (tage <= T) {
    phase = "taper";
    wocheInPhase = 1;
  } else if (tage <= P) {
    phase = "pre-taper";
    wocheInPhase = 1;
    naechstePhase = "taper";
    naechstePhaseAb = shiftIsoDate(anker.date, -T);
  } else if (tage <= P + SPEZIFISCH_TAGE) {
    phase = zwischenrennen ? "wettkampfperiode" : "vorbereitung-spezifisch";
    wocheInPhase = Math.floor((P + SPEZIFISCH_TAGE - tage) / 7) + 1;
    naechstePhase = "pre-taper";
    naechstePhaseAb = shiftIsoDate(anker.date, -P);
  } else if (tage <= P + SPEZIFISCH_TAGE + ALLGEMEIN_TAGE) {
    phase = "vorbereitung-allgemein";
    wocheInPhase = Math.floor((P + SPEZIFISCH_TAGE + ALLGEMEIN_TAGE - tage) / 7) + 1;
    naechstePhase = zwischenrennen ? "wettkampfperiode" : "vorbereitung-spezifisch";
    naechstePhaseAb = shiftIsoDate(anker.date, -(P + SPEZIFISCH_TAGE));
  } else {
    // "Marathon naechstes Jahr" ist die haeufigste Formulierung ueberhaupt.
    // Frueher gab es hier gar nichts, und fuer ueber die Haelfte des Jahres
    // haette sich damit nichts geaendert.
    phase = "vor-saison";
    wocheInPhase = 1;
    naechstePhase = "vorbereitung-allgemein";
    naechstePhaseAb = shiftIsoDate(anker.date, -(P + SPEZIFISCH_TAGE + ALLGEMEIN_TAGE));
  }

  // Traegt der Kalender ueberhaupt eine volle allgemeine Vorbereitung?
  //
  // Traegt jemand einen A-Wettkampf 30 Tage im Voraus ein — der Normalfall bei
  // einem neuen Konto —, landet er nach der Tabelle direkt in der spezifischen
  // Phase. Genau den Zustand will die Operationalisierung oben vermeiden.
  // Stateless erkennbar, kein Zaehler.
  const mitgliedWochen = Math.floor(
    tageZwischen(
      (typeof p.memberSince === "string" ? new Date(p.memberSince) : p.memberSince).toISOString().slice(0, 10),
      p.today,
    ) / 7,
  );
  const basisUnsicher =
    tage < P + SPEZIFISCH_TAGE && mitgliedWochen < ALLGEMEIN_TAGE / 7 && phase !== "vor-saison";

  return {
    phase,
    label: LABEL[phase],
    inhalt: istMx ? null : inhaltFuer(phase, p.level, p.sport),
    anker,
    tageZumRenntag: tage,
    wocheInPhase: Math.max(1, wocheInPhase),
    naechstePhase,
    naechstePhaseAb,
    entlastungAb,
    aufbauWochen,
    basisUnsicher,
    weiterePeaks,
  };
}

/**
 * Der Block fuer den Kontext.
 *
 * KEINE CTL-ZAHL, keine Prognose — siehe der Modulkopf. Was hier steht, ist
 * Kalenderarithmetik: welche Phase, seit wann, wie lange noch aufbauen, wann
 * die naechste beginnt.
 *
 * @param knapp Im Chat ohne die Inhaltszeile aus 10.1 — die braucht der Coach
 *   beim PLANEN, nicht bei jeder Nachricht.
 */
export function renderSaison(s: SaisonLage | null, knapp = false): string {
  if (!s) return "";

  const wochen = Math.round(Math.abs(s.tageZumRenntag) / 7);
  if (s.phase === "vor-saison") {
    return (
      `## Saisonphase\n` +
      `Saisonziel: ${s.anker.name} am ${s.anker.date} (in ${wochen} Wochen). Der strukturierte Aufbau ` +
      `beginnt am ${s.naechstePhaseAb} — bis dahin freier Grundlagenaufbau.\n`
    );
  }

  const zeilen: string[] = [];
  const bezug =
    s.tageZumRenntag >= 0
      ? `fuer ${s.anker.name} (in ${s.tageZumRenntag} Tagen)`
      : `nach ${s.anker.name} (vor ${Math.abs(s.tageZumRenntag)} Tagen)`;
  zeilen.push(`${s.label} ${bezug} — Woche ${s.wocheInPhase}.`);

  if (s.aufbauWochen > 0 && s.entlastungAb) {
    zeilen.push(
      `Noch ${s.aufbauWochen} ${s.aufbauWochen === 1 ? "Woche" : "Wochen"} Aufbau bis zum ${
        s.anker.sport === "mx" ? "Sharpening" : "Taper"
      } (ab ${s.entlastungAb}).`,
    );
  }
  if (s.naechstePhase && s.naechstePhaseAb) {
    const inTagen = tageZwischen("1970-01-01", s.naechstePhaseAb) - tageZwischen("1970-01-01", "1970-01-01");
    void inTagen; // nur zur Klarheit, gerendert wird das Datum
    zeilen.push(`Ab ${s.naechstePhaseAb}: ${LABEL[s.naechstePhase]}.`);
  }
  if (s.basisUnsicher) {
    zeilen.push(
      "Wenig Vorlauf und noch keine dokumentierte Basis — die allgemeine Grundlage geht vor, spezifische Intensitaet nur so weit, wie sie traegt.",
    );
  }
  if (s.weiterePeaks > 0) {
    zeilen.push(
      `Danach folgen noch ${s.weiterePeaks} weitere A-Termine (10.2: Vorbereitung, Wettkampf, kurze Transition wiederholen sich).`,
    );
  }
  if (!knapp && s.inhalt) zeilen.push(`Inhalt dieser Phase: ${s.inhalt}`);

  return `## Saisonphase\n${zeilen.join("\n")}\n`;
}
