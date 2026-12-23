// Was der Coach ueber vergangene Einheiten sagt, muss in den Aufzeichnungen stehen (R-153, 23.12.2026).
//
// ── DIE ZWEI FAELLE ────────────────────────────────────────────────────────
// 1. "12 Tage in Folge": die Serie war viel kuerzer.
// 2. "93 Min Longrun am Sonntag": am Sonntag waren es 60. Die 93 gehoerten zum Sonntag davor.
//
// Beides hat das Modell aus der Liste der Einheiten selbst abgelesen. Die Serie steht jetzt gezaehlt im
// Kontext und jede Einheit mit ihrem Wochentag (lib/inFolge.ts, lib/coach.ts). Diese Datei liest die
// ANTWORT dagegen.
//
// ── IM ZWEIFEL NICHTS MELDEN ───────────────────────────────────────────────
// Eine Serie gilt nur als falsch, wenn es sie in dieser Laenge auch in den letzten Tagen nirgends gab.
// Eine Dauer oder Distanz nur, wenn der Satz sie einer Einheit an einem vergangenen Tag zuschreibt, an
// diesem Tag Einheiten stehen und keine passt. Planwoerter, Bedingungen und Fragen fallen weg, ebenso
// jede Zahl, die der Athlet selbst genannt hat, Teilmengen ("gestern waren 3 km im Tempo") und bei
// einem blossen Wochentag alles, was so im Plan des naechsten steht. Gemessen an allen Nachrichten von 95 Tagen, siehe
// CLAUDE-HISTORIE.md. Rein, ohne Datenbank; Tests in einheitAussage.test.mjs.

import { laengsteSerie, serieInWorten, trainingsTage } from "../inFolge";
import { shiftIsoDate, weekdayShortZurich } from "../time";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

export type AussageEinheit = { date: string; title: string; type: string; durationMin?: number | null; distanceKm?: number | null };
export type EinheitenStand = {
  heute: string;
  einheiten: readonly AussageEinheit[];
  /** Was der Athlet in den letzten Tagen selbst geschrieben hat. */
  worte: readonly string[];
  /** Der Plan ab heute: "am Freitag" kann auch der kommende sein. */
  geplant?: readonly { date: string; title: string; detail?: string | null; durationMin?: number | null }[];
};

const ZAHLWORT: Record<string, number> = {
  drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwoelf: 12, dreizehn: 13, vierzehn: 14, fuenfzehn: 15, zwanzig: 20,
};
const ANZAHL = String.raw`(?<![a-z\d.,])(\d{1,2}|${Object.keys(ZAHLWORT).join("|")})`;
const IN_FOLGE = String.raw`(?:in folge|am stueck|hintereinander|nacheinander|durchgehend)`;
const FREI = String.raw`(?:ruhetag|freien tag|pausentag|trainingspause|pause)`;
/** Eindeutig Training. */
const SERIE_KLAR = new RegExp(
  [
    String.raw`${ANZAHL}\s+trainingstagen?\s+(?:\w+\s+)?${IN_FOLGE}`,
    String.raw`${ANZAHL}\s+tagen?\s+(?:\w+\s+)?ohne\s+(?:einen\s+|einzigen\s+)*${FREI}(?![a-z])`,
    String.raw`seit\s+${ANZAHL}\s+tagen\s+(?:keinen?|ohne)\s+(?:einen\s+|einzigen\s+)*${FREI}(?![a-z])`,
  ].join("|"),
);
/** "12 Tage in Folge": nur mit einem Trainingswort im selben Satzteil, und nicht, wenn es um die Nacht geht. */
const SERIE_TAGE = new RegExp(String.raw`${ANZAHL}\s+tagen?\s+(?:\w+\s+)?${IN_FOLGE}`);
const TRAINING = /(?<![a-z])(?:train\w*|einheit\w*|sport|drin(?=\s+(?:hast|hattest|sind|waren))|gelaufen|gefahren|unterwegs|aktiv|bewegt|belast\w*)(?![a-z])/;
const ANDERES =
  /schlaf|nacht|naecht|hrv|puls|norm|band|signal|zieh|schmerz|symptom|fieber|krank|stress|gewicht|kalorien|muede|kraft(?!voll)|laeufe|intervall|locker|(?:ohne|kein\w*)\s+(?:\w+\s+)?(?:training|einheit|sport|belastung|bewegung)|pausier|trainingsfrei/;
/** "Du hast 4 Tage in Folge Training vor dir": das kommt erst. */
const KOMMT_ERST = /(?<![a-z])(?:vor dir|plan|kommende\w*|naechste\w*|steh\w* an|anstehen\w*|folgen|wird|werden)(?![a-z])/;
/** Bedingung, Moeglichkeit, Plan: keine Aussage ueber das, was war. */
const NICHT_GEWESEN = /(?<![a-z])(?:wenn|falls|sobald|haettest|haette|waeren|waerst|waere|wuerde\w*|koenn\w*|solltest|sollten|bis zu|hoechstens|maximal|mindestens|geplant\w*|plan|vorgesehen|angesetzt|vorgabe|soll|statt|statt der|steht|stehen|kommt|kommen|folgt|machen wir|wird|werden|naechste\w*|kommende\w*)(?![a-z])/;

const teile = (satz: string): string[] => satz.split(/[:;]\s+|\s+[—–-]\s+/).filter((t) => t.trim());
const anzahl = (roh: string): number => ZAHLWORT[roh] ?? Number(roh);

function serienAussage(satz: string): number | null {
  for (const roh of teile(satz)) {
    const t = normalisiere(roh.replace(/\*\*/g, ""));
    if (/(?<![a-z])(?:wenn|falls|haettest|haette|waeren|waerst|waere|wuerde\w*|geplant\w*|bis zu|hoechstens|maximal|nie|nicht)(?![a-z])/.test(t)) continue;
    const klar = SERIE_KLAR.exec(t);
    if (klar) return anzahl(klar.slice(1).find((x) => x != null)!);
    const tage = SERIE_TAGE.exec(t);
    if (tage && TRAINING.test(t) && !ANDERES.test(t) && !KOMMT_ERST.test(t)) return anzahl(tage[1]);
  }
  return null;
}

const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
const EINHEIT =
  "(?:long ?run|longrun|langer lauf|langen lauf|lauf|dauerlauf|grundlagenlauf|regenerationslauf|schwellenlauf|berglauf|trailrun|trail|fahrt|ausfahrt|radfahrt|rad|ride|velo|rolle|kraft|krafttraining|krafteinheit|training|vereinstraining|einheit|ankereinheit|match|intervalle|grundlage|schwimmen|wanderung|padel|fussball)";
const MENGE = String.raw`(?<![\d.,×x/–-])(\d{1,3}(?:[.,]\d{1,2})?)[ -]?(km|kilometern?|min(?:uten)?|stunden|std|h)(?![a-z])`;
const TAG = String.raw`(gestern|vorgestern|(?:am|vom|letzten|letztem|vergangenen|vergangenem)\s+(?:${WOCHENTAGE.join("|")})|(?:am|vom)\s+(?:[a-z]{2,10}\.?,?\s+)?\d{1,2}\.\d{1,2}\.)`;
/** Nach der Menge: nur ein Teil der Einheit ("3 km im Tempo") oder ein Vergleich ("10 Min laenger"). */
const NUR_TEIL = String.raw`(?!\s+(?:davon|im|in|an|am|ueber|unter|nahe|zu|schnell\w*|hart\w*|zuegig\w*|tempo|zone|z[1-5]|bergauf|gehen|einlaufen|auslaufen|pause\w*|laenger|kuerzer|mehr|weniger)(?![a-z]))`;
/** "93 Min Longrun am Sonntag" und "Longrun am Sonntag mit 93 Min". */
const EINHEIT_VOR = new RegExp(String.raw`${MENGE}\s+(?:[a-z]+e[rnms]?\s+)?${EINHEIT}\s+${TAG}(?![a-z])`, "g");
const EINHEIT_NACH = new RegExp(String.raw`(?<![a-z])${EINHEIT}\s+(?:von\s+)?${TAG}\s*(?:mit|war|waren|hatte|,|\(|:)?\s*${MENGE}${NUR_TEIL}`, "g");

function tagAus(wort: string, heute: string): string | null {
  if (wort === "gestern") return shiftIsoDate(heute, -1);
  if (wort === "vorgestern") return shiftIsoDate(heute, -2);
  const dm = /(\d{1,2})\.(\d{1,2})\.$/.exec(wort);
  if (dm) {
    const rest = `-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    const jahr = Number(heute.slice(0, 4));
    return `${jahr}${rest}` <= heute ? `${jahr}${rest}` : `${jahr - 1}${rest}`;
  }
  const w = WOCHENTAGE.findIndex((x) => wort.endsWith(x));
  for (let i = 1; i <= 7; i++) {
    const iso = shiftIsoDate(heute, -i);
    if (WOCHENTAGE[new Date(`${iso}T12:00:00Z`).getUTCDay()] === WOCHENTAGE[w]) return iso;
  }
  return null;
}

/** Der naechste solche Wochentag, heute mitgezaehlt. */
function naechster(wort: string, heute: string): string | null {
  const w = WOCHENTAGE.findIndex((x) => wort.endsWith(x));
  if (w < 0) return null;
  for (let i = 0; i < 7; i++) {
    const iso = shiftIsoDate(heute, i);
    if (new Date(`${iso}T12:00:00Z`).getUTCDay() === w) return iso;
  }
  return null;
}

type Menge = { wert: number; km: boolean; tagWort: string };

function einheitAussagen(satz: string): Menge[] {
  const out: Menge[] = [];
  for (const roh of teile(satz)) {
    const t = normalisiere(roh.replace(/\*\*/g, ""));
    if (NICHT_GEWESEN.test(t)) continue;
    const nimm = (zahl: string, einheit: string, tagWort: string): void => {
      const wert = Number(zahl.replace(",", "."));
      const km = einheit.startsWith("k");
      out.push({ wert: km || einheit.startsWith("m") ? wert : wert * 60, km, tagWort });
    };
    for (const m of t.matchAll(EINHEIT_VOR)) nimm(m[1], m[2], m[3]);
    for (const m of t.matchAll(EINHEIT_NACH)) nimm(m[2], m[3], m[1]);
  }
  return out;
}

const passt = (m: Menge, ist: number): boolean => Math.abs(ist - m.wert) <= Math.max(m.km ? 0.5 : 3, m.wert * 0.05);
const mengeVon = (e: AussageEinheit, km: boolean): number => (km ? (e.distanceKm ?? 0) : (e.durationMin ?? 0));
const tagText = (iso: string): string => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const zahlText = (n: number): string => String(Math.round(n * 10) / 10);

function stehtImPlan(m: Menge, g: NonNullable<EinheitenStand["geplant"]>[number]): boolean {
  if (!m.km && g.durationMin && passt(m, g.durationMin)) return true;
  const einheit = m.km ? "k" : "m";
  return new RegExp(String.raw`(?<![\d.,])${zahlText(m.wert).replace(".", "[.,]")}\s*${einheit}`, "i").test(`${g.title} ${g.detail ?? ""}`);
}

function widerspruch(m: Menge, stand: EinheitenStand): { iso: string; amTag: AussageEinheit[] } | null {
  const iso = tagAus(m.tagWort, stand.heute);
  if (!iso) return null;
  const amTag = stand.einheiten.filter((e) => e.date === iso && mengeVon(e, m.km) > 0);
  // Ohne Aufzeichnung an diesem Tag laesst sich nichts widerlegen.
  if (amTag.length === 0) return null;
  if (amTag.some((e) => passt(m, mengeVon(e, m.km))) || passt(m, amTag.reduce((s, e) => s + mengeVon(e, m.km), 0))) return null;
  // Ein blosser Wochentag kann auch der naechste sein. Dann muss die Zahl zu einer anderen Einheit
  // gehoeren, damit sie eine Verwechslung ist.
  const sicherVergangen = /^(?:gestern|vorgestern|letzte|vergangene)|\d/.test(m.tagWort);
  if (sicherVergangen) return { iso, amTag };
  const kommt = naechster(m.tagWort, stand.heute);
  if ((stand.geplant ?? []).some((g) => g.date === kommt && stehtImPlan(m, g))) return null;
  const anderswo = stand.einheiten.some((e) => e.date !== iso && passt(m, mengeVon(e, m.km)));
  return anderswo ? { iso, amTag } : null;
}

/** Hat der Athlet die Zahl selbst genannt, darf der Coach sie wiederholen. */
function selbstGenannt(worte: readonly string[], wert: number): boolean {
  const wort = Object.entries(ZAHLWORT).find(([, n]) => n === wert)?.[0];
  const zahl = new RegExp(String.raw`(?<![\d.,])${zahlText(wert).replace(".", "[.,]")}(?![\d]|[.,]\d)${wort ? `|(?<![a-z])${wort}(?![a-z])` : ""}`);
  return worte.some((w) => zahl.test(normalisiere(w)));
}

/** Nennt der Text ueberhaupt etwas, das sich nachrechnen laesst? Ohne Treffer braucht es keinen Stand. */
export function nenntVergangenes(text: string): boolean {
  return saetzeMitStelle(text).some(({ satz }) => !/\?\W*$/.test(satz) && (serienAussage(satz) != null || einheitAussagen(satz).length > 0));
}

export function falscheEinheitAussagen(text: string, stand: EinheitenStand): Falschaussage[] {
  const tage = trainingsTage(stand.einheiten);
  if (tage.size === 0) return [];
  return saetzeMitStelle(text).flatMap(({ satz }): Falschaussage[] => {
    if (/\?\W*$/.test(satz)) return [];
    const n = serienAussage(satz);
    if (n != null && n >= 3 && !selbstGenannt(stand.worte, n)) {
      const s = laengsteSerie(tage, stand.heute, 3);
      if (n > s.tage) {
        return [
          {
            art: "serie",
            satz: satz.trim(),
            hinweis: `Du schreibst: «${kurzZitat(satz)}». Gezaehlt aus seinen Aufzeichnungen: ${serieInWorten(s)}, letzter Tag ohne Einheit davor ${tagText(s.letzterFreierTag)} Nenn nur diese Zahl oder keine.`,
            ersatz: `In deinen Aufzeichnungen ${s.tage > 1 ? "stehen" : "steht"} zuletzt ${serieInWorten(s)}.`,
          },
        ];
      }
    }
    return einheitAussagen(satz).flatMap((m): Falschaussage[] => {
      if (selbstGenannt(stand.worte, m.wert)) return [];
      const w = widerspruch(m, stand);
      if (!w) return [];
      const steht = w.amTag.map((e) => `«${e.title}» ${zahlText(mengeVon(e, m.km))} ${m.km ? "km" : "Min"}`).join(" und ");
      return [
        {
          art: "einheit",
          satz: satz.trim(),
          hinweis: `Du schreibst: «${kurzZitat(satz)}». In den Aufzeichnungen steht fuer ${tagText(w.iso)}: ${steht}. Nenn nur, was dort steht.`,
          ersatz: `Am ${tagText(w.iso)} steht in deinen Aufzeichnungen ${steht}.`,
        },
      ];
    });
  });
}

/** Prueft einen Text. Der Stand wird nur geladen, wenn etwas Nachrechenbares darin steht; ist er nicht lesbar, wird nichts behauptet. */
export async function pruefeEinheitAussagen(text: string, athletenText: string, ladeStand: () => Promise<EinheitenStand>): Promise<Falschaussage[] | null> {
  if (!/\d|tage/i.test(text) || !nenntVergangenes(text)) return null;
  const stand = await ladeStand().catch(() => null);
  if (!stand) return null;
  const falsch = falscheEinheitAussagen(text, { ...stand, worte: [...stand.worte, athletenText] });
  return falsch.length > 0 ? falsch : null;
}
