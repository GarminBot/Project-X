// R-66 / Abschnitt 8.5 — Kraft-Saisonperiodisierung und Erhaltungsdosis.
// R-68 / Abschnitt 8.7 — Krafttraining als Verletzungsschutz.
//
// ── DIE LUECKE, DIE DAS DOKUMENT BENENNT ────────────────────────────────────
// Abschnitt 8 definierte das Maximalkraft-FORMAT (2x/Woche, 3-6 Wdh., 8.1/8.2),
// aber nicht, wie sich Krafttraining UEBER DIE SAISON entwickelt. Im Code stand
// deshalb ein einziger Satz fuer alle Jahreszeiten ("2x/Woche Maximalkraft"),
// und das Skelett liess Athletik im Taper ganz wegfallen (rolleZuSessionTyp
// gab "z1z2" zurueck). Genau das verbietet 8.5: "in der Wettkampfphase wird
// der Kraft-Slot NIE auf null gesetzt, sondern auf die 1x/Woche-Erhaltungsdosis
// — null Einheiten fuehren zum Verlust" (Roennestad 2010, Evidenzgrad A).
//
// ── WAS HIER GERECHNET WIRD ─────────────────────────────────────────────────
// Die Phase aus der Makrozyklus-Position (10): Vorbereitungsbeginn, fruehe/
// mittlere Vorbereitung, wettkampfnah, Wettkampfphase. Alles aus Daten, die
// ohnehin vorliegen (Mitgliedsdauer, Abstand zum Wettkampf, Taper-Lage,
// Wiedereinstieg) — KEIN gespeicherter Phasenzaehler, der steckenbleiben
// koennte (die mesocycle_week-Lehre).
//
// Die Tabelle nennt fuer die Phasengrenzen KEINE Wochenzahlen. Die Konstanten
// unten sind deshalb ausdruecklich unsere Operationalisierung — abgeleitet aus
// dem, was das Dokument vorgibt (der Taper ist die Wettkampfphase, "wettkampf-
// nah" ist das, was direkt davor liegt).

import type { Level, Sport } from "./framework";
import { ARM_PUMP_SATZ } from "./armPump";
import { sportartenMit } from "./sportProfil";

export type KraftPhase = "anatomisch" | "maximalkraft" | "umwandlung" | "erhalt";

/** 8.6: "Masters (>=50)". Eine Stelle fuer alle Regeln, die daran haengen. */
export const MASTERS_AB_JAHREN = 50;

/**
 * Wie lange die Anatomische Anpassung dauert.
 *
 * 8.5: "Technik lernen, Gewebe vorbereiten — Vorbereitungsbeginn / nach
 * Off-Season". Drei Wochen sind die obere Grenze des "2-4 Wochen"-Einstiegs
 * aus 8.6 und decken sich mit dem Wiedereinstiegs-Aufbau aus Abschnitt 11.
 */
export const ANATOMISCH_WOCHEN = 3;

/**
 * Ab wie vielen Tagen vor dem Wettkampf die Umwandlung beginnt.
 *
 * "Spaete Vorbereitung, wettkampfnah" — sechs Wochen vor dem Taper, also 14 +
 * 42 Tage vor dem Rennen. SETZUNG: das Dokument nennt die Reihenfolge, nicht
 * die Dauer. Sechs Wochen sind die Laenge des spaeten MX-Blocks (lib/mx.ts,
 * MX_SPAET_AB_WOCHEN) — dieselbe Groessenordnung fuer dieselbe Frage.
 */
export const UMWANDLUNG_AB_TAGEN = 14 + 6 * 7;

/** Ab hier gilt "Wettkampfphase": das Taper-Fenster des A-Wettkampfs. */
export const ERHALT_AB_TAGEN = 14;

/**
 * Spielsportarten haben keine einzelne Wettkampfphase, sondern eine SAISON:
 * ein Fussballer spielt jedes Wochenende. Zwei oder mehr Termine in drei
 * Wochen heisst "In-Season" — dann gilt die Erhaltungsdosis, nicht der
 * Maximalkraft-Aufbau.
 */
export const WETTKAMPFDICHT_TERMINE = 2;
export const WETTKAMPFDICHT_FENSTER_TAGE = 21;

/**
 * 8.7: Sprint-/Pivot-Sportarten, fuer die Nordic Hamstring Curls fester
 * Bestandteil des Kraft-Slots sind — woertlich "Fussball, Ski, Hyrox, MX".
 * Geschlechtsneutrale Erweiterung des ACL-Programms aus RF-14.
 */
export const SPRINT_PIVOT_SPORTARTEN: ReadonlySet<string> = sportartenMit("sprintPivot");

export function istMasters(alter: number | null | undefined): boolean {
  return typeof alter === "number" && Number.isFinite(alter) && alter >= MASTERS_AB_JAHREN;
}

export function istSprintPivotSport(sport: Sport): boolean {
  return SPRINT_PIVOT_SPORTARTEN.has(sport);
}

export type KraftLage = {
  phase: KraftPhase;
  /** Die Parameter-Spalte der 8.5-Tabelle, fuer den Kontext. */
  parameter: string;
  /** Warum diese Phase — in einem Satz, damit der Coach es begruenden kann. */
  grund: string;
};

/** Die Tabelle aus 8.5, Zeile fuer Zeile. */
const PARAMETER: Record<KraftPhase, string> = {
  anatomisch: "Anatomische Anpassung: 2-3x/Woche, 8-12 Wdh., moderate Last — Technik lernen, Gewebe vorbereiten",
  maximalkraft: "Maximalkraft: 2x/Woche, 3-6 Wdh. @ 80-85 % 1RM, volle Pausen, Grunduebungen (8.1)",
  umwandlung:
    "Umwandlung: 1-2x/Woche, sportartspezifisch — explosive Varianten (Sprung-Kniebeuge, Trap-Bar-Jumps) oder Kraftausdauer (kuerzere Pausen, Last halten)",
  erhalt:
    "In-Season-Erhalt: 1x/Woche reicht nachweislich — gleiche Intensitaet, reduzierter Umfang. NIE auf null: 0x/Woche fuehrt zum Verlust (R-66)",
};

/**
 * Wo im Kraft-Jahr steht der Athlet?
 *
 * Reine Funktion. Die Reihenfolge der Pruefungen ist die Rangfolge der
 * Regeln: Wiedereinstieg und Vorbereitungsbeginn zuerst (dort ist Maximal-
 * kraft verfrueht), dann die Wettkampfphase (dort ist Aufbau verfehlt), dann
 * die Naehe zum Rennen.
 */
export function kraftphase(a: {
  level: Level;
  /** Wochen seit Beginn der Mitgliedschaft (lib/zyklus.ts wochenSeit). */
  wochenSeitStart: number;
  /** Abschnitt 11: gerade nach einer Pause. */
  wiedereinstieg: boolean;
  /** Tage bis zum Taper-Anker-Rennen (A/B), null ohne Termin. */
  tageBisWettkampf: number | null;
  /** Laeuft gerade der Taper? */
  taper: boolean;
  /** Wettkampftermine in den naechsten 21 Tagen (Spielsportarten). */
  termineIn21Tagen?: number;
}): KraftLage {
  const wettkampfdicht = (a.termineIn21Tagen ?? 0) >= WETTKAMPFDICHT_TERMINE;
  const nah = a.tageBisWettkampf != null && a.tageBisWettkampf >= 0;

  if (a.wiedereinstieg || a.wochenSeitStart < ANATOMISCH_WOCHEN) {
    return {
      phase: "anatomisch",
      parameter: PARAMETER.anatomisch,
      grund: a.wiedereinstieg
        ? "Wiedereinstieg nach Pause (11) — Gewebe zuerst, Last spaeter"
        : `erste ${ANATOMISCH_WOCHEN} Wochen — Vorbereitungsbeginn`,
    };
  }

  // Einsteiger: kein Maximalkraft-Block (8.2: Eigengewicht/GPP, Qualitaet vor
  // Last). Sie bleiben in der Anpassungsphase, bis auf die Wettkampfphase —
  // die Erhaltungsdosis gilt auch fuer sie.
  if (a.taper || (nah && a.tageBisWettkampf! <= ERHALT_AB_TAGEN) || wettkampfdicht) {
    return {
      phase: "erhalt",
      parameter: PARAMETER.erhalt,
      grund: wettkampfdicht
        ? "laufende Saison — mehrere Wettkampftermine in den naechsten drei Wochen"
        : a.taper
          ? "Taper laeuft — Wettkampfphase"
          : `Wettkampf in ${a.tageBisWettkampf} Tagen — Wettkampfphase`,
    };
  }
  if (a.level === "einsteiger") {
    return {
      phase: "anatomisch",
      parameter: "Einsteiger: 1-2x/Woche Eigengewicht/GPP, Qualitaet vor Last, ganzjaehrig (8.2)",
      grund: "Einsteiger bauen keinen Maximalkraft-Block (8.2)",
    };
  }
  if (nah && a.tageBisWettkampf! <= UMWANDLUNG_AB_TAGEN) {
    return {
      phase: "umwandlung",
      parameter: PARAMETER.umwandlung,
      grund: `Wettkampf in ${a.tageBisWettkampf} Tagen — spaete Vorbereitung`,
    };
  }
  return {
    phase: "maximalkraft",
    parameter: PARAMETER.maximalkraft,
    grund: nah ? `Wettkampf in ${a.tageBisWettkampf} Tagen — fruehe/mittlere Vorbereitung` : "kein naher Wettkampf — Aufbau",
  };
}

/**
 * Der Kraft-Satz fuer den Framework-Block — die eine Stelle, an der 8.5, 8.7
 * und die Sportart zusammenkommen.
 *
 * `maximalkraftSlot` sagt, ob die 8.2-Tabelle fuer diese Sportart ueberhaupt
 * einen Maximalkraft-Slot vorsieht (Rad, Lauf, Triathlon, Ski, MTB). Hyrox
 * hat seinen eigenen Kraft-Block (16.5.4, lib/hyrox.ts), MX seinen Cocktail
 * (Kraftausdauer/Griff/Nacken) — dort steht hier nur, was 8.7 fuer alle
 * verlangt.
 */
export function kraftSatz(a: {
  sport: Sport;
  level: Level;
  lage: KraftLage;
  maximalkraftSlot: boolean;
  alter: number | null;
}): string {
  const zeilen: string[] = [];
  if (a.maximalkraftSlot) {
    zeilen.push(`Kraft (8.5, ${a.lage.grund}): ${a.lage.parameter}. Nicht direkt vor HIT.`);
  }
  // 8.7 / R-68: die staerkste Einzelevidenz im Kraftbereich (Lauersen 2014,
  // Meta-Analyse >26'000 Teilnehmer — akute Verletzungen auf unter ein
  // Drittel, Ueberlastungsverletzungen fast halbiert). Der Slot wird gegenueber
  // dem Athleten AUCH so begruendet — Ausdauerathleten halten Krafttraining
  // sonst fuer Zeitverlust.
  if (a.maximalkraftSlot || istSprintPivotSport(a.sport)) {
    zeilen.push(
      "Begruende den Kraft-Slot auch als VERLETZUNGSSCHUTZ, nicht nur als Leistungsbaustein (R-68, Evidenzgrad A): " +
        "Krafttraining senkt akute Sportverletzungen auf unter ein Drittel und Ueberlastungsverletzungen um fast die Haelfte.",
    );
  }
  if (istSprintPivotSport(a.sport)) {
    zeilen.push(
      "Nordic Hamstring Curls 1-2x/Woche, progressiv, sind fester Bestandteil des Kraft-Slots (R-68, Sprint-/Pivot-Sportart) — " +
        "rund 60-70 % weniger Hamstring-Verletzungen (Petersen 2011).",
    );
  }
  // R-82 / 16.4.10: die "lokale Haltearbeit" aus R-55 hat jetzt einen Inhalt —
  // 2x/Woche im bestehenden Kraft-Slot. Hier nur der kurze Satz, die Tabelle
  // steht im Planungsblock (lib/armPump.ts, armPumpBlock).
  if (a.sport === "mx") {
    zeilen.push(ARM_PUMP_SATZ);
  }
  if (istMasters(a.alter)) {
    zeilen.push("Masters (>=50): Sehnengewebe adaptiert langsamer als Muskulatur — Laststeigerungen und Plyometrie-Stufen langsamer (8.6).");
  }
  return zeilen.join("\n");
}
