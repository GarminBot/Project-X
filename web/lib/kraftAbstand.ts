// Schwere Beinkraft und die harte Einheit: nie in den 24 Stunden davor.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Die Trainingsgrundlagen sagen es seit jeher (Kraft-Platzierung, Doppeltage):
// die Prioritaets-Einheit findet auf frischen Beinen statt. Im Auftrag an die
// Planung stand das als Satz, geprueft hat es niemand. In den Plaenen standen
// Maximalkraft am Vorabend der Intervalle, Sprungkraft am Abend vor dem
// VO2max-Lauf und dieselbe schwere Krafteinheit an drei Tagen in Folge — und
// der Text der Einheit versicherte daneben "mindestens 6 h Abstand".
//
// Die Regel:
//
//   1. Schwere oder explosive Beinkraft liegt nie in den 24 Stunden VOR einem
//      Schwellen- oder VO2max-Reiz (und nie vor einem Wettkampf). Am selben Tag
//      ist sie richtig, wenn sie NACH dem Reiz liegt.
//   2. Nie an zwei Tagen in Folge.
//   3. Hoechstens an zwei Tagen je Kalenderwoche — eine dritte Krafteinheit ist
//      Rumpf, Stabilitaet, Mobilitaet.
//
// 2 und 3 gelten nicht, wo Kraft der Sport selbst ist (Fitness, Hyrox): dort
// ist die Verteilung der Hebetage die Struktur des Athleten.
//
//   4. AM FAHRTAG STEHT KEINE KRAFT (Entscheid Fynn, 22.12.2026), auch keine leichte und
//      auch nicht nach dem Fahren — und schwere Beinkraft nie in den 24 Stunden davor. Bis
//      dahin zaehlte ein Fahrtag hier nicht als Reiz: «am selben Tag danach ist richtig» galt
//      auch nach dem Motocross, und genau dort stand sie. Reine Mobilitaet bleibt erlaubt.
//      Die Regel gilt auch in der Rennserie (die Kraft liegt dort am Rad-Tag, lib/rennserie.ts)
//      und auch fuer einen Fahrtag, der nur aufgezeichnet ist und nie im Plan stand.
//
// ── WAS "SCHWER" HEISST ─────────────────────────────────────────────────────
// Die Planzeile hat einen Typ ("kraft"), aber keine Stufe. Entschieden wird am
// Titel, den die Planung selbst schreibt — in dieser Reihenfolge:
//
//   - nennt er die Einheit ausdruecklich leicht (leicht, Zusatzreiz, Erhalt,
//     praeventiv, Eigengewicht, Anatomische Anpassung, Technik), ist sie es;
//   - nennt er Maximalkraft, schwer, explosiv, Umwandlung, Spruenge oder einen
//     Hebe-Schwerpunkt (Kniebeuge, Kreuzheben, Clean …), ist sie schwer;
//   - nennt er nur Rumpf, Stabilitaet, Mobilitaet, ist sie leicht;
//   - sonst entscheidet der Text: eine Last ab 80 %, eine Bein-Grunduebung mit
//     hoechstens sechs Wiederholungen oder das Wort Maximalkraft.
//
// Das ist eine Lesart von Text, den ein Modell schreibt, und sie kann irren.
// Deshalb ist die Folge klein gehalten: der Code macht aus einer schweren
// Krafteinheit hoechstens eine leichte (nie umgekehrt, nie eine Streichung),
// und Vereinbartes fasst er nicht an.
//
// Reine Rechnung, ohne Datenbank. Die harten Tage kommen aus lib/harteTage.ts.

import { harteTage, type AbstandKontext, type HartZeile } from "./harteTage";
import { KRAFT_FAHRTAG_REGEL, istFahrtagTitel } from "./rennserie";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import { istKraftZeile } from "./wochenvertrag";

/** So viele Stunden vor einem Reiz steht keine schwere Beinkraft. */
export const KRAFT_VOR_REIZ_STUNDEN = 24;
/** An so vielen Tagen je Kalenderwoche steht hoechstens schwere Beinkraft. */
export const SCHWERE_KRAFT_TAGE_MAX = 2;

/** Angenommene Uhrzeit je Tagesabschnitt, wenn die Zeile keine Startzeit traegt. */
const STUNDE_AM = 8;
const STUNDE_PM = 18;
/**
 * Ohne Tagesabschnitt und ohne Startzeit gilt die vorsichtige Lesart: die Kraft
 * spaet am Tag, der Reiz frueh. Nur wer beides sagt (Kraft am Morgen, Reiz am
 * Abend des Folgetags), bekommt die 24 Stunden angerechnet.
 */
const STUNDE_KRAFT_UNBEKANNT = 20;
const STUNDE_REIZ_UNBEKANNT = 6;

export type KraftZeile = HartZeile & {
  /** "HH:MM" in Ortszeit, wenn die Einheit eine feste Startzeit hat. */
  startTime?: string | null;
  durationMin?: number | null;
};

export type KraftKontext = AbstandKontext & {
  /** Kraft ist der Sport selbst (Fitness, Hyrox): Folgetage und Wochenzahl werden nicht geprueft. */
  ohneHaeufigkeit?: boolean;
  /**
   * Traegt dieser Tag laut Wochenskelett einen festen Termin (das Crossfit am Samstag,
   * das Vereinstraining)? Eine Krafteinheit dort ist meist der Termin selbst: sie
   * weicht nie von selbst, verschoben wird die harte Einheit daneben.
   */
  fixTag?: (datum: string) => boolean;
  /**
   * Dasselbe ohne den Fahrtag: steht an diesem Tag ein fester Termin, der KEIN Motocross ist?
   * Der feste MX-Samstag schuetzt eine Krafteinheit daneben nicht — er ist der Grund, warum
   * sie weicht. Fehlt die Angabe, gilt `fixTag`.
   */
  fixTagOhneMx?: (datum: string) => boolean;
  /**
   * Tage, an denen gefahren wurde (aufgezeichnet, auch heute) oder ein MX-Rennen steht —
   * unabhaengig davon, was der Plan an diesem Tag nennt.
   */
  fahrtage?: ReadonlySet<string>;
};

// Wortgrenzen von Hand: \b gilt neben Umlauten nicht (lib/falte.ts, Gedaechtnis "Regex: Umlaut und Wortgrenze").
const WORT = (muster: string) => new RegExp(`(?<![a-zäöüß])(?:${muster})`, "i");

/**
 * Der Titel nennt die Einheit ausdruecklich leicht — bei einer Krafteinheit geht
 * das jedem anderen Wort vor ("Anatomische Anpassung + Plyometrie Stufe 1").
 * "locker" steht bewusst nicht hier: in einer gekoppelten Zeile meint es die
 * Ausfahrt daneben. "Erhalt" auch nicht: Erhalt heisst gleiche Intensitaet bei
 * weniger Umfang (Trainingsgrundlagen, Kraftphasen), also oft gerade die schwere
 * Einheit vor dem Wettkampf (Pruefer-Befund 16.11.2026).
 */
const TITEL_AUSDRUECKLICH_LEICHT = WORT("leicht|zusatzreiz|eigengewicht|k(?:ö|oe)rpergewicht|pr(?:ä|ae)ventiv|anatomisch|technik|aktivierung");
/** Der Titel nennt schwere oder explosive Arbeit an sich ("Schwerpunkt" ist kein "schwer"). */
const TITEL_SCHWER_ART = WORT("maximalkraft|schwer(?!punkt)|explosiv|umwandlung|beinkraft|olympic|gewichtheben");
/** Spruenge: schwer nur in einer Krafteinheit — im Lauf daneben sind es Lauf-ABC und Skippings. */
const TITEL_SPRUNG = WORT("plyometri|schnellkraft|sprungkraft|spr(?:ü|ue)nge");
/** Eine Hebe-Uebung im Titel: schwer nur mit einem Lastzeichen im Text, oder wenn der Text nichts dazu sagt. */
const TITEL_UEBUNG = WORT("kniebeuge|squat|kreuzheben|deadlift|beinpresse|clean|snatch");
/** Der Titel nennt den Oberkoerper — ohne Beinuebung keine Beinkraft. */
const TITEL_OBERKOERPER = WORT("oberk(?:ö|oe)rper|arme(?![a-zäöüß])|bankdr(?:ü|ue)ck|schulter|griff");
/** Der Titel nennt nur leichte Inhalte. Der Arm-Pump-Baustein gehoert nicht dazu: er ist ein Zusatz IN einer Krafteinheit. */
const TITEL_LEICHTER_INHALT = WORT("rumpf|core(?![a-z])|stabi|plank|unterarmst(?:ü|ue)tz|mobilit|beweglichkeit|dehn");

/** Bein-Grunduebungen, an die sich die Lastzeichen im Text binden. */
const BEIN_UEBUNG = /kniebeuge|squat|kreuzheben|deadlift|(?<![a-z])rdl(?![a-z])|beinpresse|hip\s?thrust|trap-?bar|clean|snatch|umsetzen|rei(?:ss|ß)en/i;
/** "Grunduebungen" und "Ganzkoerper" schliessen die Beine ein — fuer die Lastangabe in Prozent. */
const GRUNDUEBUNG = /grund(?:ü|ue)bung|ganzk(?:ö|oe)rper/i;
/** Wiederholungen je Satz: "4x5", "4 × 4-6", "3 Saetze zu 5", "3 Saetze à 5–8" — die erste Zahl danach. */
const WDH = /(?<!\d)\d\s?(?:[x×]|s(?:ä|ae)tze\s+(?:zu|à|a|mit|je))\s?(\d{1,2})(?!\d)/gi;
/** Eine Lastangabe in Prozent ("@ 80–85 % 1RM", "bei 75 %") — die hoechste Zahl zaehlt. */
const PROZENT = /(?<!\d)(\d{2,3})\s?(?:(?:[-–]|bis)\s?(\d{2,3})\s?)?%/g;
/** "mit schwerem Gewicht", "schwere Lasten". */
const TEXT_SCHWERES_GEWICHT = /schwere[mns]?\s+(?:gewicht|last|hantel|lasten)/i;
/** Abgekuerzte Woerter vor einem Punkt ("3–5 Wdh. @ 85 %"): der Punkt beendet keinen Satzteil. */
const ABKUERZUNG = /(?<![a-zäöüß])(wdh|wiederh|whd|min|sek|ca|bzw|evtl|max)\./gi;

/** Die kleinste Wiederholungszahl je Satz in diesem Text — null ohne Angabe. */
function wenigsteWdh(text: string): number | null {
  const zahlen = [...text.matchAll(WDH)].map((m) => Number(m[1]));
  return zahlen.length > 0 ? Math.min(...zahlen) : null;
}
/** Die hoechste Prozentangabe in diesem Text — null ohne Angabe. */
function hoechsteLast(text: string): number | null {
  const zahlen = [...text.matchAll(PROZENT)].flatMap((m) => [Number(m[1]), m[2] ? Number(m[2]) : 0]);
  return zahlen.length > 0 ? Math.max(...zahlen) : null;
}
/** Nennt der Text Wiederholungen, und sind es alle mehr als sechs ("3x12", "10–12 Wdh.")? */
function nurVieleWdh(text: string): boolean {
  const zahlen = [...text.matchAll(/(?<!\d)\d\s?[x×]\s?(\d{1,2})(?!\d)|(\d{1,2})\s?(?:[-–]\s?\d{1,2}\s?)?(?:wdh|wiederholung)/gi)].map((m) => Number(m[1] ?? m[2]));
  return zahlen.length > 0 && zahlen.every((n) => n > 6);
}
/** Der Satz meint einen anderen Tag oder etwas Vergangenes ("die Maximalkraft liegt am Samstag", "nach der Maximalkraft vom Montag"). */
const ANDERER_TAG =
  /(?<![a-zäöüß])(?:am|vom|bis|ab|seit)\s+(?:mo|di|mi|do|fr|sa|so)(?:ntag|nstag|ttwoch|nnerstag|eitag|mstag|nntag)?(?![a-zäöüß])|morgen|gestern|(?:ü|ue)bermorgen|letzte[nrs]?\s+woche|n(?:ä|ae)chste[nrs]?\s+woche|abgeschlossen|vorbei|beendet/i;
const VERNEINT = /(?<![a-zäöüß])(?:kein|keine|keinen|ohne|nicht|statt)(?![a-zäöüß])/i;
/** Das Wort Maximalkraft im Text — ausser der Satz verneint es irgendwo oder meint einen anderen Tag. */
function maximalkraftImText(saetze: readonly string[]): boolean {
  return saetze.some((satz) => /maximalkraft/i.test(satz) && !VERNEINT.test(satz) && !ANDERER_TAG.test(satz));
}

/**
 * Nennt der Text schwere Beinarbeit? Je Satzteil an einer Beinuebung (oder an den
 * Grunduebungen): eine genannte Last entscheidet (ab 80 % schwer, darunter nicht —
 * "Kniebeuge 3x5 bei 75 %" ist es nicht), sonst hoechstens sechs Wiederholungen. Dazu
 * schweres Gewicht neben einer Beinuebung und das Wort Maximalkraft, wo kein Satz es
 * verneint oder auf einen anderen Tag legt. Bankdruecken bei 85 % ist keine Beinkraft.
 */
function textSchwer(text: string): boolean {
  const norm = text.replace(ABKUERZUNG, "$1");
  const saetze = norm.split(/(?<!\d)[.!?](?!\d)|\n/);
  for (const satz of saetze) {
    if (VERNEINT.test(satz) && ANDERER_TAG.test(satz)) continue;
    for (const teil of satz.split(/[;,]\s|\s[–—]\s/)) {
      const bein = BEIN_UEBUNG.test(teil);
      if (!bein && !GRUNDUEBUNG.test(teil)) continue;
      const last = hoechsteLast(teil);
      if (last != null) {
        if (last >= 80) return true;
        continue;
      }
      const wdh = wenigsteWdh(teil);
      if (bein && wdh != null && wdh <= 6) return true;
    }
  }
  // Leistungs- und Gewichtsangaben in eigenen Saetzen ("Kniebeuge oder Kreuzheben … 3 Saetze
  // zu 5–8 Wiederholungen mit schwerem Gewicht"): gelesen am ganzen Text, mit einer Beinuebung darin.
  if (BEIN_UEBUNG.test(norm)) {
    if (TEXT_SCHWERES_GEWICHT.test(norm)) return true;
    const wdh = wenigsteWdh(norm);
    const last = hoechsteLast(norm);
    if (last == null && wdh != null && wdh <= 6 && /s(?:ä|ae)tze\s+(?:zu|à|a|mit|je)/i.test(norm)) return true;
  }
  return maximalkraftImText(saetze);
}

/**
 * Ist diese Planzeile eine Krafteinheit mit schwerer oder explosiver Beinarbeit
 * (Trainingsgrundlagen, Kraft-Abstand: Kniebeuge, Kreuzheben ab 80 % 1RM; dazu Spruenge und Umwandlung)?
 *
 * Eine gekoppelte Zeile ("Maximalkraft + lockere Ausfahrt", getippt als
 * Ausdauer) zaehlt nur ueber ihren Titel: ihr Text nennt Prozente der Schwelle,
 * nicht der Maximallast — und Spruenge sind dort Lauf-ABC.
 */
export function istSchwereBeinkraft(z: Pick<KraftZeile, "sessionTyp" | "title" | "detail">): boolean {
  if (!istKraftZeile(z)) return false;
  const text = z.detail ?? "";
  // Gekoppelt (getippt als Ausdauer): nur der Titel — und ein "leicht" dort kann die andere Haelfte meinen.
  if (z.sessionTyp !== "kraft") return TITEL_SCHWER_ART.test(z.title) || TITEL_UEBUNG.test(z.title);
  if (TITEL_AUSDRUECKLICH_LEICHT.test(z.title)) return false;
  // Oberkoerper ohne Beinuebung im Titel ist keine Beinkraft, auch als Maximalkraft.
  if (TITEL_OBERKOERPER.test(z.title) && !TITEL_UEBUNG.test(z.title) && !/bein/i.test(z.title)) return false;
  if (TITEL_SCHWER_ART.test(z.title) || TITEL_SPRUNG.test(z.title)) return true;
  const schwerImText = textSchwer(text);
  // Eine Hebe-Uebung im Titel ist schwer mit Lastzeichen — und auch ohne jede Angabe, aber
  // nicht mit lauter hohen Wiederholungen ("Kraft Beine: Goblet Squat 3x12") und nicht mit
  // einer genannten Last unter 80 %.
  if (TITEL_UEBUNG.test(z.title)) {
    if (schwerImText) return true;
    const last = hoechsteLast(text);
    return !(last != null && last < 80) && !nurVieleWdh(text);
  }
  if (TITEL_LEICHTER_INHALT.test(z.title)) return false;
  return schwerImText;
}

/** Reine Beweglichkeit: sie bleibt am Fahrtag stehen, auch wenn sie als "kraft" getippt ist. */
const NUR_BEWEGLICHKEIT = WORT("mobilit|mobility|beweglichkeit|dehn|stretch|yoga|faszien|blackroll|aktivierung");
/** Was eine Einheit trotz Beweglichkeit im Titel zur Krafteinheit macht. */
const KRAFTANTEIL = WORT("kraft|gym(?![a-z])|athletik|rumpf|core(?![a-z])|stabi|strength|maximalkraft|krafttraining");
/** Die Kraft in einer gekoppelten Zeile ("MX Motos + Krafttraining"), nicht verneint und nicht "Griffkraft". */
const KRAFT_GEKOPPELT = WORT("kraft(?!ausdauer)|gym(?![a-z])|athletik|strength");
const KRAFT_VERNEINT = /(?<![a-zäöüß])(?:kein\w*|ohne|statt|anstelle|nach|vor)\s[^,;:()+]{0,20}(?:kraft|gym|athletik|strength)/i;

/**
 * Ist diese Planzeile Kraft, die an einem Fahrtag nichts zu suchen hat? Jede Krafteinheit,
 * auch die leichte; nur reine Beweglichkeit bleibt. In einer gekoppelten Zeile zaehlt das
 * Kraft-Wort im Titel.
 */
export function istKraftFuerFahrtag(z: Pick<KraftZeile, "sessionTyp" | "title">): boolean {
  if (!istKraftZeile(z)) return false;
  if (z.sessionTyp === "kraft") return !NUR_BEWEGLICHKEIT.test(z.title) || KRAFTANTEIL.test(z.title);
  return KRAFT_GEKOPPELT.test(z.title) && !KRAFT_VERNEINT.test(z.title);
}

/** Die Fahrtage: die aufgezeichneten und Rennen aus dem Kontext, dazu jede Planzeile, die Fahren ist. */
export function fahrtageIn(zeilen: readonly Pick<KraftZeile, "date" | "title" | "sessionTyp" | "outcome">[], k: Pick<KraftKontext, "fahrtage">): Set<string> {
  const out = new Set<string>(k.fahrtage ?? []);
  for (const z of zeilen) if (z.outcome !== "ausgefallen" && z.sessionTyp !== "ruhe" && istFahrtagTitel(z.title)) out.add(z.date);
  return out;
}

const tageZwischen = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Die Stunde, zu der die Einheit beginnt: Startzeit, sonst der Tagesabschnitt, sonst die vorsichtige Annahme. */
function stunde(z: Pick<KraftZeile, "slot" | "startTime">, unbekannt: number): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(z.startTime ?? "");
  if (m) return Number(m[1]) + Number(m[2]) / 60;
  if (z.slot === "am") return STUNDE_AM;
  if (z.slot === "pm") return STUNDE_PM;
  return unbekannt;
}

export type KraftVerstoss = {
  art: "amFahrtag" | "vorReiz" | "folgetag" | "zuOft";
  /** Der Tag der Krafteinheit, um die es geht. */
  datum: string;
  /** Bei "vorReiz": der Tag der harten Einheit danach. Bei "amFahrtag" der Tag selbst. */
  reizDatum: string | null;
  /** Alle beteiligten Tage (beide eines Paars, alle schweren Tage einer Woche) — das Edit-Werkzeug meldet, wenn einer davon beruehrt ist. */
  tage: string[];
  /**
   * Der Tag, dessen schwere Krafteinheit die letzte Sicherung zu einer leichten
   * machen darf — null, wenn sie feststeht (vereinbart, gekoppelt, heute im Planlauf).
   * Bei "amFahrtag" faellt die Einheit weg (streicheKraftAmFahrtag); hier steht dann null.
   */
  netzZiel: string | null;
  /** Kann ein zweiter Planungsversuch es beheben (die Kraft oder die harte Einheit ist aenderbar)? */
  behebbar: boolean;
  /** Der Befund fuer das Modell. */
  text: string;
  /** Derselbe Befund in den Worten des Athleten — nur, wenn die Krafteinheit feststeht und er entscheiden muss. */
  athletenText: string | null;
};

/** Darf die letzte Sicherung diese Zeile zu einer leichten Krafteinheit machen? */
const aenderbareKraft = (z: KraftZeile, k: KraftKontext) =>
  z.sessionTyp === "kraft" &&
  z.date >= k.heute &&
  z.pinned !== true &&
  z.fest !== true &&
  k.fixTag?.(z.date) !== true &&
  z.outcome !== "ausgefallen" &&
  istSchwereBeinkraft(z);

/** Darf der Code diese Krafteinheit an einem Fahrtag streichen? Vereinbartes, fremde Termine und Gekoppeltes nie. */
const streichbareKraft = (z: KraftZeile, k: KraftKontext) =>
  z.sessionTyp === "kraft" &&
  z.date >= k.heute &&
  z.pinned !== true &&
  z.fest !== true &&
  (k.fixTagOhneMx ?? k.fixTag)?.(z.date) !== true &&
  z.outcome !== "ausgefallen";

const LEICHT_STATT = "Mach sie zu einer leichten Einheit (Rumpf, Stabilitaet, Mobilitaet) und nenne sie im Titel so, oder verschiebe sie.";

/**
 * Was gegen die drei Regeln steht. Je schwerer Krafteinheit hoechstens ein
 * Befund "vorReiz" (der naechste Reiz), je Paar von Folgetagen einer, je
 * Kalenderwoche einer fuer die Zahl.
 */
export function kraftVerstoesse(zeilen: readonly KraftZeile[], k: KraftKontext): KraftVerstoss[] {
  const aktiv = zeilen.filter((z) => z.outcome !== "ausgefallen" && z.sessionTyp !== "ruhe");
  const out: KraftVerstoss[] = [];
  const fahrtage = fahrtageIn(aktiv, k);

  // ── 0. Kraft am Fahrtag ─────────────────────────────────────────────────
  //
  // Ohne Ausnahme fuer Rennserie und Lager. Vergangenes ist kein Befund mehr.
  for (const s of aktiv) {
    if (s.date < k.heute || !fahrtage.has(s.date) || !istKraftFuerFahrtag(s)) continue;
    const gekoppelt = s.sessionTyp !== "kraft";
    const frei = streichbareKraft(s, k);
    out.push({
      art: "amFahrtag",
      datum: s.date,
      reizDatum: s.date,
      tage: [s.date],
      netzZiel: null,
      behebbar: frei || (gekoppelt && s.pinned !== true && s.fest !== true),
      text:
        `${kurz(s.date)} ("${s.title}") ist Kraft an einem Fahrtag — am Fahrtag steht keine Kraft, auch keine leichte und auch nicht nach dem Fahren. ` +
        (gekoppelt
          ? `Nimm den Kraftteil aus dieser Einheit und leg ihn auf einen Tag ohne Motorrad.`
          : `Leg sie auf einen Tag ohne Motorrad, schwere Beinkraft mit mehr als ${KRAFT_VOR_REIZ_STUNDEN} h bis zum naechsten Fahren.`) +
        (frei || gekoppelt ? "" : ` Sie ist vereinbart: frag ihn im selben Zug, auf welchen Tag sie soll.`),
      athletenText: frei
        ? null
        : `Am ${kurz(s.date)} steht Kraft am selben Tag wie das Motocross. Sie gehört auf einen Tag ohne Motorrad: sag dem Coach im Chat, wohin er sie legen soll.`,
    });
  }

  const schwer = aktiv.filter(istSchwereBeinkraft);
  if (schwer.length === 0) return out;
  const ausgenommen = (d: string) => k.ausgenommenAm?.(d) === true;

  // ── 1. In den 24 Stunden vor einem Reiz ─────────────────────────────────
  type Reiz = { datum: string; stunde: number; titel: string; aenderbar: boolean; zeile: KraftZeile | null; fahrtag?: true };
  const reize: Reiz[] = [];
  for (const t of harteTage(zeilen, k).values()) {
    for (const r of t.reize) reize.push({ datum: t.datum, stunde: stunde(r as KraftZeile, STUNDE_REIZ_UNBEKANNT), titel: r.title, aenderbar: true, zeile: r as KraftZeile });
    for (const r of t.festeReize) reize.push({ datum: t.datum, stunde: stunde(r as KraftZeile, STUNDE_REIZ_UNBEKANNT), titel: r.title, aenderbar: false, zeile: r as KraftZeile });
    // Der Grund kann von der ersten Zeile des Tages stammen (die eingesetzte fix-Zeile mit dem
    // Namen des Matchs, ein Fahrtag): ein Wettkampftag bleibt ein Wettkampftag (Pruefer-Befund 16.11.2026).
    if (t.gegeben && (t.grund === "Wettkampf" || k.renntage?.has(t.datum) === true)) reize.push({ datum: t.datum, stunde: STUNDE_REIZ_UNBEKANNT, titel: "Wettkampf", aenderbar: false, zeile: null });
  }
  // Der Fahrtag: gefahren wird auf frischen Beinen. Die frueheste Fahrt des Tages zaehlt.
  for (const d of fahrtage) {
    const fahrten = aktiv.filter((z) => z.date === d && istFahrtagTitel(z.title));
    const beginn = fahrten.length > 0 ? Math.min(...fahrten.map((z) => stunde(z, STUNDE_REIZ_UNBEKANNT))) : STUNDE_REIZ_UNBEKANNT;
    reize.push({ datum: d, stunde: beginn, titel: fahrten[0]?.title ?? "Motocross", aenderbar: false, zeile: null, fahrtag: true });
  }
  for (const s of schwer) {
    const sStunde = stunde(s, STUNDE_KRAFT_UNBEKANNT);
    let naechster: { r: Reiz; h: number } | null = null;
    for (const r of reize) {
      // Ein vergangener Reiz ist kein Befund mehr; die gekoppelte Zeile ist ihr eigener Reiz.
      if (r.datum < k.heute || r.zeile === s) continue;
      // Lager und Rennserie haben ihre eigene Dichte harter Einheiten — vor dem Fahren gilt
      // die Regel auch dort. Am Fahrtag selbst steht schon der Befund "amFahrtag".
      if (!r.fahrtag && (ausgenommen(s.date) || ausgenommen(r.datum) || fahrtage.has(r.datum))) continue;
      const tage = tageZwischen(s.date, r.datum);
      if (tage < 0 || tage > 1 || (r.fahrtag && tage === 0)) continue;
      const h = tage * 24 + (r.stunde - sStunde);
      // h <= 0: der Reiz liegt VOR der Kraft (so ist es richtig). Ueber 24: weit genug.
      if (h <= 0 || h > KRAFT_VOR_REIZ_STUNDEN) continue;
      if (!naechster || h < naechster.h) naechster = { r, h };
    }
    if (!naechster) continue;
    const kraftAenderbar = aenderbareKraft(s, k);
    const stunden = Math.round(naechster.h);
    if (naechster.r.fahrtag) {
      out.push({
        art: "vorReiz",
        datum: s.date,
        reizDatum: naechster.r.datum,
        tage: [s.date, naechster.r.datum],
        netzZiel: kraftAenderbar ? s.date : null,
        behebbar: kraftAenderbar,
        text:
          `${kurz(s.date)} ("${s.title}") ist schwere Beinkraft rund ${stunden} h vor dem Fahrtag am ${kurz(naechster.r.datum)} ("${naechster.r.titel}") — ` +
          `gefahren wird auf frischen Beinen, in den ${KRAFT_VOR_REIZ_STUNDEN} h davor steht keine schwere Beinkraft. ` +
          (kraftAenderbar
            ? `Leg sie auf einen Tag ohne Motorrad mit mehr als ${KRAFT_VOR_REIZ_STUNDEN} h bis zum naechsten Fahren — oder mach sie zu einer leichten Einheit (Oberkoerper, Rumpf, Stabilitaet) und nenne sie im Titel so.`
            : `Die Krafteinheit steht fest — aendere sie nicht, sag es dem Athleten.`),
        athletenText: kraftAenderbar
          ? null
          : `Am ${kurz(naechster.r.datum)} fährst du weniger als ${KRAFT_VOR_REIZ_STUNDEN} Stunden nach deiner schweren Krafteinheit vom ${kurz(s.date)}. ${
              s.date < k.heute ? "Fahr entsprechend vorsichtig, wenn die Beine noch müde sind." : "Sag dem Coach im Chat, wenn er die Kraft verschieben oder leichter machen soll."
            }`,
      });
      continue;
    }
    out.push({
      art: "vorReiz",
      datum: s.date,
      reizDatum: naechster.r.datum,
      tage: [s.date, naechster.r.datum],
      netzZiel: kraftAenderbar ? s.date : null,
      behebbar: kraftAenderbar || naechster.r.aenderbar,
      text:
        `${kurz(s.date)} ("${s.title}") ist schwere Beinkraft rund ${stunden} h vor der harten Einheit am ${kurz(naechster.r.datum)} ("${naechster.r.titel}") — ` +
        `schwere oder explosive Beinkraft liegt nie in den ${KRAFT_VOR_REIZ_STUNDEN} h vor einem Schwellen- oder VO2max-Reiz. ` +
        (kraftAenderbar
          ? `Leg sie auf denselben Tag NACH der harten Einheit (mindestens 6 h spaeter, als eigene Zeile) oder mindestens 48 h davor — oder mach sie zu einer leichten Einheit (Rumpf, Stabilitaet, Mobilitaet) und nenne sie im Titel so.`
          : naechster.r.aenderbar
            ? `Die Krafteinheit steht fest: leg die harte Einheit so, dass mehr als ${KRAFT_VOR_REIZ_STUNDEN} h dazwischen liegen, oder am selben Tag VOR die Kraft.`
            : `Beide stehen fest — aendere sie nicht, sag es dem Athleten.`),
      athletenText: kraftAenderbar
        ? null
        : `Am ${kurz(naechster.r.datum)} steht eine harte Einheit weniger als ${KRAFT_VOR_REIZ_STUNDEN} Stunden nach deiner schweren Krafteinheit vom ${kurz(s.date)} — auf frischen Beinen bringt sie mehr. Sag dem Coach im Chat, wenn er ${
            // Ist die Krafteinheit schon vorbei, laesst sich nur noch die harte Einheit verschieben.
            s.date < k.heute ? "die harte Einheit" : "eine der beiden"
          } verschieben soll.`,
    });
  }

  if (k.ohneHaeufigkeit) return out;

  // ── 2. Zwei Tage in Folge ───────────────────────────────────────────────
  const tageMitSchwer = [...new Set(schwer.map((s) => s.date))].sort();
  const aenderbarAm = (d: string) => schwer.some((s) => s.date === d && aenderbareKraft(s, k));
  const nurAenderbarAm = (d: string) => schwer.filter((s) => s.date === d).every((s) => aenderbareKraft(s, k));
  for (let i = 1; i < tageMitSchwer.length; i++) {
    const vor = tageMitSchwer[i - 1];
    const nach = tageMitSchwer[i];
    if (nach < k.heute || tageZwischen(vor, nach) !== 1 || ausgenommen(vor) || ausgenommen(nach)) continue;
    // Es weicht der spaetere Tag; steht dort etwas fest, der fruehere.
    const ziel = nurAenderbarAm(nach) ? nach : vor >= k.heute && nurAenderbarAm(vor) ? vor : null;
    out.push({
      art: "folgetag",
      datum: ziel ?? nach,
      reizDatum: null,
      tage: [vor, nach],
      netzZiel: ziel,
      behebbar: ziel != null,
      text:
        `Schwere Beinkraft an zwei Tagen in Folge (${kurz(vor)} und ${kurz(nach)}) — dazwischen liegen mindestens 48 h. ` +
        (ziel ? `${kurz(ziel)}: ${LEICHT_STATT}` : `Beide stehen fest — aendere sie nicht, sag es dem Athleten.`),
      athletenText: ziel
        ? null
        : `Am ${kurz(vor)} und am ${kurz(nach)} steht schwere Beinkraft an zwei Tagen in Folge, und beide Einheiten stehen fest. Besser wären 48 Stunden dazwischen: sag dem Coach im Chat, wenn er eine der beiden leichter machen soll.`,
    });
  }

  // ── 3. Mehr als zwei Tage in der Kalenderwoche ──────────────────────────
  const jeWoche = new Map<string, string[]>();
  for (const d of tageMitSchwer) {
    const mo = wochenMontag(d);
    jeWoche.set(mo, [...(jeWoche.get(mo) ?? []), d]);
  }
  for (const [montag, tage] of jeWoche) {
    if (tage.length <= SCHWERE_KRAFT_TAGE_MAX || shiftIsoDate(montag, 6) < k.heute || tage.some(ausgenommen)) continue;
    // Was die Folgetag-Regel in dieser Woche schon leicht macht, zaehlt nicht noch einmal.
    const schonZiel = new Set(out.filter((v) => v.art === "folgetag" && v.netzZiel).map((v) => v.netzZiel as string));
    const bleiben = tage.filter((d) => !schonZiel.has(d));
    if (bleiben.length <= SCHWERE_KRAFT_TAGE_MAX) continue;
    const ziel = [...bleiben].reverse().find((d) => d >= k.heute && aenderbarAm(d) && nurAenderbarAm(d)) ?? null;
    out.push({
      art: "zuOft",
      datum: ziel ?? bleiben[bleiben.length - 1],
      reizDatum: null,
      tage: [...bleiben],
      netzZiel: ziel,
      behebbar: ziel != null,
      text:
        `Woche ab ${montag}: schwere Beinkraft an ${bleiben.length} Tagen — hoechstens an ${SCHWERE_KRAFT_TAGE_MAX}. ` +
        (ziel ? `${kurz(ziel)}: ${LEICHT_STATT}` : `Alle stehen fest — aendere sie nicht, sag es dem Athleten.`),
      athletenText: null,
    });
  }
  return out;
}

/**
 * Die letzte Sicherung: solange ein Verstoss mit `netzZiel` da ist, wird die
 * schwere Krafteinheit dieses Tages durch `ersatz` ersetzt (eine leichte).
 * Schritt fuer Schritt und jedes Mal neu gerechnet, wie beim Abstand harter Tage.
 */
export function erzwingeKraftAbstand<T extends KraftZeile>(
  zeilen: readonly T[],
  k: KraftKontext,
  ersatz: (z: T, v: KraftVerstoss) => T,
  /** Zeilen VOR dem Plan (die vergangenen Tage): sie zaehlen mit, geaendert wird nur `zeilen`. */
  davor: readonly KraftZeile[] = [],
): { zeilen: T[]; geaendert: { datum: string; vorher: string; art: KraftVerstoss["art"] }[] } {
  let aktuell = [...zeilen];
  const geaendert: { datum: string; vorher: string; art: KraftVerstoss["art"] }[] = [];
  const fest = davor.map((z) => ({ ...z, fest: true }));
  for (let runde = 0; runde <= zeilen.length; runde++) {
    const v = kraftVerstoesse([...fest, ...aktuell], k).find((x) => x.netzZiel != null);
    if (!v || !v.netzZiel) break;
    let getroffen = false;
    aktuell = aktuell.map((z) => {
      if (z.date !== v.netzZiel || !aenderbareKraft(z, k)) return z;
      getroffen = true;
      geaendert.push({ datum: z.date, vorher: z.title, art: v.art });
      return ersatz(z, v);
    });
    if (!getroffen) break;
    // Der Ersatz muss die Einheit entschaerfen (sein Titel nennt sie leicht) — sonst stuende derselbe Verstoss wieder da.
    if (aktuell.some((z) => z.date === v.netzZiel && aenderbareKraft(z, k))) break;
  }
  return { zeilen: aktuell, geaendert };
}

/**
 * Die Krafteinheiten, die an einem Fahrtag stehen und frei sind, fallen weg — VOR dem
 * Kraft-Netz (lib/wochenvertrag.ts): fehlt der Woche danach die Kraft, legt es sie auf einen
 * Tag ohne Motorrad. Leichter machen genuegt hier nicht, die Regel meint jede Krafteinheit.
 * Der Tag bleibt nicht leer: gefahren wird ja. Ist der Fahrtag nur aufgezeichnet und die Kraft
 * die einzige Zeile des Tages, bleibt der Tag ohne Planzeile — er ist gemacht.
 */
export function streicheKraftAmFahrtag<T extends KraftZeile>(
  zeilen: readonly T[],
  k: KraftKontext,
): { zeilen: T[]; gestrichen: { datum: string; vorher: string }[] } {
  const fahrtage = fahrtageIn(zeilen, k);
  const gestrichen: { datum: string; vorher: string }[] = [];
  const bleiben = zeilen.filter((z) => {
    if (!fahrtage.has(z.date) || !istKraftFuerFahrtag(z) || !streichbareKraft(z, k)) return true;
    gestrichen.push({ datum: z.date, vorher: z.title });
    return false;
  });
  return { zeilen: bleiben, gestrichen };
}

/** Der Auftrag fuer den Neuaufbau, ans Ende des Kontexts: die Regel in drei Saetzen. */
export function kraftAbstandAuftrag(k: Pick<KraftKontext, "ohneHaeufigkeit" | "fahrtage">, opts: { mx?: boolean } = {}): string {
  return (
    `\n\n## Kraft und harte Einheiten (gerechnet)\n` +
    `Schwere oder explosive Beinkraft (Maximalkraft, Spruenge) liegt nie in den ${KRAFT_VOR_REIZ_STUNDEN} h vor einer Schwellen- oder VO2max-Einheit: ` +
    `entweder am selben Tag NACH ihr (mindestens 6 h spaeter, als eigene Zeile mit Tagesabschnitt) oder mindestens 48 h davor. ` +
    (k.ohneHaeufigkeit
      ? ""
      : `Nie an zwei Tagen in Folge und hoechstens an ${SCHWERE_KRAFT_TAGE_MAX} Tagen je Woche; jede weitere Krafteinheit ist Rumpf, Stabilitaet oder Mobilitaet. `) +
    `Eine leichte Krafteinheit nennst du im Titel so (leicht, praeventiv, Rumpf, Stabilitaet) — der Code liest die Stufe am Titel. Erhalt heisst nicht leicht: In-Season-Erhalt mit schweren Saetzen ist schwere Beinkraft und haelt denselben Abstand.` +
    (opts.mx || (k.fahrtage?.size ?? 0) > 0 ? `\n${KRAFT_FAHRTAG_REGEL}` : "")
  );
}
