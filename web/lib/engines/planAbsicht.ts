// Erkennt, ob der Athlet gerade eine konkrete Aenderung an seinem Plan
// vereinbart — und wird damit zum Sicherheitsnetz gegen die haeufigste
// Enttaeuschung dieses Projekts: der Coach sagt zu, und nichts passiert.
//
// ── DER ANLASS, an Produktionsdaten gemessen ────────────────────────────────
// Am 11.08.2026 verhandelte der Athlet in drei aufeinanderfolgenden Nachrichten
// (18:52, 18:54, 19:04 Ortszeit), am naechsten Tag statt des geplanten Laufs
// abends eine Social Ride zu fahren. Der Coach antwortete zuletzt woertlich
// "Option 2 fuer morgen (Mi 12.08.) ist notiert" — und rief KEIN einziges
// Werkzeug auf. Belegt ueber die Abrechnung: ein Zug MIT Werkzeug erzeugt zwei
// Chat-Aufrufe (Werkzeug-Runde + Abschluss), ein Zug ohne genau einen. Fuer
// alle drei Nachrichten steht dort je genau ein Aufruf.
//
// Ueber den ganzen Tag: 5 von 14 Athleten-Nachrichten loesten ein Werkzeug aus.
// Das Chat-Modell ist seit Session 42 Haiku 4.5, und dessen schwaechere
// Werkzeug-Zuverlaessigkeit war bei dieser Umstellung ausdruecklich als Risiko
// benannt (Session 7 hatte denselben Befund schon einmal).
//
// ── WARUM EINE REGEL UND NICHT NUR EINE PROMPT-ZEILE ────────────────────────
// Es gibt bereits Prompt-Regeln dazu, und sie haben nicht gereicht — in den
// Sessions 25 und 29 stand dieselbe Klasse von Fehlern schon zweimal hier.
// Eine Regel, die in Code laeuft, kann das Modell nicht uebersehen.
//
// Diese Datei entscheidet NICHT, was zu tun ist — sie stellt nur fest, dass der
// Athlet eine Aenderung fuer einen bestimmten Tag angekuendigt hat. Was daraus
// folgt (eine zusaetzliche Runde mit ausdruecklicher Aufforderung), steht in
// den beiden Chat-Pfaden.

import { willNichts } from "./anfrageUmfang";

/** Werkzeuge, die den Plan tatsaechlich veraendern. */
export const PLAN_WERKZEUGE = ["edit_planned_workouts", "update_training_plan", "manage_races"];

/**
 * Woerter, die eine Aenderung ankuendigen.
 *
 * Bewusst mit Wortgrenze vorne (deutsche Komposita stehen am Wortanfang,
 * nicht mitten drin) — dieselbe Regel wie in wettkampf.ts und memory.ts.
 */
const AENDERUNG = [
  // Ausdrueckliche Aenderung
  /\bverschieb/, /\btausch/, /\bstreich/, /\babsag/, /\bausfallen\b/, /\bcancel/,
  /\bstatt\b/, /\bstattdessen\b/, /\banstelle\b/, /\bumplan/,
  /\bkein training\b/, /\bnicht trainier/, /\bkein lauf\b/, /\bpausier/,
  // Beim Regressionslauf aufgefallen: das sind gewoehnliche Formulierungen fuer
  // genau dieselbe Bitte, und sie fielen alle durch. "am 28.07 faellt das
  // training aus", "kannst du den 15.8. freihalten?", "am mi habe ich keine
  // zeit", "bitte anpassen". Ohne Tagesbezug loest weiterhin keines davon aus.
  /\banpass/, /\bfaellt\b.{0,20}\baus\b/, /\bfreihalten\b/, /\bfrei halten\b/,
  /\bkeine zeit\b/, /\bschaffe ich nicht\b/, /\bkann ich nicht\b/,
  // Auftrag an den Coach. Die Abstaende sind bewusst grosszuegig: "plan das
  // bitte ein" und "trag diese in die planung ein" sind an einer zu engen
  // Grenze durchgefallen — gemessen an den echten Nachrichten des Athleten.
  /\btrag\w*\b.{0,25}\bein\b/, /\bplan\w*\b.{0,25}\b(ein|um)\b/, /\bnimm\b.{0,20}\b(raus|rein)\b/,
  // ── ANKUENDIGUNG IN DER ERSTEN PERSON ─────────────────────────────────────
  //
  // "Morgen abend wuerde ich gerne auf einen social ride gehen" war die erste
  // Nachricht der verlorenen Absprache und enthaelt KEIN Aenderungswort. Ohne
  // diese Zeilen faengt die Regel erst die Bestaetigung ("ich probiere
  // Option 2") — besser als nichts, aber spaet.
  //
  // Die Abwaegung ist bewusst unsymmetrisch: ein Fehlalarm kostet einen
  // zusaetzlichen Modellaufruf, in dem das Modell ausdruecklich weiterreden
  // darf ("Ist wirklich nichts einzutragen, antworte normal weiter"). Eine
  // verpasste Absprache kostet genau das, worueber sich der Athlet beschwert.
  /\bwuerde ich gerne\b/, /\bwuerde gerne\b/, /\bmoechte ich\b/, /\bwill ich\b/,
  /\bich (mache|mach|gehe|geh|fahre|fahr|laufe|lauf|nehme|spiele)\b/,
  /\bprobier/, /\bhab ich\b.{0,25}\b(match|spiel|wettkampf|rennen|turnier)\b/,
];

/**
 * Zeitbezug auf einen bestimmten Tag.
 *
 * Ohne diesen Teil wuerde jede allgemeine Frage ("wie verschiebt man
 * eigentlich Einheiten?") anschlagen. Erst Aenderungswort UND Tagesbezug
 * zusammen ergeben eine konkrete Vereinbarung.
 */
const TAGESBEZUG = [
  /\bheute\b/, /\bmorgen\b/, /\buebermorgen\b/, /\bmontag/, /\bdienstag/, /\bmittwoch/,
  /\bdonnerstag/, /\bfreitag/, /\bsamstag/, /\bsonntag/, /\bwochenende\b/,
  /\bdiese woche\b/, /\bnaechste woche\b/, /\bkommende woche\b/,

  // Datum, aber KEINE gewoehnliche Kommazahl.
  //
  // Vorher stand hier /\b\d{1,2}\.\d{1,2}\.?/ — das trifft "5.5 km", "1.5h"
  // und "Abschnitt 13.5", also genau die Zahlen, die in einem Trainingschat
  // staendig vorkommen. Zusammen mit einem Ankuendigungswort ("ich laufe")
  // reichte das fuer einen Fehlalarm.
  //
  // Deutsche Kurzdaten haben praktisch immer einen zweistelligen Monat
  // ("28.07", "01.08") oder einen abschliessenden Punkt ("15.8."). Kommazahlen
  // haben beides nicht. Das (?!\d) verhindert, dass "3.14159" als "3.14"
  // durchgeht.
  // Der zweite Ausschluss ist die Pace: "4.45 min/km" sieht mit zweistelligem
  // Zweitteil exakt aus wie ein Datum. Steht direkt danach eine Einheit, ist es
  // eine Messgroesse, kein Termin.
  /\b\d{1,2}\.\d{2}\.?(?!\d)(?!\s*(?:min|km|kg|std|h\b|w\b|%))/,
  /\b\d{1,2}\.\d{1,2}\.(?!\d)/, /\b\d{4}-\d{2}-\d{2}\b/,

  // Wochentag-Kurzformen NUR in einer Schreibweise, die wirklich einen Tag
  // meint. Das frueher einzeln stehende /\bso\b/ war der schlimmste Fall: "so"
  // ist eines der haeufigsten deutschen Woerter ("ich fahre so 200 watt",
  // "passt das so?", "so lange"). "do" traf ausserdem "to-do".
  /\b(?:am|ab|bis|jeden|jeweils|naechsten|kommenden)\s+(?:mo|di|mi|do|fr|sa|so)\b/,
  /\b(?:mo|di|mi|do|fr|sa|so)\.(?:\s|$)/,
];

/**
 * Rein informierende Nachrichten — hier waere eine Aufforderung falsch.
 *
 * "Wie war der Longrun gestern?" enthaelt einen Tagesbezug, aber keine Absicht.
 * Fragezeichen allein reicht als Ausschluss NICHT: "kannst du morgen den Lauf
 * streichen?" ist eine Frage UND eine Anweisung.
 */
const NUR_FRAGE = [/^\s*(wie|was|wann|warum|wieso|welche)\b/, /\bwie war\b/, /\bwie lief\b/];

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

export type PlanAbsicht = {
  /** Der Athlet kuendigt eine Aenderung fuer einen bestimmten Tag an. */
  erkannt: boolean;
  /** Kurz, was angeschlagen hat — fuer die Diagnose-Spur auf /admin. */
  grund: string | null;
};

/**
 * Kurze Zustimmung zu einem Vorschlag, den der Coach gerade gemacht hat.
 *
 * DER FALL, der sonst durchfaellt: um 19:04 schrieb der Athlet "ich werde
 * option 2 probieren" — die Bestaetigung, mit der die Absprache besiegelt war.
 * Sie enthaelt KEINEN Tagesbezug, weil der im Vorschlag des Coachs steht. Ohne
 * diesen Weg greift die Regel erst bei den Nachrichten davor, also bevor
 * ueberhaupt etwas entschieden ist.
 */
const ZUSTIMMUNG = [
  /^\s*(ja|jo|jep|okay|ok|passt|gut|perfekt|einverstanden|gerne|abgemacht)\b/,
  /\bmach (das|es|so)\b/, /\bnehmen wir\b/, /\bpasst so\b/, /\boption\s*\d\b/,
  /\bvariante\s*\d\b/, /\bdas erste\b/, /\bdas zweite\b/, /\bwie du sagst\b/,
];

/** Hat der Coach gerade selbst einen Tag oder eine Wahl vorgeschlagen? */
const VORSCHLAG = [
  /\boption\s*\d/, /\bvariante\s*\d/, /\bentweder\b.{0,200}\boder\b/,
  /\bsoll ich\b/, /\bwillst du\b/, /\bvorschlag\b/,
];

export function erkennePlanAbsicht(nachricht: string, letzteCoachNachricht = ""): PlanAbsicht {
  const n = normalisiere(nachricht);
  if (n.length < 2) return { erkannt: false, grund: null };
  // «Ändere noch nichts, sag mir zuerst, was du anpassen würdest»: hier nachzufassen, hiesse genau das zu verlangen.
  if (willNichts(nachricht)) return { erkannt: false, grund: null };

  // Zustimmung zu einem Vorschlag zaehlt als Absicht — der Tagesbezug steht
  // dann im Vorschlag, nicht in der Antwort.
  const coach = normalisiere(letzteCoachNachricht);
  if (coach && VORSCHLAG.some((r) => r.test(coach))) {
    const ja = ZUSTIMMUNG.find((r) => r.test(n));
    if (ja && TAGESBEZUG.some((r) => r.test(coach))) {
      return { erkannt: true, grund: `Zustimmung (${ja.source}) zu einem Vorschlag des Coachs` };
    }
  }

  if (n.length < 6) return { erkannt: false, grund: null };
  const aenderung = AENDERUNG.find((r) => r.test(n));
  if (!aenderung) return { erkannt: false, grund: null };
  const tag = TAGESBEZUG.find((r) => r.test(n));
  if (!tag) return { erkannt: false, grund: null };
  // Reine Rueckfrage ohne Anweisung: nur ausschliessen, wenn KEIN klares
  // Anweisungswort dabei ist. "wie war der longrun gestern" faellt raus,
  // "kannst du morgen den lauf streichen?" bleibt drin.
  if (NUR_FRAGE.some((r) => r.test(n)) && !/\bstreich|verschieb|absag|trag|plan|tausch/.test(n)) {
    return { erkannt: false, grund: null };
  }

  return { erkannt: true, grund: `Aenderung (${aenderung.source}) fuer einen bestimmten Tag (${tag.source})` };
}

/**
 * Der Nachsatz, der in der zusaetzlichen Runde angehaengt wird.
 *
 * Bewusst knapp und ohne Vorwurf: er geht als Systemhinweis mit, nicht an den
 * Athleten. Er nennt genau ein Werkzeug, damit das Modell nicht zwischen
 * mehreren waehlen muss — edit_planned_workouts ist seit Session 25 der
 * Standardweg fuer JEDE Plan-Aenderung und wirkt synchron. Was gilt, wenn
 * nichts einzutragen ist, haengt lib/engines/nachfassen.ts an
 * (NACHFASS_SCHLUSS).
 */
export const PLAN_NACHFASSEN =
  "[System] Der Athlet hat gerade eine Aenderung fuer einen bestimmten Tag vereinbart, " +
  "und du hast dafuer noch kein Werkzeug aufgerufen. Der angezeigte Plan aendert sich AUSSCHLIESSLICH " +
  "durch einen Werkzeug-Aufruf. Rufe jetzt edit_planned_workouts auf und trage die Aenderung ein " +
  "(Verschieben = 'move' — die Einheit bleibt erhalten; zwei Tage tauschen = 'swap'; einzelne Angaben aendern = 'edit'; einen Tag neu belegen = 'set' mit title und detail). Aendere nur, was er vereinbart hat. Betrifft es einen Wettkampf, nimm " +
  "manage_races.";

// ── TEIL 2: HAT DER COACH EINE PLANAENDERUNG BEHAUPTET? ─────────────────────
//
// DER ANLASS, 30.10.2026: Die Nachricht nach Fynns Radrunde stufte den
// Schwellenlauf am 14.11. herunter. Fynn schrieb "Lass doch den schwellenlauf
// drin? Das ist noch so weit entfernt…", und der Coach antwortete "Hast recht
// … Zurückgesetzt: Sa 14.11., Schwellenlauf — 3×8 Min …". In der Abrechnung
// steht fuer diesen Zug genau EIN Chat-Aufruf, also kein Werkzeug; in
// planned_workouts stand weiter "Lockerer Lauf statt Schwellenlauf".
//
// TEIL 1 konnte das nicht fangen: die Nachricht des Athleten hat weder ein
// Aenderungswort aus der Liste noch einen Tagesbezug — beides stand in der
// Nachricht des Coachs davor. Dieselbe Lage wie beim Essen
// (lib/engines/essAbsicht.ts, TEIL 2): die ANTWORT ist eine pruefbare Aussage
// ueber den Speicher, die Absicht des Athleten nicht.
//
// Nur ABGESCHLOSSENE Formen ("habe ich verschoben", "Zurückgesetzt:", "ist
// jetzt drin"). "Ich würde den Lauf verschieben" und "soll ich ihn
// verschieben?" sind Vorschlaege, kein Vollzug.
const VOLLZUG_PARTIZIP =
  "(?:verschoben|geschoben|gestrichen|eingetragen|getauscht|ersetzt|geaendert|angepasst|runtergestuft|heruntergestuft|" +
  "herabgestuft|hochgestuft|geloescht|rausgenommen|herausgenommen|reingenommen|hinzugefuegt|eingeplant|umgeplant|gelegt|" +
  "zurueckgesetzt|zurueckgeholt|umgebaut|gekuerzt|verlaengert|verlegt|umgestellt|wiederhergestellt|freigegeben)";
// Die Luecke zwischen "habe ich" und dem Partizip endet an Doppelpunkt,
// Semikolon und Gedankenstrich: "Ich habe nachgesehen: Für Sonntag war … eingetragen"
// beschreibt den Plan, es behauptet keine Aenderung (Alain, 26.10.).
// Ein Punkt hinter einer Ziffer gehoert zum Datum ("auf Sa 14.11. geschoben").
const LUECKE = String.raw`(?:[^.!?\n:;—–]|(?<=\d)\.){0,90}`;
const BEHAUPTUNG_PLAN = [
  new RegExp(String.raw`\b(?:habe|hab) ich\b${LUECKE}\b${VOLLZUG_PARTIZIP}\b`),
  new RegExp(String.raw`\bich (?:habe|hab)\b${LUECKE}\b${VOLLZUG_PARTIZIP}\b`),
  // Telegrammstil am Zeilenanfang: "Zurückgesetzt:", "Umgesetzt —", "Erledigt.",
  // "Wieder drin:" — das letzte schrieb das echte Modell in der Probe vom
  // 30.10. auf genau Fynns Nachricht, wieder ohne Werkzeug.
  /(?:^|\n)\s*(?:\*\*)?(?:(?:wieder|jetzt|nun)\s+)?(?:zurueckgesetzt|umgesetzt|eingetragen|geaendert|verschoben|gestrichen|angepasst|erledigt|raus|drin|im plan|wiederhergestellt)\b(?:\*\*)?\s*[:.!—–-]/,
  /\b(?:ist|sind) (?:jetzt |nun |wieder )?(?:eingetragen|verschoben|gestrichen|umgesetzt|zurueckgesetzt|geloescht|wiederhergestellt)\b/,
  // "drin" und "raus" nur mit Zeitwort: "die lockere Einheit ist drin" heisst
  // meist, der Athlet hat sie gemacht.
  /\b(?:ist|sind|steht|stehen) (?:jetzt|nun|wieder)(?: wieder)? (?:drin|raus|im plan)\b/,
  /\b(?:steht|stehen) (?:jetzt |nun )?wieder\b/,
];

// Worauf sich die Behauptung beziehen muss, damit sie eine PLAN-Behauptung
// ist: ein Tag oder eine Einheit. "Ich habe mir das notiert" oder "das habe
// ich angepasst" ohne Einheit und ohne Tag kann alles meinen.
const PLANBEZUG = [
  ...TAGESBEZUG,
  /\b(einheit|lauf|longrun|intervall|schwelle|tempo|training|ruhetag|kraft|rad|ausfahrt|plan|wochenskelett|steigerung|session)/,
];

// Naehrwerte im selben Satz: dann ist es eine Erfassung im Ernaehrungs-
// tagebuch (TEIL 2 in essAbsicht.ts), keine Planaenderung.
const NAEHRWERT_IM_SATZ = /\d\s*(?:kcal|kalorien|g\s*(?:kh|kohlenhydrat|protein|eiweiss|fett))/;

/**
 * Werkzeuge, die eine solche Behauptung decken koennen. Neben den Plan-
 * Werkzeugen das Skelett (update_athlete_settings: "Di und Do sind raus") und
 * das Trainingsprotokoll (log_training: "die Einheit habe ich eingetragen").
 */
export const PLAN_DECKENDE_WERKZEUGE = [...PLAN_WERKZEUGE, "update_athlete_settings", "log_training"];

/**
 * Behauptet diese Coach-Antwort, der Plan sei geaendert worden?
 *
 * Satzweise: Vollzugsform UND Plan-Bezug im selben Satz, ohne Naehrwert.
 */
export function behauptetPlanAenderung(antwort: string): boolean {
  // Ein Doppelpunkt am Zeilenende gehoert zur Zeile danach: "Zurückgesetzt:"
  // steht allein, die Einheit folgt nach einer Leerzeile (30.10., 11:06).
  const n = normalisiere(antwort).replace(/:[ \t]*\n+/g, ": ");
  // Saetze, aber Zeilenanfaenge behalten: der Telegrammstil haengt daran.
  // Kein Schnitt nach einer Ziffer: "der am 11.11. stand, habe ich … geschoben"
  // ist EIN Satz, das Datum endet nur mit einem Punkt.
  const saetze = n.split(/(?<=[^\d\s][.!?])\s+|\n{2,}/);
  return saetze.some(
    (s) =>
      BEHAUPTUNG_PLAN.some((r) => r.test(s)) &&
      PLANBEZUG.some((r) => r.test(s)) &&
      !NAEHRWERT_IM_SATZ.test(s) &&
      // Aussagen zum Wochenskelett prueft pruefeSkelettBehauptung
      // (lib/engines/nachfassen.ts) gegen den GESPEICHERTEN Stand — genauer
      // als ein Wortlaut. Stimmt dort die Behauptung, wuerde ein zweiter
      // Hinweis von hier eine richtige Antwort anzweifeln.
      !/skelett/.test(s),
  );
}

/**
 * Warum fuer den Plan nachgefasst wird — oder null.
 *
 * "vereinbart": der Athlet hat eine Aenderung fuer einen Tag angekuendigt
 * (TEIL 1). "behauptet": nur die Antwort klingt nach einer vollzogenen
 * Aenderung (TEIL 2). Der Unterschied entscheidet ueber den Nachsatz: nur bei
 * "vereinbart" darf er dem Modell sagen, der Athlet habe etwas vereinbart.
 */
export type PlanNachfassGrund = "vereinbart" | "behauptet";

export function planNachfassGrund(p: {
  absicht: PlanAbsicht;
  antwortText: string;
  gelaufeneWerkzeuge: readonly string[];
}): PlanNachfassGrund | null {
  if (p.gelaufeneWerkzeuge.some((t) => PLAN_WERKZEUGE.includes(t))) return null;
  if (p.absicht.erkannt) return "vereinbart";
  if (p.gelaufeneWerkzeuge.some((t) => PLAN_DECKENDE_WERKZEUGE.includes(t))) return null;
  if (behauptetPlanAenderung(p.antwortText)) return "behauptet";
  return null;
}

/**
 * Der Nachsatz, wenn nur die ANTWORT nach einer vollzogenen Planaenderung
 * klingt. Er sagt bewusst nicht, der Athlet habe etwas vereinbart — das weiss
 * der Code hier nicht.
 */
export const PLAN_BEHAUPTUNG_NACHFASSEN =
  "[System] Deine Antwort sagt, du habest den Plan geaendert — in diesem Zug lief aber kein Werkzeug, " +
  "der Plan ist UNVERAENDERT. Soll die Aenderung gelten, rufe jetzt edit_planned_workouts auf " +
  "(Verschieben = 'move'; tauschen = 'swap'; einzelne Angaben = 'edit'; einen Tag neu belegen = 'set' mit title und detail). Soll sie nicht gelten, " +
  "darf deine Antwort keine Aenderung behaupten. Meinte deine Aussage eine Aenderung aus einem frueheren " +
  "Zug, die schon im Plan-Block steht, stimmt sie so.";
