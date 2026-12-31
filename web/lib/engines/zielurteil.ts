// Ob ein Ziel erreichbar ist, sagt die Rechnung und nicht ein einzelner Lauf (R-133 c, 26.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
//
// Nach einem Tempolauf, neun Tage vor dem Rennen, stand in der Nachricht: «in 9 Tagen nicht
// erreichbar». Die Schwelle dahinter hatte das Modell aus dem Puls dieses einen Laufs geschaetzt. In
// 130 Tagen fanden sich rund ein Dutzend solcher Saetze, dazu frei gerechnete Zeiten («realistisch
// sind eher …»), in beide Richtungen: zu streng und zu optimistisch.
//
// ── WAS HIER GEPRUEFT WIRD ───────────────────────────────────────────────────
//
//   abgewertet   «nicht erreichbar», «zu ambitioniert»: falsch, wenn die Zielleiter etwas anderes
//                sagt oder keinen Standort hat; ungefragt nie in den Tagen vor einem Wettkampf, nie
//                in einer Nachricht von sich aus, nie mit einer einzelnen Einheit als Begruendung
//   versprochen  «35:00 ist drin»: falsch, wenn die Zeit vor dem schnellen Ende der Spanne liegt
//   gerechnet    «realistisch sind 31:30 bis 32:00»: falsch, wenn das ausserhalb der Spanne liegt
//
// Das Urteil muss an der Zahl haengen («30:00 ist in neun Tagen nicht erreichbar»), darum stehen die
// Zahlen beim Vergleich als «#» im Satz. Eine Zahl gehoert zu dem Ziel, zu dem sie am besten passt;
// eine Uhrzeit («ab 18:00») zu keinem, ein Tempo oder Watt aus einer Einheit auch nicht. Ein Urteil
// ueber eine Mahlzeit, den Schlaf oder das Training von heute ist kein Urteil ueber ein Ziel. Was die
// Muster nicht kennen, bleibt stehen: die Regel steht auch beim Block im Kontext.
//
// Rein, ohne Datenbank.

import { einteilungSatz, erwartetIn, standortSpanne, tageBis, zielwertVon, type Zielleiter } from "../zielleiter";
import { zeitspanneText } from "../prognoseSpanne";
import type { Ziellage } from "../ziellage";
import { TESTZYKLUS_WOCHEN } from "../fortschrittspfad";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

// ── WAS EIN URTEIL IST (auf normalisiertem Text) ─────────────────────────────

const ERREICHBAR = String.raw`(?:erreichbar|realistisch\w*|machbar|schaffbar|haltbar|drin|moeglich|zu schaffen|zu erreichen|zu halten|in reichweite)`;
const NICHT = String.raw`(?:nicht|kaum|nie|niemals|keinesfalls)`;
const UNMOEGLICH = String.raw`(?:unrealistisch\w*|unerreichbar\w*|illusorisch\w*|utopisch\w*|aussichtslos\w*|ausser reichweite|in einer (?:ganz )?anderen (?:welt|liga)|zu (?:ambitioniert|ehrgeizig|hoch (?:gegriffen|gesteckt|angesetzt))\w*)`;
const SCHAFFST = String.raw`(?:schaffst|packst|laeufst|erreichst|haeltst|knackst) du`;

/** «30:00 ist nicht erreichbar»: das Urteil haengt an der Zahl (#). */
const ZAHL_ABGEWERTET = new RegExp(
  [
    String.raw`#[^.!?;]{0,80}\b${NICHT}\b[^.!?;#]{0,30}\b${ERREICHBAR}\b`,
    String.raw`\b${NICHT}\b[^.!?;#]{0,20}\b${ERREICHBAR}\b[^.!?;]{0,30}#`,
    String.raw`#[^.!?;]{0,70}\b${UNMOEGLICH}\b`,
    String.raw`\b${UNMOEGLICH}\b[^.!?;]{0,30}#`,
    String.raw`#[^.!?;]{0,30}\breich(?:t|en)\b[^.!?;]{0,40}\bnicht\b`,
    String.raw`\b${SCHAFFST}\b[^.!?;]{0,30}#[^.!?;]{0,25}\bnicht\b`,
    String.raw`\bwirst du\b[^.!?;]{0,40}#[^.!?;]{0,25}\bnicht (?:schaffen|erreichen|laufen|halten|packen)\b`,
  ].join("|"),
);
const ZAHL_VERSPROCHEN = new RegExp(
  [
    String.raw`#[^.!?;:]{0,60}\b(?:ist|sind|waer\w*|bleib\w*|lieg\w*)\b[^.!?;:#]{0,30}\b(?:${ERREICHBAR}|knackbar)\b`,
    String.raw`\b(?:ist|sind|waer\w*|lieg\w*)\b[^.!?;:#]{0,30}#[^.!?;:]{0,30}\b(?:${ERREICHBAR}|knackbar)\b`,
    String.raw`\b(?:${SCHAFFST}|trau\w* ich dir)\b[^.!?;]{0,40}#`,
    String.raw`\b(?:kannst|koenntest|wirst) du\b[^.!?;]{0,40}#[^.!?;]{0,20}\b(?:knacken|schaffen|laufen|packen|erreichen)\b`,
  ].join("|"),
);
const ZAHL_GERECHNET = /\b(?:realistisch\w*|rechne\w*|hochgerechnet|prognos\w*|zu erwarten|erwarte\w*|korridor)\b[^.!?;]{0,80}#|#[^.!?;]{0,50}\b(?:realistisch\w*|zu erwarten|korridor)\b/;

/** Ohne Zahl: «dein Ziel ist nicht erreichbar». Dann muss der Satz sein Ziel oder das Rennen nennen. */
const ABGEWERTET = new RegExp(
  [
    String.raw`\b(?:${NICHT}|kein\w*)\b[^.!?;:]{0,40}\b${ERREICHBAR}\b`,
    String.raw`\b${UNMOEGLICH}\b`,
    String.raw`\bzu optimistisch\w*\b`,
    String.raw`\breich(?:t|en)\b[^.!?;]{0,40}\bnicht\b`,
    String.raw`\b${SCHAFFST}\b[^.!?;]{0,50}\bnicht\b`,
    String.raw`\bwirst du\b[^.!?;]{0,60}\bnicht (?:schaffen|erreichen|laufen|halten|packen)\b`,
    String.raw`\bnoch (?:nicht so weit|weit (?:weg|entfernt))\b`,
  ].join("|"),
);
const MOEGLICH = new RegExp(String.raw`\b(?:${ERREICHBAR}|${UNMOEGLICH}|knackbar|knacken|schaff\w*|packst|laeufst|trau\w* ich|reich(?:t|en)|optimistisch|rechne\w*|hochgerechnet|prognos\w*|erwarte\w*|korridor|weit weg|weit entfernt)\b`);
/** Verglichen mit einer fremden Zahl oder einer gelaufenen: keine eigene Hochrechnung. */
const FREMDE_ZAHL = /\b(?:garmin\w*|apple|strava|coros|polar|whoop|uhr|bestzeit|rekord|pb|gelaufen|liefst|warst)\b/;
/** Tempo und Watt stehen meist fuer eine Einheit. Fuer das Ziel nur, wenn der Satz davon redet. */
const EINHEIT = /\d ?[x×] ?\d|\b(?:intervall\w*|kurzintervall\w*|bloecke?|antritt\w*|sprint\w*|spitzen|saetze|serien?|wiederholung\w*|einheit|training)\b/;
const VOM_RENNEN = /\b(?:rennen|renntag|renntempo|wettkampf\w*|zieltempo|zielpace|ftp|schwellenleistung)\b/;
/** Der Satz nennt selbst eine Strecke oder einen Tag, auf den gerechnet wird. */
const MIT_BEZUG = /\b(?:ueber|auf) (?:die |den |einen? )?\d{1,2}(?:[.,]\d+)? ?km\b|\b(?:halb)?marathon\b|\bam \d{1,2}\.? ?(?:\d|jan|feb|maerz|apr|mai|jun|jul|aug|sep|okt|nov|dez)/;
/** «Für den langen Lauf sind 1:45 h realistisch»: so lange dauert die Einheit, mit seinem Ziel hat das nichts zu tun. */
const VOM_TRAINING =
  /\b(?:locker\w*|ruhig\w*|easy|gemuetlich\w*|grundlage\w*|dauerlauf\w*|longrun|lange[rn]? (?:lauf|fahrt|ausfahrt|einheit)|ausfahrt|tour|runde|einlaufen|auslaufen|spazier\w*|wander\w*|einheit\w*|training|z[12]|ga ?1)\b/;
const WOCHENTAG = /\b(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|wochenende|morgen)\b/;
/** «Rechne mit 1:45 h» sagt, wie lange etwas dauert. Eine Prognose ist es nur, wenn der Satz von seinem Ziel redet. */
const DAUER = /\brechne (?!ich\b)(?:\w+ ){0,6}mit\b/;

/** Er begruendet es mit einer einzelnen Einheit. */
const AUS_EINER_EINHEIT =
  /\b(?:der|dein\w*|die|dies\w*|heutig\w*|gestrig\w*|(?:nach|aus|bei|von|mit) dem) (?:\w+ )?(?:lauf|tempolauf|dauerlauf|einheit|training|intervall\w*|schwellenlauf|fahrt|ausfahrt)\b|\bheute (?:warst|bist|lagst|liefst)\b|\baus (?:dem|deinem) puls\b/;

/** Davon handelt der Satz, wenn er keine Zielzeit nennt: dann ist es kein Urteil ueber sein Ziel. */
const ANDERES =
  /\b(?:kcal|kalorien\w*|protein\w*|eiweiss\w*|kohlenhydrat\w*|gramm|liter|trink\w*|schritt\w*|schlaf\w*|mahlzeit\w*|fruehstueck\w*|mittag\w*|abendessen|termin\w*|fenster|schnittstelle|spiel|match|arzt|kreuzhebe\w*|kniebeuge\w*)\b|\b(?:kalorien|eiweiss|protein|schritt|trink|schlaf|tages)ziel\w*/;

const ZIELWORT =
  /\b(?:ziel(?:zeit|tempo|pace|marke|wert)?s?|wunsch(?:ziel|zeit)|bestzeit|(?:wettkampf|renn|saison|leistungs|jahres)ziel\w*|(?:etappen|zwischen)ziel\w*)\b|\b\d{1,2}(?:[.,]\d)?[- ]?km-?(?:ziel|zeit)\b|\b\d{2}er(?:[- ]marke)?\b/;

/** Fragt oder spricht er selbst ueber sein Ziel? Dann darf der Coach ehrlich antworten. */
const GEFRAGT =
  /\b(?:schaff\w*|erreich\w*|realistisch\w*|moeglich|machbar|drin|chance\w*|prognos\w*|ziel\w*|wunsch\w*|bestzeit|wettkampf\w*|rennen|sub ?-?\d|unter \d|reicht\w*|wie schnell|welche zeit|was denkst|was meinst|einschaetz\w*|einteil\w*|pacing|ambitioniert|ftp|watt)\b|\d{1,2}:\d{2}/;

export const fragtNachZiel = (athletenText: string): boolean => GEFRAGT.test(normalisiere(athletenText));

// ── ZEITEN IM SATZ ───────────────────────────────────────────────────────────

type Zahl = { art: "zeit"; sek: number[] } | { art: "tempo"; sekJeKm: number } | { art: "watt"; watt: number };
/** Fuer den Vergleich steht im Satz ein Zeichen je Art, vor dem Urteil werden daraus «#». */
const MARKE = { zeit: "§", tempo: "¶", watt: "¤" } as const;

/** «31:30» kann Minuten und Sekunden oder Stunden und Minuten sein: beide Lesarten, das Ziel entscheidet. */
const lesarten = (a: string, b: string, c?: string): number[] =>
  c != null ? [Number(a) * 3600 + Number(b) * 60 + Number(c)] : [Number(a) * 60 + Number(b), Number(a) * 3600 + Number(b) * 60];

function zahlenIm(t: string): { zahlen: Zahl[]; satz: string } {
  const out: Zahl[] = [];
  // Uhrzeiten: «um 18:00», «ab 19:30», «7:15 Uhr», «07:15–16:45». Eine Spanne nach «ab» oder «von»
  // ist ein Zeitfenster, eine ohne («31:30 bis 32:00») eine Prognose. Was keine Uhrzeit sein kann
  // («das Ziel von 30:00», «von 1:29»), bleibt eine Zeit.
  const ohneUhr = t
    .replace(/\b(?:um|ab|nach|gegen|vor|seit|von|zwischen)\s+(?:ca\.? |rund |etwa )?(?:0?[4-9]|1\d|2[0-3])[:.][0-5]\d(?!\s*(?:\/|min|pro km))(?:\s*(?:-|–|bis|und)\s*\d{1,2}[:.]\d{2})?/g, " ")
    .replace(/\d{1,2}[:.]\d{2}(?:\s*(?:-|–|bis)\s*\d{1,2}[:.]\d{2})?\s*uhr/g, " ")
    .replace(/\b0\d:\d{2}(?:\s*(?:-|–|bis)\s*\d{1,2}:\d{2})?/g, " ");
  // «4:11–4:23/km» ist ein Tempo, beide Zahlen.
  const nimm = (z: Zahl): string => {
    out.push(z);
    return MARKE[z.art];
  };
  const satz = ohneUhr
    // «am 31. Dezember» und «7.5 km» beenden keinen Satzteil.
    .replace(/(\d)\.(?=\d)/g, "$1,")
    .replace(/(\d)\.(?=\s)/g, "$1")
    .replace(/(\d{1,2}):(\d{2})(?:\s*(?:-|–|bis)\s*(\d{1,2}):(\d{2}))?\s*(?:min\.?\s*)?(?:\/\s?km|pro km|je km|(?:er)?[- ]?(?:pace|schnitt))\b/g, (_, a, b, c, d) => {
      if (c != null) nimm({ art: "tempo", sekJeKm: Number(c) * 60 + Number(d) });
      return nimm({ art: "tempo", sekJeKm: Number(a) * 60 + Number(b) });
    })
    .replace(/(?<![\d:.,])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])/g, (_, a, b, c) => nimm({ art: "zeit", sek: lesarten(a, b, c) }))
    .replace(/\b(?:sub|unter)[ -]?(\d{2,3})(?![\d:.,]|\s*(?:%|g\b|kg|w\b|watt|kcal|km|grad|bpm|jahr|tag|woche|monat|schl))/g, (_, a) => nimm({ art: "zeit", sek: [Number(a) * 60] }))
    .replace(/\b(\d{2})er(?:[- ]marke)?\b/g, (_, a) => nimm({ art: "zeit", sek: [Number(a) * 60] }))
    .replace(/\b(\d{3})(?:\s*(?:-|–|bis)\s*(\d{3}))?\s?(?:w|watt)\b/g, (_, a, b) => {
      if (b != null) nimm({ art: "watt", watt: Number(b) });
      return nimm({ art: "watt", watt: Number(a) });
    });
  return { zahlen: out, satz };
}

// ── DIE ZIELE, UM DIE ES GEHEN KANN ──────────────────────────────────────────

type Kandidat = { leiter: Zielleiter; rennen: string | null; gesperrt: boolean };

function kandidatenAus(z: Ziellage): Kandidat[] {
  const rennen = z.rennen.flatMap((r): Kandidat[] => (r.leiter ? [{ leiter: r.leiter, rennen: r.name, gesperrt: z.sperrfenster?.name === r.name && z.sperrfenster.date === r.date }] : []));
  return [...rennen, ...(z.leiter ? [{ leiter: z.leiter, rennen: null, gesperrt: false }] : [])];
}

/** So nah am Standort oder am Ziel muss eine Zeit liegen, um von dieser Strecke zu handeln. */
const NAEHE = 0.25;

/**
 * Der Wert dieser Zahl auf der Skala des Kandidaten und ihr Abstand zu dem, was dort steht (Ziel,
 * Stufen, Standort). null, wenn sie nicht von ihm handelt. 35:00 liegt auch nahe an einem Rennen
 * ueber 7.5 km; es ist trotzdem die Zielzeit ueber 10 km, weil sie dort genau steht.
 */
function wertFuer(zahl: Zahl, k: Kandidat): { wert: number; abstand: number } | null {
  const s = k.leiter.standort;
  const ziel = k.leiter.ziel;
  const bezug = [zielwertVon(ziel), ...k.leiter.stufen.map((x) => x.wert), s?.gut, s?.mitte, s?.tief].filter((x): x is number => x != null);
  const abstand = (x: number) => Math.min(...bezug.map((b) => Math.abs(x - b) / b), Infinity);
  const nimm = (werte: readonly number[]) => {
    const best = werte.map((wert) => ({ wert, abstand: abstand(wert) })).sort((a, b) => a.abstand - b.abstand)[0];
    return best && best.abstand <= NAEHE ? best : null;
  };
  if (ziel.art === "rad" || ziel.art === "ftp") return zahl.art === "watt" ? nimm([zahl.watt]) : null;
  if (zahl.art === "zeit") return nimm(zahl.sek);
  return zahl.art === "tempo" ? nimm([Math.round(zahl.sekJeKm * ziel.km)]) : null;
}


/** «in 9 Tagen», «in vier Wochen»: die Frist im Satz, in Tagen. */
function fristIm(t: string): number | null {
  const ZAHL: Record<string, number> = { zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, acht: 8, zehn: 10, zwoelf: 12 };
  const m = /\bin (?:den naechsten )?(?:rund |etwa )?(\d{1,3}|zwei|drei|vier|fuenf|sechs|acht|zehn|zwoelf) (tag|woche|monat)/.exec(t);
  if (!m) return null;
  const n = ZAHL[m[1]] ?? Number(m[1]);
  return n * (m[2] === "tag" ? 1 : m[2] === "woche" ? 7 : 30);
}

/** So redet man ueber etwas, das gelaufen ist. */
const VERGANGEN = /\b(?:war(?:en|st)?|wurden?|hat|hast|hatte\w*|konntest|lagst?|lagen|blieb(?:en|st)?)\b/;

/**
 * Nach einem Rennen schaut der Satz «die 30:00 waren heute nicht drin» zurueck und wertet kein anderes Ziel ab. Er
 * nennt nur die Zeit oder das Ziel dieses Rennens, oder keine Zeit. Ob er stimmt, prueft lib/rennzeit.ts.
 */
function schautZurueck(z: Ziellage, t: string, zahlen: readonly Zahl[]): boolean {
  const zeiten = zahlen.flatMap((x) => (x.art === "zeit" ? [x.sek] : []));
  return (z.vorbei ?? []).some((r) => {
    const gehoertDazu = (s: number) => r != null && (Math.abs(s - r.sek) <= 1 || (r.ziel != null && s >= r.ziel.vonSek - 1 && s <= r.ziel.bisSek + 1));
    return zeiten.length > 0 ? zeiten.every((sek) => sek.some(gehoertDazu)) : VERGANGEN.test(t);
  });
}

// ── DIE PRUEFUNG ─────────────────────────────────────────────────────────────

export type ZielurteilLage = {
  /** Eine Nachricht von sich aus: niemand hat gefragt. */
  automatisch: boolean;
  /** In diesem Zug wurde ein Ziel, ein Wettkampf oder ein Test gespeichert: dann soll er den Abstand nennen. */
  angelegt: boolean;
};

const richtig = (k: Kandidat, z: Ziellage): string => {
  const l = k.leiter;
  if (!l.standort) return "Es fehlt ein Test: Ob das Ziel erreichbar ist, lässt sich nicht sagen.";
  const bis = l.renntag && l.amRenntag && l.renntag.tage >= TESTZYKLUS_WOCHEN * 7 ? (l.ziel.art === "rad" || l.ziel.art === "ftp" ? "" : `, bis zum Rennen ${zeitspanneText({ schnell: l.amRenntag.gut, langsam: l.amRenntag.tief })}`) : "";
  const e = k.gesperrt ? z.rennen.find((r) => r.name === k.rennen && r.einteilung)?.einteilung : null;
  return `${k.rennen ? `Für ${k.rennen} gerechnet` : "Heute gerechnet"}: ${standortSpanne(l)}${bis}.${e ? ` Einteilung: ${einteilungSatz(e)}` : ""}`;
};

function urteilIm(satz: string, davor: string, z: Ziellage, gefragt: boolean, lage: ZielurteilLage): { grund: string; k: Kandidat } | null {
  const t = normalisiere(satz.replace(/[*_]+/g, ""));
  const vorher = normalisiere(davor.replace(/[*_]+/g, ""));
  // Eine Frage ist kein Urteil.
  if (/\?\W*$/.test(t) || !MOEGLICH.test(t)) return null;

  const alle = kandidatenAus(z);
  // Ein Rennen, dessen Name im Satz steht, geht vor; sonst das, wozu die Zahl am besten passt.
  const genannt = (k: Kandidat) => k.rennen != null && normalisiere(k.rennen).split(/[^a-z0-9]+/).some((w) => w.length >= 5 && t.includes(w));
  const gelesen = zahlenIm(t);
  if (schautZurueck(z, t, gelesen.zahlen)) return null;
  const vomZiel = ZIELWORT.test(t) || VOM_RENNEN.test(t) || alle.some(genannt);
  const zahlen = gelesen.zahlen.filter((x) => x.art === "zeit" || (vomZiel && !EINHEIT.test(t)));
  // Nur Zahlen, die zaehlen, werden zum «#».
  const mitMarken = (zahlen.some((x) => x.art !== "zeit") ? gelesen.satz : gelesen.satz.replace(/[¶¤]/g, " ")).replace(/[§¶¤]/g, "#");
  const abgewertet = ZAHL_ABGEWERTET.test(mitMarken);
  const versprochen = !abgewertet && ZAHL_VERSPROCHEN.test(mitMarken);
  const gerechnet = !abgewertet && !FREMDE_ZAHL.test(t) && (vomZiel || !DAUER.test(t)) && ZAHL_GERECHNET.test(mitMarken);
  const treffer = alle
    .map((k) => {
      const w = zahlen.flatMap((x) => wertFuer(x, k) ?? []);
      return { k, werte: w.map((x) => x.wert), abstand: Math.min(...w.map((x) => x.abstand), Infinity) };
    })
    .filter((x) => x.werte.length > 0);
  const mitZahl = treffer.find((x) => genannt(x.k)) ?? [...treffer].sort((a, b) => a.abstand - b.abstand)[0] ?? null;

  if (mitZahl) {
    if (!abgewertet && !versprochen && !gerechnet) return null;
    // Handelt der Satz (oder der davor) vom Training der Woche, meint die Zeit eine Dauer. Steht genau
    // eine Zahl aus seiner Leiter dort, geht es trotzdem um das Ziel.
    const mitBezug = MIT_BEZUG.test(t) || fristIm(t) != null;
    const vomTraining = VOM_TRAINING.test(t) || (!mitBezug && (VOM_TRAINING.test(vorher) || (z.sperrfenster == null && WOCHENTAG.test(t))));
    if (!vomZiel && vomTraining && mitZahl.abstand > 0.005) return null;
    const { k, werte } = mitZahl;
    const l = k.leiter;
    const s = l.standort;
    if (!s) return abgewertet || versprochen ? { grund: "Dafür fehlt der Test", k } : null;
    const watt = l.ziel.art === "rad" || l.ziel.art === "ftp";
    const besser = (a: number, b: number) => (watt ? a > b : a < b);
    const spielraum = watt ? 1.01 : 0.99;
    const frist = fristIm(t) ?? l.renntag?.tage ?? null;
    const bestesAmTag = (frist != null ? erwartetIn(l, frist)?.gut : null) ?? s.gut;
    const schnellster = werte.reduce((a, b) => (besser(a, b) ? a : b));
    const langsamster = werte.reduce((a, b) => (besser(a, b) ? b : a));
    const ausserReichweite = besser(schnellster, bestesAmTag * spielraum);
    if (abgewertet) {
      if (!ausserReichweite) return { grund: "Das liegt in der gerechneten Spanne", k };
      if (AUS_EINER_EINHEIT.test(t) || AUS_EINER_EINHEIT.test(vorher)) return { grund: "Ein einzelner Lauf entscheidet nicht über ein Ziel", k };
      if (lage.automatisch || (z.sperrfenster != null && !gefragt && !lage.angelegt)) return { grund: "Danach hat er nicht gefragt", k };
      return null;
    }
    // Ohne Frist und ohne Renntag darf er sein Ziel und die Stufen dorthin nennen, auch wenn heute noch nichts davon geht.
    const ziel = zielwertVon(l.ziel);
    const stufenEnde = l.stufen[l.stufen.length - 1]?.wert ?? ziel;
    const aufDemWeg = frist == null && stufenEnde != null && !besser(schnellster, stufenEnde * spielraum);
    if (ausserReichweite && !aufDemWeg) return { grund: "So schnell geht es laut Rechnung nicht", k };
    if (gerechnet && besser(s.tief * (watt ? 0.985 : 1.015), langsamster)) return { grund: "Das ist langsamer als die gerechnete Spanne", k };
    return null;
  }

  // Ohne Zahl: nur ein abwertendes Urteil, das erkennbar von seinem Ziel handelt.
  if (gelesen.zahlen.length > 0 || !ABGEWERTET.test(t) || ANDERES.test(t)) return null;
  const meintZiel = ZIELWORT.test(t) || (ZIELWORT.test(vorher) && /^\W*(?:das|die|der|dies\w*|es)\b/.test(t) && !ANDERES.test(vorher));
  const k = alle.find(genannt) ?? (meintZiel ? (alle.find((x) => x.gesperrt) ?? alle[0]) : undefined);
  if (!k) return null;
  const l = k.leiter;
  if (l.lage === "offen") return { grund: "Dafür fehlt der Test", k };
  if (l.lage === "erreicht" || l.lage === "spanne" || l.lage === "aufbau") return { grund: "Die Rechnung sagt etwas anderes", k };
  if (AUS_EINER_EINHEIT.test(t) || AUS_EINER_EINHEIT.test(vorher)) return { grund: "Ein einzelner Lauf entscheidet nicht über ein Ziel", k };
  if (lage.automatisch || (z.sperrfenster != null && !gefragt && !lage.angelegt)) return { grund: "Danach hat er nicht gefragt", k };
  return null;
}

/** Steht im Text ueberhaupt etwas, das ein Urteil ueber ein Ziel sein koennte? Sonst wird nichts geladen. */
export function koennteZielurteilSein(text: string): boolean {
  const t = normalisiere(text.replace(/[*_]+/g, ""));
  return MOEGLICH.test(t) && (ZIELWORT.test(t) || VOM_RENNEN.test(t) || ABGEWERTET.test(t) || zahlenIm(t).zahlen.length > 0);
}

/** Alle Saetze, die ueber ein Ziel etwas anderes sagen als die Rechnung. null, wenn keiner. */
export async function pruefeZielurteile(text: string, athletenText: string, lage: ZielurteilLage, ladeStand: () => Promise<Ziellage | null>): Promise<Falschaussage[] | null> {
  if (!koennteZielurteilSein(text)) return null;
  const z = await ladeStand();
  if (!z) return null;
  const gefragt = !lage.automatisch && fragtNachZiel(athletenText);
  const saetze = saetzeMitStelle(text).map((s) => s.satz);
  const falsch: Falschaussage[] = [];
  saetze.forEach((satz, i) => {
    const u = urteilIm(satz, saetze[i - 1] ?? "", z, gefragt, lage);
    if (!u) return;
    const soll = richtig(u.k, z);
    const frist = z.sperrfenster && !gefragt ? ` ${z.sperrfenster.name} ist in ${tageBis(z.heute, z.sperrfenster.date)} Tagen: Nenn die Einteilung statt eines Urteils.` : "";
    falsch.push({ art: "ziel", satz: satz.trim(), hinweis: `${kurzZitat(satz)}: ${u.grund}. ${soll}${frist}`, ersatz: soll });
  });
  return falsch.length > 0 ? falsch : null;
}
