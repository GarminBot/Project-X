// Die Minuten einer Woche rechnet der Code, nicht der Coach (28.12.2026).
//
// ── DER FALL ───────────────────────────────────────────────────────────────
// «Intervalle statt Kraft, dann 171 Min»: die Summe hatte der Coach selbst zusammengezaehlt, richtig
// war eine ueber der Grenze. Der Athlet waehlte den Vorschlag, und das Werkzeug lehnte ihn ab. In 35
// Tagen Coach-Nachrichten stimmten die Summen, die aus dem Werkzeug kamen. Falsch waren nur die
// selbst gerechneten, und die stehen fast immer bei einem Vorschlag.
//
// Darum gilt: eine Summe der Woche stammt aus dem Plan, aus einer Rechnung des Werkzeugs in diesem
// Zug (`nurPruefen`, lib/planAenderungNetz.ts) oder aus dem, was er selbst gesagt hat. Jede andere
// hat niemand gerechnet, auch wenn sie zufaellig stimmt.
//
// ── IM ZWEIFEL NICHTS MELDEN ───────────────────────────────────────────────
// Nur die Summe der laufenden oder einer kommenden Woche, nie eine vergangene, nie ein Schnitt, ein
// Ziel oder eine Grenze, nie die Dauer eines Tages (was kuerzer ist als der laengste Tag im Plan, ist
// keine Wochensumme, ausser der Satz sagt es: «die Woche liegt bei …») und nie ein Teil wie «Min Rad»
// oder «Min locker», ausser Laufen. Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

/** Was der Code zu einer Woche gerechnet hat (lib/wochenStand.ts wochenZahlen). */
export type WochenZahlen = {
  montag: string;
  /** Was die Woche traegt, und die Teilsummen, die der Coach in seinem Kontext liest. Noch nicht geplant: was sie tragen darf. */
  summen: readonly number[];
  /** Dasselbe nur fuer das Laufen. */
  laufen: readonly number[];
  /** Die Dauer jeder Einheit und jedes Tages: diese Zahlen sind keine Wochensumme. */
  einheiten: readonly number[];
  laengsterTag: number;
  /** Was die Woche hoechstens tragen darf, im Ganzen und je Sportart. Als Summe eines Vorschlags belegt sie nichts. */
  grenzen?: readonly number[];
  /** Der Satz fuer den Coach und der fuer den Athleten. Fehlen sie, steht zu dieser Woche noch keine Summe fest. */
  text?: string;
  satz?: string;
};

export type UmfangStand = {
  wochen: readonly WochenZahlen[];
  /** Was in den letzten Tagen im Gespraech stand. */
  verlauf: readonly { role: string; content: string }[];
  /** Der Schnitt und die Wochen dahinter: damit erklaert der Coach, worauf die Grenze beruht (lib/wochenStand.ts grundlageText). */
  grundlage?: readonly number[];
};

/** Eine Zeitangabe und wie weit sie danebenliegen darf (`spiel`): «7 h» ist gerundet, «455 Min» nicht. */
export type Zeit = { minuten: number; spiel: number };
export type SummenNennung = Zeit & {
  satz: string;
  laufen: boolean;
  /** Steht nur «dann 171 Min» oder «→ 212 Min» da, ohne «Woche»: es koennte auch eine Einheit sein. */
  vorschlag: boolean;
  /** «Die Woche liegt bei 236 Min»: das ist nie die Dauer eines Tages, auch wenn ein Tag laenger war. */
  eindeutig: boolean;
  /** Als das Hoechste genannt («diese Woche sind 142 Min drin») oder als das, worauf es beruht («dein Schnitt»): nur, wenn die Zahl dazu passt. */
  hoechstens: boolean;
  erklaert: boolean;
  /** Der Satz ohne diese Angabe, wenn sie ein Teil fuer sich ist. */
  rest?: string;
};

// ── ZAHLEN ─────────────────────────────────────────────────────────────────

/** In «236 statt 212 Minuten» steht die Einheit erst hinter der zweiten Zahl. */
const ZAHL = String.raw`(?:\d{1,4} ?min(?:uten)?\b(?! ?\/)|\d{2,4}(?= statt (?:\S+ )?\d{1,4} ?min(?:uten)?\b)|\d{1,2}:\d{2} ?(?:h|std|stunden)\b|\d{1,2}(?:[.,]\d{1,2})? ?(?:h|std|stunden)\b(?: ?\d{1,2}\b(?: ?min(?:uten)?\b)?)?)`;
const ETWA = String.raw`(?:(?:rund|etwa|ca\.?|circa|knapp|gut|fast|ungefaehr|grob|um die|nahe|~|≈) ?)`;
/** So viel darf eine Zahl danebenliegen: aufgeschrieben genau, in halben und ganzen Stunden gerundet. */
const SPIEL_MIN = 2;
const SPIEL_ETWA = 0.07;

/** «205 min», «205», «3.5 h», «8 h 15», «6:30 h», mit dem Spiel ihrer Schreibweise. */
function zeitAus(roh: string, etwa: boolean): Zeit {
  const zahl = /[a-z]/.test(roh) ? roh : `${roh} min`;
  const min = /^(\d{1,4}) ?min/.exec(zahl);
  const uhr = /^(\d{1,2}):(\d{2})/.exec(zahl);
  const std = /^(\d{1,2})(?:[.,](\d{1,2}))? ?(?:h|std|stunden)(?: ?(\d{1,2}))?/.exec(zahl);
  const [minuten, spiel] = min
    ? [Number(min[1]), SPIEL_MIN]
    : uhr
      ? [Number(uhr[1]) * 60 + Number(uhr[2]), SPIEL_MIN]
      : std![3]
        ? [Number(std![1]) * 60 + Number(std![3]), SPIEL_MIN]
        : [Math.round(Number(`${std![1]}.${std![2] ?? 0}`) * 60), std![2] ? (std![2] === "5" ? 15 : 5) : 30];
  return { minuten, spiel: etwa ? Math.max(spiel, 5, Math.round(minuten * SPIEL_ETWA)) : spiel };
}

// ── WO EINE WOCHENSUMME STEHT ──────────────────────────────────────────────

const FUELL = String.raw`(?:(?:damit|dann|so|jetzt|aktuell|derzeit|momentan|aber|also|sonst|trotzdem|weiter|weiterhin|nur|noch|wieder|insgesamt|zusammen|danach|ohnehin|auch|gerade|nun|genau|exakt|neu|schon|bereits|es|im plan|laut plan|geplant|in summe|total|mit der aenderung) ){0,4}`;
const VERB = String.raw`(?:liegt|laege|landet|landen|steht|stehen|staende|stuende|kommt|kaeme|bleibt|bliebe|laeuft|liefe|geht|ginge|waere|waeren|ist|sind|hat|haette|umfasst|traegt|zaehlt|steigt|sinkt|faellt|waechst|rutscht) `;
const DU = String.raw`(?:bist|liegst|kommst|stehst|landest|bleibst|waerst|laegst|kaemst|stuendest) du `;
const DIESE = String.raw`(?:(?:in|fuer|ueber) )?(?:diese|dieser|die|der|deine|deiner|naechste|naechster|kommende|kommender)(?: (?:ganze|ganzen|laufende|laufenden|naechste|naechsten|kommende|kommenden))? woche`;
const N = String.raw`(?<etwa>${ETWA})?(?<zahl>${ZAHL})`;

/** Im normalisierten Satzteil, mit `zahl` und `etwa`. */
const MIT_WOCHE: readonly RegExp[] = [
  // «die Woche liegt damit bei 205 Minuten», «laeuft die Woche auf 241 Min», «diese Woche stehen 230 Min», «liegt mit dem Rad bei 195 Min»
  new RegExp(
    String.raw`(?<!(?:letzte[nr]?|vorige[nr]?|vergangene[nr]?|vorletzte[nr]?|pro|je) )\bwoche ${FUELL}(?:${VERB}${FUELL}(?:mit (?:\S+ ){1,4}?(?:bei|auf) |(?:bei|auf|mit) )?|(?:bei|auf|mit) )${FUELL}${N}`,
  ),
  // «damit liegst du diese Woche bei 6:30 h», «mit 230 Min bist du diese Woche schon dort»
  new RegExp(String.raw`\b${DU}${FUELL}${DIESE} ${FUELL}(?:(?:bei|auf|mit) )${FUELL}${N}`),
  new RegExp(String.raw`\bmit ${N} ${DU}${FUELL}${DIESE}\b`),
  // «171 Min in der Woche», «241 Minuten diese Woche»
  new RegExp(String.raw`${N} ${FUELL}(?:(?:training|umfang|volumen) )?(?:(?:in|fuer) (?:dieser?|die|der|deine[rn]?)(?: (?:ganze|laufende|naechste|kommende)n?)?|diese|naechste|kommende) woche\b`),
];
/** Steht «Woche» davor im selben Satz: «mit 40 Min laeuft sie auf 241 Min», «230 von 235 Min», «455 Min gegen einen Deckel». */
const NACH_WOCHE: readonly RegExp[] = [new RegExp(String.raw`\b(?:${VERB}sie |sie ${VERB})${FUELL}(?:bei|auf) ${FUELL}${N}`)];
/** Nur, wenn der Satz von einer Woche spricht. */
const IM_SATZ_MIT_WOCHE: readonly RegExp[] = [
  new RegExp(String.raw`(?<!\d)(?<zahl>\d{2,4})(?: ?min(?:uten)?)? von (?:(?:den|deinen|maximal|hoechstens|erlaubten|moeglichen|zulaessigen) )?\d{2,4} ?min(?:uten)?\b`),
  new RegExp(String.raw`${N} (?:(?:stehen|staenden|sind|waeren|liegen) )?${FUELL}(?:gegen|ueber|unter) (?:\S+ ){0,2}(?:deckel|\w*grenze|limit|schnitt)\b`),
];
/** Hier ist die Woche selbst das, was bei N liegt, oder er in ihr. «Der lange Lauf bleibt diese Woche bei 90 Min» ist eine Einheit, «diese Woche bleibt es bei 55 Min» vielleicht auch. */
const WOCHE_SELBST: readonly RegExp[] = [
  new RegExp(String.raw`\bwoche ${FUELL}${VERB}(?!es )${FUELL}(?:bei|auf) ${FUELL}${N}`),
  new RegExp(String.raw`\b${VERB}(?!es )${FUELL}(?:die|deine)(?: (?:ganze|laufende|naechste|kommende))? woche ${FUELL}(?:bei|auf) ${FUELL}${N}`),
  new RegExp(String.raw`\b${DU}${FUELL}${DIESE} ${FUELL}(?:bei|auf) ${FUELL}${N}`),
];
/** Ein Satzteil, der nur die Summe nennt: «dann 171 Min», «macht 325 Min statt 280». */
const NUR_SUMME = new RegExp(
  String.raw`^(?:(?:und|aber|also|damit|dann|macht|machen|ergibt|ergeben|gibt|gaebe|das|sind|waeren|waere|ist|es|so|neu|summe|wochensumme|umfang|total|zusammen|insgesamt|in summe|auf|bei|noch|nur|jetzt) ){1,5}${N}(?: (?:statt|gesamt|insgesamt|total|zusammen|in summe|in der woche|diese woche|fuer die woche|im plan|geplant)\b.*)?$`,
);
/** Hinter einem Pfeil genuegt die Zahl, wenn davor keine andere steht: «Di 45 → 35 Min» ist eine Einheit. */
const NACH_PFEIL = new RegExp(String.raw`^(?:(?:dann|die woche|woche|bei|auf|damit|total|insgesamt|neu|in summe) ){0,3}${N}(?: (?:statt|gesamt|insgesamt|total|zusammen|in summe|in der woche|diese woche|fuer die woche|im plan|geplant)\b.*)?$`);
/** Eine Auswahl, die mit der Summe beginnt und dann die Tage verteilt: «7 h (420 Min) als Mittelweg: Di 150, Mi 50». */
const AUSWAHL = new RegExp(String.raw`^(?:[-•] ?|[a-d]\) ?|\d\) ?)?${N}$`);
const VERTEILT = /\b(?:deckel|\w*grenze|alles andere|alles uebrige|der rest)\b|(?:\b(?:mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b.*){2}/;
/** Mit Strecke, Puls oder Watt ist es eine Aufzeichnung: «52 Minuten, Ø 134 bpm». */
const AUFZEICHNUNG = /\d ?(?:km|hm|bpm|w|watt|tss)\b|ø|\bpuls\b/;

const UMFANG_WORT = /\bwochen?\b|woche\b|wochen(?:umfang|minuten|summe|grenze)|umfang|volumen|deckel|grenze|spielraum/;
/** Davor steht, dass es keine Summe ist, sondern Ziel, Grenze oder Schnitt. */
const ANDERES_DAVOR = /ziel|budget|rahmen|vorgabe|grenze|deckel|limit|maximum|hoechst|maximal|schnitt|kontingent|spielraum|platz fuer|luft|differenz|soll\b|schlaf|geschlafen|naechte|nacht\b/;
/** Danach steht, wovon es die Minuten sind: ein Teil der Woche, eine Einheit oder ein Unterschied. */
const LAUFEN_DANACH = /\b(?:laufen|laufumfang|laufminuten|gelaufen|zu fuss)\b/;
const TEIL_DANACH =
  /^ ?(?:reine[rsn]? |lockere[rsn]? |harte[rsn]? |auf (?:dem|der) )?(?:rad\w*|velo\w*|bike|rolle|peloton|kraft\w*|schwimm\w*|langlauf|ski\w*|fussball|padel|mx|motocross|strecke\w*|fahrt\w*|grundlage\w*|locker\w*|z[1-5]\b|zone|hart\w*|intensi\w*|qualitaet\w*|schwell\w*|interval\w*|vo2\w*|arbeit|reiz\w*|long\w*|lauf\b|laeufe\b|einheit\w*|stretch\w*|mobil\w*|am stueck|am tag|pro |je |taeglich|puffer|luft|frei\b|platz|uebrig|rest\w*|trainiert|absolviert|gemacht|geschafft|erledigt|hinter dir|schlaf\w*)/;
const UNTERSCHIED_DANACH = /^ ?(?:mehr|weniger|zusaetzlich|extra|drueber|darueber|darunter|ueber|unter|laenger|kuerzer|zu viel|zu wenig|fehlen)\b/;
/** Was schon trainiert ist oder noch bleibt, ist nicht die Summe. */
const TEIL_IM_SATZTEIL = /\b(?:trainiert|absolviert|bisher|hinter dir|geschafft|uebrig|verbleib\w*|rest\w*|ab heute|ab morgen|davon|war|waren|lag|lagen|warst|hattest|hatte)\b/;
const NUR_BEDINGT = /^(?:wenn|falls|sobald|ob|bis)\b/;
/** Er rechnet etwas vor, und das am liebsten bis genau an die Grenze: dann ist die Zahl eine Summe, was auch immer daneben steht. */
const RECHNET = /\b(?:dann|damit|statt|waeren?|kaemst?|kaeme|laege|landest|landet|kuerzer\w*|laenger\w*|mit der aenderung)\b/;
/** «Diese Woche sind 142 Min drin», «142 Min als Obergrenze». */
const HOECHSTENS_DANACH = /^ ?(?:(?:fuer |in )?(?:diese|dieser|der) woche )?(?:als |das |die |dein\w* )?(?:drin\w*|moeglich|erlaubt|machbar|maximum|maximal|hoechstens|hoechste|obergrenze|grenze|deckel|limit)\b/;
/** «142 Min diese Woche, geplant sind 105»: steht der Plan daneben, ist die andere Zahl das Hoechste. */
const PLAN_DANEBEN = /\b(?:geplant|eingeplant|vorgesehen|im plan)\b.*\d|\d.*\b(?:geplant|eingeplant|vorgesehen|im plan)\b/;
/** «Du startest bei 142 Min in der Woche, das ist dein Schnitt», «die Woche mit 56 Min faellt raus». */
const ERKLAERT = /\b(?:schnitt\w*|basis|grundlage|ausgangspunkt|ueblich\w*|gewohnt\w*|normal\w*|seither|zuletzt|startest|beginnst|ausgeklammert|aussen vor)\b|\bzaehl\w* (?:\S+ ){0,2}nicht\b|\bfaellt (?:\S+ ){0,3}(?:raus|heraus|weg)\b/;

const klar = (s: string): string => normalisiere(s.replace(/[*_]+/g, "")).replace(/\s+/g, " ").trim();

/** Ein Satzteil mit seiner Stelle im Satz: `ab` vor dem Trennzeichen davor, `bis` vor dem danach. */
type Teil = { ab: number; von: number; bis: number; pfeil: boolean; text: string };
function teileVon(satz: string): Teil[] {
  const out: Teil[] = [];
  let [ab, von, pfeil] = [0, 0, false];
  for (const m of satz.matchAll(/\s[—–-]\s|\s*(?:→|->|=>)\s*|[;:]\s+|,\s+|\s*\(|\)\s*/g)) {
    out.push({ ab, von, bis: m.index, pfeil, text: klar(satz.slice(von, m.index)) });
    [ab, von, pfeil] = [m.index, m.index + m[0].length, /→|->|=>/.test(m[0])];
  }
  out.push({ ab, von, bis: satz.length, pfeil, text: klar(satz.slice(von).replace(/[.!?]+[*_»"”)]*$/, "")) });
  return out;
}

/** Der Satz ohne den Teil, der nur die Summe nennt. Undefined, wenn davor nichts steht oder die Auszeichnung zerreisst. */
function ohneTeil(satz: string, t: Teil): string | undefined {
  if (t.ab === 0 || satz[t.von - 1] === "(") return undefined;
  const ende = t.bis === satz.length ? (/[.!?]+$/.exec(satz)?.[0] ?? "") : satz.slice(t.bis);
  const rest = `${satz.slice(0, t.ab).trimEnd()}${ende}`;
  return (rest.match(/\*\*/g)?.length ?? 0) % 2 === 0 && /[a-zäöü]{3}/i.test(rest) ? rest : undefined;
}

/** Jede Summe einer Woche, die der Text nennt. */
export function wochenSummenIm(text: string): SummenNennung[] {
  const vomUmfang = UMFANG_WORT.test(normalisiere(text));
  return saetzeMitStelle(text).flatMap(({ satz: roh }) => {
    const satz = roh.trim();
    const ganz = klar(satz);
    const teile = teileVon(satz);
    return teile.flatMap((t, i): SummenNennung[] => {
      if (!/\d/.test(t.text) || NUR_BEDINGT.test(t.text) || TEIL_IM_SATZTEIL.test(t.text)) return [];
      const direkt = [...MIT_WOCHE, ...(/\bwoche\b/.test(klar(satz.slice(0, t.von))) ? NACH_WOCHE : []), ...(/\bwoche\b/.test(ganz) ? IM_SATZ_MIT_WOCHE : [])];
      const nachZahl = i > 0 && /\d(?: ?min(?:uten)?)?$/.test(teile[i - 1].text);
      const verteilt = i === 0 && VERTEILT.test(ganz.slice(t.text.length)) && !AUFZEICHNUNG.test(ganz);
      const lose = [NUR_SUMME, ...(t.pfeil && !nachZahl ? [NACH_PFEIL] : []), ...(verteilt ? [AUSWAHL] : [])];
      const lies = (r: RegExp, vorschlag: boolean): SummenNennung[] => {
        const m = r.exec(t.text);
        if (!m) return [];
        const zahl = m.groups!.zahl;
        const stelle = m.index + m[0].indexOf(zahl);
        const davor = t.text.slice(0, stelle);
        const danach = t.text.slice(stelle + zahl.length).replace(/^(?: ?min(?:uten)?)? von (?:\S+ )?\d+ ?min(?:uten)?/, "");
        if (ANDERES_DAVOR.test(davor) || TEIL_DANACH.test(danach)) return [];
        // «Liegt mit 455 Min ueber der Grenze» ist die Summe, «liegt 40 Min ueber der Grenze» der Unterschied.
        if (UNTERSCHIED_DANACH.test(danach) && !/\bmit (?:\S+ )?$/.test(davor)) return [];
        const zeit = zeitAus(zahl, m.groups!.etwa != null);
        // Allein im Satzteil: dann laesst sie sich herausnehmen.
        const fuerSich = (vorschlag || /^[^\d]{0,45}$/.test(davor)) && /^(?: (?:bleibt|bliebe|liegt|landet|steht|statt \d+(?: min\w*)?|insgesamt|in der woche|diese woche))?$/.test(danach);
        const rest = fuerSich ? ohneTeil(satz, t) : undefined;
        const rechnet = t.pfeil || RECHNET.test(t.text);
        const hoechstens = !rechnet && (HOECHSTENS_DANACH.test(danach) || (!vorschlag && teile.some((x) => x !== t && PLAN_DANEBEN.test(x.text))));
        const eindeutig = !vorschlag && WOCHE_SELBST.some((w) => w.exec(t.text)?.groups!.zahl === zahl);
        return [{ ...zeit, satz, laufen: LAUFEN_DANACH.test(t.text), vorschlag, eindeutig, hoechstens, erklaert: !rechnet && ERKLAERT.test(ganz), ...(rest ? { rest } : {}) }];
      };
      const sicher = direkt.flatMap((r) => lies(r, false));
      const gefunden = sicher.length > 0 || !vomUmfang ? sicher : lose.flatMap((r) => lies(r, true)).slice(0, 1);
      return gefunden.filter((k, j) => gefunden.findIndex((x) => x.minuten === k.minuten) === j);
    });
  });
}

// ── WAS GERECHNET IST ──────────────────────────────────────────────────────

const JEDE_ZEIT = new RegExp(String.raw`(?<grenze>(?:hoechstens|maximal|deckel von|grenze von) (?:rund )?)?(?<![\d.,:])(?<etwa>${ETWA})?(?<zahl>${ZAHL})`, "g");
/** So beginnt im Ergebnis des Werkzeugs die Zeile zu den Wochen hinter der Grenze (lib/wochenStand.ts grundlageText). */
export const GRUNDLAGE_KOPF = "Worauf die Grenze beruht";
/** Was dort steht, war einmal: als Summe dieser Woche belegt es nichts. */
const GRUNDLAGE_ZEILE = new RegExp(`${GRUNDLAGE_KOPF}[^\\n]*`, "g");

/** Alle Zeiten eines Texts, ohne die Grenzen: an die Grenze heran rechnet das Modell am liebsten. */
export const zeitangabenIn = (text: string, mitGrenzen = false): Zeit[] =>
  [...klar(text).matchAll(JEDE_ZEIT)].filter((m) => mitGrenzen || !m.groups!.grenze).map((m) => zeitAus(m.groups!.zahl, m.groups!.etwa != null));
const zeitenIn = (text: string, mitGrenzen = false): number[] => zeitangabenIn(text, mitGrenzen).map((z) => z.minuten);

const passt = (k: Zeit, zahlen: readonly number[]): boolean => zahlen.some((z) => Math.abs(z - k.minuten) <= k.spiel);
/** «Dann 200 Min» kann auch eine Einheit sein: gemeint ist die Woche erst in der Naehe ihrer Summe. */
const NAH_AB = 0.65;

const HINWEIS_VORSCHLAG = "Schlägst du eine Änderung vor, ruf edit_planned_workouts zuerst mit nurPruefen: true auf und biete ihm nur an, was durchgeht, mit der Summe, die dort steht. Sonst nenn die gerechnete Zahl oder lass die Summe weg.";
const HINWEIS_OHNE_WERKZEUG = "Nenn die gerechnete Zahl oder lass die Summe weg.";

/**
 * `gerechnet`: was die Werkzeuge in diesem Zug geantwortet haben. `imChat`: nur dort kann er einen
 * Vorschlag noch durchrechnen lassen. Den Stand laedt es erst, wenn der Text eine Summe nennt, die
 * weder aus dem Werkzeug noch von ihm stammt.
 */
export async function pruefeWochenMinuten(
  text: string,
  athletenText: string,
  gerechnet: readonly string[],
  imChat: boolean,
  ladeStand: () => Promise<UmfangStand>,
): Promise<Falschaussage[] | null> {
  const genannt = wochenSummenIm(text);
  if (genannt.length === 0) return null;
  const bekannt = [...gerechnet.flatMap((t) => zeitenIn(t.replace(GRUNDLAGE_ZEILE, ""))), ...zeitenIn(athletenText, true)];
  const offen = genannt.filter((k) => !passt(k, bekannt));
  if (offen.length === 0) return null;

  const { wochen, verlauf, grundlage = [] } = await ladeStand();
  const fest = wochen.filter((w) => w.text);
  // Ohne eine Woche mit einer Summe laesst sich nichts vergleichen.
  if (fest.length === 0) return null;
  const gesagt = verlauf.flatMap((v) => (v.role === "user" ? zeitenIn(v.content, true) : wochenSummenIm(v.content).map((k) => k.minuten)));
  const tag = Math.min(...fest.map((w) => w.laengsterTag));
  const falsch = offen.filter((k) => {
    const summen = wochen.flatMap((w) => (k.laufen ? w.laufen : w.summen));
    if (summen.length === 0 || passt(k, summen) || passt(k, gesagt)) return false;
    if ((!k.eindeutig && k.minuten <= tag) || passt({ minuten: k.minuten, spiel: 0 }, wochen.flatMap((w) => w.einheiten))) return false;
    if ((k.hoechstens && passt(k, wochen.flatMap((w) => w.grenzen ?? []))) || (k.erklaert && passt(k, grundlage))) return false;
    return !k.vorschlag || fest.some((w) => k.minuten >= Math.max(...w.summen) * NAH_AB);
  });
  if (falsch.length === 0) return null;
  const stand = fest.map((w) => w.text).join(". ");
  const jeSatz = new Map<string, SummenNennung[]>();
  for (const k of falsch) jeSatz.set(k.satz, [...(jeSatz.get(k.satz) ?? []), k]);
  return [...jeSatz].map(([satz, ks]) => ({
    art: "umfang" as const,
    satz,
    hinweis:
      `Du nennst als Minuten der Woche ${ks.map((k) => k.minuten).join(" und ")} («${kurzZitat(satz)}»). Das hat niemand gerechnet. Gerechnet ist: ${stand}. ` +
      `${imChat ? HINWEIS_VORSCHLAG : HINWEIS_OHNE_WERKZEUG}${ks.some((k) => k.vorschlag) ? " Meinst du die Dauer einer einzelnen Einheit, schreib das dazu." : ""}`,
    ersatz: fest.map((w) => w.satz).join(" "),
    ...(ks.length === 1 && ks[0].rest ? { rest: ks[0].rest } : {}),
  }));
}
