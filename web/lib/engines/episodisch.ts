// Episodische Gedaechtnis-Eintraege erkennen — Aussagen ueber einen MOMENT
// statt ueber eine Tatsache.
//
// ── Der Anlass (belegt an Produktionsdaten, 12.08.2026) ──────────────────────
// Die Morgennachricht sprach von "den zwei Fussballmatches" — gemeint waren
// der 28.07. und der 01.08., also 11 bis 15 Tage her. Der Athlet: "die sind
// schon laengst vergangenheit".
//
// Die Ursache lag nicht am Modell. Von den sieben Eintraegen, die
// selectRelevantMemory der Morgennachricht mitgab, waren SECHS zwischen 14 und
// 21 Tagen alt, und sie beschrieben durchweg vergangene Kalendertage:
//   "Der Longrun findet definitiv am Sonntag 26.07. statt"
//   "Plan fuer KW30 (20.-26.07.2026) synchron halten"
//   "RPE-Feedback zur Mittwoch-Einheit (22.07.)"
//   "Fussball-Woche: Mo 27.07 ... Di 28.07 ... Sa 01.08"
// Fuer das Modell sahen sie aus wie zeitlose Fakten — der Gedaechtnis-Block
// traegt kein Datum, und die Auswahl kannte keinen Verfall.
//
// ── Warum "oefter aktualisieren" NICHT die Antwort ist ───────────────────────
// Der Athlet hat gefragt, ob das Gedaechtnis haeufiger erneuert werden muesste.
// Das wuerde nichts aendern: die Eintraege sind nicht veraltet, weil sie zu
// selten neu berechnet werden, sondern weil eine einmal wahre Aussage ueber
// einen bestimmten Tag als DAUERHAFTE Tatsache abgelegt wurde. Der eigentliche
// Schreiber ist lib/planTool.ts (executePlanTool legt die Chat-Instruktion
// woertlich als memory_entry ab) sowie settingsTool/performanceTool.
//
// ── Was hier passiert ───────────────────────────────────────────────────────
// Zwei Detektoren, beide rein gerechnet:
//   1. DATUMSANGABEN — enthaelt der Text Kalenderdaten und liegen ALLE davon
//      in der Vergangenheit, ist die Aussage abgelaufen. Ein Eintrag mit einem
//      Datum in der Zukunft (z.B. das Saisonziel am 31.12.) bleibt gueltig,
//      ein Eintrag ohne jedes Datum ist zeitlos und wird gar nicht angefasst.
//   2. RELATIVE ZEITWOERTER ("morgen", "diese Woche", "am Wochenende") — die
//      sind nur an dem Tag wahr, an dem sie geschrieben wurden. Diese Regel
//      gilt bewusst NUR fuer die Quelle "chat", also fuer das, was nebenbei
//      aus einem Gespraech mitgeschrieben wurde. Was der Athlet selbst
//      hinterlegt hat (manual), was der Coach bewusst gemerkt hat (coach-memo)
//      oder aus einem Dokument stammt (pdf:/phaseplan:), bleibt unberuehrt.
//
// ── Abgelaufen heisst NICHT geloescht ───────────────────────────────────────
// Ein abgelaufener Eintrag verschwindet aus der Pflichtmenge und wird stark
// abgewertet — er kommt nur noch mit, wenn die aktuelle Frage ihn direkt
// trifft ("wie war mein Longrun am 26.07.?"). Loeschen waere zu scharf: ein
// Satz wie "Seit dem 26.07. hat er Knieschmerzen" enthaelt ein vergangenes
// Datum UND einen fortbestehenden Gesundheitsfakt. Bei einer Frage zum Knie
// muss er wieder auftauchen koennen.

import { WIEDEREINSTIEG_PAUSE_TAGE, WIEDEREINSTIEG_WOCHEN } from "../wiedereinstieg";

/** Ab wann eine Aussage ueber einen Tag als ueberholt gilt. */
export const VERFALL_TAGE = 3;

// ── ERSETZT UND BEFRISTET (22.12.2026, Fynn: "er soll nie mehr etwas einfach so vergessen") ──
//
// Neues ersetzt Altes, ohne es zu loeschen: der alte Eintrag bekommt am ANFANG den Vermerk
// "[ersetzt am 22.12.2026]" (am Ende schnitte ihn die Kuerzung der Auswahl ab). Eine eigene
// Spalte waere sauberer, braucht aber eine Migration; der Vermerk steht dort, wo ihn auch
// der Athlet auf /profil sieht. Gesetzt wird er nur in markiereErsetzt (lib/repo.ts).

/** Die Quelle des taeglichen Merk-Laufs (lib/merkLauf.ts). Auf /profil "aus dem Chat gemerkt". */
export const MERK_SOURCE = "aus-chat";

/** Bewusst gemerkt — vom Coach im Gespraech oder vom Merk-Lauf. Solche Eintraege verfallen nicht ueber ihr Datum. */
export function istGemerkt(quelle: string): boolean {
  return quelle === "coach-memo" || quelle === MERK_SOURCE;
}

/**
 * Was ein neuerer Satz ersetzen darf. Eine Positivliste: von Hand, aus der Einrichtung, vom
 * Arzt oder aus einem Dokument ist nie dabei — das aendert nur der Athlet selbst.
 */
export const ERSETZBARE_QUELLEN = ["chat", "coach-memo", MERK_SOURCE];

const ERSETZT = /^\[ersetzt am (\d{1,2}\.\d{1,2}\.\d{4})\]/;

/** Der Vermerk fuer den Anfang des alten Eintrags; `tagIso` ist YYYY-MM-DD. */
export function ersetztVermerk(tagIso: string): string {
  const [j, m, t] = tagIso.split("-");
  return `[ersetzt am ${t}.${m}.${j}] `;
}

/** Das Datum, an dem dieser Eintrag ersetzt wurde — oder null. */
export function ersetztAm(inhalt: string): string | null {
  return ERSETZT.exec(inhalt)?.[1] ?? null;
}

/** "Gilt bis 01.01.2027" im Eintrag, als UTC-Tag — oder null. */
export function giltBis(inhalt: string): number | null {
  const m = /\bgilt bis (?:zum )?(\d{1,2})\.(\d{1,2})\.(\d{4})/i.exec(inhalt);
  return m ? tagAus(Number(m[3]), Number(m[2]), Number(m[1])) : null;
}

// ── ZUSTAENDE MIT ENDE (Audit Erich, 10.11.2026, F1) ─────────────────────────
//
// "coach-memo verfaellt nie, auch nicht ueber ein Datum" — das war fuer FAKTEN
// gebaut ("Fueling-Info IMMER proaktiv mitschicken") und galt genauso fuer
// ZUSTAENDE: der Eintrag vom 18.08. sagte "naechste 8 Wochen" und war am 10.11.
// noch Pflichtmenge; in drei weiteren Konten standen "Infekt noch aktiv (Stand
// 26.09.)" und "Wadenkontusion Tag 2 (23.09.)", die nie ausliefen. Ein Zustand
// mit Ende gehoert nicht in ein Gedaechtnis ohne Verfall. Drei enge Regeln, alle
// rein gerechnet und alle VOR der Ausnahme fuer coach-memo:
//   A  der Eintrag nennt selbst eine Dauer ("naechste 8 Wochen", "3 Wochen lang")
//   B  eine Zustandsnotiz des Coachs ("noch aktiv", "Tag 2")
//   C  ein Wiedereinstieg — er wird aus den Trainingstagen gerechnet und dauert
//      hoechstens sechs Wochen (lib/wiedereinstieg.ts)
// Abgelaufen heisst auch hier nicht geloescht: der Eintrag faellt aus der
// Pflichtmenge und kommt nur noch mit, wenn die Frage ihn trifft.

/** So lange gilt eine Zustandsnotiz des Coachs ohne neue Bestaetigung (dieselbe Schwelle wie die Trainingspause). */
export const ZUSTAND_VERFALL_TAGE = WIEDEREINSTIEG_PAUSE_TAGE;

const ZAHLWORT: Record<string, number> = { zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwoelf: 12 };
const ZAHL = "(\\d{1,2}|zwei|drei|vier|fuenf|sechs|sieben|acht|neun|zehn|elf|zwoelf)";
const SPANNE = ZAHL + "(?:\\s*(?:-|–|bis)\\s*" + ZAHL + ")?";
const EINHEIT = "(tagen?|wochen?|monaten?)";
/**
 * Bewusst eng: nur die ausdrueckliche Dauer AB JETZT ("die naechsten 8 Wochen").
 * "alle 2-3 Wochen" ist ein Rhythmus, "seit 3 Wochen" und "vor 2 Wochen" sind
 * Vergangenheit, "in 12 Wochen" ist ein Termin — keines davon sagt, wie lange die
 * Aussage gilt.
 *
 * "N Wochen lang" stand hier auch und ist wieder draussen (Pruefer-Befund
 * 11.11.2026): es beschreibt genauso Vergangenes ("2024 hatte ich 6 Wochen lang
 * einen Ermuedungsbruch") und Gewohnheiten ("3 Wochen lang aufbauen, 1 Woche
 * entlasten") — beides lief damit von selbst ab.
 */
const DAUER_MUSTER = [new RegExp("\\b(?:naechsten?|kommenden?|folgenden?)\\s+" + SPANNE + "\\s+" + EINHEIT + "\\b")];

/**
 * Eine REGEL, keine einmalige Dauer: "nach jedem Wettkampf die naechsten 3 Tage nur
 * locker" gilt nach jedem Wettkampf wieder. Steht so ein Wort im Eintrag, nennt er
 * keine eigene Dauer.
 */
const GEWOHNHEIT = /\b(?:jede[mnrs]?|immer|jeweils|grundsaetzlich|generell|stets|nach einem|nach einer)\b/;

/** Die Dauer in Tagen, die ein Eintrag selbst nennt — oder null. Bei einer Spanne die laengere. */
export function eigeneDauerTage(inhalt: string): number | null {
  const n = normalisiere(inhalt);
  if (GEWOHNHEIT.test(n)) return null;
  let tage: number | null = null;
  for (const muster of DAUER_MUSTER) {
    const m = muster.exec(n);
    if (!m) continue;
    const zahl = (s: string | undefined) => (s == null ? null : (ZAHLWORT[s] ?? Number(s)));
    const anzahl = Math.max(zahl(m[1]) ?? 0, zahl(m[2]) ?? 0);
    const je = m[3].startsWith("tag") ? 1 : m[3].startsWith("woche") ? 7 : 30;
    if (anzahl > 0) tage = Math.max(tage ?? 0, anzahl * je);
  }
  return tage;
}

/**
 * Zustandsnotizen: "Infekt noch aktiv (Stand 26.09.)", "Wadenkontusion Tag 2 (23.09.)".
 *
 * "Tag N" nur als Zaehlung eines Verlaufs — nicht "jeden Tag 2-3 Liter" oder "pro Tag
 * 3 Mahlzeiten" (Pruefer-Befund 11.11.2026). Und die Regel verlangt zusaetzlich ein
 * Kalenderdatum im Text (siehe pruefeEpisodisch): "spielt noch aktiv im Verein" ist
 * keine Momentaufnahme.
 */
const ZUSTAND = [/\bnoch aktiv\b/, /(?<!\b(?:jeden|pro|je|am|einen|ein|den|dem) )\btag \d{1,2}\b(?!\s*(?:-|–|bis|x|mal)\b)/];

const PHASENWORT = /\bwiedereinst(?:ieg|eiger)/;
/**
 * "Wiedereinstieg abgeschlossen" ist eine Tatsache ueber die Vergangenheit, kein
 * laufender Zustand — "noch nicht abgeschlossen" dagegen schon.
 */
const PHASE_VORBEI =
  /(?<!\bnicht )\b(?:abgeschlossen|beendet|vorbei)\b|\bkein(?:en)? wiedereinstieg\b|\bnicht mehr im wiedereinstieg\b/;
/**
 * Kein laufender Zustand, sondern eine Bedingung oder ein Vorhaben: "Wiedereinstieg
 * ins Fussballtraining erst nach Arztfreigabe (Kreuzband)". So ein Eintrag darf nicht
 * nach sechs Wochen verschwinden, solange die Freigabe aussteht.
 */
const PHASE_BEDINGT = /\b(?:erst nach|erst wenn|sobald|freigabe|operation|reha)\b/;

/**
 * Relative Zeitangaben. Nur in "chat"-Eintraegen ausgewertet.
 *
 * Bewusst mit Wortgrenzen: "heute" darf nicht in "heutere" o.ae. treffen, und
 * "morgen" nicht in "Morgenroutine" — genau diese Klasse von Teilstring-Treffern
 * hat die Kategorie-Erkennung im selben Modul jahrelang verzerrt.
 */
const RELATIV = [
  /\bheute\b/, /\bmorgen\b/, /\buebermorgen\b/, /\bgestern\b/, /\bvorgestern\b/,
  /\bdiese woche\b/, /\bnaechste woche\b/, /\bkommende woche\b/, /\bletzte woche\b/,
  /\bam wochenende\b/, /\bdieses wochenende\b/,
  /\bnaechsten\b/, /\bkommenden\b/, /\bab sofort ab\b/,
];

/** Ausdrueckliche Daueraussagen — siehe Regel 0b in pruefeEpisodisch. */
const DAUERHAFT = [
  /\b(kein|keine|keinen|nie|nicht)\b[^.!?]{0,40}\bmehr\b/,
  /\bab (sofort|jetzt)\b/,
  /\bdauerhaft\b/,
  /\bfuer immer\b/,
];
/** Ein genanntes Ende macht aus einer Daueraussage wieder eine Episode ("bis 10.10."). */
const BIS_DATUM = /\bbis\b[^.!?]{0,25}\d{1,2}\.\d{1,2}\./;

/**
 * "Kein MX mehr", "ab sofort", "dauerhaft" — ohne Ende und ohne relative
 * Zeitangabe. Dieselbe Pruefung wie Regel 0b in pruefeEpisodisch; die Auswahl
 * (lib/engines/memory.ts) behandelt solche Saetze wie eine Abmachung.
 */
export function istDaueraussage(inhalt: string): boolean {
  const n = normalisiere(inhalt);
  return DAUERHAFT.some((r) => r.test(n)) && !BIS_DATUM.test(n) && !RELATIV.some((r) => r.test(n));
}

// (WIEDEREINSTIEG_PAUSE_TAGE und WIEDEREINSTIEG_WOCHEN kommen aus lib/wiedereinstieg.ts — dort stehen die Zahlen aus Abschnitt 11.)

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

function tagAus(jahr: number, monat: number, tag: number): number | null {
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31) return null;
  const ms = Date.UTC(jahr, monat - 1, tag);
  const probe = new Date(ms);
  // Faengt den 31. Februar ab: Date.UTC rollt sonst kommentarlos weiter.
  if (probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag) return null;
  return ms;
}

/** Montag der angegebenen ISO-Kalenderwoche, als UTC-Millisekunden. */
function montagDerKw(jahr: number, kw: number): number | null {
  if (kw < 1 || kw > 53) return null;
  // ISO 8601: die Woche mit dem 4. Januar ist Woche 1.
  const vierterJanuar = new Date(Date.UTC(jahr, 0, 4));
  const wochentag = vierterJanuar.getUTCDay() || 7; // Sonntag = 7
  const montagWoche1 = Date.UTC(jahr, 0, 4 - (wochentag - 1));
  return montagWoche1 + (kw - 1) * 7 * 86_400_000;
}

/**
 * Alle Kalenderdaten aus einem Text, als UTC-Millisekunden.
 *
 * `bezug` ist der Zeitpunkt, an dem der Text entstanden ist — er liefert das
 * Jahr fuer Angaben ohne Jahreszahl ("26.07."). Ohne diesen Bezug waere ein
 * Eintrag vom Dezember, der den "05.01." nennt, um ein ganzes Jahr daneben.
 */
export function findeDaten(text: string, bezug: Date): number[] {
  const treffer: number[] = [];
  const bezugsJahr = bezug.getUTCFullYear();

  // 1. ISO: 2026-07-26
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const ms = tagAus(Number(m[1]), Number(m[2]), Number(m[3]));
    if (ms != null) treffer.push(ms);
  }

  // 2. Deutsch mit Jahr: 26.07.2026 oder 26.7.26
  for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g)) {
    const rohJahr = Number(m[3]);
    const jahr = rohJahr < 100 ? 2000 + rohJahr : rohJahr;
    const ms = tagAus(jahr, Number(m[2]), Number(m[1]));
    if (ms != null) treffer.push(ms);
  }

  // 3. Deutsch ohne Jahr: "26.07." oder "Di 28.07" — Jahr aus dem Bezug.
  //
  // ABGRENZUNG GEGEN KOMMAZAHLEN — der gefaehrlichste Teil dieses Moduls.
  // Uhrzeiten ("19:30-21:00") nutzen Doppelpunkte und treffen das Muster gar
  // nicht. Bei Kommazahlen ist es heikler:
  //   "58.58 km"        -> Tag 58 ist unmoeglich, faellt durch tagAus()
  //   "4.24 min/km"     -> Monat 24 ist unmoeglich, faellt durch tagAus()
  //   "ca. 1.5-2h"      -> 1. Mai! WAERE ein gueltiges Datum
  //   "22.5 km"         -> 22. Mai! ebenso
  //   "Abschnitt 13.5"  -> 13. Mai! ebenso
  // Deshalb die Zusatzregel: OHNE abschliessenden Punkt muss der Monat
  // zweistellig geschrieben sein. Deutsche Datumsangaben in dieser Kurzform
  // sind es praktisch immer ("28.07", "01.08"), Kommazahlen praktisch nie.
  // Der Preis ist ein verpasstes "27.7" — deutlich harmloser als ein
  // Trainingsumfang, der als Kalendertag gelesen wird.
  //
  // Der negative Lookahead verhindert ausserdem, dass "26.07.2026" hier
  // zusaetzlich mit dem falschen Bezugsjahr landet (Regel 2 hat es schon).
  for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})(\.)?(?!\d)/g)) {
    const tag = Number(m[1]);
    const monat = Number(m[2]);
    const mitPunkt = m[3] === ".";
    if (!mitPunkt && m[2].length < 2) continue;
    const ms = tagAus(bezugsJahr, monat, tag);
    if (ms == null) continue;
    // Jahreswechsel: nennt ein Eintrag vom Dezember den "05.01.", ist das
    // der Januar DANACH, nicht der elf Monate zurueckliegende.
    const abstandTage = (ms - bezug.getTime()) / 86_400_000;
    if (abstandTage < -300) {
      const naechstes = tagAus(bezugsJahr + 1, monat, tag);
      if (naechstes != null) { treffer.push(naechstes); continue; }
    }
    treffer.push(ms);
  }

  // 4. Kalenderwoche: KW30, KW 30 — gilt als Montag dieser Woche.
  for (const m of text.matchAll(/\bkw\s?(\d{1,2})\b/gi)) {
    const ms = montagDerKw(bezugsJahr, Number(m[1]));
    if (ms != null) treffer.push(ms);
  }

  return treffer;
}

export type Episodisch = {
  abgelaufen: boolean;
  /** Durch einen neueren Eintrag ersetzt — anders als ein blosser Zeitablauf hat er einen Nachfolger. */
  ersetzt?: boolean;
  /** Kurzer Grund fuer /admin und die Diagnose. */
  grund: string | null;
};

/**
 * Ist dieser Eintrag eine ueberholte Momentaufnahme?
 *
 * `jetzt` ist der Bewertungszeitpunkt (Millisekunden). Er wird von der Auswahl
 * auf den Tagesbeginn gerundet uebergeben, damit sich das Urteil innerhalb
 * eines Tages nicht aendert — sonst kippt die Reihenfolge zwischen zwei
 * Nachrichten und mit ihr der Prompt-Cache.
 */
export function pruefeEpisodisch(
  inhalt: string,
  quelle: string,
  erstellt: Date,
  jetzt: number,
  verfallTage = VERFALL_TAGE,
): Episodisch {
  const grenze = jetzt - verfallTage * 86_400_000;
  const n = normalisiere(inhalt);
  const TAG_MS = 86_400_000;

  // Ersetzt geht vor allem anderen, auch vor der Daueraussage: "kein MX unter der Woche,
  // dauerhaft" gilt nicht mehr, sobald er etwas anderes abgemacht hat.
  const ersetzt = ersetztAm(inhalt);
  if (ersetzt) return { abgelaufen: true, ersetzt: true, grund: `am ${ersetzt} durch einen neueren Eintrag ersetzt` };

  // Aerztliche Einschraenkungen und Testwerte laufen nie ueber die Zeit ab — die
  // Begruendung steht unten bei ihrer Regel. Sie stehen hier VOR den Zustaenden mit
  // Ende, damit "6 Wochen lang kein Laufen" vom Arzt nicht von selbst verfaellt.
  const nieUeberZeit = quelle === "arzt" || quelle === "testwerte-vorschlag";

  // ── C. Ein Wiedereinstieg im Gedaechtnis ─────────────────────────────────
  //
  // Der Zustand wird aus den Trainingstagen gerechnet und endet nach sechs
  // Wochen (lib/wiedereinstieg.ts). Eine Notiz darueber, die der Coach oder der
  // Chat geschrieben hat, darf ihn nicht ueberleben — bei Erich begruendeten
  // Eintraege vom August im November noch den Plan. Was der Athlet selbst
  // hinterlegt hat (manual, pdf), bleibt: dort steht oft seine Geschichte dabei.
  //
  // Diese Regel steht VOR der Daueraussage: ueber den Wiedereinstieg entscheidet
  // die Rechnung, auch wenn die Notiz "ab sofort" sagt. Sie greift nicht, wenn die
  // Notiz ihn als abgeschlossen nennt, an eine Bedingung knuepft ("erst nach
  // Arztfreigabe") oder ein Datum in der Zukunft nennt ("ab 15.01.") — das sind
  // eine Tatsache, eine Auflage und ein Vorhaben, kein laufender Zustand.
  const wiedereinstiegAbgelaufen = ((): Episodisch | null => {
    if (nieUeberZeit || !(quelle === "chat" || istGemerkt(quelle))) return null;
    if (!PHASENWORT.test(n) || PHASE_VORBEI.test(n) || PHASE_BEDINGT.test(n)) return null;
    if (findeDaten(n, erstellt).some((d) => d > jetzt)) return null;
    const ende = erstellt.getTime() + WIEDEREINSTIEG_WOCHEN * 7 * TAG_MS;
    if (ende >= jetzt) return null;
    const tage = Math.round((jetzt - erstellt.getTime()) / TAG_MS);
    return {
      abgelaufen: true,
      grund: `spricht von einem Wiedereinstieg, ${tage} Tage alt — er dauert hoechstens ${WIEDEREINSTIEG_WOCHEN} Wochen und wird aus den Trainingstagen gerechnet`,
    };
  })();
  if (wiedereinstiegAbgelaufen) return wiedereinstiegAbgelaufen;

  // Ein ausdruecklich genanntes Ende ("Gilt bis 01.01.2027") entscheidet, in beide
  // Richtungen und ohne Nachfrist: der letzte Tag gilt noch, der Tag danach nicht mehr.
  const ende = nieUeberZeit ? null : giltBis(inhalt);
  if (ende != null) {
    return ende + TAG_MS <= jetzt
      ? { abgelaufen: true, grund: `galt ausdruecklich nur bis ${new Date(ende).toISOString().slice(0, 10)}` }
      : { abgelaufen: false, grund: null };
  }

  // Eine ausdrueckliche Daueraussage ("ab sofort nach jedem Wettkampf 3 Tage nur
  // locker", "kein Alkohol mehr, Tag 1") gewinnt gegen A und B — sonst liefe eine
  // dauerhafte Abmachung ueber eine Zahl ab, die nur in ihr vorkommt.
  const dauerhaft = istDaueraussage(inhalt);

  // ── A. Der Eintrag nennt selbst, wie lange er gilt ───────────────────────
  //
  // "Naechste 8 Wochen 2:2" ist nach acht Wochen vorbei — auch als coach-memo.
  // Innerhalb der Dauer gilt er, selbst wenn ein genanntes Datum schon vergangen
  // ist ("ab 18.08. die naechsten 8 Wochen"): die Dauer ist die genauere Angabe.
  // Sie laeuft ab dem genannten Beginn, wenn der in der Zukunft liegt ("ab 15.12.
  // die naechsten 8 Wochen"), sonst ab dem Tag des Eintrags.
  const dauer = nieUeberZeit || dauerhaft ? null : eigeneDauerTage(inhalt);
  if (dauer != null) {
    const beginn = Math.max(erstellt.getTime(), ...findeDaten(n, erstellt).filter((d) => d > erstellt.getTime()));
    const ende = beginn + dauer * TAG_MS;
    if (ende < grenze) {
      const tage = Math.round((jetzt - ende) / TAG_MS);
      return { abgelaufen: true, grund: `nennt selbst eine Dauer von ${dauer} Tagen — seit ${tage} Tagen vorbei` };
    }
    return { abgelaufen: false, grund: null };
  }

  // ── B. Zustandsnotiz des Coachs ("noch aktiv", "Tag 2") ──────────────────
  //
  // Sie beschreibt einen Moment; 14 Tage nach ihrem Stand gilt sie nicht mehr als
  // solcher. Nur coach-memo: alles andere mit einem vergangenen Datum laeuft
  // ohnehin ueber Regel 1 ab.
  //
  // Nur mit einem Kalenderdatum im Text: das ist das Zeichen der Momentaufnahme
  // ("Stand 26.09.", "Tag 2 (23.09.)"). Ohne Datum ist "noch aktiv" oft ein
  // Dauerfakt ("spielt noch aktiv im Verein"). Der Stand ist nie aelter als der
  // Eintrag selbst — "Wade Tag 4; Kontrolle am 20.10. war unauffaellig", heute
  // geschrieben, galt sonst sofort als abgelaufen.
  const zustandsDaten = findeDaten(n, erstellt);
  if (!dauerhaft && istGemerkt(quelle) && zustandsDaten.length > 0 && ZUSTAND.some((r) => r.test(n))) {
    const stand = Math.max(erstellt.getTime(), ...zustandsDaten.filter((d) => d <= jetzt));
    if (stand < jetzt - ZUSTAND_VERFALL_TAGE * TAG_MS) {
      const tage = Math.round((jetzt - stand) / TAG_MS);
      return { abgelaufen: true, grund: `Zustandsnotiz, Stand vor ${tage} Tagen` };
    }
    return { abgelaufen: false, grund: null };
  }

  // ── 0. Bewusst gemerkte Fakten verfallen NIE ueber ein Datum ─────────────
  //
  // DER FALL, der das noetig machte (aus Produktion): ein coach-memo lautete
  // "[protokoll][verhalten] Fueling-Info bei Rennwochenenden IMMER proaktiv im
  // Morgenbericht mitschicken ... Coach hat das einmal vergessen (07.08.26)".
  // Das Datum ist hier die BEGRUENDUNG, nicht die Gueltigkeit — die Anweisung
  // gilt dauerhaft ("IMMER"). Trotzdem galt der Eintrag ab dem dritten Tag als
  // abgelaufen und war in der Morgennachricht unsichtbar. Vier Tage vor dem
  // naechsten Rennen.
  //
  // Warum NUR coach-memo und nicht auch manual/pdf (das war der urspruengliche
  // Vorschlag): an den echten 33 Eintraegen gemessen haette die weite Fassung
  // zwei Eintraege geaendert, und einer davon zu Unrecht — der manuelle Eintrag
  // "ich befinde mich aktuell in phase 1 woche 2-3 und kw30" ist 21 Tage alt
  // und tatsaechlich ueberholt. `manual` ist Freitext des Athleten und kann
  // eine Momentaufnahme sein; `coach-memo` entsteht ausschliesslich ueber
  // manage_memory 'remember' und existiert genau dafuer, dass ein Fakt bestehen
  // bleibt (siehe die Quote-Ausnahme in repo.ts addMemoryEntry).
  //
  // Ueberholt wird ein coach-memo nicht durch Zeitablauf, sondern indem der
  // Coach ihn mit manage_memory 'forget' entfernt, oder indem ein neuerer ihn ersetzt
  // (ganz oben). Dasselbe gilt fuer den Merk-Lauf: ein Ende schreibt er ausdruecklich hin.
  if (istGemerkt(quelle)) return { abgelaufen: false, grund: null };

  // ZWEI WEITERE QUELLEN, aus je eigenem Grund.
  //
  // "arzt": eine aerztliche Einschraenkung ist laut Dokument A bindend und
  // uebersteuert jede Framework-Regel. Sie nach Tagen verfallen zu lassen
  // waere schlimmer als sie nie erfasst zu haben — der Coach haette sie
  // einmal gesehen und plante danach wieder dagegen. Aufgehoben wird sie
  // ausdruecklich (der Athlet sagt, dass sie nicht mehr gilt), nicht durch
  // Zeitablauf.
  //
  // "testwerte-vorschlag": traegt fast immer ein Datum im Text ("Stand
  // 2026-03-15"), und genau darauf schlaegt die Kalenderdatums-Regel unten
  // an. Ein Testwert vom Maerz ist im August aber immer noch der aktuellste
  // Testwert — das Datum sagt, WANN gemessen wurde, nicht bis wann es gilt.
  if (quelle === "arzt" || quelle === "testwerte-vorschlag") return { abgelaufen: false, grund: null };

  // ── 0b. Eine ausdrueckliche Daueraussage verfaellt nicht ueber ihr Datum ──
  //
  // "Ab 01.10.2026 kein MX mehr" oder "der Social Ride findet nicht mehr
  // statt (01.10.)" nennen ein vergangenes Datum — es sagt, SEIT WANN etwas
  // gilt, nicht bis wann (Pruefer-Befund 26.10.2026). Ein /profil-Eintrag
  // dieser Art war ab dem vierten Tag fuer den Chat unsichtbar, waehrend die
  // Planung ihn weiter sah. Bewusst eng: nur ausdrueckliche Dauer-Woerter, und
  // nie, wenn ein Ende ("bis 10.10.") oder eine relative Angabe ("heute nicht
  // mehr") daneben steht.
  if (istDaueraussage(inhalt)) return { abgelaufen: false, grund: null };

  // ── 1. Kalenderdaten ─────────────────────────────────────────────────────
  const daten = findeDaten(n, erstellt);
  if (daten.length > 0) {
    const juengstes = Math.max(...daten);
    if (juengstes < grenze) {
      const tage = Math.round((jetzt - juengstes) / 86_400_000);
      return { abgelaufen: true, grund: `letztes genanntes Datum liegt ${tage} Tage zurueck` };
    }
    // Steht ein Datum in der Zukunft (Saisonziel, naechster Wettkampf), ist
    // der Eintrag ausdruecklich NICHT abgelaufen — auch dann nicht, wenn er
    // nebenbei relative Woerter enthaelt.
    return { abgelaufen: false, grund: null };
  }

  // ── 2. Relative Zeitangaben, nur bei nebenbei mitgeschriebenen Eintraegen ─
  //
  // "morgen mache ich den Longrun" ist genau einen Tag lang wahr. Was der
  // Athlet selbst hinterlegt oder der Coach bewusst gemerkt hat, faellt
  // bewusst NICHT unter diese Regel — dort steht die Absicht dahinter, nicht
  // eine beilaeufige Notiz.
  if (quelle === "chat" && erstellt.getTime() < grenze && RELATIV.some((r) => r.test(n))) {
    const tage = Math.round((jetzt - erstellt.getTime()) / 86_400_000);
    return { abgelaufen: true, grund: `beilaeufige Notiz mit relativer Zeitangabe, ${tage} Tage alt` };
  }

  return { abgelaufen: false, grund: null };
}
