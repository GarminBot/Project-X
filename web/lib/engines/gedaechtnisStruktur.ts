// Ein Gedaechtnis-Eintrag mit Feldern statt nur mit Text (R-131, Fynns Auftrag «Stabilisierung
// nach Audit»): was fuer ein Eintrag es ist, wer es gesagt hat, wovon er handelt, bis wann er
// gilt und ob ein neuerer ihn ersetzt hat.
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
//
// Bis Dezember 2026 war ein Eintrag Text und eine Quelle. Der Coach bekam alles davon, bei
// jeder Nachricht, bis 18'000 Zeichen: gueltige Abmachungen neben ueberholten, Koerperanalysen
// als Fliesstext, Protokolle ueber Einstellungen, die laengst anders stehen. Er zitierte daraus
// auch das Ueberholte, und «das hast du so festgelegt» sagte er ueber Saetze, die er selbst
// geschrieben hatte.
//
// ── DIE RICHTUNG DES FEHLERS ─────────────────────────────────────────────────
//
// Neue Eintraege tragen ihre Felder (manage_memory, Merk-Lauf). Fuer alte leitet dieses Modul
// sie aus Quelle und Wortlaut ab. Gemessen am Bestand (25.12.2026) ist die Ableitung in beide
// Richtungen ungenau: eine Uebung, die er nicht vertraegt, klang nach Verlauf, eine Zahl von
// Einheiten je Woche nach Messwert. Deshalb gilt im Zweifel IMMER «Angabe», und die bleibt im
// Gespraech. Aus dem Gespraech nimmt die Ableitung nur, was eindeutig ein Protokoll
// der App oder eine Koerperanalyse ist. Vergessen ist der schwerere Fehler (Fynn, 22.12.2026:
// «er soll nie mehr etwas einfach so vergessen»).
//
// Rein, ohne Datenbank.

import type { MemoryEntry } from "../repo";
import { STARTWERTE } from "../startwerte";
import { ERSETZBARE_QUELLEN, ersetztAm, findeDaten, giltBis, istDaueraussage, istGemerkt, MERK_SOURCE, pruefeEpisodisch, VERFALL_TAGE } from "./episodisch";
import { flach, themen } from "./themen";

/**
 * Was fuer ein Eintrag es ist. Der Auftrag nennt Abmachung, Ausruestung, Messwert und Verlauf.
 * Zwei kamen dazu: die «angabe» (eine dauerhafte Tatsache ueber ihn: vertraegt keine Gels,
 * arbeitet Schicht) ist nichts davon, und als Verlauf waere sie nach zwei Wochen weg. Der
 * «pruefpunkt» ist etwas Offenes, das nach vier Wochen verfaellt (R-130).
 */
export const GEDAECHTNIS_ARTEN = ["abmachung", "angabe", "ausruestung", "messwert", "verlauf", "pruefpunkt"] as const;
export type GedaechtnisArt = (typeof GEDAECHTNIS_ARTEN)[number];

/** Wer es gesagt hat. Der Arzt steht daneben, weil seine Vorgabe nie von selbst endet. */
export const GEDAECHTNIS_URHEBER = ["athlet", "trainer", "coach", "arzt"] as const;
export type GedaechtnisUrheber = (typeof GEDAECHTNIS_URHEBER)[number];

/** Die Felder eines Eintrags in der Tabelle. Alle leer heisst: von frueher, wird abgeleitet. */
export type GedaechtnisFelder = {
  art: GedaechtnisArt | null;
  urheber: GedaechtnisUrheber | null;
  /** Wovon er handelt, in zwei bis vier Worten («Doppeltage»). Dazu gilt nur EIN Stand. */
  thema: string | null;
  /** Der letzte Tag, an dem er gilt (YYYY-MM-DD). */
  gueltigBis: string | null;
  /** Der Tag, an dem ein neuerer ihn ersetzt hat (YYYY-MM-DD), und welcher. */
  ersetztAm: string | null;
  ersetztDurch: string | null;
};

const TAG_MS = 86_400_000;
const G = STARTWERTE.gedaechtnis;

const istEiner = <T extends string>(liste: readonly T[], x: unknown): x is T => typeof x === "string" && (liste as readonly string[]).includes(x);
export const istArt = (x: unknown): x is GedaechtnisArt => istEiner(GEDAECHTNIS_ARTEN, x);
export const istUrheber = (x: unknown): x is GedaechtnisUrheber => istEiner(GEDAECHTNIS_URHEBER, x);

// ── DER TEXT OHNE ETIKETT ────────────────────────────────────────────────────

const ERSETZT_VORNE = /^\[ersetzt am [^\]]{1,20}\]\s*/;
/** «[gesundheit, 2026-03-10] [deal] …»: das Modell schrieb das Etikett aus dem Kontext mit ab. */
const ETIKETT_VORNE = /^\s*(?:\[(?:[^\][\n]{0,60}\b\d{4}-\d{2}-\d{2}\b[^\][\n]{0,70}|[a-zäöüß][a-zäöüß-]{2,20})\]\s*)+/;

/** Der Satz selbst, ohne den Vermerk und ohne mitkopierte Etiketten. Bleibt nichts uebrig, gilt der ganze Text. */
export function ohneEtikett(inhalt: string): string {
  const satz = inhalt.replace(ERSETZT_VORNE, "").replace(ETIKETT_VORNE, "").trim();
  return satz || inhalt.trim();
}

/** Die Worte in den mitkopierten Etiketten. */
function etiketten(inhalt: string): string[] {
  const vorne = ETIKETT_VORNE.exec(inhalt.replace(ERSETZT_VORNE, ""))?.[0] ?? "";
  return [...vorne.matchAll(/\[([A-Za-zÄÖÜäöüß-]+)/g)].map((m) => flach(m[1]));
}

// ── DIE ART ──────────────────────────────────────────────────────────────────

/** Ein eingelesenes Dokument (PDF, Fremdplan, Phasenplan) — erkennbar an der Herkunft. */
export function istDokumentEintrag(e: Pick<MemoryEntry, "source">): boolean {
  return /^(pdf|plan|phaseplan):/.test(e.source ?? "");
}

/** Was die App selbst ueber eine Aenderung notiert (settingsTool, performanceTool). Die Einstellung steht im Profil. */
const PROTOKOLL = /^(?:Einstellungsänderung|Anpassung der Leistungsschwellen)[^:\n]{0,200}:/;
/** Eine Koerperanalyse bleibt eine, auch wenn darin «wie immer am Sonntag» steht. */
const WILL_ER = /\b(?:will|moechte|wuenscht|bittet|abmachung|vereinbar\w*|dauerhaft|ziel\w*)\b/;
/** Womit eine Koerperanalyse beginnt. Nur am ANFANG: «Muskelmasse halten» ist ein Ziel. */
const KOERPERANALYSE = /^(?:die |neue |letzte )*(?:hume|inbody|koerperanalyse|koerperzusammensetzung|koerperkomposition|bioimpedanz|koerpermessung)/;
/** Ein Wille, eine Absprache oder etwas, das weiter gilt: dann ist es nie blosse Messung oder Verlauf. */
const WILLE =
  /\b(?:abmachung|abgemacht|absprache|vereinbar\w*|dauerhaft\w*|ab sofort|ab jetzt|will|wollen|moechte|wuenscht|bittet|legt fest|festgelegt|wunsch|feste[rnms]? \w+|nie|niemals|immer|nur noch|soll|sollen|kein\w* (?:\w+ ){0,5}mehr|jede[nrms]? \w+|bevorzugt|ziel)\b/;
/** Ein Tagebucheintrag des Coachs beginnt mit seinem Tag: «2026-03-14 (Sa): Longrun 90 Min, RPE 5 …». */
const TAGEBUCH = /^(?:(?:am )?(?:mo|di|mi|do|fr|sa|so)[a-zäöü]*\.?,? ?(?:den )?)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?)(?!\d)/i;
/** Was darin trotzdem weiter gilt: er will etwas, es ist abgemacht, etwas ist zu Ende. Enger als WILLE: «Ziel der Woche» steht in jedem Tagebuch. */
const FEST = /\b(?:abmachung|abgemacht|absprache|vereinbar\w*|dauerhaft\w*|ab sofort|ab jetzt|ab heute|immer|will|wollen|moechte|wuenscht|bittet|legt fest|festgelegt|wunsch|kuenftig|in zukunft|kein\w* (?:\w+ ){0,5}mehr)\b/;
const GERAET =
  /\b(?:kabelzug|hanteln?|kurzhantel\w*|langhantel\w*|maschinen?|kettlebell\w*|theraband|klimmzugstange|peloton|rolle|smarttrainer|ergometer|laufband|pulsgurt|brustgurt|powermeter|wattmess\w*|stryd|gym|fitness(?:studio|center|raum)?|schuhe?|schwimmbad|hallenbad|rennrad|mountainbike|gravel\w*)\b/;
const HAT = /\b(?:hat|haben|besitzt|verfuegbar|vorhanden|zu hause|daheim|defekt|kaputt|gekauft|bekommen|steht im|gibt es|funktioniert)\b/;
const PRUEFPUNKT = /^(?:offener |offen |noch )?(?:pruefpunkt|zu pruefen|zu klaeren|nachfragen ob|offen)\b/;

/** Hat die App den Eintrag selbst geschrieben, als sie eine Einstellung aenderte? */
export function istProtokoll(e: Pick<MemoryEntry, "source" | "content">): boolean {
  return e.source === "chat" && PROTOKOLL.test(ohneEtikett(e.content));
}

/** Die Art, und ob sie feststeht: vom Schreiber gesetzt oder an der Herkunft eindeutig. */
export function artVon(e: MemoryEntry): { art: GedaechtnisArt | "dokument"; sicher: boolean } {
  if (istDokumentEintrag(e)) return { art: "dokument", sicher: true };
  if (istArt(e.art)) return { art: e.art, sicher: true };
  if (e.source === "arzt") return { art: "abmachung", sicher: true };
  if (e.source === "testwerte-vorschlag") return { art: "pruefpunkt", sicher: true };
  const satz = ohneEtikett(e.content);
  if (istProtokoll(e)) return { art: "verlauf", sicher: true };
  const f = flach(satz);
  // Von den mitkopierten Etiketten zaehlt nur die Abmachung: «verlauf» war im alten Kontext das
  // Wort fuer «keine der anderen Kategorien» und sagt nichts.
  const vorne = etiketten(e.content);
  const wille = WILLE.test(f) || istDaueraussage(satz) || vorne.some((w) => w === "abmachung" || w === "deal" || w === "regel");
  if (e.source !== "manual" && e.source !== "onboarding") {
    // Gemessen (25.12.2026): in einem Konto waren zwei Fuenftel der Eintraege Tagesberichte ueber
    // etwas, das laengst vorbei ist.
    if (e.source !== MERK_SOURCE && TAGEBUCH.test(satz) && !FEST.test(f) && !istDaueraussage(satz)) return { art: "verlauf", sicher: false };
    if (!WILL_ER.test(f) && KOERPERANALYSE.test(f) && (f.match(/\d+/g) ?? []).length >= 4) return { art: "messwert", sicher: false };
    if (!wille && PRUEFPUNKT.test(f)) return { art: "pruefpunkt", sicher: false };
    if (wille) return { art: "abmachung", sicher: false };
  }
  if (GERAET.test(f) && HAT.test(f)) return { art: "ausruestung", sicher: false };
  return { art: "angabe", sicher: false };
}

/**
 * Die Art, wie sie gespeichert wird. Ein Verlauf endet nach zwei Wochen von selbst: klingt der Satz
 * nach etwas, das weiter gilt, wird er als Abmachung gespeichert, was das Modell auch sagt.
 * Messwerte gehoeren nicht hierher (lib/messreihen.ts), dann entscheidet der Wortlaut.
 */
export function artZumSpeichern(art: unknown, satz: string): GedaechtnisArt | null {
  if (!istArt(art) || art === "messwert") return null;
  return art === "verlauf" && (WILLE.test(flach(satz)) || istDaueraussage(satz)) ? "abmachung" : art;
}

// ── WER ES GESAGT HAT ────────────────────────────────────────────────────────

const SAGT_ER = /\b(?:wuenscht|moechte|will|bittet|sagt|gesagt|meldet|legt fest|festgelegt|woertlich|aussage des athleten|auf (?:seinen|ihren) wunsch)\b/;

/**
 * Der Urheber. Bei alten Eintraegen des Coachs gilt er nur dann als Aussage des Athleten, wenn
 * der Satz es sagt: «das hast du so festgelegt» ueber einen Satz, den der Coach geschrieben hat,
 * war einer der haeufigsten Fehler des Audits.
 */
export function urheberVon(e: MemoryEntry): GedaechtnisUrheber {
  if (istUrheber(e.urheber)) return e.urheber;
  if (e.source === "arzt") return "arzt";
  if (e.source === "manual" || e.source === "onboarding" || e.source === MERK_SOURCE || istDokumentEintrag(e)) return "athlet";
  if (e.source === "coach-memo" && SAGT_ER.test(flach(ohneEtikett(e.content)))) return "athlet";
  return "coach";
}

/** Was von ihm selbst stammt, in der Reihenfolge der Eintraege (repo.getMemoryEntries: neuste zuerst). */
export const vomAthleten = (eintraege: readonly MemoryEntry[]): string[] => eintraege.filter((e) => urheberVon(e) === "athlet").map((e) => e.content);

// ── BIS WANN ER GILT ─────────────────────────────────────────────────────────

const DATUM = "\\d{1,2}\\.\\s?\\d{1,2}\\.(?:\\s?\\d{2,4})?";
/** «vom 02.02.–13.03.2026», «ab Sa 07.02. Abend bis Sa 14.02.»: der Zeitraum steht gleich am Anfang. */
const ZEITRAUM = new RegExp(`${DATUM}[^.!?;:]{0,20}?(?:\\bbis\\b|–|-)\\s*(?:zum\\s*)?(?:(?:mo|di|mi|do|fr|sa|so)\\w*,?\\s*)?${DATUM}`, "i");
/** Danach kommt noch etwas: «bis 31.12. locker, danach drei Einheiten». Der Eintrag gilt dann weiter. */
const DANACH = /\b(?:danach|dann|anschliessend|ab \d|seither|weiterhin|seit)\b/;

/**
 * Das Ende, das der Text selbst nennt: der Zeitraum ist die Aussage («hat vom 02.02. bis
 * 13.03. Pruefungen»). Nur, wenn er am Anfang steht, danach nichts weitergeht und kein
 * genanntes Datum spaeter liegt. Bis Dezember 2026 galt so ein Satz des Coachs fuer immer.
 */
export function endeImText(inhalt: string, erstellt: Date): number | null {
  const satz = ohneEtikett(inhalt);
  const m = ZEITRAUM.exec(satz);
  if (!m || m.index > 60) return null;
  const f = flach(satz);
  if (DANACH.test(f) || istDaueraussage(satz) || /\bjede[nrms]?\b|\bimmer\b/.test(f)) return null;
  const imZeitraum = findeDaten(m[0], erstellt);
  if (imZeitraum.length < 2) return null;
  const ende = Math.max(...imZeitraum);
  return findeDaten(satz, erstellt).every((d) => d <= ende) ? ende : null;
}

const isoZuMs = (iso: string | null | undefined): number | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
};
const deTag = (ms: number) => new Date(ms).toISOString().slice(0, 10).split("-").reverse().join(".");

export type GedaechtnisStand = {
  art: GedaechtnisArt | "dokument";
  /** Steht die Art fest, oder ist sie aus dem Wortlaut erraten? */
  sicher: boolean;
  urheber: GedaechtnisUrheber;
  /** Gilt nicht mehr: ersetzt, zu Ende oder zu alt. */
  abgelaufen: boolean;
  /** Ein neuerer steht an seiner Stelle. Der kommt nie wieder, auch nicht auf eine Frage hin (S-24). */
  ersetzt: boolean;
  grund: string | null;
};

/** Steht ein neuerer an seiner Stelle? Als Feld oder, bei alten Eintraegen, als Vermerk im Text. */
export function istErsetzt(e: Pick<MemoryEntry, "content" | "ersetztAm">): boolean {
  return Boolean(e.ersetztAm) || ersetztAm(e.content) != null;
}

/** Das Ende als YYYY-MM-DD, wenn der Text es ausdruecklich nennt («Gilt bis 14.03.2027.»). */
export function endeAusText(inhalt: string): string | null {
  const ms = giltBis(inhalt);
  return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
}

/** Der Stand eines Eintrags heute: zuerst die Felder, sonst der Text. */
export function standVon(e: MemoryEntry, jetzt: number, verfallTage = VERFALL_TAGE): GedaechtnisStand {
  const { art, sicher } = artVon(e);
  const kopf = { art, sicher, urheber: urheberVon(e), ersetzt: false };
  const gilt = { ...kopf, abgelaufen: false, grund: null };
  const vorbei = (grund: string) => ({ ...kopf, abgelaufen: true, grund });

  const ersetzt = e.ersetztAm ? (isoZuMs(e.ersetztAm) != null ? deTag(isoZuMs(e.ersetztAm)!) : e.ersetztAm) : ersetztAm(e.content);
  if (ersetzt) return { ...kopf, ersetzt: true, abgelaufen: true, grund: `am ${ersetzt} durch einen neueren Eintrag ersetzt` };
  // Eine aerztliche Vorgabe endet nie von selbst, auch nicht ueber ein Feld.
  if (kopf.urheber === "arzt") return gilt;

  const alter = Math.floor((jetzt - e.createdAt.getTime()) / TAG_MS);
  const bis = isoZuMs(e.gueltigBis) ?? giltBis(e.content);
  if (bis != null) return bis + TAG_MS <= jetzt ? vorbei(`galt nur bis ${deTag(bis)}`) : gilt;
  if (art === "pruefpunkt") return alter > G.pruefpunktTage ? vorbei(`offener Punkt, seit ${alter} Tagen nicht geklaert`) : gilt;
  if (art === "verlauf") return alter > G.verlaufTage ? vorbei(`war ein Stand vor ${alter} Tagen`) : gilt;
  if (art !== "dokument") {
    const ende = endeImText(e.content, e.createdAt);
    if (ende != null) return ende + TAG_MS <= jetzt ? vorbei(`galt nur bis ${deTag(ende)}`) : gilt;
  }
  const alt = pruefeEpisodisch(e.content, e.source, e.createdAt, jetzt, verfallTage);
  return { ...kopf, abgelaufen: alt.abgelaufen, ersetzt: alt.ersetzt ?? false, grund: alt.grund };
}

/** Der Zusatz an einem Eintrag, der nicht mehr gilt und trotzdem dasteht (auf eine Frage hin, in der Planung). */
export function ueberholtVermerk(e: MemoryEntry, s: Pick<GedaechtnisStand, "art" | "grund">): string {
  // Ein Protokoll ist nicht ueberholt, es ist von damals: die Einstellung kann weiter so stehen.
  if (istProtokoll(e)) return " [von damals: was heute gilt, steht im Profil und im Plan]";
  if (s.art === "verlauf") return " [war der Stand an jenem Tag]";
  // Ein Laborbericht vom Oktober ist nicht ueberholt, er ist vom Oktober.
  if (s.art === "dokument") return " [Stand von damals: alle Daten darin sind vorbei]";
  return ` [UEBERHOLT, gilt nicht mehr als Stand: ${s.grund ?? "Zeit abgelaufen"}]`;
}

/** Gilt er heute? Kurzform fuer alle, die nur gueltige Eintraege wollen. */
export function giltHeute(e: MemoryEntry, jetzt = Date.now()): boolean {
  return !standVon(e, jetzt).abgelaufen;
}

// ── JE THEMA EIN STAND ───────────────────────────────────────────────────────

const WOCHENTAGE = ["montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag"];

/** Themen, zu denen vieles nebeneinander gilt: «Kraft» ist kein Thema, «Krafttage» schon. */
const ZU_ALLGEMEIN = new Set(
  "trainingsplan trainingsplanung trainingsstruktur wochenplan wochenplanung wochenstruktur planung mx kraft lauf rad schwimmen ernaehr gesundh schlaf struktu ziel ziele ausrues verletz schmerz motivat sonstig notiz info essen wettkam rennen einstel vorlieb gewohnh termin termine messwer verlauf angabe regel regeln vorgabe wunsch wuensch umfang intensi erholun belastu alltag arbeit beruf familie person athleti sport kontext hinweis".split(
    " ",
  ),
);

/**
 * Das Thema in einer Form, die sich vergleichen laesst — oder null, wenn es zu allgemein ist.
 *
 * Ganze Woerter, nur ohne Mehrzahl: die kurzen Staemme von themen() machten aus «Trainingszeit»
 * und «Trainingstage» dasselbe, und aus «Longrun» und «Lauf». Zu streng ist hier ungefaehrlich
 * (das Werkzeug fragt nach), zu grosszuegig loescht eine Abmachung.
 */
export function themaSchluessel(thema: string | null | undefined): string | null {
  const worte = flach(thema ?? "")
    .split(" ")
    .flatMap((w) => {
      const [stamm] = themen(w);
      const wann = /^tage?n?$/.test(w) || WOCHENTAGE.includes(stamm);
      if (!stamm && !wann) return [];
      return [{ wort: WOCHENTAGE.includes(stamm) ? stamm : w.replace(/(?:en|e|s)$/, ""), wann, breit: ZU_ALLGEMEIN.has(stamm) || ZU_ALLGEMEIN.has(w) }];
    });
  // «Freitag» allein sagt nur wann und «Longrun» nur was, erst beides zusammen ist ein Thema.
  const genau = worte.some((w) => !w.wann && !w.breit) || (worte.some((w) => w.wann) && worte.some((w) => w.breit));
  return genau ? [...new Set(worte.map((w) => w.wort))].sort().join(" ") : null;
}

/** Ein Thema, wie es gespeichert wird: kurz, eine Zeile, ohne Klammern — oder null. */
export function themaText(roh: unknown): string | null {
  if (typeof roh !== "string") return null;
  const t = roh.replace(/[[\]\n\r«»"]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return t.length >= 2 ? t : null;
}

/**
 * Welche aelteren Eintraege der neue ablöst, weil sie dasselbe Thema tragen. Nie einen von Hand,
 * aus der Einrichtung oder vom Arzt; nie einen Dauerhaften durch etwas Befristetes («diese Woche
 * kein Ruhetag» loescht den festen Ruhetag nicht).
 *
 * `alle` ist, was VOR dem neuen dastand. Kein Vergleich der Zeitpunkte: den alten setzt die Uhr der
 * Datenbank, «jetzt» kommt von der App, und die laeuft hier 3 bis 8 ms nach (gemessen 25.12.2026).
 * Zwei Abmachungen kurz nacheinander galten so beide.
 */
export function abgeloestDurchThema(
  neu: { thema: string | null | undefined; gueltigBis?: string | null; content: string },
  alle: readonly MemoryEntry[],
  jetzt: number,
): MemoryEntry[] {
  const schluessel = themaSchluessel(neu.thema);
  if (!schluessel) return [];
  const befristet = Boolean(neu.gueltigBis) || giltBis(neu.content) != null;
  return alle.filter(
    (e) =>
      themaSchluessel(e.thema) === schluessel &&
      ERSETZBARE_QUELLEN.includes(e.source) &&
      !standVon(e, jetzt).abgelaufen &&
      (!befristet || Boolean(e.gueltigBis) || giltBis(e.content) != null),
  );
}

// ── WIE ER IM KONTEXT HEISST ─────────────────────────────────────────────────

/** «Aussage des Athleten vom 14.03.2026, im Wortlaut:», «Dauerhaft:» sagen nicht, wovon der Eintrag handelt. */
const VORSPANN = /^(?:[^:\n]{0,70}\bim Wortlaut|dauerhaft[^:\n]{0,24}):\s*/i;

/** Fuer das Verzeichnis dessen, was nicht ganz hineinpasst: das Thema, sonst die ersten Worte. */
export function kurzThema(e: MemoryEntry, max = 42): string {
  const t = (e.thema?.trim() || ohneEtikett(e.content).replace(VORSPANN, "").replace(TAGEBUCH, "").replace(/^\s*(?:\([^)]{1,20}\))?[\s:,–-]*/, "")).replace(/\s+/g, " ").trim();
  if (t.length <= max) return t.replace(/[.;,:]+$/, "");
  return `${t.slice(0, max).replace(/\s+\S*$/, "").replace(/[.;,:–-]+$/, "").trim()}…`;
}

/**
 * Was es ist und wer es gesagt hat, fuer die Zeile im Kontext. Der Urheber steht dabei, weil der
 * Coach nur ueber Aussagen des Athleten sagen darf, er habe es so festgelegt.
 */
export function etikett(e: MemoryEntry, s: Pick<GedaechtnisStand, "art" | "urheber">): string {
  if (s.urheber === "arzt") return "aerztliche Vorgabe";
  if (s.urheber === "trainer") return "Vorgabe seines Trainers";
  if (istProtokoll(e)) return "Protokoll";
  if (s.art === "abmachung") return s.urheber === "athlet" ? "Abmachung, von ihm" : "Abmachung, von dir notiert";
  if (s.art === "pruefpunkt") return "offen, noch zu klaeren";
  if (s.art === "ausruestung") return "Ausruestung";
  if (s.art === "messwert") return "Messung";
  if (s.art === "verlauf") return "Verlauf";
  if (s.art === "dokument") return "Dokument";
  return s.urheber === "athlet" ? "von ihm gesagt" : "Notiz";
}

/**
 * Wurde an derselben Sache spaeter etwas umgestellt? «Einstellungsaenderung: Freitag nur noch eine
 * Einheit» steht zwei Wochen da und faellt dann weg, die aeltere Notiz «Mi und Fr sind Doppeltage»
 * bliebe allein stehen. Deshalb haengt das juengste Protokoll zum selben Thema an der Notiz, bis
 * sie ersetzt ist. Innert einer Stunde geschrieben ist es dieselbe Aussage, zweimal.
 *
 * Dasselbe Thema heisst: derselbe Wochentag und zwei weitere Worte. Ohne den Wochentag hing ein
 * Protokoll an fuenf Notizen, die nur «morgens» und «Lauf» mit ihm teilten.
 */
export function spaeterGeaendert(notiz: MemoryEntry, alle: readonly MemoryEntry[]): MemoryEntry | null {
  if (!istGemerkt(notiz.source) || istProtokoll(notiz)) return null;
  const hier = themen(ohneEtikett(notiz.content));
  if (!WOCHENTAGE.some((t) => hier.has(t))) return null;
  const danach = alle.flatMap((p) => {
    if (!istProtokoll(p) || !/^Einstellungsänderung/.test(ohneEtikett(p.content)) || p.createdAt.getTime() - notiz.createdAt.getTime() < 3_600_000) return [];
    const gemeinsam = [...themen(protokollSatz(p))].filter((w) => hier.has(w));
    return gemeinsam.length >= 3 && gemeinsam.some((w) => WOCHENTAGE.includes(w)) ? [{ p, tag: Math.floor(p.createdAt.getTime() / TAG_MS), n: gemeinsam.length }] : [];
  });
  return danach.sort((a, b) => b.tag - a.tag || b.n - a.n)[0]?.p ?? null;
}

/** Der Satz eines Protokolls ohne «Einstellungsaenderung:» davor. */
export const protokollSatz = (e: MemoryEntry): string => ohneEtikett(e.content).replace(PROTOKOLL, "").trim();

/**
 * Die ersten Saetze, bis `max` Zeichen: der Kern einer langen Notiz steht vorne, die Begruendung
 * danach. Waere es so weniger als die Haelfte, wird mitten im naechsten Satz abgeschnitten.
 */
export function kern(text: string, max: number): string {
  if (text.length <= max) return text;
  let raus = "";
  for (const satz of text.split(/(?<=[a-zäöüß)»"][.!?])\s+(?=[A-ZÄÖÜ«"(])/)) {
    if (raus.length > max / 2 && raus.length + satz.length + 1 > max) break;
    raus = raus ? `${raus} ${satz}` : satz;
    if (raus.length > max) break;
  }
  return `${raus.length > max ? raus.slice(0, max).replace(/\s+\S*$/, "") : raus} …`;
}
