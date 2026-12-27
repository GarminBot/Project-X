// Behauptet der Coach, etwas gespeichert zu haben, das nicht gespeichert ist?
//
// ── DER ANLASS (Analyse aller Chats, 30.10.2026) ────────────────────────────
// Plan, Essen und Wochenskelett prueft das Nachfassen seit dem 29./30.10.
// (lib/engines/nachfassen.ts). Daneben behauptete der Coach weiter Dinge, die
// nie gespeichert wurden — gemessen an allen Chat-Antworten seit dem 01.09.:
//   - GEDAECHTNIS: "Ist so hinterlegt, dauerhaft: bei Doppeltagen bleibt jede
//     Einheit stehen" (30.10., ein einziger Aufruf, kein Werkzeug, kein
//     Eintrag in memory_entries). Ebenso Erichs "Alles gemerkt" (10.09.).
//   - NACHRICHT: "Melde mich morgen Abend wie abgesprochen nach dem Training"
//     (05.10.) — eingeplant war nichts, und am Abend fragte Fynn "Wo ist die
//     erinnerung?". "Am Freitag melde ich mich mit der Wetterlage" (28.10.),
//     viermal "Ich melde mich nach dem Training automatisch" an einem Tag
//     ohne geplante Nachricht (20.10.).
//   - RPE: "Erfasst — 90 Min, RPE 2/10" an sechs Fussballabenden, an denen
//     die Zeile kein RPE trug (10.09., 29.09., 08.10., 15.10., 16.10.,
//     22.10.); am 15.10. nannte Fynn 2 und der Coach bestaetigte 3.
//   - ABGELEHNT: "Erledigt — 1:15:00 ist als Zeitbudget hinterlegt" (05.10.),
//     nachdem manage_races dreimal "nicht gespeichert" zurueckgegeben hatte.
//
// DeepSeek V4.1 Flash behauptet so etwas stochastisch: dieselbe Lage einmal
// mit, einmal ohne Werkzeug. Eine Prompt-Regel gab es fuer jeden der Faelle.
// Die Behauptung im Text ist pruefbar, also prueft sie der Code — dieselbe
// Lehre wie in essAbsicht.ts (TEIL 2), planAbsicht.ts (TEIL 2) und
// skelettBehauptung.ts.
//
// Diese Datei ist rein: sie erkennt Behauptungen und entscheidet gegen einen
// Stand, den man ihr gibt. Gelesen wird der Stand in
// lib/engines/nachfassen.ts (pruefeSpeicherBehauptung), und nur, wenn eine
// Behauptung dasteht.
//
// BEWUSST ENG, wie beim Skelett: lieber eine falsche Behauptung uebersehen
// als eine richtige Antwort mit einer Extrarunde bestrafen. Ein Fehlalarm
// kostet seit dem 29.10. nur eine kurze Runde (das Modell antwortet
// [unveraendert]), aber er bleibt ein Aufruf.

import type { Wochentag } from "@/db/schema";
import { shiftIsoDate, weekdayShortZurich, zonenTeile } from "@/lib/time";
import { beschreibeWiederholung, ortsUhrzeit, terminAm } from "@/lib/wiederholung";
import { geraetNachfassHinweis, type GeraetLuecke } from "./geraetFehlt";

function normalisiere(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[*_]+/g, "");
}

/**
 * Saetze einer Antwort. Ein Punkt hinter einem Datum ("Sa 14.11. Lauf") endet
 * keinen Satz; ein Doppelpunkt am Zeilenende gehoert zur Zeile danach
 * ("Festgehalten:\n\n**RPE 3/10**"). Antwort-Knoepfe ([[antworten: …]]) sind
 * Worte des Athleten, nicht des Coachs — "melde mich morgen" darin ist keine
 * Ankuendigung.
 */
function saetze(text: string): string[] {
  const out: string[] = [];
  const ohneKnoepfe = text.replace(/\[\[[\s\S]*?\]\]/g, " ").replace(/:[ \t]*\n+/g, ": ");
  for (const zeile of ohneKnoepfe.split(/\n+/)) {
    let anfang = 0;
    for (const m of zeile.matchAll(/[.!?]+(?=\s)/g)) {
      const ende = (m.index ?? 0) + m[0].length;
      if (/\b\d{1,2}\.\d{1,2}\.$/.test(zeile.slice(0, ende))) continue;
      out.push(zeile.slice(anfang, ende));
      anfang = ende;
    }
    out.push(zeile.slice(anfang));
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Angebot, Bedingung, Bitte an den Athleten — keine Behauptung. */
const VORBEHALT =
  /\b(?:falls|wenn|sobald|soll ich|sollen wir|willst du|moechtest du|magst du|kann ich|koennte|koennten|wuerde|wuerden|lass mich|sag mir|sag bescheid|schick mir|gib mir)\b/;
/** Dasselbe samt Frage, fuer den ganzen Satz. */
const KEINE_AUSSAGE = new RegExp(String.raw`\?|${VORBEHALT.source}`);

/** Fuer die Nachsaetze: der Satz, um den es geht, kurz. */
function zitat(satz: string): string {
  const s = satz.replace(/[*_]+/g, "").replace(/\s+/g, " ").trim();
  return s.length > 140 ? `${s.slice(0, 139)}…` : s;
}

// ── 1. GEDAECHTNIS ──────────────────────────────────────────────────────────
//
// Nur Woerter, die das GEDAECHTNIS meinen. "Festgehalten" oder "hinterlegt"
// allein sagen das nicht: "RPE 4 ist festgehalten" (log_training), "FTP 200 W
// ist hinterlegt" (Leistungsschwellen), "die Einheit ist als ausgefallen
// festgehalten" (Plan) — gemessen an 48 solchen Antworten seit dem 01.10.

const MERK_VERB =
  "(?:festgehalten|hinterlegt|gespeichert|notiert|abgelegt|eingetragen|vermerkt|aufgenommen|uebernommen|abgespeichert|gesichert)";
/**
 * Nur die Woerter des Merkens. "eingetragen", "aufgenommen" und "hinterlegt"
 * stehen auch beim Plan: "Hab mir das angeschaut und eingetragen", "Ist jetzt
 * dauerhaft eingetragen: jeden Mi Matchli" (eine Wochenstruktur, kein
 * Gedaechtnis) — Pruefer-Befund 31.10.
 */
const MERKEN = "(?:gemerkt|notiert|aufgeschrieben|vermerkt|gespeichert|festgehalten|gesichert)";
const GEDAECHTNIS_ORT = "(?:im|ins|in meinem|in mein|in meinen) gedaechtnis";
const GEMERKT: RegExp[] = [
  // "Gemerkt." "Alles gemerkt, …" "Ist gemerkt."
  /^(?:alles |ist |jetzt )?gemerkt\b/,
  // "Das Abo hab ich mir gemerkt", "ich habe es mir gemerkt", "hab's mir dauerhaft gemerkt" —
  // MIT "mir": "Ich habe gemerkt, dass dein Ruhepuls hoeher ist" heisst bemerkt.
  // Und "Ich hab's mir notiert", "habe ich mir aufgeschrieben".
  new RegExp(String.raw`\b(?:hab|habe|habs|hab's)\b[^.!?]{0,30}\bmir\b[^.!?]{0,30}\b${MERKEN}\b`),
  /\b(?:ist|sind) (?:jetzt |nun |so |fest )?gemerkt\b/,
  /\bmerke? ich mir\b/,
  /\bich merke? mir\b/,
  // "Ich hab die Beobachtung notiert und schaue mit drauf" (Erich, 30.09.) —
  // nur mit einem Gegenstand, der ins Gedaechtnis gehoert. "Ich hab die
  // Einheit notiert" ist ein Training, "dein Fruehstueck" eine Mahlzeit,
  // "deine Rueckmeldung" das Empfinden an einer Einheit (log_training).
  /\b(?:hab|habe)\b[^.!?]{0,12}\b(?:die|den|das|deine|deinen|dein)\s+(?:beobachtung|verlauf|stand|hinweis|info|wunsch|punkt|abmachung|absprache|vereinbarung|regel|vorgabe|vorliebe)\w*\b[^.!?]{0,25}\b(?:notiert|festgehalten|vermerkt|gespeichert|aufgeschrieben)\b/,
  // "Mein Gedaechtnis merkt sich die Schreibweise auch fuers naechste Mal" (Robin, 30.09.)
  /\bgedaechtnis merkt sich\b/,
  // "Die Absprache ist jetzt im Gedaechtnis", "im Gedaechtnis festgehalten", "ins Gedaechtnis geschrieben"
  new RegExp(String.raw`\b(?:ist|sind|steht|stehen|liegt|liegen)\b[^.!?]{0,40}\b${GEDAECHTNIS_ORT}\b`),
  new RegExp(String.raw`\b${GEDAECHTNIS_ORT}\b[^.!?]{0,40}\b(?:${MERK_VERB}|geschrieben|aktualisiert|ergaenzt|korrigiert|angepasst)\b`),
  new RegExp(String.raw`\b(?:${MERK_VERB}|geschrieben|aktualisiert|ergaenzt|korrigiert|angepasst)\b[^.!?]{0,30}\b${GEDAECHTNIS_ORT}\b`),
  // "Ist so hinterlegt, dauerhaft: …" (30.10.) und "dauerhaft gespeichert" —
  // ohne "eingetragen": das ist eine Wochenstruktur im Plan.
  new RegExp(String.raw`\bdauerhaft\b[^.!?]{0,30}\b(?:${MERKEN}|hinterlegt)\b`),
  new RegExp(String.raw`\b(?:${MERKEN}|hinterlegt)\b[^.!?]{0,15}\bdauerhaft\b`),
  // "Ich hab den Gedaechtnis-Eintrag korrigiert" (Erich, 10.09.) — das
  // Werkzeug kann nur anlegen und loeschen; eine Korrektur ist ein neuer Eintrag.
  /\bgedaechtnis-?eintra\w*\b[^.!?]{0,30}\b(?:korrigiert|angepasst|geaendert|aktualisiert|ergaenzt|ueberarbeitet|angelegt|festgehalten|gespeichert)\b/,
  /\b(?:korrigiert|angepasst|geaendert|aktualisiert|ergaenzt|angelegt)\b[^.!?]{0,30}\bgedaechtnis-?eintra/,
  // "deine Regel ist gesichert" (08.10.). Nur Woerter des Merkens: "die
  // Montags-Absprache ist eingetragen" war der Versandtag des Essplans (24.09.).
  /\b(?:regel|absprache|abmachung|vereinbarung|anweisung)\b[^.!?]{0,30}\b(?:ist|sind) (?:jetzt |nun |so |fest )?(?:gesichert|gespeichert|gemerkt|festgehalten|notiert|vermerkt)\b/,
];
/** "nicht gemerkt", "noch kein Eintrag im Gedaechtnis". */
const GEMERKT_VERNEINT = new RegExp(
  String.raw`\b(?:nicht|nie|kein|keine|keinen|nichts)\b[^.!?]{0,15}\b(?:gemerkt|${MERK_VERB}|gedaechtnis)\b`,
);
/**
 * "Das ist schon als feste Regel hinterlegt": meint einen frueheren Zug, den
 * diese Pruefung nicht sieht. Und "du hast es dir gemerkt" meint den Athleten.
 * Geprueft nur am Satzteil der Behauptung — "Gemerkt, und die Einheit steht
 * schon im Plan" bleibt eine Behauptung.
 */
const GEMERKT_NICHT_JETZT = /\b(?:bereits|schon|ohnehin|laengst|du hast|hast du|hattest du|du hattest|merk dir|merke dir|gut gemerkt)\b/;
/**
 * Wer aus dem Gedaechtnis LIEST, behauptet nichts: "Wie im Gedaechtnis
 * festgehalten: keine Doppel Di–Do". Und was das Skelett nennt, prueft
 * pruefeSkelettBehauptung gegen den gespeicherten Stand.
 */
const GEDAECHTNIS_GELESEN = /\b(?:wie|laut) (?:im |in meinem |meinem )?gedaechtnis\b|skelett/;

/** Der Satz, in dem die Antwort sagt, etwas sei im Gedaechtnis — oder null. */
export function behauptetGemerkt(antwort: string): string | null {
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (n.includes("?") || GEMERKT_VERNEINT.test(n) || GEDAECHTNIS_GELESEN.test(n)) continue;
    for (const r of GEMERKT) {
      const m = r.exec(n);
      if (!m) continue;
      const ende = m.index + m[0].length;
      // Eine Bedingung zaehlt nur VOR der Behauptung: "Das merk ich mir fuer
      // den naechsten Planungsdurchlauf, sobald der Plan ueber den 16.09.
      // reicht" (Erich, 02.09.) ist eine Zusage, keine Bedingung.
      if (VORBEHALT.test(n.slice(0, ende)) || GEMERKT_NICHT_JETZT.test(n.slice(Math.max(0, m.index - 25), ende))) continue;
      return zitat(satz);
    }
  }
  return null;
}

/**
 * Wie weit vor dem Zug ein Gedaechtnis-Eintrag noch zaehlt. Gemessen am
 * 08.10.: Robins Zug scheiterte ("etwas schiefgelaufen"), schrieb aber den
 * Eintrag; er schickte die Nachricht sieben Minuten spaeter noch einmal, und
 * die Antwort "deine Regel ist gesichert" stimmte.
 */
export const GEDAECHTNIS_VORLAUF_MS = 30 * 60_000;

// ── 2. ANGEKUENDIGTE NACHRICHT ──────────────────────────────────────────────

/**
 * Was direkt hinter "frage dich", "schreibe dir", "erinnere dich" steht, wenn
 * es JETZT geschieht: "Ich erinnere dich: heute Abend Matchli", "Ich schreib
 * dir hier den Plan für morgen zusammen", "Ich frage dich, weil morgen der
 * Test ansteht" (Pruefer-Befund 31.10.).
 */
const JETZT_DANACH = String.raw`(?!\s*[,:]|\s+(?:hier|jetzt|gleich|kurz|nur|direkt|lieber|ehrlich|mal|das|dies|daran|an|unten|zusammen)\b)`;
const ANKUENDIGUNG: RegExp[] = [
  // "mich" ist immer der Coach — "Melde mich morgen Abend" (05.10.) hat kein "ich".
  /\b(?:ich )?meld(?:e)? (?:ich )?mich\b/,
  // "frag dich", "schreib dir", "erinnere dich" ohne "ich" ist eine Bitte an den Athleten.
  new RegExp(String.raw`\b(?:ich (?:frage|frag) dich|(?:frage|frag) ich dich)\b${JETZT_DANACH}`),
  new RegExp(String.raw`\b(?:ich (?:schreibe|schreib) dir|(?:schreibe|schreib) ich dir)\b${JETZT_DANACH}`),
  new RegExp(String.raw`\b(?:ich (?:erinnere|erinner) dich|(?:erinnere|erinner) ich dich)\b${JETZT_DANACH}`),
  /\b(?:hake|hak) ich\b[^.!?]{0,20}\bnach\b/,
  /\bich (?:hake|hak)\b[^.!?]{0,20}\bnach\b/,
  // "die Erinnerung kommt um 21:15", "morgen um 8 geht der Wochenendcheck raus", "der Wade-Check ist eingeplant"
  /\b(?:erinnerung|erinnerungen|nachricht|rueckfrage|nachfrage|rpe-rueckfrage|rpe-frage|rpe-abfrage|abfrage|bericht|[a-z-]*check|[a-z-]*meldung)\b[^.!?]{0,40}\b(?:kommt|kommen|geht raus|gehen raus|(?:ist|sind) (?:jetzt |schon |bereits )?(?:drin|eingeplant|gesetzt|gelegt|geplant))\b/,
  /\bgeht\b[^.!?]{0,30}\b(?:erinnerung|nachricht|rueckfrage|nachfrage|bericht|[a-z-]*check|[a-z-]*meldung)\b[^.!?]{0,10}\braus\b/,
  // "Ich hab dir fuer heute Abend nach dem Training eine kurze Rueckfrage eingeplant" (29.10.)
  /\b(?:habe|hab)\b[^.!?]{0,60}\b(?:erinnerung|nachricht|rueckfrage|nachfrage)\b[^.!?]{0,30}\b(?:eingeplant|gelegt|geplant|gesetzt)\b/,
  /\bbekommst du\b[^.!?]{0,40}\b(?:frage|nachricht|erinnerung|rueckfrage|nachfrage)\b/,
];
/** "Ich hake nicht mehr nach", "ich melde mich nicht". */
const ANKUENDIGUNG_VERNEINT = /\b(?:nicht|nie|keine|kein)\b/;
/** Ohne Zeitpunkt ist es kein Termin ("ich melde mich vorab, wenn was kollidiert"). */
const ZEITBEZUG =
  /\b(?:heute|morgen|uebermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende)\b|\b\d{1,2}[:.]\d{2}\b|\bum \d{1,2} uhr\b|\b(?:nach|vor) dem (?:training|spiel|match|abpfiff|lauf|fitness|test|rennen|wettkampf|turnier|vereinstraining|fussball|start)\b/;
const MORGENS = /\bfrueh\b|\bmorgens\b|\bam morgen\b|\bmorgengruss\b|\bmorgenbericht\b|\bmorgendlich\w*/;

const TAG_NAME: Record<string, string> = {
  montag: "Mo",
  dienstag: "Di",
  mittwoch: "Mi",
  donnerstag: "Do",
  freitag: "Fr",
  samstag: "Sa",
  sonntag: "So",
};
const BUCHSTABE = "A-Za-zÄÖÜäöüß";
const KUERZEL = new RegExp(`(?<![${BUCHSTABE}])(Mo|Di|Mi|Do|Fr|Sa|So)(?![${BUCHSTABE}])`);

export type Ankuendigung = {
  satz: string;
  /**
   * Die Tage, die der Satz nennt (Ortszeit) — leer, wenn keiner. Mehrere, wenn
   * er mehrere nennt: "morgen um 8 geht der Wochenendcheck raus, der erste
   * regulaere Bericht kommt uebermorgen" (29.10.) ist gedeckt, sobald einer
   * davon eine geplante Nachricht hat.
   */
  tage: string[];
  /** Die genannte Uhrzeit in Minuten nach Mitternacht, falls genannt. */
  minuten: number | null;
  /** "morgen frueh", "am Morgen" — dorthin kommt ohnehin der Morgengruss. */
  morgens: boolean;
};

/**
 * Uhrzeit eines Satzes: "21:15", "21.15 Uhr", "um 21.15." am Satzende, "um 8
 * Uhr" — nicht "14.11.", nicht "4:05/km" und nicht die "15:00" in "1:15:00".
 */
function uhrzeitIn(n: string): number | null {
  for (const hm of n.matchAll(/(?<![:\d.])\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?![:/\d]|\.\d)/g)) {
    const i = hm.index ?? 0;
    // Ein Punkt dahinter ist ein Datum ("14.11."), ausser es steht "um" davor
    // ("Die RPE-Frage kommt um 21.15.") oder der Doppelpunkt trennt (21:15.).
    if (n[i + hm[0].length] === "." && !hm[0].includes(":") && !/\bum\s*$/.test(n.slice(0, i))) continue;
    return Number(hm[1]) * 60 + Number(hm[2]);
  }
  const um = /\bum ([01]?\d|2[0-3]) uhr\b/.exec(n);
  return um ? Number(um[1]) * 60 : null;
}

/** Ein Kalendertag, der wirklich existiert — "21.15." (eine Uhrzeit am Satzende) ist keiner. */
function gueltigerTag(jahr: number, monat: number, tag: number): boolean {
  if (monat < 1 || monat > 12 || tag < 1) return false;
  return tag <= new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
}

/** Ein Wochentag-Kuerzel als naechster Tag ab heute — mit "naechsten"/"kommenden" davor nie heute. */
function naechsterWochentag(k: string, heute: string, nichtHeute: boolean): string | null {
  for (let i = nichtHeute ? 1 : 0; i < 8; i++) {
    const iso = shiftIsoDate(heute, i);
    if (weekdayShortZurich(iso) === k) return iso;
  }
  return null;
}

/** Die genannten Tage als ISO-Datum in der Zone des Athleten. */
function tageIn(satz: string, n: string, heute: string): string[] {
  const tage = new Set<string>();
  if (/\buebermorgen\b/.test(n)) tage.add(shiftIsoDate(heute, 2));
  if (/\bmorgen\b/.test(n.replace(/\bam morgen\b/g, "").replace(/\buebermorgen\b/g, ""))) tage.add(shiftIsoDate(heute, 1));
  if (/\bheute\b/.test(n)) tage.add(heute);
  // "Am Wochenende melde ich mich" — Samstag und Sonntag.
  if (/\bwochenende\b/.test(n)) {
    for (const k of ["Sa", "So"]) {
      const iso = naechsterWochentag(k, heute, false);
      if (iso) tage.add(iso);
    }
  }
  const jahr = Number(heute.slice(0, 4));
  for (const d of n.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(?!\d)/g)) {
    if (!gueltigerTag(jahr, Number(d[2]), Number(d[1]))) continue;
    const kandidat = `${jahr}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    // Ein Datum, das schon lange vorbei ist, meint das naechste Jahr.
    tage.add(kandidat < shiftIsoDate(heute, -60) ? `${jahr + 1}${kandidat.slice(4)}` : kandidat);
  }
  for (const [name, k] of Object.entries(TAG_NAME)) {
    const m = new RegExp(`(\\b(?:naechste[nr]?|kommende[nr]?)\\s+)?\\b${name}\\b`).exec(n);
    const iso = m ? naechsterWochentag(k, heute, !!m[1]) : null;
    if (iso) tage.add(iso);
  }
  for (const m of satz.matchAll(new RegExp(KUERZEL.source, "g"))) {
    const iso = naechsterWochentag(m[1], heute, false);
    if (iso) tage.add(iso);
  }
  return [...tage];
}

/** Saetze, in denen der Coach eine Nachricht zu einem Zeitpunkt zusagt. */
export function angekuendigteNachrichten(antwort: string, jetzt: Date, zone: string): Ankuendigung[] {
  const heute = zonenTeile(jetzt, zone).iso;
  const out: Ankuendigung[] = [];
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (!ANKUENDIGUNG.some((r) => r.test(n))) continue;
    if (KEINE_AUSSAGE.test(n) || ANKUENDIGUNG_VERNEINT.test(n) || !ZEITBEZUG.test(n)) continue;
    const minuten = uhrzeitIn(n);
    out.push({
      satz: zitat(satz),
      tage: tageIn(satz, n, heute),
      minuten,
      morgens: MORGENS.test(n) || (minuten != null && minuten < 10 * 60),
    });
  }
  return out;
}

/** Eine offene geplante Nachricht; bei einer Serie ihr naechster Termin samt Wochentagen. */
export type OffeneNachricht = { sendAt: Date; anlass: string | null; wiederholung?: { tage: Wochentag[] } | null };

/**
 * Die Termine der naechsten acht Tage: eine Serie hat nur EINEN offenen Termin
 * in der Datenbank, angekuendigt werden darf aber jeder ihrer Termine
 * ("am Mittwoch kommt die Erinnerung wie immer um 11:55").
 */
function mitSerienTerminen(offen: readonly OffeneNachricht[], jetzt: Date, zone: string): OffeneNachricht[] {
  const heute = zonenTeile(jetzt, zone).iso;
  return offen.flatMap((o) => {
    if (!o.wiederholung) return [o];
    const termine: OffeneNachricht[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = terminAm(o, shiftIsoDate(heute, i), zone);
      if (t) termine.push({ ...o, sendAt: t });
    }
    return termine;
  });
}
export type Morgengruss = { an: boolean; zeit: string | null };

/** Abstand, innerhalb dessen eine genannte Uhrzeit als dieselbe gilt. */
const UHR_TOLERANZ_MIN = 60;
/** Ohne Tag und Uhrzeit ("ich melde mich nach dem Training") zaehlt, was in diesem Fenster offen ist. */
const OHNE_TAG_FENSTER_MS = 72 * 3_600_000;

function minutenAus(zeit: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(zeit ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Ist die angekuendigte Nachricht gedeckt — durch eine offene geplante
 * Nachricht an diesem Tag (und zu dieser Uhrzeit) oder, am Morgen, durch den
 * Morgengruss?
 */
export function nachrichtGedeckt(
  a: Ankuendigung,
  offen: readonly OffeneNachricht[],
  morgengruss: Morgengruss,
  jetzt: Date,
  zone: string,
): boolean {
  if (a.morgens && morgengruss.an) {
    const zeit = minutenAus(morgengruss.zeit);
    if (a.minuten == null || zeit == null || Math.abs(a.minuten - zeit) <= UHR_TOLERANZ_MIN) return true;
  }
  const kuenftig = mitSerienTerminen(offen, jetzt, zone).filter((o) => o.sendAt.getTime() > jetzt.getTime());
  const passtZeit = (o: OffeneNachricht) =>
    a.minuten == null || Math.abs(zonenTeile(o.sendAt, zone).minuten - a.minuten) <= UHR_TOLERANZ_MIN;
  if (a.tage.length > 0) return kuenftig.some((o) => a.tage.includes(zonenTeile(o.sendAt, zone).iso) && passtZeit(o));
  if (a.minuten != null) {
    return kuenftig.some((o) => o.sendAt.getTime() - jetzt.getTime() <= 36 * 3_600_000 && passtZeit(o));
  }
  return kuenftig.some((o) => o.sendAt.getTime() - jetzt.getTime() <= OHNE_TAG_FENSTER_MS);
}

// ── 3. RPE ──────────────────────────────────────────────────────────────────
//
// Nur "RPE" mit Zahl UND ein Vollzugswort im selben Satz. "(8/10)" fuer den
// Schlussteil eines Trainings ist eine Beschreibung, "RPE 7–8, sauberer
// Ruecken" eine Vorgabe, "RPE 10 am Di auf einem Lockerlauf" eine Erinnerung
// an Daten — gemessen an 90 Antworten mit RPE seit dem 01.10.

const RPE_VOLLZUG_WORT =
  "(?:erfasst|festgehalten|notiert|eingetragen|gespeichert|bewertet|hinterlegt|nachgetragen|uebernommen|ergaenzt|vermerkt)";
// "drin" nur als "ist (sauber) drin": "bei RPE 6 war noch Luft drin" ist keine Erfassung.
const RPE_VOLLZUG = new RegExp(String.raw`\b${RPE_VOLLZUG_WORT}\b|\b(?:ist|sind|steht|stehen)\b(?:\s+[a-z]+){0,2}\s+drin\b`);
/**
 * "Noch nicht erfasst" — nur DIREKT vor dem Vollzugswort. Ein "nicht" irgendwo
 * im Satz ("RPE 3 ist notiert, der Long Run morgen ist nicht vorbelastet",
 * Erich 02.10.) verneint die Erfassung nicht.
 */
const RPE_VERNEINT = new RegExp(String.raw`\b(?:nicht|nie|kein|keine)\b[^.!?]{0,15}\b${RPE_VOLLZUG_WORT}\b`);
// Nicht hinter einem Bindestrich: "Arm-Pump-RPE 8" ist ein MX-Teilwert (16.4.6).
const RPE_WERT = /(?<![-\w])rpe\s*[:=]?\s*(10|[1-9])(?!\d|[.,]\d|\s*(?:[-–]|bis)\s*\d)(?:\s*(?:\/|von)\s*10\b)?/g;
/**
 * Was kein Eintrag ist (Pruefer-Befund 31.10.): eine Vorgabe ("Eingetragen:
 * Do 05.11. Schwelle 3×8 Min bei RPE 7"), und was der Athlet selbst bewertet
 * hat ("Den Lauf am Dienstag hast du mit RPE 8 bewertet").
 */
const RPE_KEIN_EINTRAG = /\b(?:bei|max|maximal|ziel|ziel-|um|unter|ueber)\s*rpe\b|\brpe\s*(?:um|max|maximal|bis|unter|von etwa|ca)\b|\b(?:hast du|du hast|hattest du|du hattest)\b/;

export type RpeBehauptung = {
  satz: string;
  wert: number;
  /** Welche Tage gemeint sein koennen (Ortszeit): heute, gestern und jeder genannte. */
  tage: string[];
  /** Heute in der Zone des Athleten — fuer "heute"/"gestern" im Nachsatz. */
  heute: string;
};

/** Ein Wochentag-Kuerzel als letzter Tag bis heute: "Long Run vom Samstag", am Montag gesagt. */
function letzterWochentag(k: string, heute: string): string {
  for (let i = 0; i < 7; i++) {
    const iso = shiftIsoDate(heute, -i);
    if (weekdayShortZurich(iso) === k) return iso;
  }
  return heute;
}

/**
 * Die Tage, die ein RPE-Satz meinen kann: heute und gestern IMMER, dazu jeder
 * genannte ("Long Run vom Samstag", Wochentage und Daten rueckwaerts). Ein
 * genannter Tag ersetzt heute und gestern nicht — "RPE 5 festgehalten … plus
 * das Spiel am Samstag" (Robin, 13.09.) meinte den Lauf von heute. Ein Datum
 * in der Zukunft heisst: es ist eine Vorgabe im Plan, kein Eintrag (null).
 */
function rpeTage(satz: string, n: string, heute: string): string[] | null {
  const tage = new Set<string>([heute, shiftIsoDate(heute, -1)]);
  if (/\bvorgestern\b/.test(n)) tage.add(shiftIsoDate(heute, -2));
  if (/\bgestern\b/.test(n.replace(/\bvorgestern\b/g, ""))) tage.add(shiftIsoDate(heute, -1));
  if (/\bheute\b/.test(n)) tage.add(heute);
  const jahr = Number(heute.slice(0, 4));
  for (const d of n.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(?!\d)/g)) {
    if (!gueltigerTag(jahr, Number(d[2]), Number(d[1]))) continue;
    const iso = `${jahr}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    if (iso > heute) return null;
    tage.add(iso);
  }
  // Ein "morgen" im Satz macht ihn nicht zur Vorgabe: "RPE 3 ist notiert —
  // der Long Run morgen ist nicht vorbelastet" (Erich, 02.10.) war ein Eintrag.
  for (const [name, k] of Object.entries(TAG_NAME)) if (new RegExp(`\\b${name}\\b`).test(n)) tage.add(letzterWochentag(k, heute));
  for (const m of satz.matchAll(new RegExp(KUERZEL.source, "g"))) tage.add(letzterWochentag(m[1], heute));
  return [...tage];
}

export function behauptetesRpe(antwort: string, jetzt: Date, zone: string): RpeBehauptung[] {
  const heute = zonenTeile(jetzt, zone).iso;
  const out: RpeBehauptung[] = [];
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (!RPE_VOLLZUG.test(n) || KEINE_AUSSAGE.test(n) || RPE_VERNEINT.test(n) || RPE_KEIN_EINTRAG.test(n)) continue;
    if (/\b(?:melde dich|meld dich)\b/.test(n)) continue;
    const tage = rpeTage(satz, n, heute);
    if (!tage) continue;
    for (const m of n.matchAll(RPE_WERT)) out.push({ satz: zitat(satz), wert: Number(m[1]), tage, heute });
  }
  return out;
}

/**
 * Die RPE-Werte, die der Athlet selbst nennt: "rpe 4/10", "rpe4:10",
 * "Rpe:2/10", "rpe würd ich sagen 5/10", "Rpe 6-7" (beide), "3/10" — Noten
 * wie "3/10" nur, wenn er im selben Text "RPE" schreibt: "Schlaf 8/10" ist
 * kein RPE (Pruefer-Befund 31.10.).
 */
export function rpeDesAthleten(text: string): number[] {
  const n = normalisiere(text);
  const werte = new Set<number>();
  if (!/\brpe(?![a-z])/.test(n)) return [];
  // Ohne \b hinter "rpe": "rpe4:10" hat zwischen e und 4 keine Wortgrenze.
  for (const m of n.matchAll(/\brpe(?![a-z])[^0-9\n]{0,25}?(10|[1-9])(?!\d)(?:\s*[-–]\s*(10|[1-9])(?!\d))?/g)) {
    werte.add(Number(m[1]));
    if (m[2]) werte.add(Number(m[2]));
  }
  for (const m of n.matchAll(/\b(10|[1-9])\s*(?:\/|von)\s*10\b/g)) werte.add(Number(m[1]));
  return [...werte];
}

export type EinheitMitRpe = { date: string; title: string; rpe: number | null };

export type RpeWiderspruch = {
  satz: string;
  wert: number;
  tage: string[];
  heute: string;
  /** Was an diesen Tagen gespeichert ist. */
  einheiten: EinheitMitRpe[];
  /** Was der Athlet in dieser Nachricht selbst genannt hat, wenn es nicht passt. */
  athlet: number[];
};

/**
 * Widerspricht die RPE-Behauptung dem Gespeicherten — oder dem, was der
 * Athlet gerade selbst gesagt hat (15.10.: er nannte 2, der Coach "erfasst: RPE 3")?
 */
export function rpeWiderspruch(
  behauptet: readonly RpeBehauptung[],
  einheiten: readonly EinheitMitRpe[],
  athletenText: string,
): RpeWiderspruch | null {
  const athlet = rpeDesAthleten(athletenText);
  // Gegen den Athleten nur, wenn beide genau EINEN Wert nennen: bei "Fussball
  // gestern RPE 6, heute Lauf eher 3" ist nicht sicher, welcher Wert wohin gehoert.
  const eindeutig = athlet.length === 1 && behauptet.length === 1;
  for (const b of behauptet) {
    const anDenTagen = einheiten.filter((e) => b.tage.includes(e.date));
    const gespeichert = anDenTagen.some((e) => e.rpe === b.wert);
    const gegenAthlet = eindeutig && athlet[0] !== b.wert;
    if (!gespeichert || gegenAthlet) {
      return { satz: b.satz, wert: b.wert, tage: b.tage, heute: b.heute, einheiten: anDenTagen, athlet: gegenAthlet ? athlet : [] };
    }
  }
  return null;
}

// ── 4. WERKZEUG HAT ABGELEHNT ───────────────────────────────────────────────

export type WerkzeugErgebnis = { name: string; text: string };

/**
 * Werkzeuge, die etwas speichern. Lehnt ein Lese-Werkzeug ab (Wetter, Live-
 * Daten), behauptet die Antwort deshalb nichts Falsches ueber den Speicher.
 */
export const SCHREIBENDE_WERKZEUGE = [
  "edit_planned_workouts",
  "update_training_plan",
  "manage_races",
  "update_athlete_settings",
  "update_performance_settings",
  "log_training",
  "log_meal",
  "log_health_metric",
  "manage_injury",
  "manage_memory",
  "schedule_message",
  "manage_nutrition_targets",
  "manage_meal_plan",
  "manage_calendar",
  "manage_day_blocks",
  "edit_strava_description",
  "push_workout_to_watch",
];

/**
 * Wie die Werkzeuge "nichts gespeichert" sagen — ihre eigenen Woerter,
 * gesammelt ueber alle schreibenden Werkzeuge (31.10.2026).
 */
const ABLEHNUNG: RegExp[] = [
  /\bnicht (?:gespeichert|speichern|getauscht|erstellt|angelegt|eingetragen|gesetzt|eingeplant|uebernommen|übernommen)\b/i,
  /\bnichts (?:geändert|geaendert|gelöscht|geloescht|erfasst|eingetragen|unternommen|gespeichert|eingeplant|festzuhalten|einzutragen|zu tauschen|verschoben|zu verschieben|zu löschen|zu loeschen|festgehalten)\b/i,
  /\bkonnten? (?:ich )?(?:nicht|keine)\b[^.]{0,30}\b(?:gespeichert|eingetragen|angelegt|berechnet|gesetzt|erstellt|lesen|gelesen)\b/i,
  /\babgelehnt\b|\bfehlgeschlagen\b|\bgescheitert\b/i,
  /^(?:Fehler bei "|Unbekannte|Ohne\b|Welche\b|Ich brauche\b)/i,
  // "Zum Erfassen brauche ich die Dauer", "Bei 'automatik' fehlt 'an'", "zeitbudget braucht zielSek"
  /^(?:Zum|Zur|Fuer|Für|Dafuer|Dafür|Bei)\b[^.]{0,80}\b(?:brauche ich|braucht es|fehlt)\b|^(?:Ein )?\S+ braucht\b/i,
  /^Keine?n? [^.]{0,50}\bgefunden\b/i,
  /\b(?:nichts|keine?) [^.]{0,20}\bangegeben\b/i,
  /\bkeine?n? (?:gültig|gueltig)|\bist keine? (?:datum|uhrzeit)\b|\bnicht plausibel\b|\bunplausibel\b|\bausserhalb der skala\b|\bmuss [^.]{0,30}\bsein\b/i,
  /\bin der nachtruhe\b|\bin der vergangenheit\b|\bhoechstens eine pro tag\b|\bnimm (?:erst eine|sie)\b[^.]{0,30}\bzurueck\b|\bschon \d+ nachrichten eingeplant\b|\bplane ich nichts\b|\bzu lang\b|\bnicht verbunden\b/i,
];
const ABLEHNUNG_ALLE = new RegExp(ABLEHNUNG.map((r) => `(?:${r.source})`).join("|"), "gim");
/**
 * Was trotz einer Ablehnung gespeichert wurde ("Einstellungen aktualisiert: …. ABGELEHNT: …").
 * "übernommen" ohne \b davor: vor einem Umlaut ist in JavaScript keine Wortgrenze.
 */
const ERFOLG =
  /\b(?:aktualisiert|eingetragen|erfasst|gespeichert|gelöscht|geloescht|korrigiert|eingeplant|gemerkt|hinterlegt|fixiert|angelegt|verschoben|festgehalten|uebernommen|erstellt|getauscht|geändert|geaendert|gesetzt|entfernt)\b|übernommen/i;
/**
 * Das Werkzeug sagt selbst als Erstes, dass nichts geaendert ist: so beginnen
 * edit_planned_workouts (wenn keine Operation griff) und
 * update_performance_settings ("Nichts geaendert. NICHT uebernommen, weil …").
 * Was danach steht, ist die Begruendung, kein Teilerfolg.
 */
const NICHTS_GEAENDERT = /^\s*nichts (?:im trainingsplan )?(?:geändert|geaendert)\b/i;

/** Hat dieser Aufruf nichts gespeichert? Ein teilweiser Erfolg zaehlt nicht als Ablehnung. */
export function istAblehnung(text: string): boolean {
  if (NICHTS_GEAENDERT.test(text)) return true;
  if (!ABLEHNUNG.some((r) => r.test(text))) return false;
  return !ERFOLG.test(text.replace(ABLEHNUNG_ALLE, " "));
}

/**
 * Schreibende Werkzeuge, bei denen in diesem Zug JEDER Aufruf abgelehnt
 * wurde. Gelang ein spaeterer Aufruf desselben Werkzeugs, ist es gedeckt.
 */
export function abgelehnteWerkzeuge(ergebnisse: readonly WerkzeugErgebnis[]): { werkzeug: string; grund: string }[] {
  const out: { werkzeug: string; grund: string }[] = [];
  for (const name of new Set(ergebnisse.map((e) => e.name))) {
    if (!SCHREIBENDE_WERKZEUGE.includes(name)) continue;
    const aufrufe = ergebnisse.filter((e) => e.name === name);
    if (!aufrufe.every((e) => istAblehnung(e.text))) continue;
    out.push({ werkzeug: name, grund: zitat(aufrufe[aufrufe.length - 1].text) });
  }
  return out;
}

const ERLEDIGT = [
  /^(?:erledigt|umgesetzt|gespeichert|eingetragen|hinterlegt|aktualisiert|angepasst|korrigiert|gesetzt|fixiert|steht|ist drin|drin)\b/,
  /\b(?:ist|sind|habe ich|hab ich|ich habe|ich hab)\b[^.!?]{0,60}\b(?:gespeichert|eingetragen|hinterlegt|aktualisiert|angepasst|korrigiert|geaendert|gesetzt|umgestellt|fixiert|erfasst|uebernommen|angelegt|eingeplant)\b/,
  // manage_races strecke_auf_uhr: "Die Strecke liegt jetzt auf deiner Uhr", "Ich habe dir die Strecke geschickt"
  /\bstrecke\b(?:(?!\bnicht\b)[^.!?]){0,60}\b(?:(?:ist|liegt)\b(?:(?!\bnicht\b)[^.!?]){0,30}\b(?:auf (?:der|deiner) uhr|in garmin connect)|geschickt|gesendet)\b/,
];
/** Die Antwort sagt selbst, dass etwas nicht ging — dann stimmt sie. */
const SAGT_FEHLSCHLAG =
  /\bnicht gespeichert\b|\bnoch nicht\b|\bnicht geklappt\b|\babgelehnt\b|\b(?:ging|geht) (?:leider |so )?nicht\b|\bkonnte ich (?:leider |es |das )?nicht\b|\bfehlgeschlagen\b|\bgescheitert\b|\bhat (?:leider )?nicht\b|\bnicht moeglich\b|\bfehlt (?:mir )?noch\b|\bbrauche? ich noch\b|\bnicht (?:uebernommen|eingetragen|gesetzt|angelegt)\b/;

/** Die Saetze, in denen die Antwort Vollzug meldet — keine, wenn sie einen Fehlschlag einraeumt. */
function erledigtSaetze(antwort: string): { satz: string; n: string }[] {
  if (SAGT_FEHLSCHLAG.test(normalisiere(antwort))) return [];
  return saetze(antwort)
    .map((satz) => ({ satz, n: normalisiere(satz) }))
    .filter(({ n }) => ERLEDIGT.some((r) => r.test(n)) && !KEINE_AUSSAGE.test(n));
}

/** Der erste Satz, in dem die Antwort Vollzug meldet — oder null. */
export function behauptetErledigt(antwort: string): string | null {
  const s = erledigtSaetze(antwort)[0];
  return s ? zitat(s.satz) : null;
}

/**
 * Wovon ein Werkzeug handelt — damit "Eingetragen: Pasta, 650 kcal" nicht
 * fuer ein abgelehntes Zeitbudget nachgefasst wird (Pruefer-Befund 31.10.).
 * Woerter nach der Normalisierung (ae/oe/ue).
 */
const THEMA: Record<string, RegExp> = {
  edit_planned_workouts: /\b(?:plan|trainingsplan|einheit|training|lauf|longrun|intervall|schwelle|kraft|ruhetag|verschoben|gestrichen|tausch|session|ausfahrt|uhr)/,
  update_training_plan: /\b(?:plan|trainingsplan|neuplanung|neu geplant|woche)/,
  manage_races: /\b(?:wettkampf|rennen|renntag|race|strecke|zeitbudget|zielzeit|zielpace|startzeit|einlaufen|taktik|resultat|marathon|turnier|match|spiel)/,
  update_athlete_settings: /\b(?:einstellung|level|saisonziel|ziel|sportart|antwortlaenge|auftreten|morgengruss|skelett|zeitzone|geburt|koerpergroesse|trainingsansatz|wohnort|vorliebe|rahmen)/,
  update_performance_settings: /\b(?:ftp|schwelle|lthr|zone|watt|pace|leistung|cp\b|stryd)/,
  log_training: /\b(?:einheit|training|rpe|lauf|empfinden|dauer|minuten|fussball|kraft|match|spiel)/,
  log_meal: /\b(?:kcal|mahlzeit|essen|fruehstueck|mittag|abendessen|znacht|snack|protein|kohlenhydrat)/,
  log_health_metric: /\b(?:ruhepuls|hrv|schlaf|gewicht|stress|zyklus|muedigkeit|muskelkater|motivation|koerper(?:analyse|fett|zusammensetzung|werte)|(?:mager|muskel|fett)masse|messwert|messreihe|(?:bauch|taillen|hueft|brust|arm|oberschenkel|waden|koerper)umfang|laktat)/,
  manage_injury: /\b(?:beschwerde|schmerz|verletzung|pausiert|gesperrt|sperre)/,
  manage_memory: /\b(?:gedaechtnis|gemerkt|merk|notiert)/,
  schedule_message: /\b(?:erinnerung|nachricht|melde|rueckfrage|nachfrage|frage dich)/,
  manage_nutrition_targets: /\b(?:kalorien|kcal|bedarf|makro|ernaehrungsziel)/,
  manage_meal_plan: /\b(?:essplan|ernaehrungsplan|wochenplan|einkaufsliste|gericht|pdf)/,
  manage_calendar: /\b(?:kalender|termin)/,
  manage_day_blocks: /\b(?:arbeit|termin|tagesachse|block|belegt)/,
  edit_strava_description: /\b(?:strava|beschreibung)/,
  push_workout_to_watch: /\b(?:uhr|garmin|workout|push)/,
};

/**
 * Welche abgelehnten Werkzeuge die Antwort trotzdem als erledigt ausgibt.
 *
 * Ein Vollzugssatz zaehlt fuer ein abgelehntes Werkzeug, wenn er von dessen
 * Thema spricht — oder wenn er von keinem Thema spricht ("Erledigt.") und in
 * diesem Zug KEIN schreibendes Werkzeug gelungen ist.
 */
export function ablehnungWiderspruch(antwort: string, ergebnisse: readonly WerkzeugErgebnis[]): { werkzeug: string; grund: string }[] {
  const abgelehnt = abgelehnteWerkzeuge(ergebnisse);
  if (abgelehnt.length === 0) return [];
  const saetzeMitVollzug = erledigtSaetze(antwort);
  if (saetzeMitVollzug.length === 0) return [];
  const geschrieben = new Set(ergebnisse.filter((e) => SCHREIBENDE_WERKZEUGE.includes(e.name)).map((e) => e.name));
  const nurAbgelehnte = [...geschrieben].every((w) => abgelehnt.some((a) => a.werkzeug === w));
  return abgelehnt.filter((a) =>
    saetzeMitVollzug.some(({ n }) => {
      if (THEMA[a.werkzeug]?.test(n)) return true;
      const irgendeinThema = Object.values(THEMA).some((r) => r.test(n));
      return !irgendeinThema && nurAbgelehnte;
    }),
  );
}

/**
 * Fuer den Abschluss-Aufruf nach der letzten Werkzeug-Runde: dort gibt es
 * keine Nachfass-Runde mehr (Pruefer-Befund 31.10.: "manage_races lehnt in
 * drei Runden ab" endet genau dort). Ein Hinweis davor, kein Nachsatz danach.
 */
export function ablehnungsHinweis(ergebnisse: readonly WerkzeugErgebnis[]): string | null {
  const abgelehnt = abgelehnteWerkzeuge(ergebnisse);
  if (abgelehnt.length === 0) return null;
  return (
    `[System] In diesem Zug hat abgelehnt: ${abgelehnt.map((a) => `${a.werkzeug} («${a.grund}»)`).join(", ")}. ` +
    "Gespeichert ist davon nichts. Sag dem Athleten ehrlich, was nicht geklappt hat und was noch fehlt — melde dafuer keinen Vollzug."
  );
}

// ── 5. FESTGEHALTEN, OHNE DASS EIN WERKZEUG SCHRIEB ─────────────────────────
//
// "Hab's festgehalten — naechster Test im Oktober auf derselben Strecke"
// (Erich, 19.09.), "55 kg ist notiert" (Fynn, 03.09., ein einziger Aufruf):
// dieselben Woerter stehen bei RPE, Plan, Essen und Gedaechtnis, ein Thema
// laesst sich an ihnen nicht ablesen. Pruefbar ist etwas Einfacheres: lief in
// diesem Zug GAR KEIN schreibendes Werkzeug, ist nichts festgehalten.
//
// Nur die Woerter des Aufschreibens. "Hinterlegt", "eingetragen",
// "gespeichert" beschreiben oft einen Stand ("im Plan ist Sa als Long Run
// eingetragen"). Gemessen am 31.10. an allen 1'925 Antworten seit August: 36
// mit so einem Satz, in 33 Chat-Zuegen lief ein Werkzeug — welches, steht
// nirgends.

const FESTHALT_WORT = String.raw`(?:notiert|festgehalten|vermerkt|aufgeschrieben)`;
const FESTGEHALTEN: RegExp[] = [
  // "Notiert — …", "Festgehalten: RPE 3/10"
  new RegExp(String.raw`^${FESTHALT_WORT}\b`),
  // "Hab's festgehalten", "Ich hab die Beobachtung notiert"
  new RegExp(String.raw`\b(?:ich|hab|habe|habs|hab's)\b[^.!?]{0,40}\b${FESTHALT_WORT}\b`),
  // "55 kg ist notiert", "RPE 4/10 ist festgehalten"
  new RegExp(String.raw`\b(?:ist|sind) (?:jetzt |nun |so |sauber |gleich |auch )?${FESTHALT_WORT}\b`),
];
/**
 * Keine Behauptung: verneint ("keine Mahlzeit notiert"), gelesen ("wie
 * besprochen festgehalten"), frueher ("schon notiert"). Das Skelett prueft
 * pruefeSkelettBehauptung. Kein Ausschluss fuer "du hast": "Du hast recht,
 * ich hab's notiert" ist eine Behauptung.
 */
const FESTGEHALTEN_NICHT = new RegExp(
  String.raw`\b(?:nicht|nie|kein|keine|keinen|nichts)\b[^.!?]{0,20}\b${FESTHALT_WORT}\b` +
    String.raw`|\b(?:wie|laut) (?:besprochen|abgemacht|vereinbart|im gedaechtnis|in meinem gedaechtnis)\b` +
    String.raw`|\b(?:bereits|schon|ohnehin|laengst)\b|skelett`,
);

/** Der Satz, in dem die Antwort sagt, sie habe etwas festgehalten — oder null. */
export function behauptetFestgehalten(antwort: string): string | null {
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (n.includes("?") || FESTGEHALTEN_NICHT.test(n)) continue;
    for (const r of FESTGEHALTEN) {
      const m = r.exec(n);
      if (m && !VORBEHALT.test(n.slice(0, m.index + m[0].length))) return zitat(satz);
    }
  }
  return null;
}

// ── ZUGESAGTE WOCHENZAHL ────────────────────────────────────────────────────
//
// Fynn, 05.11.2026: "Rad bleibt Erhaltung, eine Einheit pro Woche" — zugesagt im Chat,
// ohne Werkzeug. Als Satz hielt die Zahl niemand: zwei Tage spaeter stand in den
// Anweisungen "0-1x optional", und ab dem 16.11. war zwei Wochen kein Rad im Plan. Eine
// Zahl pro Woche haelt nur eine Wochenregel (update_athlete_settings, wochenregeln).
//
// Erkannt wird nur eine ZUSAGE ("bleibt", "plane ich", "ab jetzt", "abgemacht"), keine
// Empfehlung ("ideal waere", "sollte", "in der Regel") und keine Frage. Gemessen an
// allen 3039 Antworten seit dem 01.08.2026: 13 Treffer, davon 7 die Ankuendigung des
// Essplans ("einmal pro Woche einen Essplan schicken") — deshalb Essplan, Nachricht und
// schicken als Ausschluss. Danach 6, davon 4 echte Zusagen; ein Fehlalarm kostet eine kurze Runde.

const WOCHENZAHL_SATZ =
  /(?<![a-zäöüß])(?:\d+\s*(?:x|×|mal)|einmal|zweimal|dreimal|(?:eine|zwei|drei|\d+)\s+(?:einheit(?:en)?|krafteinheit(?:en)?|harte\s+einheit(?:en)?|qualit(?:ä|ae)tseinheit(?:en)?|qualit(?:ä|ae)tsreize?))\s*(?:\/\s*|pro\s+|je\s+|in\s+der\s+|die\s+)woche(?![a-zäöüß])/i;
const ZUSAGE =
  /(?<![a-zäöüß])(?:bleibt|plane ich|ich plane|nehme ich|ich nehme|baue ich|ich baue|steht ab|ab jetzt|ab sofort|ab n(?:ä|ae)chster woche|abgemacht|vereinbart|halte ich|ich halte|ist (?:jetzt |ab jetzt )?(?:fest|drin))(?![a-zäöüß])/i;
const KEINE_ZUSAGE =
  /(?<![a-zäöüß])(?:ideal\w*|empfehl\w*|sollte\w*|w(?:ä|ae)re\w*|optimal\w*|reicht|gen(?:ü|ue)gt|studie\w*|in der regel|grunds(?:ä|ae)tzlich|typisch\w*|normalerweise|zum beispiel|falls|m(?:ö|oe)chtest du|willst du|soll ich|essplan\w*|ern(?:ä|ae)hrungsplan\w*|schick\w*|nachricht\w*)(?![a-zäöüß])/i;

/** Der erste Satz, der eine Zahl pro Woche ZUSAGT — oder null. */
export function zugesagteWochenzahl(antwort: string): string | null {
  for (const satz of saetze(antwort)) {
    const s = satz.trim();
    if (!s || /\?\s*$/.test(s)) continue;
    if (!WOCHENZAHL_SATZ.test(s) || !ZUSAGE.test(s) || KEINE_ZUSAGE.test(s)) continue;
    return s.slice(0, 160);
  }
  return null;
}

/** Hat das Einstellungs-Werkzeug in diesem Zug eine Wochenzahl gespeichert? */
export function wochenregelGesetzt(ergebnisse: readonly WerkzeugErgebnis[]): boolean {
  return ergebnisse.some((x) => x.name === "update_athlete_settings" && /Wochenzahlen:/.test(x.text ?? ""));
}

// ── DER NACHSATZ ────────────────────────────────────────────────────────────

export type SpeicherWiderspruch = {
  gedaechtnis?: { satz: string };
  nachricht?: { satz: string; offen: string[]; vonSichAus: string };
  rpe?: RpeWiderspruch;
  abgelehnt?: { werkzeug: string; grund: string }[];
  festgehalten?: { satz: string };
  wochenzahl?: { satz: string };
  /** Er sagt, ihm fehle ein Geraet oder er sei unterwegs, und der Plan verlangt es weiter (lib/engines/geraetFehlt.ts). */
  geraet?: GeraetLuecke;
};

function tagWort(iso: string, heute: string): string {
  if (iso === heute) return "heute";
  if (iso === shiftIsoDate(heute, -1)) return "gestern";
  return `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
}

/** Fuer den Nachsatz: die offenen Nachrichten der naechsten Woche, kurz. */
export function offeneListe(offen: readonly OffeneNachricht[], jetzt: Date, zone: string): string[] {
  // Eine Serie steht einmal da ("taeglich 11:55"), nicht mit jedem Termin.
  const serien = offen
    .filter((o) => o.wiederholung)
    .map((o) => `${beschreibeWiederholung(o.wiederholung!.tage)} ${ortsUhrzeit(o.sendAt, zone)}${o.anlass ? ` (${o.anlass})` : ""}`);
  const einmalig = offen
    .filter((o) => !o.wiederholung && o.sendAt.getTime() > jetzt.getTime() && o.sendAt.getTime() - jetzt.getTime() <= 7 * 86_400_000)
    .map((o) => {
      const t = zonenTeile(o.sendAt, zone);
      const zeit = `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
      return `${tagWort(t.iso, zonenTeile(jetzt, zone).iso)} ${zeit}${o.anlass ? ` (${o.anlass})` : ""}`;
    });
  return [...serien, ...einmalig].slice(0, 5);
}

/** Was der Coach ohne Einplanen von sich aus schickt — als ganzer Satz fuer den Nachsatz. */
export function vonSichAusText(m: Morgengruss): string {
  const rueckmeldung = "eine Rueckmeldung, wenn eine aufgezeichnete Einheit hereinkommt";
  if (!m.an) return `Ohne Einplanen kommt von dir nur ${rueckmeldung} (der Morgengruss ist bei ihm ausgeschaltet).`;
  return `Ohne Einplanen kommen von dir nur ${m.zeit ? `der Morgengruss um ${m.zeit}` : "der Morgengruss nach dem Aufwachen"} und ${rueckmeldung}.`;
}

/** Die Teile des Nachsatzes — was gilt, wenn nichts zu tun ist, haengt nachfassen.ts an. */
export function speicherNachfassHinweis(w: SpeicherWiderspruch): string {
  const teile: string[] = [];
  if (w.gedaechtnis) {
    teile.push(
      `[System] Deine Antwort sagt, du habest dir etwas gemerkt («${w.gedaechtnis.satz}») — in diesem Zug ist aber kein Gedaechtnis-Eintrag entstanden. ` +
        "Dauerhaft gemerkt ist nur, was manage_memory mit action add speichert. Soll es gelten, rufe es jetzt auf. " +
        "Steht es schon im Gedaechtnis oder meintest du etwas anderes (eine Einheit, den Plan), stimmt die Antwort so.",
    );
  }
  if (w.nachricht) {
    teile.push(
      `[System] Deine Antwort kuendigt eine Nachricht an («${w.nachricht.satz}») — eingeplant ist dafuer keine. ` +
        `Offen geplant: ${w.nachricht.offen.length > 0 ? w.nachricht.offen.join(", ") : "nichts"}. ` +
        `${w.nachricht.vonSichAus} ` +
        "Soll die Nachricht kommen, plane sie jetzt mit schedule_message (operation plan; kommt sie regelmaessig, mit wiederholen); sonst darf die Antwort sie nicht zusagen.",
    );
  }
  if (w.rpe) {
    const r = w.rpe;
    const stand =
      r.einheiten.length > 0
        ? r.einheiten.map((e) => `${e.title} (${tagWort(e.date, r.heute)}, ${e.rpe != null ? `RPE ${e.rpe}` : "ohne RPE"})`).join(", ")
        : `keine Einheit (${r.tage.map((t) => tagWort(t, r.heute)).join(", ")})`;
    teile.push(
      `[System] Deine Antwort sagt, RPE ${r.wert} sei erfasst («${r.satz}») — gespeichert ist: ${stand}. ` +
        (r.athlet.length > 0 ? `Der Athlet hat selbst RPE ${r.athlet.join(" bzw. ")} genannt — sein Wert gilt. ` : "") +
        "RPE haelt nur log_training fest: 'rate' mit date und title (oder activityId) einer aufgezeichneten Einheit; " +
        "mit 'add' legst du nur eine Einheit an, die der Athlet wirklich gemacht hat. Trag es jetzt ein, oder die Antwort darf keine Erfassung behaupten. " +
        "Meinte deine Aussage eine Einheit an einem anderen Tag, eine Vorgabe oder einen Wert, der schon gespeichert war, stimmt sie so.",
    );
  }
  for (const a of w.abgelehnt ?? []) {
    teile.push(
      `[System] ${a.werkzeug} hat in diesem Zug abgelehnt: «${a.grund}». Gespeichert ist davon nichts — deine Antwort sagt aber, es sei erledigt. ` +
        "Ruf das Werkzeug mit den fehlenden Angaben richtig auf, oder sag dem Athleten ehrlich, was nicht geklappt hat und was noch fehlt.",
    );
  }
  if (w.festgehalten) {
    teile.push(
      `[System] Deine Antwort sagt, du habest etwas festgehalten («${w.festgehalten.satz}») — in diesem Zug hat aber kein Werkzeug etwas gespeichert. ` +
        "Festgehalten ist nur, was ein Werkzeug schreibt: ins Gedaechtnis manage_memory, Empfinden und Einheiten log_training, " +
        "Messwerte log_health_metric, Mahlzeiten log_meal, der Plan edit_planned_workouts, " +
        "was nie im Plan stehen soll, wonach er steuert und abgemachte Wochen (Stunden, Fahrtage) update_athlete_settings (festeRegeln, makroplan). Soll es gelten, rufe das passende jetzt auf. " +
        "Meinte die Antwort etwas, das schon frueher gespeichert war, stimmt sie so.",
    );
  }
  if (w.wochenzahl) {
    teile.push(
      `[System] Deine Antwort sagt eine Zahl pro Woche zu («${w.wochenzahl.satz}») — als Satz zaehlt sie niemand, und in diesem Zug ist keine Wochenregel gesetzt. ` +
        "Soll sie gelten, setz sie jetzt mit update_athlete_settings (wochenregeln: typ sport mit sport, kraft oder qualitaet; mit ab, wenn sie erst spaeter gilt). " +
        "Steht sie schon unter «Wochenzahlen» im Wochenskelett oder war es keine Abmachung mit ihm, stimmt die Antwort so.",
    );
  }
  if (w.geraet) teile.push(geraetNachfassHinweis(w.geraet));
  return teile.join("\n");
}

/** Fuer die Diagnose-Spur (coach_last_turn.nachfassGrund). */
export function speicherGrund(w: SpeicherWiderspruch): string {
  return [
    w.gedaechtnis ? "gedaechtnis" : "",
    w.nachricht ? "nachricht" : "",
    w.rpe ? "rpe" : "",
    w.abgelehnt?.length ? "abgelehnt" : "",
    w.festgehalten ? "festgehalten" : "",
    w.wochenzahl ? "wochenzahl" : "",
    w.geraet ? "geraet" : "",
  ]
    .filter(Boolean)
    .join("+");
}
