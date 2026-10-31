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

import { shiftIsoDate, weekdayShortZurich, zonenTeile } from "@/lib/time";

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
const GEDAECHTNIS_ORT = "(?:im|ins|in meinem|in mein|in meinen) gedaechtnis";
const GEMERKT: RegExp[] = [
  // "Gemerkt." "Alles gemerkt, …" "Ist gemerkt."
  /^(?:alles |ist |jetzt )?gemerkt\b/,
  // "Das Abo hab ich mir gemerkt", "ich habe es mir gemerkt", "hab's mir dauerhaft gemerkt"
  /\b(?:hab|habe|habs|hab's)\b[^.!?]{0,40}\bgemerkt\b/,
  /\b(?:ist|sind) (?:jetzt |nun |so |fest )?gemerkt\b/,
  /\bmerke? ich mir\b/,
  /\bich merke? mir\b/,
  // "Ich hab's mir notiert", "habe ich mir aufgeschrieben"
  new RegExp(String.raw`\b(?:hab|habe|habs|hab's)\b[^.!?]{0,30}\bmir\b[^.!?]{0,30}\b(?:${MERK_VERB}|aufgeschrieben)\b`),
  // "Ich hab die Beobachtung notiert und schaue mit drauf" (Erich, 30.09.) —
  // nur mit einem Gegenstand, der ins Gedaechtnis gehoert. "Ich hab die
  // Einheit notiert" ist ein Training, "dein Fruehstueck" eine Mahlzeit.
  /\b(?:hab|habe)\b[^.!?]{0,12}\b(?:die|den|das|deine|deinen|dein)\s+(?:beobachtung|verlauf|stand|hinweis|info|wunsch|punkt|abmachung|absprache|vereinbarung|regel|vorgabe|vorliebe|rueckmeldung|korrektur)\w*\b[^.!?]{0,25}\b(?:notiert|festgehalten|vermerkt|gespeichert|aufgeschrieben)\b/,
  // "Mein Gedaechtnis merkt sich die Schreibweise auch fuers naechste Mal" (Robin, 30.09.)
  /\bgedaechtnis merkt sich\b/,
  // "Die Absprache ist jetzt im Gedaechtnis", "im Gedaechtnis festgehalten", "ins Gedaechtnis geschrieben"
  new RegExp(String.raw`\b(?:ist|sind|steht|stehen|liegt|liegen)\b[^.!?]{0,40}\b${GEDAECHTNIS_ORT}\b`),
  new RegExp(String.raw`\b${GEDAECHTNIS_ORT}\b[^.!?]{0,40}\b(?:${MERK_VERB}|geschrieben|aktualisiert|ergaenzt|korrigiert|angepasst)\b`),
  new RegExp(String.raw`\b(?:${MERK_VERB}|geschrieben|aktualisiert|ergaenzt|korrigiert|angepasst)\b[^.!?]{0,30}\b${GEDAECHTNIS_ORT}\b`),
  // "Ist so hinterlegt, dauerhaft: …" (30.10.) und "dauerhaft gespeichert"
  new RegExp(String.raw`\bdauerhaft\b[^.!?]{0,30}\b(?:${MERK_VERB}|gemerkt)\b`),
  new RegExp(String.raw`\b(?:${MERK_VERB}|gemerkt)\b[^.!?]{0,15}\bdauerhaft\b`),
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

/** Der Satz, in dem die Antwort sagt, etwas sei im Gedaechtnis — oder null. */
export function behauptetGemerkt(antwort: string): string | null {
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (n.includes("?") || GEMERKT_VERNEINT.test(n)) continue;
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

const ANKUENDIGUNG: RegExp[] = [
  /\b(?:ich )?meld(?:e)? (?:ich )?mich\b/,
  /\b(?:ich )?(?:frage|frag) (?:ich )?dich\b/,
  /\b(?:ich )?(?:schreibe|schreib) (?:ich )?dir\b/,
  /\b(?:ich )?(?:erinnere|erinner) (?:ich )?dich\b/,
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

/** Uhrzeit eines Satzes: "21:15", "21.15 Uhr", "um 8 Uhr" — nicht "14.11." und nicht "4:05/km". */
function uhrzeitIn(n: string): number | null {
  const hm = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?![.:/\d])/.exec(n);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const um = /\bum ([01]?\d|2[0-3]) uhr\b/.exec(n);
  return um ? Number(um[1]) * 60 : null;
}

/** Die genannten Tage als ISO-Datum in der Zone des Athleten. */
function tageIn(satz: string, n: string, heute: string): string[] {
  const tage = new Set<string>();
  if (/\buebermorgen\b/.test(n)) tage.add(shiftIsoDate(heute, 2));
  if (/\bmorgen\b/.test(n.replace(/\bam morgen\b/g, ""))) tage.add(shiftIsoDate(heute, 1));
  if (/\bheute\b/.test(n)) tage.add(heute);
  const jahr = Number(heute.slice(0, 4));
  for (const d of n.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(?!\d)/g)) {
    const kandidat = `${jahr}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
    // Ein Datum, das schon lange vorbei ist, meint das naechste Jahr.
    tage.add(kandidat < shiftIsoDate(heute, -60) ? `${jahr + 1}${kandidat.slice(4)}` : kandidat);
  }
  const kuerzel = [
    ...Object.keys(TAG_NAME)
      .filter((t) => new RegExp(`\\b${t}\\b`).test(n))
      .map((t) => TAG_NAME[t]),
    ...[...satz.matchAll(new RegExp(KUERZEL.source, "g"))].map((m) => m[1]),
  ];
  for (const k of kuerzel) {
    for (let i = 0; i < 7; i++) {
      const iso = shiftIsoDate(heute, i);
      if (weekdayShortZurich(iso) === k) {
        tage.add(iso);
        break;
      }
    }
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

export type OffeneNachricht = { sendAt: Date; anlass: string | null };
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
  const kuenftig = offen.filter((o) => o.sendAt.getTime() > jetzt.getTime());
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
const RPE_WERT = /\brpe\s*[:=]?\s*(10|[1-9])(?!\d|[.,]\d|\s*(?:[-–]|bis)\s*\d)(?:\s*(?:\/|von)\s*10\b)?/g;

export type RpeBehauptung = {
  satz: string;
  wert: number;
  /** Welche Tage gemeint sein koennen (Ortszeit) — ohne Angabe heute und gestern. */
  tage: string[];
  /** Heute in der Zone des Athleten — fuer "heute"/"gestern" im Nachsatz. */
  heute: string;
};

export function behauptetesRpe(antwort: string, jetzt: Date, zone: string): RpeBehauptung[] {
  const heute = zonenTeile(jetzt, zone).iso;
  const out: RpeBehauptung[] = [];
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (!RPE_VOLLZUG.test(n) || KEINE_AUSSAGE.test(n) || RPE_VERNEINT.test(n) || /\b(?:melde dich|meld dich)\b/.test(n)) continue;
    const tage = /\bvorgestern\b/.test(n)
      ? [shiftIsoDate(heute, -2)]
      : /\bgestern\b/.test(n)
        ? [shiftIsoDate(heute, -1)]
        : /\bheute\b/.test(n)
          ? [heute]
          : [heute, shiftIsoDate(heute, -1)];
    for (const m of n.matchAll(RPE_WERT)) out.push({ satz: zitat(satz), wert: Number(m[1]), tage, heute });
  }
  return out;
}

/**
 * Die RPE-Werte, die der Athlet selbst nennt: "rpe 4/10", "rpe4:10",
 * "Rpe:2/10", "rpe würd ich sagen 5/10", "Rpe 6-7" (beide), "3/10".
 */
export function rpeDesAthleten(text: string): number[] {
  const n = normalisiere(text);
  const werte = new Set<number>();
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
  for (const b of behauptet) {
    const anDenTagen = einheiten.filter((e) => b.tage.includes(e.date));
    const gespeichert = anDenTagen.some((e) => e.rpe === b.wert);
    const gegenAthlet = athlet.length > 0 && !athlet.includes(b.wert);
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
  /\bnicht (?:gespeichert|speichern|getauscht|erstellt|angelegt|eingetragen|gesetzt|eingeplant)\b/i,
  /\bnichts (?:geändert|geaendert|gelöscht|geloescht|erfasst|eingetragen|unternommen|gespeichert|eingeplant|festzuhalten|einzutragen|zu tauschen)\b/i,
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
/** Was trotz einer Ablehnung gespeichert wurde ("Einstellungen aktualisiert: …. ABGELEHNT: …"). */
const ERFOLG =
  /\b(?:aktualisiert|eingetragen|erfasst|gespeichert|gelöscht|geloescht|korrigiert|eingeplant|gemerkt|hinterlegt|fixiert|angelegt|verschoben|festgehalten|übernommen|uebernommen|erstellt|getauscht|geändert|geaendert|gesetzt|entfernt)\b/i;

/** Hat dieser Aufruf nichts gespeichert? Ein teilweiser Erfolg zaehlt nicht als Ablehnung. */
export function istAblehnung(text: string): boolean {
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
];
/** Die Antwort sagt selbst, dass etwas nicht ging — dann stimmt sie. */
const SAGT_FEHLSCHLAG =
  /\bnicht gespeichert\b|\bnoch nicht\b|\bnicht geklappt\b|\babgelehnt\b|\bging nicht\b|\bgeht nicht\b|\bkonnte ich nicht\b|\bfehlgeschlagen\b|\bhat nicht\b|\bnicht moeglich\b/;

/** Der Satz, in dem die Antwort Vollzug meldet — oder null, wenn sie einen Fehlschlag einraeumt. */
export function behauptetErledigt(antwort: string): string | null {
  if (SAGT_FEHLSCHLAG.test(normalisiere(antwort))) return null;
  for (const satz of saetze(antwort)) {
    const n = normalisiere(satz);
    if (!ERLEDIGT.some((r) => r.test(n)) || KEINE_AUSSAGE.test(n)) continue;
    return zitat(satz);
  }
  return null;
}

// ── DER NACHSATZ ────────────────────────────────────────────────────────────

export type SpeicherWiderspruch = {
  gedaechtnis?: { satz: string };
  nachricht?: { satz: string; offen: string[]; morgengruss: string };
  rpe?: RpeWiderspruch;
  abgelehnt?: { werkzeug: string; grund: string }[];
};

function tagWort(iso: string, heute: string): string {
  if (iso === heute) return "heute";
  if (iso === shiftIsoDate(heute, -1)) return "gestern";
  return `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
}

/** Fuer den Nachsatz: die offenen Nachrichten der naechsten Woche, kurz. */
export function offeneListe(offen: readonly OffeneNachricht[], jetzt: Date, zone: string): string[] {
  return offen
    .filter((o) => o.sendAt.getTime() > jetzt.getTime() && o.sendAt.getTime() - jetzt.getTime() <= 7 * 86_400_000)
    .slice(0, 5)
    .map((o) => {
      const t = zonenTeile(o.sendAt, zone);
      const zeit = `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
      return `${tagWort(t.iso, zonenTeile(jetzt, zone).iso)} ${zeit}${o.anlass ? ` (${o.anlass})` : ""}`;
    });
}

export function morgengrussText(m: Morgengruss): string {
  if (!m.an) return "der Morgengruss ist bei ihm ausgeschaltet";
  return m.zeit ? `der Morgengruss um ${m.zeit}` : "der Morgengruss nach dem Aufwachen";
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
        `Ohne Einplanen kommen von dir nur ${w.nachricht.morgengruss} und eine Rueckmeldung, wenn eine aufgezeichnete Einheit hereinkommt. ` +
        "Soll die Nachricht kommen, plane sie jetzt mit schedule_message (operation plan); sonst darf die Antwort sie nicht zusagen.",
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
        "RPE haelt nur log_training fest: 'rate' mit date und title (oder activityId) einer aufgezeichneten Einheit, sonst 'add' mit rpe. " +
        "Trag es jetzt ein, oder die Antwort darf keine Erfassung behaupten.",
    );
  }
  for (const a of w.abgelehnt ?? []) {
    teile.push(
      `[System] ${a.werkzeug} hat in diesem Zug abgelehnt: «${a.grund}». Gespeichert ist davon nichts — deine Antwort sagt aber, es sei erledigt. ` +
        "Ruf das Werkzeug mit den fehlenden Angaben richtig auf, oder sag dem Athleten ehrlich, was nicht geklappt hat und was noch fehlt.",
    );
  }
  return teile.join("\n");
}

/** Fuer die Diagnose-Spur (coach_last_turn.nachfassGrund). */
export function speicherGrund(w: SpeicherWiderspruch): string {
  return [w.gedaechtnis ? "gedaechtnis" : "", w.nachricht ? "nachricht" : "", w.rpe ? "rpe" : "", w.abgelehnt?.length ? "abgelehnt" : ""]
    .filter(Boolean)
    .join("+");
}
