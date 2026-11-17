// Was eine neue Fassung der Anweisungen an den Coach (athlete_profiles.methodology_preference)
// gegen die alte aendert.
//
// ANLASS (Fynn, 05./07.11.2026): Der Coach sagte "Rad bleibt Erhaltung, eine Einheit pro
// Woche", Fynn "Top". Zwei Tage spaeter schrieb der Coach die Anweisungen neu: "Rad nur noch
// optional als Erhaltung (0-1x/Woche …)". Das Werkzeug ersetzt den ganzen Text, die
// Rueckmeldung sagte nur "Anweisungen an den Coach aktualisiert" — kein Vorher, kein
// Nachher, nichts, das die Abschwaechung zeigte. Danach galt der neue Text als Wille des
// Athleten ("Vorrang vor allem anderen" in der Planung), und zwei Wochen stand kein Rad im Plan.
//
// Diese Datei verbietet nichts — der Athlet darf seine Anweisungen aendern, und oft
// formuliert der Coach sie fuer ihn. Sie sagt dem Coach im SELBEN Zug, was er gerade
// geschrieben hat: Vorher und Nachher, eine Abschwaechung, und eine Zahl pro Woche, die als
// Satz niemand zaehlt (dafuer gibt es die Wochenregeln, lib/wochenvertrag.ts). Rein, ohne
// Datenbank.

/** Woerter und Formen, die eine Abmachung weicher machen. */
const ABSCHWAECHUNG: readonly { muster: RegExp; was: string }[] = [
  { muster: /\boptional\b/i, was: "«optional»" },
  { muster: /\b0\s*[-–]\s*\d+\s*(?:x|×|mal)\b/i, was: "eine Spanne ab null («0-1x»)" },
  { muster: /\bnur noch\b/i, was: "«nur noch»" },
  { muster: /\bwenn (?:es|er|sie) (?:passt|zeit hat|lust hat)\b/i, was: "«wenn es passt»" },
  { muster: /\bkann entfallen\b|\bdarf entfallen\b|\bdarf ausfallen\b/i, was: "«darf entfallen»" },
];

/** Eine Zahl pro Woche im Text: "1x/Woche", "einmal pro Woche", "2 Einheiten je Woche". */
const WOCHENZAHL = /\b(?:\d+\s*(?:x|×|mal)|einmal|zweimal|dreimal|(?:eine|zwei|drei|\d+)\s+einheit(?:en)?)\s*(?:\/\s*|pro\s+|je\s+|in\s+der\s+|die\s+)woche\b/gi;

export type AnweisungsAenderung = {
  /** Abschwaechungen, die der neue Text hat und der alte nicht. */
  abschwaechungen: string[];
  /** Zahlen pro Woche, die der alte Text nannte und der neue nicht mehr. */
  verloreneZahlen: string[];
  /** Zahlen pro Woche im neuen Text — sie gehoeren in die Wochenregeln. */
  wochenzahlen: string[];
};

const faltung = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const zahlen = (s: string) => [...new Set([...s.matchAll(WOCHENZAHL)].map((m) => faltung(m[0])))];

export function anweisungsAenderung(vorher: string | null | undefined, nachher: string): AnweisungsAenderung {
  const alt = vorher ?? "";
  const abschwaechungen = ABSCHWAECHUNG.filter((a) => a.muster.test(nachher) && !a.muster.test(alt)).map((a) => a.was);
  const neuZahlen = zahlen(nachher);
  const verloreneZahlen = zahlen(alt).filter((z) => !neuZahlen.includes(z));
  return { abschwaechungen, verloreneZahlen, wochenzahlen: neuZahlen };
}

/** Der Teil der Werkzeug-Rueckmeldung — leer, wenn sich nichts geaendert hat. */
export function anweisungsRueckmeldung(vorher: string | null | undefined, nachher: string, opts: { wochenregelGesetzt: boolean }): string {
  const alt = (vorher ?? "").trim();
  const neu = nachher.trim();
  if (alt === neu) return "";
  const kurz = (s: string) => (s.length > 300 ? `${s.slice(0, 300)} …` : s || "(leer)");
  const a = anweisungsAenderung(alt, neu);
  const teile = [`Anweisungen vorher: «${kurz(alt)}» — jetzt: «${kurz(neu)}».`];
  if (a.abschwaechungen.length > 0 || a.verloreneZahlen.length > 0) {
    const was = [...a.abschwaechungen, ...a.verloreneZahlen.map((z) => `die Zahl «${z}» fehlt`)].join(", ");
    teile.push(
      `ACHTUNG: Der neue Text schwaecht ab, was vorher stand (${was}). Hat der Athlet das ausdruecklich so gesagt? Sonst stell den alten Wortlaut in DIESER Antwort wieder her und sag ihm, was du geaendert hattest.`,
    );
  }
  if (a.wochenzahlen.length > 0 && !opts.wochenregelGesetzt) {
    teile.push(
      `Die Zahl pro Woche («${a.wochenzahlen.join("», «")}») zaehlt als Satz niemand: setz sie zusaetzlich als wochenregeln (typ sport mit sport, kraft oder qualitaet), sonst haelt sie die Planung nicht.`,
    );
  }
  return teile.join(" ");
}

// ── ABSCHWAECHEN NUR MIT SEINER ZUSTIMMUNG (Entscheid vom 17.11.2026) ─────────
//
// Aus der Warnung oben wird an einer Stelle eine Grenze: das Werkzeug (lib/coachTools.ts,
// dispatchCoachTool) speichert eine neue Fassung, die eine bestehende Anweisung abschwaecht
// oder ersetzt, nur, wenn der Athlet in DIESEM Zug zugestimmt hat — dasselbe Muster wie das
// Trennen einer Verbindung (lib/engines/trennAbsicht.ts). Ergaenzen ohne Abschwaechen bleibt
// frei, ebenso die allererste Fassung. Rein, ohne Datenbank.

export type AnweisungsPruefung = AnweisungsAenderung & {
  vorher: string;
  nachher: string;
  /** Saetze von vorher, die in der neuen Fassung nicht mehr stehen. */
  weggefallen: string[];
  /** Schwaecht die neue Fassung ab oder ersetzt sie etwas, das vorher stand? */
  zustimmungNoetig: boolean;
};

/** Die Saetze eines Texts, verglichen ohne Gross/Klein, Leerraum und Satzzeichen am Ende. */
function saetzeVon(s: string): string[] {
  return s
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((x) => faltung(x).replace(/[.!?;,:]+$/, ""))
    .filter((x) => x.length >= 3);
}

export function pruefeAnweisungsAenderung(vorher: string | null | undefined, nachher: string): AnweisungsPruefung {
  const alt = (vorher ?? "").trim();
  const neu = nachher.trim();
  const a = anweisungsAenderung(alt, neu);
  const neuGefaltet = faltung(neu);
  const weggefallen = saetzeVon(alt).filter((s) => !neuGefaltet.includes(s));
  // Die erste Fassung schwaecht nichts ab und ersetzt nichts.
  const zustimmungNoetig = alt !== "" && alt !== neu && (a.abschwaechungen.length > 0 || a.verloreneZahlen.length > 0 || weggefallen.length > 0);
  return { ...a, vorher: alt, nachher: neu, weggefallen, zustimmungNoetig };
}

const normalisiert = (s: string) => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");

/** Er nennt seine Anweisungen ... */
const ANWEISUNG = /\banweisung/;
/**
 * ... und eine Aenderung daran — auch als getrenntes Verb ("passe meine Anweisungen so an",
 * "nimm das raus", "trag es ein", "schreib sie um").
 */
const AENDERUNG = /\b(?:aender|anpass|schreib|streich|entfern|ersetz|loesch|formulier|uebernimm|uebernehm|aktualisier|mach|raus\b|rein\b|eintrag|trag\b)|\bpass\w*\b[^.?!]{0,60}\ban\b|\bnimm\b[^.?!]{0,60}\b(?:raus|weg)\b/;
/** Ein Ja auf die Frage des Coachs (wie lib/engines/trennAbsicht.ts). */
const ZUSTIMMUNG = /^\s*(?:(?:ja|jap|jawohl|ok|okay|oki|mach(?: das| es|'s)?|bitte|genau|passt|einverstanden|klar|gerne|sicher|stimmt)(?![a-z])|👍)/u;
/** Ein Nein oder ein Aufschub schlaegt jedes Ja. */
const NEIN = /^\s*(?:nein|nee|noe|stopp?|warte)\b|\b(?:doch nicht|lieber nicht|nicht (?:aendern|anpassen)|lass (?:es|das)(?: so)?\b)/;
/** Eine Frage nach Rat ist kein Auftrag. */
const NUR_FRAGE = /^\s*(?:soll(?:te)? ich|muss ich|was|wie|warum|wieso|weshalb|wo|wann)\b/;

/**
 * Hat der Athlet in DIESER Nachricht zugestimmt? Drei Wege:
 *   1. er verlangt es selbst ("nimm das Fussball aus meinen Anweisungen");
 *   2. er sagt Ja, und die vorige Nachricht des Coachs hat die Anweisungen genannt (Vorschlag);
 *   3. jedes abschwaechende Wort der neuen Fassung stammt aus seiner Nachricht ("Rad ab jetzt
 *      nur noch optional") — dann hat er es ausdruecklich so gesagt.
 */
export function anweisungZugestimmt(athletenText: string, vorigeCoachNachricht: string, p: AnweisungsPruefung): boolean {
  const a = normalisiert(athletenText.replace(/^\s*🎤\s*/u, ""));
  if (!a.trim() || NEIN.test(a)) return false;
  if (ANWEISUNG.test(a) && AENDERUNG.test(a) && !NUR_FRAGE.test(a)) return true;
  if (ZUSTIMMUNG.test(a) && !a.includes("?") && ANWEISUNG.test(normalisiert(vorigeCoachNachricht))) return true;
  const muster = ABSCHWAECHUNG.filter((x) => x.muster.test(p.nachher) && !x.muster.test(p.vorher));
  return muster.length > 0 && p.verloreneZahlen.length === 0 && muster.every((x) => x.muster.test(athletenText));
}

/** Rueckmeldung an das Modell, wenn die Aenderung abgelehnt wurde. */
export function anweisungAbgelehnt(p: AnweisungsPruefung): string {
  const kurz = (s: string) => (s.length > 120 ? `${s.slice(0, 120)} …` : s);
  const was = [
    ...p.abschwaechungen,
    ...p.verloreneZahlen.map((z) => `die Zahl «${z}» fehlt`),
    ...p.weggefallen.slice(0, 3).map((s) => `«${kurz(s)}» fehlt`),
  ].join(", ");
  return (
    `methodologyPreference ABGELEHNT — seine Anweisungen sind unveraendert. Die neue Fassung schwaecht ab oder ersetzt, was vorher stand (${was}). ` +
    `Das speichert das Werkzeug nur, wenn er es in DIESER Nachricht verlangt oder deinem Vorschlag zugestimmt hat. ` +
    `Frag ihn mit Vorher und Nachher, ob du es so aendern sollst, und behaupte nicht, es sei geaendert. Ergaenzen geht ohne Frage: den alten Text vollstaendig behalten und anhaengen.`
  );
}
