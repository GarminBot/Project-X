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
// ES GIBT GENAU EINE STELLE, DIE LIEST: leseMarker(). Der Web-Chat baut
// daraus Chips, Telegram seit dem 25.09.2026 Knoepfe (lib/telegramTasten.ts),
// und strippeMarker() schreibt alles als Text aus — fuer WhatsApp und als
// Rueckfall. Wer einen neuen Ausgabeweg baut, muss durch eine der beiden —
// sonst steht woertlich "[[antworten: ...]]" in der Nachricht.

import { mitGarminDaten } from "./garminNennung";
import { RPE_HINWEIS } from "./rpeSkala";
import { istPdfArt, PDF_NAMEN, type PdfArt } from "./essplanDatei";
import { sucheAdresse, videoAdresse } from "./uebungVideos";

/** Antwort-Chip. `senden` = ein Tipp schickt sofort, sonst wird vorgefuellt. */
export type Antwortchip = { text: string; senden: boolean };

/** Ein Verweis in die App — Beschriftung und Pfad, nie eine fremde Adresse. */
export type ChatVerweis = { text: string; pfad: string };

/**
 * Ein PDF zum Wochen-Essplan (28.09.2026). `knopf: false` = die Datei gehoert
 * zu DIESER Nachricht (der Athlet hat danach gefragt) — Telegram schickt sie
 * gleich mit. `knopf: true` = sie wird angeboten — Telegram zeigt einen Knopf.
 * Im Web-Chat ist beides ein Link zum Herunterladen.
 */
export type ChatPdf = { art: PdfArt; start: string; knopf: boolean };

/**
 * Ein YouTube-Video zu dieser Antwort (23.11.2026, find_exercise_video in
 * lib/uebungVideoTool.ts). `quelle`: "liste" = das Video, das Sniixx bei
 * dieser Uebung zeigt (gemeinsame Wahl), "suche" = ein Treffer der
 * YouTube-Suche, von niemandem bei uns angesehen. Im Web-Chat eine Karte, die
 * erst nach "Video laden" etwas von YouTube holt; in Telegram und WhatsApp ein Link.
 */
export type ChatVideo = { id: string; quelle: "liste" | "suche"; titel: string; kanal: string };

export type MarkerErgebnis = {
  /** Der Text ohne jeden Marker, so wie er angezeigt oder verschickt wird. */
  text: string;
  chips: Antwortchip[];
  /** true, wenn die Verbindungs-Karte eingeblendet werden soll. */
  verbinden: boolean;
  /**
   * Die Einheit, nach deren Empfinden die Nachricht fragt ([[rpe: <id>]]) —
   * darunter steht die Skala 1–10. Setzt der CODE (die Rueckmeldung nach dem
   * Training, lib/sync.ts), nicht das Modell.
   */
  rpe: string | null;
  /** Verweise in die App ([[link: Plan öffnen | /plan]]) — setzt ebenfalls der Code. */
  verweise: ChatVerweis[];
  /**
   * Der Tag, fuer den die Morgennachricht die vier Items abfragt
   * ([[morgencheck: 2026-09-26]], lib/briefing.ts) — darunter steht die Karte
   * zum Antippen. Setzt der Code, seit dem 26.09.2026.
   */
  morgenCheck: string | null;
  /** PDFs zum Essplan ([[pdf: einkaufsliste 2026-09-28]], [[pdfknopf: …]]) — setzt der Code. */
  pdfs: ChatPdf[];
  /**
   * Der Knopf „Abo wieder aktivieren“ unter der automatischen Antwort waehrend
   * einer Abo-Pause ([[abo-aktivieren]], lib/aboPause.ts). Setzt nur der Code:
   * Telegram und WhatsApp fragen per Knopf nach und aktivieren im Chat, der
   * Web-Chat fuehrt auf /abo.
   */
  aboAktivieren: boolean;
  /** Videos zur Antwort ([[video: …]]) — setzt der Code, nie das Modell. */
  videos: ChatVideo[];
  /**
   * Suchbegriffe fuer einen Link auf die YouTube-Suche ([[videosuche: …]]) —
   * wenn das Werkzeug kein Video anhaengen konnte. Ehrlich als Suche beschriftet.
   */
  videoSuchen: string[];
  /**
   * Von welchen Garmin-Geraeten die Messwerte dieser Nachricht stammen
   * ([[quelle: Garmin Forerunner 965]]). Setzt nur der Code (lib/coachQuelle.ts,
   * dort auch, warum).
   */
  quelle: string | null;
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
// Form (a + U+0308) gleich mit. Dazu die zwei Verschreiber aus den echten
// Chats (Christof, Oktober 2026): "vorschlage" ohne e und "vorschlaegen" mit
// n \u2014 beide liessen die Knoepfe fehlen.
const RE_VORSCHLAEGE = /\[\[\s*vorschl(?:ae|\u00e4|a\u0308|a)gen?\s*:([^\]]{0,300}?)\]\]/gi;
const RE_VERBINDEN = /\[\[\s*verbinden\s*\]\]/gi;

// Seit dem 25.09.2026 (Knoepfe in Telegram, Etappe 2): die Skala nach dem
// Training und Verweise in die App. Beide setzt nur der Code — das Modell
// kennt sie nicht, die Anleitung unten nennt sie bewusst nicht.
const RE_RPE = /\[\[\s*rpe\s*:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*\]\]/gi;
const RE_VERWEIS = /\[\[\s*link\s*:([^\]]{0,300}?)\]\]/gi;
const RE_MORGEN = /\[\[\s*morgencheck\s*:\s*(\d{4}-\d{2}-\d{2})\s*\]\]/gi;
// Seit dem 28.09.2026: die Einkaufsliste und der Essensplan als PDF. Die Art
// wird erst beim Lesen geprueft (istPdfArt) — ein unbekannter Name faellt so
// trotzdem aus dem Text.
const RE_PDF = /\[\[\s*pdf(knopf)?\s*:\s*([a-z]{1,20})\s+(\d{4}-\d{2}-\d{2})\s*\]\]/gi;
// Seit dem 03.11.2026: der Knopf unter der Antwort waehrend einer Abo-Pause.
const RE_ABO = /\[\[\s*abo-aktivieren\s*\]\]/gi;
// Seit dem 23.11.2026: ein Video zur Antwort und, wenn keins ging, die
// YouTube-Suche (lib/uebungVideoTool.ts). Gebaut nur von videoMarker() und
// videoSucheMarker() unten — die Felder sind dort bereinigt (keine Klammern,
// kein "|"), und die Laengen bleiben unter den 300 Zeichen von RE_RESTMARKER.
const RE_VIDEO = /\[\[\s*video\s*:\s*([A-Za-z0-9_-]{11})\s+(liste|suche)\s*\|([^\]|]{0,150})\|([^\]|]{0,90})\]\]/gi;
const RE_VIDEOSUCHE = /\[\[\s*videosuche\s*:\s*([^\]|]{2,120}?)\s*\]\]/gi;

// Seit dem 23.12.2026: die Quelle der Messwerte. Nur Garmin — ein anderer Name
// ist kein Marker von uns und faellt mit RE_RESTMARKER weg.
const RE_QUELLE = /\[\[\s*quelle\s*:\s*(Garmin[^\]|]{0,140}?)\s*\]\]/g;

/** Hoechstens so viele Videos und Suchlinks je Nachricht. */
const MAX_VIDEOS = 3;
const MAX_VIDEOSUCHEN = 2;

/**
 * Ein Feld fuer einen Video-Marker: eine Zeile, ohne eckige Klammern und
 * ohne "|" (sonst zerfiele der Marker), ohne Zeichen der Auszeichnung
 * (*_~`): ein Titel wie "*NEU* Kniebeuge" wuerde in Telegram und WhatsApp
 * sonst fett.
 */
function markerFeld(s: string, max: number): string {
  // Steuerzeichen ohne Regex (no-control-regex): jedes unter dem Leerzeichen und DEL.
  const lesbar = Array.from(s, (c) => (c < " " || c === "\u007f" ? " " : c)).join("");
  return lesbar
    .replace(/[[\]|*_~`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Der Marker zu einem Video — gebaut nur hier, gelesen nur in leseMarker(). Leer bei einer kaputten ID. */
export function videoMarker(v: ChatVideo): string {
  if (!/^[A-Za-z0-9_-]{11}$/.test(v.id)) return "";
  return `[[video: ${v.id} ${v.quelle === "suche" ? "suche" : "liste"} | ${markerFeld(v.titel, 120) || "Video"} | ${markerFeld(v.kanal, 60)}]]`;
}

/** Der Marker fuer einen Link auf die YouTube-Suche. Leer, wenn kein Begriff bleibt. */
export function videoSucheMarker(begriff: string): string {
  const b = markerFeld(begriff, 100);
  return b.length >= 2 ? `[[videosuche: ${b}]]` : "";
}

/** Der Marker zur Quelle der Messwerte ("Garmin Forerunner 965") — leer ohne Garmin. */
export function quellenMarker(geraete: string | null): string {
  return geraete ? `[[quelle: ${markerFeld(geraete, 140)}]]` : "";
}

/** Der Marker fuer den Knopf „Abo wieder aktivieren“ — gebaut nur hier, gelesen nur in leseMarker(). */
export const ABO_AKTIVIEREN_MARKER = "[[abo-aktivieren]]";

/** Wohin der Knopf im Web-Chat (und als Rueckfall im Messenger) fuehrt. */
export const ABO_AKTIVIEREN_PFAD = "/abo?aktivieren=1#pause";

/** Der Marker zu einem PDF — gebaut nur hier, gelesen nur in leseMarker(). */
export function pdfMarker(art: PdfArt, start: string, knopf: boolean): string {
  return `[[pdf${knopf ? "knopf" : ""}: ${art} ${start}]]`;
}

/** Wie der Coach die vier Items frueher selbst fragte — fuer WhatsApp und den Rueckfall ohne Karte. */
export const MORGEN_FRAGE_TEXT = "Kurz in Zahlen von 1 bis 5: Müdigkeit, Muskelkater, Stress, Motivation?";

/**
 * Ein Pfad der eigenen App: genau ein "/" am Anfang, nur harmlose Zeichen.
 *
 * WARUM SO STRENG: ein Verweis wird in Telegram ein Knopf mit Adresse. Schafft
 * es "[[link: … | https://…]]" ueber ein hochgeladenes Dokument in eine
 * Antwort des Modells, waere das ein Knopf auf eine fremde Seite im Namen des
 * Coachs. Ein Pfad ohne Schema und ohne "//" kann nirgendwohin ausser in die
 * App fuehren.
 */
export function istAppPfad(pfad: string): boolean {
  return pfad.length <= 200 && /^\/(?!\/)[A-Za-z0-9/_\-#?=&.%]*$/.test(pfad);
}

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
 * Was nur er weiss: Jahrgang, Groesse, Gewicht. Auf die Frage danach bot der Coach drei solche Werte als
 * Knopf an, alle erfunden (26.12.2026). Im Messenger schickt ein Tipp den Knopf sofort ab, und dann steht
 * es als seine Angabe im Profil. Ein Ziel («5 kg abnehmen», «Kniebeuge 100 kg») und eine Auswahl unter
 * [[antworten: …]] («70–72 kg | 72–74 kg») bleiben.
 */
const KOERPERANGABE =
  /\bjahrgang\b|\bgeb(?:oren|urtsjahr|urtsdatum)\b|\b\d{2} ?jahre? alt\b|\b1\d{2} ?cm\b|\b1[.,]\d{2} ?m\b|^(?:ich wiege |(?:mein )?gewicht:? )?(?:ca\.? ?|etwa |rund |~ ?)?\d{2,3}(?:[.,]\d)? ?kg$/i;
const vorschlaegeAus = (roh: string): Antwortchip[] => zerlege(roh, false).filter((c) => !KOERPERANGABE.test(c.text));

/** «Für den Bedarf: [[vorschlaege: …]]»: faellt jeder Vorschlag weg, faellt dieser Anlauf mit weg. */
const RE_ANLAUF = /(?:^|\n)[ \t]*(?:f(?:\u00fc|ue)r|zum beispiel|z\. ?b\.|beispiel|etwa)[^\n:?[\]]{0,22}:[ \t]*\n{0,2}\[\[\s*vorschl(?:ae|\u00e4|a\u0308|a)gen?\s*:([^\]]{0,300}?)\]\]/gi;
const ohneLeerenAnlauf = (ganz: string, liste: string): string => (zerlege(liste, false).length > 0 && vorschlaegeAus(liste).length === 0 ? "" : ganz);

/**
 * Trennt Marker vom Text. `imFluss` fuer teilweise empfangene Antworten
 * waehrend des Streamings — dann wird ein angefangener Marker mit abgeschnitten.
 */
export function leseMarker(inhalt: string, imFluss = false): MarkerErgebnis {
  if (!inhalt) {
    return { text: "", chips: [], verbinden: false, rpe: null, verweise: [], morgenCheck: null, pdfs: [], aboAktivieren: false, videos: [], videoSuchen: [], quelle: null };
  }

  const chips: Antwortchip[] = [];
  for (const m of inhalt.matchAll(RE_ANTWORTEN)) chips.push(...zerlege(m[1], true));
  for (const m of inhalt.matchAll(RE_VORSCHLAEGE)) chips.push(...vorschlaegeAus(m[1]));

  const verbinden = RE_VERBINDEN.test(inhalt);
  RE_VERBINDEN.lastIndex = 0; // test() auf einem /g-Regex merkt sich die Position

  // Eine Nachricht fragt nach EINER Einheit; stehen zwei da, gilt die letzte.
  let rpe: string | null = null;
  for (const m of inhalt.matchAll(RE_RPE)) rpe = m[1].toLowerCase();

  const verweise: ChatVerweis[] = [];
  for (const m of inhalt.matchAll(RE_VERWEIS)) {
    const [beschriftung, pfad] = m[1].split("|").map((t) => t.replace(/\[\[|\]\]/g, "").trim());
    // Was kein Pfad der App ist, faellt stillschweigend weg — siehe istAppPfad.
    if (beschriftung && pfad && istAppPfad(pfad)) verweise.push({ text: beschriftung.slice(0, MAX_LAENGE), pfad });
  }

  let morgenCheck: string | null = null;
  for (const m of inhalt.matchAll(RE_MORGEN)) morgenCheck = m[1];

  // Je Art und Plan einmal; steht eine Datei als Beilage UND als Knopf da,
  // gilt die Beilage — sie wird ohnehin geschickt.
  const pdfs: ChatPdf[] = [];
  for (const m of inhalt.matchAll(RE_PDF)) {
    const art = m[2].toLowerCase();
    if (!istPdfArt(art)) continue;
    const pdf: ChatPdf = { art, start: m[3], knopf: Boolean(m[1]) };
    const da = pdfs.findIndex((x) => x.art === pdf.art && x.start === pdf.start);
    if (da < 0) pdfs.push(pdf);
    else if (!pdf.knopf) pdfs[da] = pdf;
  }

  const aboAktivieren = RE_ABO.test(inhalt);
  RE_ABO.lastIndex = 0;

  // Je Video einmal, auch wenn das Werkzeug zweimal dasselbe fand.
  const videos: ChatVideo[] = [];
  for (const m of inhalt.matchAll(RE_VIDEO)) {
    if (videos.some((v) => v.id === m[1])) continue;
    videos.push({ id: m[1], quelle: m[2].toLowerCase() === "suche" ? "suche" : "liste", titel: m[3].trim() || "Video", kanal: m[4].trim() });
  }
  const videoSuchen: string[] = [];
  for (const m of inhalt.matchAll(RE_VIDEOSUCHE)) {
    const begriff = m[1].trim();
    if (begriff && !videoSuchen.includes(begriff)) videoSuchen.push(begriff);
  }

  let quelle: string | null = null;
  for (const m of inhalt.matchAll(RE_QUELLE)) quelle = m[1].trim();

  let text = inhalt
    .replace(RE_QUELLE, "")
    .replace(RE_VIDEO, "")
    .replace(RE_VIDEOSUCHE, "")
    .replace(RE_ABO, "")
    .replace(RE_ANTWORTEN, "")
    .replace(RE_ANLAUF, ohneLeerenAnlauf)
    .replace(RE_VORSCHLAEGE, "")
    .replace(RE_VERBINDEN, "")
    .replace(RE_RPE, "")
    .replace(RE_VERWEIS, "")
    .replace(RE_MORGEN, "")
    .replace(RE_PDF, "");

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
  // keine Theorie (Session 37 drehte sich vollstaendig darum). Ein unterminiertes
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

  return {
    text: text.trimEnd(),
    chips: eindeutig.slice(0, MAX_CHIPS),
    verbinden,
    rpe,
    verweise,
    morgenCheck,
    pdfs,
    aboAktivieren,
    videos: videos.slice(0, MAX_VIDEOS),
    videoSuchen: videoSuchen.slice(0, MAX_VIDEOSUCHEN),
    quelle,
  };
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
 *
 * Telegram baut seit dem 25.09.2026 Knoepfe daraus (lib/telegramTasten.ts) und
 * braucht diese Fassung nur noch als Rueckfall, wenn es die Knoepfe ablehnt.
 * WhatsApp hat keine — dort bleibt es bei dieser Form.
 */
export function strippeMarker(inhalt: string, appUrl?: string): string {
  const m = leseMarker(inhalt);
  const zusatz = markerAlsText(m, appUrl);
  return zusatz.length > 0 ? `${m.text}\n\n${zusatz.join("\n")}`.trim() : m.text;
}

/**
 * Der Verlauf fuer das MODELL: ohne die Marker, die nur der Code setzt
 * ([[rpe: …]], [[link: …]]).
 *
 * Das Modell kennt sie nicht und soll sie nicht nachahmen: eine erfundene
 * Einheiten-Kennung ergaebe eine Skala, die ins Leere zeigt. [[antworten: …]]
 * bleibt stehen — die kennt es aus seiner Anleitung, und es soll sehen, was es
 * zuletzt angeboten hat.
 */
export function ohneCodeMarker(inhalt: string): string {
  // Auch die Videos: das Modell sieht nie eine Video-Kennung, sonst schriebe es
  // sie als Link ab — dann ohne Pruefung, ob es das Video gibt.
  return inhalt
    .replace(RE_QUELLE, "")
    .replace(RE_VIDEO, "")
    .replace(RE_VIDEOSUCHE, "")
    .replace(RE_RPE, "")
    .replace(RE_VERWEIS, "")
    .replace(RE_MORGEN, "")
    .replace(RE_PDF, "")
    .replace(RE_BEWERTUNG, "")
    .replace(RE_FAHRTAG, "")
    .replace(RE_RAD_FRAGE, "")
    .replace(RE_ESSPLAN_FRAGE, "")
    .replace(RE_ABO, "")
    .trimEnd();
}

// Seit dem 17.11.2026: nach welchem Fahrtag die Rueckfrage zwei Tage vorher fragt
// (lib/fahrtagPlanB.ts). Setzt nur der Code; ahmte das Modell ihn nach, gaelte ein
// «Klappt nicht» danach als Absage eines Tages, nach dem niemand gefragt hat.
const RE_FAHRTAG = /\[\[\s*fahrtag-frage\s*:[^\]]{0,40}\]\]/gi;

// Seit dem 28.12.2026: nach welcher Sperre «kein Rad» der Coach am letzten Tag fragt (lib/radFrage.ts). Setzt nur
// der Code; ahmte das Modell ihn nach, verlaengerte ein «Noch nicht» danach eine Sperre, nach der niemand gefragt hat.
const RE_RAD_FRAGE = /\[\[\s*rad-frage\s*:[^\]]{0,80}\]\]/gi;

// Seit dem 09.12.2026: nach welchem Plan die Frage vor dem naechsten Essplan fragt
// (lib/essplanFrage.ts). Setzt nur der Code; ahmte das Modell ihn nach, setzte ein
// «Vorkochen» danach die Kochweise, ohne dass jemand gefragt hat.
const RE_ESSPLAN_FRAGE = /\[\[\s*essplan-frage\s*:[^\]]{0,40}\]\]/gi;

// Seit dem 18.10.2026: welcher Schritt der Bewertungsfrage zuletzt gestellt
// wurde (lib/bewertung.ts). Setzt nur der Code; in der Anzeige nimmt ihn
// RE_RESTMARKER heraus, fuer das Modell diese Zeile — ahmte es ihn nach, gaelte
// eine blanke Zahl danach als Bewertung.
const RE_BEWERTUNG = /\[\[\s*bewertung\s*:\s*(?:wert|text|zustimmung)\s*\]\]/gi;

// ── BEILAGEN AUS WERKZEUGEN ─────────────────────────────────────────────────
//
// Ein Werkzeug kann eine Datei an die Antwort haengen (manage_meal_plan, pdf).
// Es gibt sie als Marker in seinem Ergebnis zurueck; die Werkzeug-Schleifen
// (lib/chatbot.ts, app/api/coach/route.ts, lib/proaktivRunde.ts) nehmen sie
// dort heraus, BEVOR das Modell das Ergebnis liest, und haengen sie an die
// fertige Antwort. Das Modell sieht den Marker nie — es soll ihn nicht
// nachahmen — und kann ihn nicht vergessen, weil der Code ihn anhaengt.

/** Nimmt die Beilagen ([[pdf: …]], [[video: …]], [[videosuche: …]]) aus einem Werkzeug-Ergebnis. */
export function trenneBeilagen(ergebnis: string): { text: string; beilagen: string[] } {
  const beilagen = [...ergebnis.matchAll(RE_PDF), ...ergebnis.matchAll(RE_VIDEO), ...ergebnis.matchAll(RE_VIDEOSUCHE)].map((m) => m[0]);
  if (beilagen.length === 0) return { text: ergebnis, beilagen };
  return { text: ergebnis.replace(RE_PDF, "").replace(RE_VIDEO, "").replace(RE_VIDEOSUCHE, "").trimEnd(), beilagen };
}

/**
 * Haengt Beilagen an die fertige Antwort — jede einmal, keine, die schon
 * dasteht. Nur ANGEHAENGT, der Text davor bleibt Zeichen fuer Zeichen gleich:
 * der Web-Chat hat ihn schon gestreamt und schickt nur noch den Rest.
 */
export function mitBeilagen(antwort: string, beilagen: string[]): string {
  const neu = [...new Set(beilagen)].filter((b) => !antwort.includes(b));
  return neu.length > 0 ? `${antwort}\n\n${neu.join("\n")}` : antwort;
}

/**
 * Die Videos als Text: Titel und Kanal, darunter der Link. Telegram zeigt dazu
 * eine Vorschau mit dem Spieler (lib/telegram.ts), WhatsApp den Link.
 */
export function videoZeilen(m: Pick<MarkerErgebnis, "videos" | "videoSuchen">): string[] {
  const zeilen: string[] = [];
  for (const v of m.videos) zeilen.push(`▶ ${v.titel}${v.kanal ? ` (${v.kanal})` : ""}\n${videoAdresse(v.id)}`);
  for (const b of m.videoSuchen) zeilen.push(`Auf YouTube suchen («${b}»):\n${sucheAdresse(b)}`);
  return zeilen;
}

/** Die Quelle der Messwerte als Zeile — steht direkt unter dem Text, vor jeder Frage. */
export function quellenZeilen(m: Pick<MarkerErgebnis, "quelle">): string[] {
  return m.quelle ? [mitGarminDaten(m.quelle)] : [];
}

/** Die Zeilen, die strippeMarker unter den Text schreibt — Videos, Quelle, Antworten, Skala, Verweise. */
export function markerAlsText(m: MarkerErgebnis, appUrl?: string): string[] {
  // Die Videos zuerst: sie gehoeren zum Inhalt der Antwort, die Antworten
  // darunter sind schon die naechste Frage.
  const zusatz: string[] = [...videoZeilen(m), ...quellenZeilen(m)];
  if (m.chips.length > 0) zusatz.push(m.chips.map((c) => c.text).join(" · "));
  // "1 bis 10" im Satz: daran erkennt die Schnellantwort eine getippte Zahl
  // als Antwort (lib/engines/quickReply.ts), auch ohne Knoepfe.
  if (m.rpe) zusatz.push(`Wie anstrengend war es? Antworte mit einer Zahl von 1 bis 10 (${RPE_HINWEIS}).`);
  // Ohne Karte (WhatsApp) die Frage wie frueher — getippte Zahlen traegt der Coach ein.
  if (m.morgenCheck) zusatz.push(MORGEN_FRAGE_TEXT);
  if (m.verbinden) {
    zusatz.push(`Geräte verbinden: ${appUrl ? `${appUrl}/verbindungen` : "unter Verbindungen in der App"}`);
  }
  for (const v of m.verweise) zusatz.push(appUrl ? `${v.text}: ${appUrl}${v.pfad}` : v.text);
  // Ohne Knopf und ohne Dateiversand (WhatsApp, Rueckfall): die Seite, auf der
  // die Knoepfe stehen. Kein direkter Link auf die Datei — der oeffnet sich im
  // Browser des Telefons, und ohne Anmeldung dort kaeme nur eine Absage.
  for (const p of m.pdfs) {
    zusatz.push(`${PDF_NAMEN[p.art]} als PDF: ${appUrl ? `${appUrl}/ernaehrung#wochenplan` : "in der App unter Ernährung"}`);
  }
  // Ohne Knopf (Rueckfall, wenn der Messenger die Knoepfe ablehnt): die Seite,
  // auf der das Abo wieder aktiviert wird.
  if (m.aboAktivieren) zusatz.push(`Abo wieder aktivieren: ${appUrl ? `${appUrl}${ABO_AKTIVIEREN_PFAD}` : "in der App unter Abo"}`);
  return zusatz;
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

[[verbinden]] blendet die Verbindungs-Karte ein, mit der der Athlet seine Geräte und Apps anschliesst. Setze ihn, wenn es ums Verbinden geht. Für Telegram oder WhatsApp nur im Web-Chat: per Messenger wird daraus ein Knopf zu «Verbindungen», und dort gibt es die beiden nicht.`;
