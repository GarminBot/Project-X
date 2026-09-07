// Marker, die der Coach ans Ende einer Antwort haengen kann, damit die
// Oberflaeche etwas Interaktives daraus baut.
//
// WARUM MARKER UND KEIN WERKZEUG: ein Werkzeug-Aufruf kostet eine zweite
// Runde mit vollem Kontext (in Session 39 an einer echten Rechnung belegt)
// und ist bei diesem Modell nicht zuverlaessig genug — die Sessions 25-29
// drehten sich genau darum. Ein Marker im Text kostet ein paar Tokens, kommt
// mit dem Streaming mit und kann nicht "vergessen" werden, weil er Teil der
// Antwort ist. Der Preis: er muss ueberall entfernt werden, wo Text nach
// aussen geht.
//
// ES GIBT GENAU EINE STELLE, DIE ENTFERNT: strippeMarker(). Sie wird benutzt
// von der Chat-Anzeige (Verlauf und Streaming) und von zustellen() in
// lib/deliver.ts, dem gemeinsamen Ausgang aller Messenger-Nachrichten. Wer
// einen neuen Ausgabeweg baut, muss sie aufrufen — sonst steht bei Telegram
// woertlich "[[antworten: ...]]" in der Nachricht.

/** Antwort-Chip. `senden` = ein Tipp schickt sofort, sonst wird vorgefuellt. */
export type Antwortchip = { text: string; senden: boolean };

export type MarkerErgebnis = {
  /** Der Text ohne jeden Marker, so wie er angezeigt oder verschickt wird. */
  text: string;
  chips: Antwortchip[];
  /** true, wenn die Verbindungs-Karte eingeblendet werden soll. */
  verbinden: boolean;
};

// Tolerant gegenueber Gross-/Kleinschreibung und Leerzeichen, weil das Modell
// den Marker frei tippt. Bewusst NICHT tolerant gegenueber Zeilenumbruechen
// innerhalb des Markers: sonst frisst ein unvollstaendig gestreamter Marker
// den halben Resttext.
// Zeilenumbrueche INNERHALB des Markers sind erlaubt: eine Liste wie
// "[[antworten: Laufsport | Rad | MTB | Triathlon]]" ist laenger als eine
// Zeile, und das Modell umbricht sie. Mit einem \n-Verbot blieb der Marker
// stehen UND die Chips fehlten — doppelt kaputt, und zwar ausgerechnet bei
// der ersten Onboarding-Frage. Der Laengendeckel (300) verhindert, dass eine
// verirrte offene Klammer den halben Resttext frisst.
const RE_ANTWORTEN = /\[\[\s*antworten\s*:([^\]]{0,300}?)\]\]/gi;
// "vorschlaege" ODER "vorschläge": die Anleitung sagt "vorschlaege", ein
// deutsch schreibendes Modell setzt trotzdem regelmaessig den Umlaut — und
// dann fehlten die Chips, waehrend die Klammern erst das Auffangnetz entfernte
// (07.09.2026). Tolerant lesen statt den Prompt zu verschaerfen; die zerlegte
// Form (a + U+0308) gleich mit.
const RE_VORSCHLAEGE = /\[\[\s*vorschl(?:ae|\u00e4|a\u0308)ge\s*:([^\]]{0,300}?)\]\]/gi;
const RE_VERBINDEN = /\[\[\s*verbinden\s*\]\]/gi;

/** Alles Uebrige, das wie ein Marker aussieht — unbekannter Name, Tippfehler. */
const RE_RESTMARKER = /\[\[[^\]]{0,300}?\]\]/g;

// Ein am Ende offener Marker. Das optionale "]" faengt den Zwischenstand mit
// genau EINER schliessenden Klammer ab, der sonst fuer einen Render-Tick roh
// aufblitzt, wenn die Chunk-Grenze zwischen die beiden "]" faellt.
const RE_ANGEFANGEN = /\[\[[^\]]{0,300}\]?$/;

const MAX_CHIPS = 6;
const MAX_LAENGE = 60;

function zerlege(roh: string, senden: boolean): Antwortchip[] {
  return roh
    .split("|")
    // Markersyntax auch AUS den Chips entfernen. Bei einem verschachtelten
    // Marker landet sonst "[[verbinden" als Beschriftung im Chip — und
    // strippeMarker schreibt die Chips fuer den Messenger wieder aus, womit
    // die Klammern doch nach aussen gelangen.
    .map((t) => t.replace(/\[\[|\]\]/g, "").trim())
    .filter(Boolean)
    .map((text) => ({ text: text.slice(0, MAX_LAENGE), senden }));
}

/**
 * Trennt Marker vom Text. `imFluss` fuer teilweise empfangene Antworten
 * waehrend des Streamings — dann wird ein angefangener Marker mit abgeschnitten.
 */
export function leseMarker(inhalt: string, imFluss = false): MarkerErgebnis {
  if (!inhalt) return { text: "", chips: [], verbinden: false };

  const chips: Antwortchip[] = [];
  for (const m of inhalt.matchAll(RE_ANTWORTEN)) chips.push(...zerlege(m[1], true));
  for (const m of inhalt.matchAll(RE_VORSCHLAEGE)) chips.push(...zerlege(m[1], false));

  const verbinden = RE_VERBINDEN.test(inhalt);
  RE_VERBINDEN.lastIndex = 0; // test() auf einem /g-Regex merkt sich die Position

  let text = inhalt.replace(RE_ANTWORTEN, "").replace(RE_VORSCHLAEGE, "").replace(RE_VERBINDEN, "");

  // AUFFANGNETZ. Alles, was noch wie ein Marker aussieht, fliegt raus — auch
  // wenn wir den Namen nicht kennen ([[options: …]], [[connect]]) oder das
  // Modell sich vertippt hat. Es gibt keinen Fall, in dem der Athlet doppelte
  // eckige Klammern lesen soll; sie stehen ausschliesslich in dieser Syntax.
  // Mehrfach, bis sich nichts mehr aendert: bei einem verschachtelten Marker
  // ([[antworten: A | [[verbinden]] | B]]) legt der erste Durchlauf die
  // aeussere Huelle frei, die sonst als "]]" stehenbliebe. Deckel gegen eine
  // Endlosschleife, auch wenn keine denkbare Eingabe sie ausloest.
  for (let i = 0; i < 3; i++) {
    const vorher = text;
    text = text.replace(RE_RESTMARKER, "");
    if (text === vorher) break;
  }

  // Ein am Ende ABGESCHNITTENER Marker wird IMMER entfernt, nicht nur beim
  // Streaming.
  //
  // Der Marker steht laut Anleitung am Ende der Nachricht — also genau dort,
  // wo max_tokens schneidet. Abgeschnittene Antworten sind in diesem Projekt
  // keine Theorie (Session 37 drehte sich vollstaendig darum), und die
  // Budget-Drossel senkt max_tokens ab 60 % zusaetzlich. Ein unterminiertes
  // "[[" am Ende eines FERTIGEN Textes ist per Definition ein kaputter Marker
  // und niemals gewollter Inhalt.
  text = text.replace(RE_ANGEFANGEN, "");
  void imFluss;

  // ERST JETZT die nackten Klammerpaare. Diese Reihenfolge ist wichtig: wuerde
  // sie vorher laufen, naehme sie dem Fragment-Muster oben das "[[", an dem es
  // ansetzt — aus "[[antworten: Laufsport | Ra" wuerde dann sichtbares
  // "antworten: Laufsport | Ra" statt gar nichts.
  text = text.replace(/\[\[|\]\]/g, "");

  // Doppelte Chips (das Modell wiederholt sich gelegentlich) einmal zaehlen,
  // Reihenfolge bleibt erhalten.
  const gesehen = new Set<string>();
  const eindeutig = chips.filter((c) => {
    const k = c.text.toLowerCase();
    if (gesehen.has(k)) return false;
    gesehen.add(k);
    return true;
  });

  return { text: text.trimEnd(), chips: eindeutig.slice(0, MAX_CHIPS), verbinden };
}

/**
 * Nur der reine Text — fuer Telegram, WhatsApp und jeden anderen Ausgang.
 *
 * Die Antwortmoeglichkeiten gehen dabei NICHT verloren, sondern werden
 * ausgeschrieben: im Messenger gibt es keine Chips, und eine Frage, deren
 * Auswahl spurlos entfernt wurde, laesst den Athleten raten. Bei der
 * Verbindungs-Karte tritt ein Verweis auf die Seite an ihre Stelle — der
 * Fragenkatalog sagt dem Coach woertlich, die Karte erscheine "direkt hier im
 * Chat", und das stimmt bei Telegram nicht.
 */
export function strippeMarker(inhalt: string, appUrl?: string): string {
  const { text, chips, verbinden } = leseMarker(inhalt);
  const zusatz: string[] = [];
  if (chips.length > 0) zusatz.push(chips.map((c) => c.text).join(" · "));
  if (verbinden) {
    zusatz.push(`Geräte verbinden: ${appUrl ? `${appUrl}/verbindungen` : "unter Verbindungen in der App"}`);
  }
  return zusatz.length > 0 ? `${text}\n\n${zusatz.join("\n")}`.trim() : text;
}

/**
 * Die Anleitung fuer das Modell. Bewusst kurz: sie liegt im gecachten Teil des
 * System-Prompts und wird bei jeder Nachricht mitbezahlt.
 */
export const MARKER_ANLEITUNG = `## Antwort-Vorschläge

Wenn deine Frage typische Antworten hat, biete sie an — der Athlet tippt dann statt zu schreiben. Zwei Formen, ans ENDE der Nachricht:

- [[antworten: Laufsport | Rad | Triathlon]] — für eindeutige Auswahl. Ein Tipp schickt sofort ab. Nimm das für Sportart, Level, Ja/Nein, Wochentage, Stundenzahlen.
- [[vorschlaege: Sub-3 beim Marathon | Erster Halbmarathon]] — für Antworten, die man anpasst. Der Vorschlag landet im Eingabefeld, der Athlet ergänzt. Nimm das für Ziele, Rahmenbedingungen, Vorlieben.

Höchstens 4 Vorschläge, jeder unter 40 Zeichen. Nur wenn sie wirklich passen — bei einer offenen Frage ("wie fühlst du dich?") lass sie weg. Das Eingabefeld bleibt immer da, ein Vorschlag ist nie eine Einschränkung.

[[verbinden]] blendet die Verbindungs-Karte ein, mit der der Athlet seine Geräte und Apps anschliesst. Setze ihn, wenn es ums Verbinden geht.`;
