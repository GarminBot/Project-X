// RF-11 / Abschnitt 6.2 — Eisen als moegliche Ursache, BEVOR am Plan gedreht
// wird.
//
// ── WARUM DAS EINE EIGENE REGEL BRAUCHT ────────────────────────────────────
//
// Die naheliegende Reaktion auf "trainiert brav, wird trotzdem nicht besser"
// ist, am Trainingsplan zu schrauben. Abschnitt 6.4 des Hauptdokuments dreht
// diese Reihenfolge bereits um (erst Schlaf und Ernaehrung pruefen), kennt aber
// nur diese zwei Ursachen. Bei Athletinnen fehlt damit die haeufigste:
// Eisenmangel betrifft 15-35 % der Laeuferinnen und kostet gemessene 3-4 %
// Ausdauerleistung (systematisches Review, 23 Studien, 669 Athletinnen).
//
// Ein Plan, der wegen eines leeren Eisenspeichers nicht wirkt, wird durch einen
// anderen Plan nicht besser — er wird nur anders.
//
// ── DIE GRENZE, DIE HIER NICHT VERSCHOBEN WIRD ─────────────────────────────
//
// Das Athletinnen-Dokument zieht sie selbst (Zeile 234): "Es nennt KEINE
// Eisendosierung — nur die Empfehlung zur Messung." Genau so steht es auch in
// SUPPLEMENT_GRENZE (lib/nutritionRules.ts), das jede Eisen-AUSSAGE verbot.
// Beides zusammen ergibt die Trennlinie:
//
//   erlaubt   — eine MESSUNG empfehlen und begruenden, warum sie sich lohnt
//   verboten  — eine Dosis, ein Praeparat, eine Diagnose ("du hast Eisenmangel")
//
// Eisenpraeparate ohne nachgewiesenen Mangel sind nicht nur nutzlos, sondern
// koennen schaden. Deshalb ist der Rat hier IMMER "lass es bestimmen", nie
// "nimm etwas".

import type { Geschlecht } from "./geschlecht";

/**
 * Wie viele als "stark" erfasste Blutungstage eine relevante Menorrhagie
 * belegen.
 *
 * ZWEI, nicht einer: ein einzelner Eintrag kann ein Vertipper sein oder ein
 * einmalig starker Tag, den fast jede Athletin kennt. Bruinvels et al. (2016)
 * berichten starke Blutung bei rund einem Drittel der Sportlerinnen — die
 * Regel soll dieses Drittel finden, nicht jede.
 */
export const BLUTUNG_STARK_TAGE = 2;

/** Fenster, in dem die Blutungstage gezaehlt werden. */
export const BLUTUNG_FENSTER_TAGE = 90;

/**
 * Ferritin-Untergrenze vor einem Hoehenlager, in Mikrogramm pro Liter.
 *
 * Aus dem Review, das auch die 3-4 % Leistungsrelevanz belegt. Die
 * Hoehenadaptation ist eisenabhaengig: neue rote Blutkoerperchen brauchen
 * Eisen, und wer mit leerem Speicher hochfaehrt, adaptiert schlechter.
 */
export const FERRITIN_HOEHE_MIN = 40;

/**
 * In welchem Abstand vor einem Hoehenlager der Hinweis kommt.
 *
 * Nicht frueher als noetig und nicht spaeter als nuetzlich: unter vier Wochen
 * bleibt keine Zeit mehr, einen niedrigen Wert vor der Abreise zu heben — der
 * Hinweis waere dann nur noch eine schlechte Nachricht ohne Handlungsraum.
 * Ueber zwoelf Wochen ist er zu abstrakt, um ihn umzusetzen.
 */
export const HOEHE_VORLAUF_MIN_TAGE = 28;
export const HOEHE_VORLAUF_MAX_TAGE = 84;

export type EisenAnlass = "starke-blutung" | "stagnation" | "hoehenlager";

export type EisenHinweis = {
  anlaesse: EisenAnlass[];
  /** Fertiger Kontext-Block, leer wenn nichts anliegt. */
  text: string;
};

const LEER: EisenHinweis = { anlaesse: [], text: "" };

export type EisenEingabe = {
  geschlecht: Geschlecht;
  /** Erfasste Zyklustage (nur bei Einwilligung befuellt). */
  zyklusTage: { date: string; fluss: string | null }[];
  /** Heutiges Datum in Ortszeit, ISO. */
  heute: string;
  /**
   * Haelt der Athlet den Plan ein, waehrend die Werte stehenbleiben?
   * Dieselbe Bedingung wie in erkenneFlaschenhals (Abschnitt 6.4), hier aber
   * OHNE die Schlaf-/Ernaehrungs-Bedingung: Eisen ist eine eigenstaendige
   * Ursache und nicht davon abhaengig, dass zusaetzlich der Schlaf auffaellt.
   */
  stagnationTrotzAdhaerenz: boolean;
  /** Vorbereitungstyp des naechsten Wettkampfs (races.vorbereitung). */
  vorbereitung: string | null;
  /** Tage bis zu diesem Wettkampf, null wenn keiner ansteht. */
  tageBisWettkampf: number | null;
};

/** Zaehlt die als "stark" erfassten Blutungstage im Fenster. */
function starkeTage(e: EisenEingabe): number {
  const grenze = Date.parse(`${e.heute}T00:00:00Z`) - BLUTUNG_FENSTER_TAGE * 86_400_000;
  return e.zyklusTage.filter((t) => t.fluss === "stark" && Date.parse(`${t.date}T00:00:00Z`) >= grenze).length;
}

export function pruefeEisen(e: EisenEingabe): EisenHinweis {
  // RF-16: nur wenn das Geschlecht ausdruecklich hinterlegt ist. Aus einem
  // fehlenden Wert etwas abzuleiten waere genau das, was die Regel verbietet —
  // "unbekannt" ist deshalb wie "nein" zu behandeln, nicht wie "vielleicht".
  if (e.geschlecht !== "w") return LEER;

  const stark = starkeTage(e);
  const anlaesse: EisenAnlass[] = [];
  const zeilen: string[] = [];

  if (stark >= BLUTUNG_STARK_TAGE) {
    anlaesse.push("starke-blutung");
    zeilen.push(
      `Sie hat in den letzten ${BLUTUNG_FENSTER_TAGE} Tagen ${stark} Tage mit starker Blutung erfasst. ` +
        `Starke Menstruationsblutung ist der haeufigste Grund fuer einen niedrigen Eisenspeicher bei Athletinnen.`,
    );
  }

  if (e.stagnationTrotzAdhaerenz) {
    anlaesse.push("stagnation");
    zeilen.push(
      `Sie haelt den Plan ein, die Werte verbessern sich trotzdem nicht. ` +
        `Bei Athletinnen ist ein leerer Eisenspeicher dafuer eine der haeufigsten Ursachen — ` +
        `haeufiger als ein falscher Plan.`,
    );
  }

  const t = e.tageBisWettkampf;
  if (
    e.vorbereitung === "hoehe" &&
    t != null &&
    t >= HOEHE_VORLAUF_MIN_TAGE &&
    t <= HOEHE_VORLAUF_MAX_TAGE
  ) {
    anlaesse.push("hoehenlager");
    zeilen.push(
      `In ${t} Tagen steht ein Hoehenaufenthalt an. Die Hoehenadaptation ist eisenabhaengig — ` +
        `der Speicher sollte vorher ausreichend gefuellt sein (Review-Empfehlung: Ferritin mindestens ` +
        `${FERRITIN_HOEHE_MIN} Mikrogramm pro Liter). Jetzt bleibt noch Zeit, einen niedrigen Wert zu heben.`,
    );
  }

  if (anlaesse.length === 0) return LEER;

  return {
    anlaesse,
    text:
      `## Eisen (RF-11, Abschnitt 6.2)\n` +
      zeilen.map((z) => `- ${z}`).join("\n") +
      `\nSprich an, dass sie Ferritin, Haemoglobin und CRP aerztlich bestimmen lassen soll, und sag den Grund dazu: ` +
      `ein Eisenmangel kostet gemessen 3-4 % Ausdauerleistung, und das merkt man im Training als "es geht einfach nicht vorwaerts". ` +
      (anlaesse.includes("stagnation")
        ? `Das kommt VOR einer Planaenderung — ein Plan, der wegen fehlendem Eisen nicht wirkt, wird durch einen anderen Plan nicht besser.\n`
        : `\n`) +
      `GRENZE: du empfiehlst die MESSUNG. Keine Dosis, kein Praeparat, keine Diagnose — ` +
      `Eisen ohne nachgewiesenen Mangel kann schaden, und ueber die Werte entscheidet ihre Aerztin.`,
  };
}
