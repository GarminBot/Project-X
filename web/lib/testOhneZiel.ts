// Ein Leistungstest hat keine Zielvorgabe.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Ein Feldtest mit "Zielbereich 4:30–4:35/km" ist eine Schwelleneinheit: das
// Ergebnis kann die Vorgabe nicht deutlich ueberschreiten, und die Zonen veralten
// trotz Test. Dasselbe tut der Hinweis auf den letzten Wert ("wir pruefen, ob du
// ueber die 223 W kommst", "orientier dich an deinem Wert vom Oktober"): er setzt
// einen Anker. In den Plaenen standen beide.
//
// Die Regel (Trainingsgrundlagen, Leistungstests): ein Testauftrag enthaelt nur das
// Protokoll, einen Pacing-Hinweis ("gleichmaessig maximal, nicht zu schnell
// starten") und was gewertet wird. Werte fuer das Einlaufen, Einrollen, die
// Steigerungen und das Auslaufen gehoeren zum Protokoll und bleiben. Die Werte vor
// dem Test dienen erst danach als Plausibilitaets-Pruefung.
//
// ── WIE GELESEN WIRD ────────────────────────────────────────────────────────
// Ein Test ist eine Zeile, deren Titel einen Leistungstest nennt (Feldtest,
// Rampentest, FTP-Test, Zeitfahren, Stufentest, Testtag …) — kein Gel- oder
// Talk-Test, kein Fahrwerks- oder Materialtest, kein Kraft-Retest, und nicht ein
// Titel, der den Test nur als Bezug nennt ("Grundlauf zwischen Feldtest und
// Wochenende", "Stretching nach dem Test").
//
// Gelesen wird je Satzteil (getrennt durch Komma, Strichpunkt, Doppelpunkt,
// Gedankenstrich oder Pfeil, nie innerhalb einer Klammer). Ein Zielwert ist ein Tempo
// (/km, /100 m), eine Leistung (W), ein Puls (bpm) oder ein Prozent der Schwelle in
// einem Satzteil, der kein Einlaufen, Einrollen, Steigern, Auslaufen oder Pausieren
// nennt — und kein blosser Unterschied ("8–12 bpm tieferer Puls vor 10 Uhr"). Dazu
// der Bezug auf den letzten Wert, auch ohne Zahl ("orientier dich an deinem Wert vom
// 21.10."). Steht der Wert nur in einer Klammer, ist nur die Klammer der Zielwert.
// Gemessen an allen Testzeilen der Produktion seit dem 01.08.2026: 12 Tests, 4 mit
// Zielwert, kein Fehlalarm.
//
// ── WAS DER CODE TUT ────────────────────────────────────────────────────────
// Er sagt es der Planung im Auftrag und zaehlt einen Zielwert als Verstoss fuer den
// zweiten Versuch. Was danach noch steht, bereinigt das Netz (testOhneZielwert):
// die Satzteile mit dem Zielwert fallen weg, der Rest des Textes — Strecke,
// Tageszeit, Protokoll — bleibt, und ein Satz ohne Zielwert kommt dazu. Fehlt danach
// der Testteil selbst, kommt fuer Laufen und Rad das Protokoll aus diesem Modul; fuer
// andere Tests aendert das Netz nichts, und die Pruefung meldet es dem Coach.
//
// Reine Rechnung, ohne Datenbank.

import { istErsatzTitel } from "./ersatzTitel";
import { sportFamilie, watchSportHinweis } from "./sportFamilie";

export const TEST_TITEL =
  /(?<![a-zäöüß])(?:(?:feld|leistungs|schwellen|rampen|ramp|ftp|stufen|laktat|vdot|css)[-\s]?(?:re)?test|zeitfahren|(?:re)?test(?:lauf|fahrt|block|tag)?)(?![a-zäöüß])/i;
/**
 * Ein bestimmter Test (Feldtest, Rampentest, FTP-Test …) bleibt einer, was immer der Titel sonst
 * nennt ("VDOT-Feldtest in Wettkampfschuhen", "FTP-Retest"). Die Ausschluesse darunter gelten nur
 * fuer die allgemeinen Woerter: Test, Testlauf, Testfahrt, Zeitfahren.
 */
const BESTIMMTER_TEST = /^(?:feld|leistungs|schwellen|rampen|ramp|ftp|stufen|laktat|vdot|css)[-\s]?(?:re)?test$/i;
const KEIN_LEISTUNGSTEST = /gel-?test|talk-?test|fahrwerk|reifen|material|kraft-?(?:re)?test|schuh|vertr(?:ä|ae)glich/i;
/**
 * Ein allgemeines Testwort in einem Training: "Testlauf im Renntempo", "Testfahrt neues
 * Zeitfahrrad", "Zeitfahren 2x20 Min", "Test-Wettkampf 5 km", "Kadenz-Test". Als Test gelesen,
 * verloren solche Einheiten auf der Uhr ihre Ziele, und das Netz schrieb ihren Text zum
 * Testprotokoll um (Pruefer, 16.11.2026).
 */
const KEIN_TEST_TRAINING =
  /renntempo|wettkampftempo|wettkampf(?!test)|simulation|generalprobe|probe(?:lauf|fahrt)|(?<![a-zäöüß])neue[snrm]?(?![a-zäöüß])|aero|position|kadenz|technik|\d\s*[x×]\s*\d/i;
/** Der Hauptteil eines Tests, auch wenn daneben "locker" oder "Pause" steht ("20 Min Zeitfahren ohne Pause"). */
const HAUPTTEIL = /test|zeitfahren|maximal|all[-\s]?out|vollgas|hauptteil|so\s+schnell/i;
/**
 * Der Test ist nur Bezug: "zwischen Feldtest und Wochenende", "Vorbereitung Feldtest", "nach dem
 * Test". Oder er faellt aus: "Lockerer Lauf statt «20-Min-Feldtest»", "Ruhiger Lauf anstelle des
 * Feldtests".
 */
const NUR_BEZUG =
  /(?:nach|vor|zwischen|vorbereitung|seit|vom|zum|f(?:ü|ue)r|statt|anstatt|anstelle|ohne)\s+(?:dem|den|der|die|das|des)?\s*[«»"„“”‹›']?\s*[\w-]*\s*$/i;

const WERTE = [
  // Tempo: 4:30/km, 4:30–4:35 min/km, 1:45/100 m
  /\d{1,2}[:.']\d{2}\s*(?:(?:–|-|bis)\s*\d{1,2}[:.']\d{2}\s*)?(?:min\s*)?(?:\/|pro\s+)\s*(?:km|100\s*m)/i,
  // Leistung: 223 W, 240–250 W, 300 Watt
  /\d{2,4}\s*(?:(?:–|-|bis)\s*\d{2,4}\s*)?(?:w|watt)(?![a-zäöüß])/i,
  // Puls: 165 bpm, 160–170 Schlaege
  /\d{2,3}\s*(?:(?:–|-|bis)\s*\d{2,3}\s*)?(?:bpm|schl(?:ä|ae)ge|s\/min)(?![a-zäöüß])/i,
  // Prozent der Schwelle: 95 % FTP, 100 % der Schwelle
  /\d{2,3}\s*%\s*(?:der\s+|deiner\s+)?(?:ftp|schwelle|cp|lthr|hf\s*max)/i,
];
/**
 * Der Bezug auf den letzten Wert, auch ohne Zahl: "orientier dich an deinem Wert vom
 * 21.10.", "ob du ueber deine alte FTP kommst", "so schnell wie beim letzten Test".
 * Nicht: "orientier dich an deinem Gefuehl".
 */
const ANKER = [
  /orientier\w*\s+dich\s+(?:an|am)\s+(?:(?:dem|deinem|deiner|der|den|deine[nm]?)\s+)?(?:[a-zäöüß]+\s+){0,2}(?:wert|werten|ergebnis|test|pace|tempo|zeit|leistung|watt|puls|schnitt)/i,
  /ob\s+du\s+(?:(?:ü|ue)ber|unter)\s+(?:die|den|das|deine[nm]?|dem|der)\b/i,
  /wie\s+(?:beim|im)\s+letzten\s+(?:test|mal)/i,
];
/**
 * Rampen- und Stufentests: Startwert, Stufen und Steigerung SIND das Protokoll ("Start
 * bei 100 W, jede Minute +20 W"). Dort ist ein Wert nur mit einem Ziel- oder Bezugswort
 * ein Zielwert ("Ziel: ueber 250 W", "aktuell 219 W"). Gelesen am Testwort selbst
 * (istStufentest): "30-Min-Feldtest Laktatschwelle" ist ein Feldtest.
 */
const STUFENTEST = /ramp|stufen|laktat/i;
const ZIELWORT = /(?<![a-zäöüß])ziel|(?<![a-zäöüß])halte|mindestens|nicht\s+(?:unter|(?:ü|ue)ber)/i;
/** Der Wert stammt aus einer frueheren Messung: auch ohne "Ziel" ein Anker. */
const BEZUGWORT = /aktuell|bisher|zuletzt|letzte[nrs]?(?![a-zäöüß])|(?<![a-zäöüß])alte[nrs]?(?![a-zäöüß])|gesch(?:ä|ae)tzt|vom\s+\d/i;
/** Der Satzteil gehoert zum Protokoll um den Test herum. */
const NEBENTEIL =
  /einlauf|einroll|einschwimm|aufw(?:ä|ae)rm|warm[- ]?up|locker|auslauf|ausroll|ausschwimm|ausfahr|ausklang|ausklingen|cool[- ]?down|steiger|antritt|pause|erhol|traben|(?<![a-zäöüß])geh(?:en|pause)(?![a-zäöüß])|einfahr/i;
/** Ein Satzteil, der den Ablauf traegt: eine Dauer, eine Strecke, Wiederholungen oder der Testteil selbst. */
const ABLAUF = /\d+\s*(?:min|minuten|sek|s|m|km)(?![a-zäöüß])|\d\s*[x×]\s*\d|rampe|abbruch|testblock|zeitfahren/i;
/** Ein Unterschied ist kein Zielwert ("8–12 bpm tieferer Puls", "5 bpm mehr toleriert"). */
const UNTERSCHIED = /^\s*(?:tiefer|h(?:ö|oe)her|mehr|weniger|unter|(?:ü|ue)ber)/i;
/** Trennt Satzteile — ausserhalb von Klammern, nie ein Doppelpunkt oder Komma zwischen Ziffern (4:30, 1,0). */
const TRENNER = /^(?:,\s+|;\s+|:\s+|\s+[–—]\s+|\s+(?:→|->)\s+)/;
/** Ein abgekuerzter Satzteil vor einer Zahl ("bzw. 416 W") beendet keinen Satz. */
const ABKUERZUNG = /(?:^|[^a-zäöüß])(?:bzw|ca|evtl|inkl|max|vs|usw|etc|nr|z\.\s?b|d\.\s?h|u\.\s?a)$/i;
/** Ein Nebensatz, der seinen kurzen Hauptsatz mitnimmt ("wir pruefen, ob du ueber …"). */
const NEBENSATZ = /^(?:ob|dass|wie|wenn|damit)\b/i;
/** Die verkuerzte Fortsetzung eines gestrichenen Satzteils ("…, nicht an einem Ballerina-Start"). */
const FORTSETZUNG = /^nicht\s+(?:an|am|nach|auf|mit|bei|zu|zum|(?:ü|ue)ber)\b/i;

export type TestZeile = { title: string; detail?: string | null; sessionTyp?: string | null; watchSport?: string | null; arbeitMin?: number | null };

/**
 * Ein Rampen- oder Stufentest: dort sind Startwert und Stufen das Protokoll. Gelesen am
 * Testwort, nicht am ganzen Titel: "20-Min-Feldtest (statt Rampentest)" ist ein Feldtest.
 */
export function istStufentest(titel: string): boolean {
  const m = TEST_TITEL.exec(titel);
  return m != null && STUFENTEST.test(m[0]);
}

/**
 * Weist ein Schrittname den Schritt als Teil um den Test herum aus (Einlaufen, Steigerung,
 * Pause …)? Gelesen wird nur sein erster Satzteil, wie im Text je Satzteil: "Testblock 20 Min,
 * nicht zu locker starten" ist der Hauptteil, "Einlaufen locker" nicht.
 */
export function istNebenteilName(name: string): boolean {
  const satz = saetze(name)[0];
  if (!satz) return false;
  const kopf = satzteile(satz.trim().replace(/[.!?]*\s*$/, ""))[0]?.text ?? "";
  return NEBENTEIL.test(kopf) && !HAUPTTEIL.test(kopf);
}

/** Nennt der Titel einen Leistungstest? */
export function istLeistungstest(z: Pick<TestZeile, "title" | "sessionTyp">): boolean {
  // Eine Ersatzzeile der Beschwerden-Sperre nennt den Test nur, der ausfaellt (lib/ersatzTitel.ts).
  if (z.sessionTyp === "ruhe" || istErsatzTitel(z.title)) return false;
  const m = TEST_TITEL.exec(z.title);
  if (!m) return false;
  if (!BESTIMMTER_TEST.test(m[0]) && (KEIN_LEISTUNGSTEST.test(z.title) || KEIN_TEST_TRAINING.test(z.title))) return false;
  return !NUR_BEZUG.test(z.title.slice(Math.max(0, m.index - 30), m.index));
}

/** Ein Wert in diesem Text, der nicht nur einen Unterschied beschreibt. */
function hatWert(teil: string): boolean {
  for (const muster of WERTE) {
    const g = new RegExp(muster.source, "gi");
    for (const m of teil.matchAll(g)) {
      if (!UNTERSCHIED.test(teil.slice((m.index ?? 0) + m[0].length))) return true;
    }
  }
  return false;
}

/**
 * Ein Zielwert in diesem Text — oder der Bezug auf den letzten Wert. Bei einem Rampen-
 * oder Stufentest (`stufen`) nur mit Ziel- oder Bezugswort.
 */
function zielwertIn(teil: string, stufen: boolean): boolean {
  if (NEBENTEIL.test(teil)) return false;
  if (ANKER.some((a) => a.test(teil))) return true;
  if (!hatWert(teil)) return false;
  return !stufen || ZIELWORT.test(teil) || BEZUGWORT.test(teil);
}

/** Zerlegt einen Text in Saetze samt Satzzeichen — nie innerhalb einer Klammer, nie in einem Datum. */
function saetze(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let tiefe = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") tiefe++;
    else if (c === ")") tiefe = Math.max(0, tiefe - 1);
    if (tiefe > 0) continue;
    if (c === "\n") {
      // Ein Zeilenende nach einem Satzzeichen gehoert als Abstand zum naechsten Satz.
      if (text.slice(start, i).trim()) {
        out.push(text.slice(start, i + 1));
        start = i + 1;
      }
      continue;
    }
    if (c !== "." && c !== "!" && c !== "?") continue;
    const vor = text[i - 1] ?? "";
    const nach = text.slice(i + 1, i + 3);
    if (/\d/.test(vor) && /\d/.test(text[i + 1] ?? "")) continue; // 4.30, 21.10
    if (/^\s?[a-zäöüß(]/.test(nach) || /^[,;:)]/.test(nach)) continue; // "vom 15.10. hinaus", "vom 21.10. (4:30/km)", "vom 26.10.; nur"
    if (/^\s?\d/.test(nach) && (/\d/.test(vor) || ABKUERZUNG.test(text.slice(Math.max(0, i - 6), i)))) continue;
    out.push(text.slice(start, i + 1));
    start = i + 1;
  }
  if (start < text.length) out.push(text.slice(start));
  return out.filter((s) => s.trim());
}

type Teil = { text: string; nach: string };

/** Die Satzteile eines Satzes ohne sein Satzzeichen, samt dem Trenner hinter jedem. */
function satzteile(satz: string): Teil[] {
  const out: Teil[] = [];
  let tiefe = 0;
  let start = 0;
  for (let i = 0; i < satz.length; i++) {
    const c = satz[i];
    if (c === "(") tiefe++;
    else if (c === ")") tiefe = Math.max(0, tiefe - 1);
    if (tiefe > 0 || c === "(" || c === ")") continue;
    const m = TRENNER.exec(satz.slice(i));
    if (!m) continue;
    out.push({ text: satz.slice(start, i), nach: m[0] });
    i += m[0].length - 1;
    start = i + 1;
  }
  out.push({ text: satz.slice(start), nach: "" });
  // Ein kurzes Etikett vor einem Doppelpunkt gehoert zu dem, was folgt ("Ziel: ueber
  // 250 W", "Struktur: 10 Min …"): faellt der Wert, faellt das Etikett mit.
  const teile = out.filter((t) => t.text.trim());
  for (let i = teile.length - 2; i >= 0; i--) {
    if (/^:\s+$/.test(teile[i].nach) && teile[i].text.trim().split(/\s+/).length <= 2) {
      teile.splice(i, 2, { text: teile[i].text + teile[i].nach + teile[i + 1].text, nach: teile[i + 1].nach });
    }
  }
  return teile;
}

/** Die Klammern auf der obersten Ebene eines Satzteils. */
function klammern(text: string): { von: number; bis: number; inhalt: string }[] {
  const out: { von: number; bis: number; inhalt: string }[] = [];
  let tiefe = 0;
  let von = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") {
      if (tiefe === 0) von = i;
      tiefe++;
    } else if (text[i] === ")" && tiefe > 0) {
      tiefe--;
      if (tiefe === 0) out.push({ von, bis: i + 1, inhalt: text.slice(von + 1, i) });
    }
  }
  return out;
}

function ohne(text: string, weg: readonly { von: number; bis: number }[]): string {
  let out = text;
  for (const k of [...weg].sort((a, b) => b.von - a.von)) out = out.slice(0, k.von).replace(/\s+$/, "") + out.slice(k.bis);
  return out;
}

type Gelesen = { text: string; nach: string; bleibt: string | null; gefunden: string[] };

/** Ein Satzteil: bleibt er (und ohne welche Klammern), und welche Zielwerte stehen darin? */
function lies(t: Teil, stufen: boolean): Gelesen {
  const k = klammern(t.text);
  if (NEBENTEIL.test(ohne(t.text, k))) return { ...t, bleibt: t.text, gefunden: [] };
  const weg = k.filter((x) => zielwertIn(x.inhalt, stufen));
  const rest = ohne(t.text, weg);
  const gefunden = weg.map((x) => x.inhalt.trim());
  if (zielwertIn(ohne(rest, klammern(rest)), stufen)) return { ...t, bleibt: null, gefunden: [...gefunden, rest.trim()] };
  return { ...t, bleibt: rest, gefunden };
}

type Satz = { roh: string; vorne: string; teile: Gelesen[]; ende: string };

function liesText(detail: string, stufen: boolean): Satz[] {
  return saetze(detail).map((roh) => {
    const vorne = /^\s*/.exec(roh)![0];
    const kern = roh.slice(vorne.length);
    const ende = /[.!?]*\s*$/.exec(kern)![0];
    return { roh, vorne, teile: satzteile(kern.slice(0, kern.length - ende.length)).map((t) => lies(t, stufen)), ende };
  });
}

/** Die Satzteile eines Testauftrags, die einen Zielwert fuer den Testteil nennen. */
export function zielwerteImTest(z: TestZeile): string[] {
  if (!istLeistungstest(z)) return [];
  return liesText(z.detail ?? "", istStufentest(z.title)).flatMap((s) => s.teile.flatMap((t) => t.gefunden.map((g) => g.replace(/\.$/, ""))));
}

/** Der Satz, der nach der Bereinigung dazukommt. */
export const OHNE_ZIEL_SATZ = "Kein Zielwert: so schnell, wie du es gleichmässig durchhältst, und nicht zu schnell starten — das Ergebnis setzt deine neuen Zonen.";

/**
 * Das Protokoll ohne Zielwert — fuer Laufen und Rad, wenn der Testteil gestrichen
 * wurde. null, wenn die Disziplin nicht eindeutig ist.
 */
export function testProtokoll(z: TestZeile): string | null {
  const familie = sportFamilie(z.title, watchSportHinweis(z.watchSport ?? undefined));
  if (familie === "lauf") {
    return z.arbeitMin != null && z.arbeitMin <= 20
      ? "15 Min locker einlaufen mit drei bis vier kurzen Steigerungen, dann 20 Minuten Testblock, danach 10 Min auslaufen. Distanz, Zeit und Puls melden."
      : "15 Min locker einlaufen mit drei bis vier kurzen Steigerungen, dann 30 Minuten Testblock (gewertet werden die letzten 20 Minuten), danach 10 Min auslaufen. Distanz, Zeit und Puls melden.";
  }
  if (familie === "rad") {
    return /ramp/i.test(z.title)
      ? "10 bis 15 Min locker einrollen mit drei kurzen Antritten, dann die Rampe: jede Minute etwas mehr Leistung, bis du die Stufe nicht mehr halten kannst. Gewertet wird die letzte ganz gefahrene Minute. Locker ausrollen und das Ergebnis melden."
      : "15 Min locker einrollen mit drei kurzen Antritten, dann 20 Minuten Testblock, danach locker ausrollen. Die durchschnittliche Leistung melden.";
  }
  return null;
}

const woerter = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
/** Ein Satzteil, der den Testteil selbst traegt (nicht das Einlaufen drumherum). */
const traegtTest = (t: Gelesen) => t.bleibt != null && !NEBENTEIL.test(t.bleibt) && ABLAUF.test(t.bleibt);
/** Ein Satzteil des Protokolls (Einlaufen, Dauer, Strecke): faellt weg, wenn das Protokoll aus dem Modul kommt. */
const istProtokoll = (t: Gelesen) => t.bleibt != null && (NEBENTEIL.test(t.bleibt) || ABLAUF.test(t.bleibt));

/**
 * Der Text des Tests ohne die Satzteile mit Zielwert — oder null, wenn nichts zu
 * bereinigen ist. Fehlt danach der Testteil und kennt dieses Modul kein Protokoll,
 * ebenfalls null: dann aendert das Netz nichts, und die Pruefung meldet es dem Coach.
 */
export function testOhneZielwert(z: TestZeile): string | null {
  if (!istLeistungstest(z)) return null;
  const text = liesText(z.detail ?? "", istStufentest(z.title));
  if (!text.some((s) => s.teile.some((t) => t.gefunden.length > 0))) return null;
  ziehMit(text);

  const testteilDa = text.some((s) => s.teile.some(traegtTest));
  const protokoll = testteilDa ? null : testProtokoll(z);
  if (!testteilDa && !protokoll) return null;
  if (protokoll) for (const s of text) for (const t of s.teile) if (istProtokoll(t)) t.bleibt = null;

  return [zusammen(text), protokoll, OHNE_ZIEL_SATZ].filter(Boolean).join(" ");
}

/**
 * Der Name eines Uhr-Schritts im Test ohne die Satzteile mit Zielwert (lib/uhr/testZiel.ts):
 * null, wenn nichts zu streichen ist, sonst der Rest, auch leer. Ohne Protokoll und ohne den
 * Satz zum Zielwert, denn ein Schrittname ist kurz.
 */
export function ohneZielteile(text: string, titel: string): string | null {
  const gelesen = liesText(text, istStufentest(titel));
  if (!gelesen.some((s) => s.teile.some((t) => t.gefunden.length > 0))) return null;
  ziehMit(gelesen);
  return zusammen(gelesen);
}

/** Was mit einem gestrichenen Satzteil steht und faellt: sein kurzer Hauptsatz und seine verkuerzte Fortsetzung. */
function ziehMit(text: Satz[]): void {
  for (const s of text) {
    for (let i = 0; i < s.teile.length; i++) {
      if (s.teile[i].bleibt != null) continue;
      const davor = s.teile[i - 1];
      if (davor?.bleibt != null && NEBENSATZ.test(s.teile[i].text.trim()) && woerter(davor.bleibt) <= 3) davor.bleibt = null;
      const danach = s.teile[i + 1];
      if (danach?.bleibt != null && FORTSETZUNG.test(danach.bleibt.trim())) danach.bleibt = null;
    }
  }
}

/** Der Text aus den Satzteilen, die bleiben. */
function zusammen(text: Satz[]): string {
  return text
    .map((s) => {
      // Ein Satz ohne Streichung bleibt Zeichen fuer Zeichen, wie er war.
      if (s.teile.every((t) => t.bleibt === t.text)) return s.roh;
      const da = s.teile.map((t, i) => ({ t, i })).filter((x) => x.t.bleibt != null);
      if (da.length === 0) return "";
      let kern = "";
      for (let j = 0; j < da.length; j++) kern += (j > 0 ? da[j - 1].t.nach : "") + da[j].t.bleibt!.trim();
      if (da[0].i > 0) kern = kern.charAt(0).toUpperCase() + kern.slice(1);
      return s.vorne + kern + s.ende;
    })
    .join("")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Ein gefundener Zielwert, gekuerzt fuer Protokoll und Zweitversuch. */
const zitat = (s: string) => (s.length > 80 ? `${s.slice(0, 79)}…` : s);

/**
 * Die Zeilen fuer den zweiten Versuch des Neuaufbaus: jeder Test, der einen Zielwert
 * nennt — nur, was geschrieben wird (an einem vereinbarten Tag faellt die Zeile des
 * Modells weg, der Aufrufer gibt sie gar nicht mit).
 */
export function testsMitZielwert(zeilen: readonly (TestZeile & { date: string })[]): string[] {
  return zeilen.flatMap((z) => {
    const werte = zielwerteImTest(z);
    if (werte.length === 0) return [];
    return [
      `${z.date} "${z.title}": Leistungstest mit Zielwert (${werte.map((w) => `"${zitat(w)}"`).join(", ")}) — ` +
        `ein Test nennt keinen Zielwert und keinen Bezug auf den letzten Wert, nur Protokoll, Pacing-Hinweis und was gewertet wird.`,
    ];
  });
}

/** Der Satz fuer den Auftrag an die Planung. */
export const TEST_AUFTRAG =
  `\n\n## Leistungstests\n` +
  `Ein Leistungstest nennt KEINEN Zielwert fuer den Testteil — kein Zieltempo, keine Zielwatt, keinen Zielpuls und keinen Bezug auf den letzten Wert ("ob du ueber X kommst", "orientier dich an deinem Wert vom …"). ` +
  `Er nennt nur das Protokoll (Einlaufen und Einrollen duerfen Werte haben), den Pacing-Hinweis ("gleichmaessig maximal, nicht zu schnell starten") und was gewertet wird. ` +
  `Die Werte vor dem Test dienen erst danach als Plausibilitaets-Pruefung.`;
