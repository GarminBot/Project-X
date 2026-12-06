// Bewertungen von 1 bis 5 — die REGELN. Rein: kein Netz, keine Datenbank.
//
// Entscheid des Inhabers (18.10.2026): nach 14 Tagen einmal fragen, per
// Telegram oder WhatsApp mit Schnellauswahl; eine getippte Zahl zaehlt genauso;
// freiwillig ein kurzer Text dazu („bei der Rezension soll auch moeglich sein,
// einen kurzen Text als Rueckmeldung zu schreiben“); auf sniixx.com erst nach
// seiner Freigabe im Marketing-Bot. Der Schnitt auf der Website zaehlt ALLE
// Bewertungen (Entscheid 18.10.2026) — die Freigabe entscheidet nur ueber die
// einzelne Stimme mit Text und Namen.
//
// Der Ablauf (fragen, Antwort aufnehmen, melden, veroeffentlichen) steht in
// lib/bewertungAblauf.ts, die Datenbank in lib/bewertungRepo.ts.
//
// ── WARUM DIE ANTWORT-KNOEPFE UND KEINE EIGENEN ─────────────────────────────
// Die Frage traegt die gewoehnlichen Antwort-Chips ([[antworten: 1 | … | 5]]).
// Telegram macht daraus Knoepfe, WhatsApp eine Auswahlliste, der Web-Chat
// Chips — und JEDER Tipp kommt als Text zurueck, genau wie eine getippte Zahl.
// Damit gibt es EINEN Weg, der die Antwort liest (leseBewertung), egal ob
// getippt oder getippt-auf-Knopf, egal welcher Kanal. Welche Frage zuletzt
// gestellt wurde, sagt ein Marker ([[bewertung: wert|text|zustimmung]]), den
// leseMarker (lib/chatMarker.ts) wie jeden unbekannten Marker aus dem Text
// nimmt — er erscheint nirgends, steht aber im gespeicherten Verlauf.

import { hatAdminZugang } from "./rollen";

export const BEWERTUNG_NACH_TAGEN = 14;
/** Gefragt wird zwischen 12 und 20 Uhr Ortszeit — nie vor dem Morgentraining, nie in die Nacht. */
export const FRAGE_AB_MIN = 12 * 60;
export const FRAGE_BIS_MIN = 20 * 60;
/** So lange gilt eine eindeutige Form („4/5“, „4 Sterne“) noch als Antwort, auch wenn inzwischen anderes kam. */
export const OFFEN_TAGE = 14;
/** So lange nach der Frage nach einem Satz gilt die naechste Nachricht als dieser Satz. */
export const TEXT_FENSTER_MIN = 120;
/** Ohne Antwort auf die Zustimmung wird der Inhaber nach so vielen Stunden trotzdem informiert (ohne Knopf). */
export const MELDEN_SPAETESTENS_STUNDEN = 24;
export const TEXT_MAX = 600;
/** Auf der Website erscheint der Abschnitt erst ab so vielen Bewertungen — „5.0 aus 1“ sagt nichts. */
export const WEBSITE_MINDESTENS = 3;
/**
 * Hoechstens so viele einzelne Stimmen gehen auf die Website (die neusten).
 * Seit dem 19.10.2026 zeigt /bewertungen alle („zu den ganzen bewertungen mit
 * text“), die Startseite die neusten sechs (site/app/page.tsx) — die Grenze
 * haelt nur die Datei in vernuenftiger Groesse.
 */
export const WEBSITE_STIMMEN_MAX = 100;

export type Schritt = "wert" | "text" | "zustimmung";
export type Zustimmung = "vorname" | "anonym" | "nein";

/** Die Beschriftung der drei Knoepfe — kurz genug fuer WhatsApp (hoechstens 20 Zeichen). */
export const ZUSTIMMUNG_KNOPF: Record<Zustimmung, string> = {
  vorname: "Mit Vornamen",
  anonym: "Ohne Namen",
  nein: "Nicht zeigen",
};
export const OHNE_TEXT_KNOPF = "Ohne Text";

const marker = (s: Schritt) => `[[bewertung: ${s}]]`;
const RE_SCHRITT = /\[\[\s*bewertung\s*:\s*(wert|text|zustimmung)\s*\]\]/i;

/** Nach welchem Schritt fragt diese (gespeicherte) Coach-Nachricht — oder null. */
export function bewertungsSchritt(nachricht: string | null | undefined): Schritt | null {
  const m = RE_SCHRITT.exec(nachricht ?? "");
  return m ? (m[1].toLowerCase() as Schritt) : null;
}

// ── DIE TEXTE ───────────────────────────────────────────────────────────────

/**
 * „seit zwei Wochen“ — bestehende Konten werden spaeter gefragt, vorgemerkte
 * (frageLage `vorgemerkt`) frueher; dann stimmt „zwei Wochen“ nicht.
 */
export function seitText(tage: number): string {
  if (tage < 7) return "seit ein paar Tagen";
  if (tage < 14) return "seit einer Woche";
  if (tage < 21) return "seit zwei Wochen";
  if (tage < 60) return "seit ein paar Wochen";
  return "seit ein paar Monaten";
}

/** Die Frage. Fester Text, kein Modell — sie soll bei allen gleich lauten. */
export function frageText(tageSeitEinrichtung: number): string {
  return [
    `Kurze Frage in eigener Sache: Du trainierst ${seitText(tageSeitEinrichtung)} mit Sniixx. Wie zufrieden bist du bis jetzt?`,
    "",
    "Tipp eine Zahl von 1 bis 5 — 1 heisst gar nicht, 5 sehr. Oder schreib die Zahl mit ein paar Worten dazu.",
    "",
    "[[antworten: 1 | 2 | 3 | 4 | 5]]",
    marker("wert"),
  ].join("\n");
}

/** Nach einer Zahl ohne Text: der Satz dazu, freiwillig. */
export function textFrage(wert: number): string {
  return [
    `Danke für deine ${wert}! Magst du in ein, zwei Sätzen sagen, was dir gefällt oder was fehlt? Schreib es einfach — oder tipp auf «${OHNE_TEXT_KNOPF}».`,
    "",
    `[[antworten: ${OHNE_TEXT_KNOPF}]]`,
    marker("text"),
  ].join("\n");
}

/** Ob und wie sie auf sniixx.com erscheinen darf. */
export function zustimmungsFrage(mitText: boolean): string {
  return [
    `Danke! Darf deine Bewertung${mitText ? " mit deinem Text" : ""} auf sniixx.com erscheinen? Wir lesen sie vorher. Zurücknehmen kannst du das jederzeit in der App unter «Mehr» → «Profil».`,
    "",
    `[[antworten: ${ZUSTIMMUNG_KNOPF.vorname} | ${ZUSTIMMUNG_KNOPF.anonym} | ${ZUSTIMMUNG_KNOPF.nein}]]`,
    marker("zustimmung"),
  ].join("\n");
}

/** Wie man nach dem Abschluss noch etwas ergaenzt — dieselbe Form liest leseErgaenzung. */
export const ERGAENZEN_HINWEIS = "Fällt dir noch etwas ein, schreib einfach «Zur Bewertung: …».";

export function dankText(z: Zustimmung): string {
  if (z === "vorname") return `Danke dir! Deine Bewertung erscheint mit deinem Vornamen auf sniixx.com, sobald wir sie gelesen haben. ${ERGAENZEN_HINWEIS}`;
  if (z === "anonym") return `Danke dir! Deine Bewertung erscheint ohne Namen auf sniixx.com, sobald wir sie gelesen haben. ${ERGAENZEN_HINWEIS}`;
  return `Danke dir! Deine Bewertung erscheint nicht einzeln auf der Website — sie zählt nur im Durchschnitt mit. ${ERGAENZEN_HINWEIS}`;
}

/**
 * Team und Familie (istInsider), nur auf Wunsch des Inhabers gefragt: keine
 * Frage nach der Zustimmung — ihre Bewertung erscheint nie und zaehlt nie,
 * eine Wahl „Mit Vornamen“ waere ein Versprechen, das nie eingeloest wird.
 */
export function dankTextTeam(): string {
  return `Danke dir! Bewertungen aus Team und Familie erscheinen nicht auf sniixx.com und zählen nicht im Durchschnitt — deine bleibt bei uns. ${ERGAENZEN_HINWEIS}`;
}

/** Nach einer Ergaenzung: was jetzt dasteht, Wort fuer Wort — damit niemand glaubt, es stehe mehr da. */
export function ergaenztText(text: string, z: string | null, team = false): string {
  const weiter = team ? "Sie bleibt bei uns." : darfErscheinen(z) ? "Wir lesen sie, bevor sie erscheint." : "Sie bleibt bei uns und zählt im Durchschnitt mit.";
  return `Ergänzt. So steht deine Bewertung jetzt: «${text}» ${weiter}`;
}

/** Ergaenzen geht nur, solange der Inhaber noch nicht entschieden hat — sonst erschiene Ungelesenes. */
export const ERGAENZEN_ZU_SPAET =
  "Deine Bewertung ist schon gelesen und entschieden — ergänzen geht jetzt nicht mehr. In deinem Profil kannst du sie zurücknehmen oder löschen.";

// Was nach der Ergaenzung als Inhalt uebrig bleiben muss: ein paar Woerter, keine Anweisung.
const istInhalt = (s: string) => s.split(/\s+/).filter((w) => /[a-zäöüß]{2}/i.test(w)).length >= 3 && !/bewertung|rezension/i.test(s);

/**
 * Ein Satz, den der Athlet NACH dem Abschluss zur Bewertung hinzufuegen will
 * (seit dem 18.10.2026 — die erste echte Bewertung endete mit „Top Trainer …
 * bitte auch noch zur Bewertung hinzufuegen“, der Coach bestaetigte es, und
 * gespeichert war nichts). Drei Formen: „Zur Bewertung: …“, „Ergaenze meine
 * Bewertung: …“ und „… bitte auch noch zur Bewertung hinzufuegen“.
 * Gibt den Satz zurueck — ohne die Anweisung — oder null.
 */
export function leseErgaenzung(roh: string): string | null {
  const t = roh.replace(/\s+/g, " ").trim();
  if (!t || t.length > TEXT_MAX + 80 || !/bewertung|rezension/i.test(t)) return null;
  const formen: RegExp[] = [
    /^(?:bitte\s+)?(?:noch\s+)?(?:zur|zu\s+meiner|für\s+die|fuer\s+die|in\s+die)\s+(?:bewertung|rezension)\s*(?:hinzufügen|hinzufuegen|ergänzen|ergaenzen|dazu)?\s*[:\-–—]\s*(.+)$/i,
    /^(?:bitte\s+)?(?:ergänze|ergaenze|ergänz|ergaenz)\s+(?:(?:bitte|noch|meine|die)\s+)*(?:bewertung|rezension)\s*(?:um|mit)?\s*[:\-–—]?\s*(.+)$/i,
    /^(.+?)[\s,;:.!\-–—]*(?:und\s+)?(?:bitte\s+)?(?:das\s+|dies\s+|den\s+satz\s+)?(?:auch\s+)?(?:noch\s+)?(?:zur|zu\s+meiner|zu\s+der|in\s+meine|in\s+die|bei\s+meiner|bei\s+der)\s+(?:bewertung|rezension)\s+(?:hinzu\s*fügen|hinzufügen|hinzufuegen|ergänzen|ergaenzen|dazu\s*(?:nehmen|schreiben|fügen|fuegen)?|anfügen|anfuegen|aufnehmen|mitnehmen|nehmen)(?:\s+bitte)?[\s.!]*$/i,
  ];
  for (const re of formen) {
    const m = re.exec(t);
    const satz = m?.[1]?.trim().replace(/^[\s,;:\-–—]+|[\s,;:\-–—]+$/g, "");
    if (satz && istInhalt(satz)) return satz.slice(0, TEXT_MAX);
  }
  return null;
}

/** Eine Antwort, die keine ganze Zahl von 1 bis 5 ist: nachfragen, nichts speichern. */
export function unklarText(l: { grund: "halb" | "skala"; zwischen?: [number, number] }): string {
  if (l.grund === "halb" && l.zwischen) {
    const [a, b] = l.zwischen;
    return [`Ganze Zahlen bitte — eher eine ${a} oder eine ${b}?`, "", `[[antworten: ${a} | ${b}]]`, marker("wert")].join("\n");
  }
  return ["Die Skala geht von 1 bis 5 — welche Zahl passt?", "", "[[antworten: 1 | 2 | 3 | 4 | 5]]", marker("wert")].join("\n");
}

// ── DIE ANTWORT LESEN ───────────────────────────────────────────────────────

export type BewertungsLesung =
  | { art: "wert"; wert: number; text: string | null }
  | { art: "unklar"; grund: "halb" | "skala"; zwischen?: [number, number] }
  | null;

const ZAHLWORT: Record<string, number> = { eins: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, fuenf: 5 };

/**
 * Was hinter einer Zahl steht und sie zur MESSUNG macht („5 km“, „4x“, „3 Sätze“).
 * Mit (?![a-zäöüß]) statt \b: neben einem Umlaut ist \b eine Grenze, „3 Sätze“
 * passte sonst als „3 S“ (siehe Speicher „Regex: Umlaut und Wortgrenze“).
 */
const EINHEIT =
  /^\s*(?:km|k|m|min|minuten?|h|std|stunden?|x|mal|kg|%|°|sek|s|sekunden?|tage?n?|wochen?|einheiten?|runden?|intervallen?|intervalle|sätzen?|saetzen?|satz|wdh|wiederholungen?|uhr|liter|l|kcal|kalorien|grad|bpm|watt|w|mm|cm|meter|schritte|schritten?)(?![a-zäöüß])/i;

const istMessung = (rest: string) => EINHEIT.test(rest);

/** Fuellwoerter direkt hinter der Zahl, die kein Text sind („4 Sterne“, „5 geben“). */
const FUELLE = /^(?:sternen?|sterne|punkten?|punkte|geben|gebe ich|würde ich geben|wuerde ich geben|von mir)(?![a-zäöüß])[\s,.;:!?\-–—]*/i;

/** Was nach dem Ausschnitt [von, bis) als Text uebrig bleibt — am Anfang der Rest, am Ende der Anfang, mittendrin alles. */
function kommentar(t: string, von: number, bis: number): string | null {
  const vorne = t.slice(0, von).trim();
  const hinten = t.slice(bis).trim().replace(FUELLE, "");
  let rest: string;
  if (!vorne) rest = hinten;
  // Zahl am Ende: der Satz davor — ausser er haengt an der Zahl („…, aber 4“), dann alles.
  else if (!hinten || /^[\s.!?,;:)\-–—]*$/.test(hinten)) rest = /(?:^|\s)(?:aber|und|also|darum|deshalb|trotzdem|doch|sogar|eher|eine|ne|klar)$/i.test(vorne) ? t : vorne;
  else rest = t;
  rest = rest.replace(/^[\s,.;:!?)\-–—]+/, "").replace(/[\s,;:\-–—(]+$/, "").trim();
  return /[a-zäöüß]{2}/i.test(rest) ? rest.slice(0, TEXT_MAX) : null;
}

/**
 * Hinter einer Zahl: keine weitere Ziffer, kein Dezimalteil und keine Spanne —
 * sonst wuerde aus „40“ eine 4 und aus „1-2 Mal pro Woche“ eine 1.
 */
const ZAHL_ENDE = String.raw`(?!\d|[.,]\d|\s*(?:-|–|bis|oder)\s*\d)`;

/**
 * Liest eine Bewertung aus einer Nachricht — oder null, wenn keine darin steht.
 *
 * `direkt`: die letzte Nachricht des Coachs war die Frage selbst. Dann ist
 * eine blanke „4“ die Antwort. Sonst zaehlen nur Formen, die nichts anderes
 * heissen koennen („4/5“, „4 von 5“, „4 Sterne“, „Note 4“, „ich gebe dir eine
 * 4“, ⭐⭐⭐⭐) — sonst wuerde „4“ als Antwort auf eine andere Frage des Coachs
 * zur Bewertung.
 */
export function leseBewertung(roh: string, opts: { direkt: boolean }): BewertungsLesung {
  const t = roh.replace(/\s+/g, " ").trim();
  if (!t || t.length > TEXT_MAX + 40) return null;

  // Sterne: ⭐ (U+2B50) und ★ (U+2605) zaehlen, ☆ nicht.
  const sterne = [...t].filter((z) => z === "⭐" || z === "★").length;
  if (sterne > 0 && !/\d/.test(t)) {
    if (sterne > 5) return { art: "unklar", grund: "skala" };
    const ohne = t.replace(/[⭐★☆️]/g, " ").replace(/\s+/g, " ").trim();
    return { art: "wert", wert: sterne, text: /[a-zäöüß]{2}/i.test(ohne) ? ohne.slice(0, TEXT_MAX) : null };
  }

  // Halbe Noten und Spannen: „4.5“, „4,5“, „4-5“, „4 bis 5“, „4 oder 5“ — nachfragen.
  // Nur direkt nach der Frage oder mit Bewertungs-Wort, und nie vor einer Einheit („1-2 Mal“).
  const halb = /(?<![\d.,])([1-5])\s*(?:[.,]\s*5(?!\d)|\s*(?:-|–|bis|oder)\s*([1-5])(?!\d|[.,]\d))/i.exec(t);
  if (halb && (opts.direkt || /\/\s*5|von\s*(?:5|fünf)|sterne/i.test(t)) && !istMessung(t.slice(halb.index + halb[0].length))) {
    const a = Number(halb[1]);
    const b = halb[2] ? Number(halb[2]) : a + 1;
    if (b === a + 1 && b <= 5) return { art: "unklar", grund: "halb", zwischen: [a, b] };
  }

  // Andere Skala: „8/10“, „10 von 10“ — nachfragen statt umrechnen. Nur direkt
  // nach der Frage: „8 von 10 Intervallen“ ist sonst ein Trainingsbericht.
  if (opts.direkt && /(?<![\d.,])(?:[0-9]|10)\s*(?:\/|von|aus)\s*10(?!\d|[.,]\d)/i.test(t)) return { art: "unklar", grund: "skala" };

  // Eindeutige Formen — gelten auch, wenn die Frage nicht die letzte Nachricht war.
  // Jede nimmt ein nachgestelltes „Sterne/Punkte“ mit, damit es nicht als Text uebrig bleibt.
  const nach = String.raw`(?:\s*(?:sternen?|sterne|punkten?|punkte)(?![a-zäöüß]))?`;
  const eindeutig: RegExp[] = [
    // 4/5 (kein Datum wie 4/5/2026)
    new RegExp(String.raw`(?<![\d.,/])([1-5])\s*\/\s*5(?![\d/]|[.,]\d)${nach}`, "i"),
    // 4 von 5, 4 aus 5, vier von fünf — danach nur Satzende, Satzzeichen oder „Sternen/Punkten“
    new RegExp(String.raw`(?<![\d.,])([1-5]|eins|zwei|drei|vier|fünf|fuenf)\s+(?:von|aus)\s+(?:5|fünf|fuenf)${nach}(?=\s*(?:$|[.,;:!?)\-–—]))`, "i"),
    // 4 Sterne, 4 Punkte
    /(?<![\d.,])([1-5])\s*(?:sternen?|sterne|punkten?|punkte)(?![a-zäöüß])/i,
    // Note 4, Bewertung: 4
    new RegExp(String.raw`(?:note|bewertung|rating)\s*:?\s*(?:eine\s+|ne\s+)?([1-5])${ZAHL_ENDE}`, "i"),
    // ich gebe (dir/euch/Sniixx) eine 4
    new RegExp(String.raw`ich\s+(?:gebe|geb|würde|wuerde)\s+(?:(?:dir|euch|sniixx|dem\s+coach|der\s+app)\s+)?(?:(?:eine|ne|glatte|klare|volle)\s+)?([1-5])${ZAHL_ENDE}`, "i"),
  ];
  for (const re of eindeutig) {
    const m = re.exec(t);
    if (!m) continue;
    const wert = Number(m[1]) || ZAHLWORT[m[1].toLowerCase()];
    if (!wert) continue;
    if (istMessung(t.slice(m.index + m[0].length))) continue;
    return { art: "wert", wert, text: kommentar(t, m.index, m.index + m[0].length) };
  }

  if (!opts.direkt) return null;

  // Direkt nach der Frage: eine blanke Zahl am Anfang („4“, „eine 4“, „4 – Plan passt“).
  const vorne = new RegExp(String.raw`^(?:(?:eine|ne|glatte|klare|volle|ganz\s+klar|klar|definitiv|sicher)\s+)?([1-5]|eins|zwei|drei|vier|fünf|fuenf)${ZAHL_ENDE}(?![a-zäöüß])`, "i").exec(t);
  if (vorne) {
    const wert = Number(vorne[1]) || ZAHLWORT[vorne[1].toLowerCase()];
    if (wert && !istMessung(t.slice(vorne[0].length))) return { art: "wert", wert, text: kommentar(t, 0, vorne[0].length) };
  }
  // Eine Zahl ausserhalb der Skala als ganze Antwort („6“, „10“).
  if (/^(?:[6-9]|10)[.!]?$/.test(t)) return { art: "unklar", grund: "skala" };

  // Genau EINE freistehende Zahl, die keine Messung ist: „Ganz klar 5, der Plan ist mega“,
  // „Erst 2 Wochen dabei, aber 4“ (die 2 steht vor „Wochen“ und zaehlt nicht).
  const freie = [...t.matchAll(new RegExp(String.raw`(?<![\d.,]|[-–]\s*)([1-9]\d*)${ZAHL_ENDE}`, "g"))].filter((m) => !istMessung(t.slice(m.index! + m[0].length)));
  if (freie.length === 1) {
    const m = freie[0];
    const wert = Number(m[1]);
    if (wert >= 1 && wert <= 5) return { art: "wert", wert, text: kommentar(t, m.index!, m.index! + m[0].length) };
  }
  return null;
}

/** Die Antwort auf die Zustimmungsfrage — ein Knopf oder getippt. „Ja“ ohne mehr heisst: ohne Namen (die vorsichtigere Wahl). */
export function leseZustimmung(roh: string): Zustimmung | null {
  const t = roh.toLowerCase().replace(/[.!?,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 80) return null;
  if (t === ZUSTIMMUNG_KNOPF.vorname.toLowerCase() || /\b(?:mit\s+(?:meinem\s+)?(?:vornamen?|namen?))\b/.test(t) || /^vornamen?$/.test(t)) return "vorname";
  if (t === ZUSTIMMUNG_KNOPF.anonym.toLowerCase() || /\b(?:ohne\s+(?:vor)?namen?|anonym)/.test(t)) return "anonym";
  // (?![a-zäöüß]) statt \b: neben „ö“ ist \b keine Grenze, ein blankes „nö“ fiele sonst durch.
  if (t === ZUSTIMMUNG_KNOPF.nein.toLowerCase() || /^(?:nein|nö|noe|no|lieber nicht|bitte nicht|nicht zeigen|nicht veröffentlichen|nicht veroeffentlichen|privat|nicht)(?![a-zäöüß])/.test(t)) return "nein";
  if (/^(?:ja|gerne|gern|klar|ok|okay|sicher|jo|jap|yes)(?![a-zäöüß])/.test(t)) return "anonym";
  return null;
}

/** „Ohne Text“ — oder ein anderes Nein auf die Frage nach dem Satz. */
export function istOhneText(roh: string): boolean {
  const t = roh.toLowerCase().replace(/[.!?,;:]+/g, " ").replace(/\s+/g, " ").trim();
  return t === OHNE_TEXT_KNOPF.toLowerCase() || /^(?:kein(?:en)?\s+text|nein|nö|noe|nichts|passt so|lieber nicht|weiter|überspringen|ueberspringen|skip)$/.test(t);
}

// ── WANN GEFRAGT WIRD ───────────────────────────────────────────────────────

/**
 * Betreiber, Mitgruender (lib/rollen.ts) und Familie (probezeit_frei_dauerhaft): ihre Note waere keine
 * Kundenstimme. Gefragt werden sie nur, wenn der Inhaber sie vormerkt
 * (`vorgemerkt`, Wunsch 18.10.2026: „erich kannst du auch fragen … und mich
 * eigentlich auch“) — zaehlen und erscheinen tun sie nie (bewertungenFuerWebsite).
 */
export function istInsider(p: { role?: string | null; probezeitFreiDauerhaft?: boolean | null }): boolean {
  return hatAdminZugang(p.role) || p.probezeitFreiDauerhaft === true;
}

export type FrageLage = { faellig: boolean; grund: string; still: boolean };

/**
 * Ist die Frage JETZT faellig? `still` = gar nichts protokollieren (noch keine
 * 14 Tage, Insider, keine Einrichtung) — sonst stuende bei jedem Lauf eine
 * Zeile auf /admin, die nichts sagt.
 *
 * `vorgemerkt`: vom Inhaber vorgemerkt (lib/bewertungRepo.ts istVorgemerkt).
 * Dann fallen nur die 14 Tage und die Insider-Sperre weg — Einrichtung,
 * Geburtstag, 12 bis 20 Uhr und „nie neben einer anderen Nachricht“ gelten
 * weiter.
 */
export function frageLage(a: {
  setupCompletedAt: Date | null;
  jetzt: Date;
  /** Ortszeit des Athleten in Minuten seit Mitternacht. */
  jetztMin: number;
  insider: boolean;
  vorgemerkt?: boolean;
  geburtstag: boolean;
  schonEineNachricht: boolean;
}): FrageLage {
  if (a.insider && !a.vorgemerkt) return { faellig: false, still: true, grund: "Betreiber- oder Familienkonto — wird nur auf Wunsch gefragt." };
  if (!a.setupCompletedAt) return { faellig: false, still: true, grund: "Einrichtung nicht abgeschlossen." };
  const tage = (a.jetzt.getTime() - a.setupCompletedAt.getTime()) / 86_400_000;
  if (tage < BEWERTUNG_NACH_TAGEN && !a.vorgemerkt) return { faellig: false, still: true, grund: `Erst ${Math.floor(tage)} von ${BEWERTUNG_NACH_TAGEN} Tagen.` };
  if (a.geburtstag) return { faellig: false, still: false, grund: "Heute ist Geburtstag — die Frage kommt morgen." };
  if (a.jetztMin < FRAGE_AB_MIN) return { faellig: false, still: false, grund: "Gefragt wird ab 12 Uhr (Ortszeit)." };
  if (a.jetztMin >= FRAGE_BIS_MIN) return { faellig: false, still: false, grund: "Nach 20 Uhr wird nicht mehr gefragt — morgen ab 12 Uhr." };
  if (a.schonEineNachricht) return { faellig: false, still: false, grund: "Eben ging schon eine Nachricht raus — die Frage kommt im nächsten Lauf, für sich allein." };
  return { faellig: true, still: false, grund: `${a.vorgemerkt ? "Vorgemerkt — " : ""}${Math.floor(tage)} Tage seit der Einrichtung.` };
}

// ── WAS DER INHABER SIEHT ───────────────────────────────────────────────────

export function sterneText(wert: number): string {
  const w = Math.max(0, Math.min(5, Math.round(wert)));
  return "★".repeat(w) + "☆".repeat(5 - w);
}

/** Darf der Inhaber jetzt informiert werden? Erst wenn der Athlet fertig ist — oder nach einem Tag ohne Antwort. */
export function meldeBereit(b: { wert: number | null; zustimmung: string | null; bewertetAm: Date | null; gemeldetAm: Date | null }, jetzt: Date): boolean {
  if (b.gemeldetAm || b.wert == null) return false;
  if (b.zustimmung) return true;
  return b.bewertetAm != null && jetzt.getTime() - b.bewertetAm.getTime() >= MELDEN_SPAETESTENS_STUNDEN * 3_600_000;
}

/** Darf diese Stimme einzeln erscheinen — hat der Athlet zugestimmt? */
export const darfErscheinen = (z: string | null | undefined) => z === "vorname" || z === "anonym";

/** Der Satz unter der eigenen Bewertung auf /profil — derselbe Stand wie auf der Website. */
export function profilStatusText(b: { zustimmung: string | null; freigabe: string | null }, team: boolean): string {
  if (team) return "Bewertungen aus Team und Familie erscheinen nicht auf sniixx.com und zählen nicht im Durchschnitt.";
  if (b.zustimmung === "vorname" || b.zustimmung === "anonym") {
    const wie = b.zustimmung === "vorname" ? "mit deinem Vornamen" : "ohne Namen";
    if (b.freigabe === "frei") return `Erscheint ${wie} auf sniixx.com.`;
    if (b.freigabe === "nicht") return "Erscheint nicht einzeln auf sniixx.com — sie zählt im Durchschnitt mit.";
    return `Erscheint ${wie} auf sniixx.com, sobald wir sie gelesen haben.`;
  }
  return "Erscheint nicht einzeln auf sniixx.com — sie zählt nur im Durchschnitt mit.";
}

export function meldeText(b: {
  wert: number;
  text: string | null;
  zustimmung: string | null;
  vorname: string;
  sportart: string | null;
  seit: Date | null;
  kanal: string | null;
  schnitt: number | null;
  anzahl: number;
  /** Team oder Familie (istInsider): zaehlt nie, erscheint nie — keine Freigabe noetig. */
  team?: boolean;
}): string {
  const wer = [b.vorname || "Ohne Namen", b.sportart, b.seit ? `dabei seit ${b.seit.toISOString().slice(0, 10).split("-").reverse().join(".")}` : null, b.kanal ? `über ${b.kanal === "telegram" ? "Telegram" : b.kanal === "whatsapp" ? "WhatsApp" : "den Web-Chat"}` : null]
    .filter(Boolean)
    .join(" · ");
  const veroeffentlichen = b.team
    ? "Team- oder Familienkonto — zählt nicht im Schnitt und erscheint nicht."
    : b.zustimmung === "vorname"
      ? "Darf erscheinen: mit Vornamen."
      : b.zustimmung === "anonym"
        ? "Darf erscheinen: ohne Namen."
        : b.zustimmung === "nein"
          ? "Nicht zur Veröffentlichung — zählt nur im Schnitt."
          : "Keine Antwort auf die Zustimmung — erscheint nicht einzeln, zählt im Schnitt.";
  return [
    `Bewertung · ${sterneText(b.wert)} ${b.wert} von 5`,
    "",
    wer,
    ...(b.text ? ["", `«${b.text}»`] : []),
    "",
    veroeffentlichen,
    b.schnitt != null ? `Schnitt jetzt: ${b.schnitt.toFixed(1)} aus ${b.anzahl} ${b.anzahl === 1 ? "Bewertung" : "Bewertungen"}.` : "",
  ]
    .filter((z, i, a) => !(z === "" && a[i - 1] === ""))
    .join("\n")
    .trim();
}

// ── WAS AUF DIE WEBSITE GEHT ────────────────────────────────────────────────

export type BewertungsZeile = {
  wert: number | null;
  text: string | null;
  zustimmung: string | null;
  freigabe: string | null;
  bewertetAm: Date | null;
  vorname: string;
  sportart: string | null;
};

export type WebsiteStimme = { wert: number; text: string | null; name: string | null; sportart: string | null; monat: string };

/** Was site/content/bewertungen.json traegt — dieselbe Form liest site/lib/bewertungen.ts. */
export type WebsiteBewertungen = {
  anzahl: number;
  schnitt: number | null;
  verteilung: Record<"1" | "2" | "3" | "4" | "5", number>;
  stimmen: WebsiteStimme[];
};

/**
 * Der Stand fuer die Website. Der Schnitt zaehlt JEDE Bewertung (Entscheid
 * 18.10.2026), einzeln erscheint nur, was der Athlet erlaubt UND der Inhaber
 * freigegeben hat. Name und Sportart nur mit „mit Vornamen“ — „ohne Namen“
 * heisst auch ohne Sportart: bei einer Handvoll Konten verraet „Motocross“
 * die Person.
 */
export function websiteStand(zeilen: BewertungsZeile[]): WebsiteBewertungen {
  const mit = zeilen.filter((z): z is BewertungsZeile & { wert: number } => typeof z.wert === "number" && z.wert >= 1 && z.wert <= 5);
  const verteilung = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 } as WebsiteBewertungen["verteilung"];
  for (const z of mit) verteilung[String(z.wert) as keyof typeof verteilung]++;
  const schnitt = mit.length ? Math.round((mit.reduce((s, z) => s + z.wert, 0) / mit.length) * 10) / 10 : null;
  const stimmen = mit
    .filter((z) => z.freigabe === "frei" && darfErscheinen(z.zustimmung))
    .sort((a, b) => (b.bewertetAm?.getTime() ?? 0) - (a.bewertetAm?.getTime() ?? 0))
    .slice(0, WEBSITE_STIMMEN_MAX)
    .map((z) => ({
      wert: z.wert,
      text: z.text?.trim() ? z.text.trim() : null,
      name: z.zustimmung === "vorname" && z.vorname ? z.vorname : null,
      sportart: z.zustimmung === "vorname" ? z.sportart : null,
      monat: (z.bewertetAm ?? new Date(0)).toISOString().slice(0, 7),
    }));
  return { anzahl: mit.length, schnitt, verteilung, stimmen };
}
