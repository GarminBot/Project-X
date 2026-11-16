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
