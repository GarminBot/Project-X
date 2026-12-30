// Kein Tadel, wo er dem Plan gefolgt ist oder niemand es messen kann (R-149, R-150, 24.12.2026).
//
// Die Auswertung rechnet schon, woran gemessen wird (lib/massstab.ts), und sagt es dem Modell. Hier
// wird sein Text geprueft: «du warst zu schnell» faellt weg, wenn das Tempo fuehrte und stimmte, wenn
// die Schwelle dahinter in Klaerung ist oder die Groesse gar nicht aufgezeichnet wurde. Dasselbe fuer
// jedes Urteil zur Kadenz ohne Kadenzdaten. Erlaubt bleibt der Satz, dass Vorgabe und Kontrollwert
// nicht zusammenpassten: das ist ein Fehler des Plans, nicht des Athleten.
//
// Eingegrenzt an allen echten Saetzen des Coachs mit «zu schnell», «zu hart», «ueber dem Deckel»
// (24.12.2026). Lieber ein Tadel zu wenig erkannt als ein harmloser Satz gestrichen. Rein, ohne Datenbank.

import { betrifftKadenz } from "../kadenz";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

export type TadelLage = {
  /** Warum diese Einheit keinen Tadel vertraegt, als Satz fuer das Modell. null: ein sachliches «haerter als vorgegeben» ist erlaubt. */
  keinTadel: string | null;
  /** Keine Tritt- oder Schrittfrequenz aufgezeichnet. */
  kadenzFehlt: boolean;
};

const W = String.raw`(?<![a-z])`;
const E = String.raw`(?![a-z])`;
const wort = (muster: string, flags = ""): RegExp => new RegExp(`${W}(?:${muster})${E}`, flags);

const ZU_VIEL = wort(String.raw`zu (?:hart|schnell|flott|zuegig|intensiv|forsch|heftig|scharf)(?:e[nrsm]?)?|(?:haerter|schneller|flotter|intensiver) als (?:geplant|vorgesehen|noetig|vorgegeben|verlangt|das \S*band|die vorgabe|der plan)|ueberzogen|ueberpace[dt]|uebertrieben`, "g");
const ZU_HOCH = wort("zu hoch", "g");
const GRENZE = String.raw`(?:[a-z0-9]+-)?[a-z0-9]*(?:band|deckel|bereich|vorgabe|grenze|limit)`;
const DARUEBER = wort(String.raw`(?:ueber|oberhalb) (?:von )?(?:dem|deinem|der|deiner|den|deinen|meinem|meiner) (?:oberen )?${GRENZE}|ueber der obergrenze|drueber|darueber`, "g");
const NICHT_LOCKER = wort(String.raw`nicht (?:mehr )?(?:wirklich |richtig )?locker|kein (?:mehr )?(?:lockere[rs] (?:lauf|auslauf|ausritt|dauerlauf|rollen|laufen|fahren)|ausspulen)(?: mehr)?`, "g");

/** Vergangen: so war die Einheit. */
const WAR = wort("war(?:st|en)?|bist|hast|lag(?:st|en)?|lief(?:st|en)?|laufen|fuhrst|ging(?:st)?|sass(?:en)?|gelaufen|gefahren|gegangen|angegangen");
const LAG = wort("war(?:st|en)?|bist|lag(?:st|en)?|lieg(?:t|st|en)|lief(?:st|en)?|ging(?:st)?|gelaufen|gefahren|gegangen|geklettert|hinaus|steh(?:t|en)");
const MASS = wort(String.raw`puls\w*|hf|herzfrequenz|bpm|intensitaet|tempo|pace|leistung|watt|bloecke|abschnitte|runden?|schluss|start|spitze|schnitt|\d{2,3} (?:schlaege|bpm)|warst|bist|gelaufen|gefahren`);

/** Davon handelt der Satz, nicht von der Ausfuehrung. */
const ANDERES_THEMA = /protein|kcal|kalorien|kohlenhydrat|ruhepuls|(?<![a-z])hrv|schlaf|aufbau|ermuedung|rampe|gewicht|wochenumfang|angesetzt|gegriffen|eingestellt|widerstand|warnschwelle|tageswert|\d+ min(?:uten)? darueber|haeufigste\w* fehler|fuehlt sich|die zahl im plan/;
/** Der Plan war schuld, oder es war in Ordnung: genau so soll es heissen. */
const ERKLAERT = /pass(?:t|te|ten)[^.!?]{0,40}(?:zusammen|zueinander)|kontrollwert|zur kontrolle|lag am plan|(?:band|deckel|vorgabe|schwelle)[^.!?]{0,30}zu (?:tief|niedrig|eng|langsam)|kein\w* (?:tadel|problem|thema|formsignal|fehler|ausfuehrungsfehler)|im rahmen|in ordnung|(?:voellig|ganz) normal|normal ist|ist normal|erwart(?:en|bar)|hoehenmeter|hm\/km|gelaende|anstieg|bergauf|du sollst/;
/** Eine Bedingung, ein Rat oder ein Vorhaben: noch nicht geschehen. */
const BEDINGT = new RegExp(
  String.raw`(?:^|[^a-z])(?:wenn|falls|sobald|sonst|ansonsten|verleitet?|lass dich|pass auf|ohne dass|damit (?:du|es|er|sie))${E}` +
    String.raw`|(?:^|[,;:—–] ?|[—–] )(?:wird|kriecht|steigt|geht|zieht|laeuft|kommt|bricht|liegt|liegst|bist|faellt|klettert) (?:es|er|sie|der|die|dein|deine|du)${E}` +
    String.raw`|ueber \d+ (?:bpm |schlaege )?(?:wird|ist|heisst)${E}|darueber (?:gehst|verschieben|hinaus nicht)`,
);
const VERNEINT = new RegExp(`${W}(?:nicht|nichts|kein(?:e[nrsm]?)?|nie|niemals|ohne|weder|statt)${E}(?! nur)[^,;:—]*$`);

const klar = (satz: string): string => normalisiere(satz.replace(/\*\*/g, "")).replace(/\s+/g, " ").trim();
const FRAGE = /\?\W*$/;

/** Der Satzteil bis zur Stelle: «nicht deine Fahrweise zu hart» ist kein Tadel. */
const teilDavor = (t: string, stelle: number): string => {
  const davor = t.slice(0, stelle);
  return davor.slice(Math.max(0, ...[",", ";", ":", "—", " – ", " aber ", " sondern "].map((z) => davor.lastIndexOf(z) + 1)));
};
const teilUm = (t: string, stelle: number): string => {
  const ab = t.length - t.slice(stelle).length;
  const danach = t.slice(ab).search(/[,;:—]| – /);
  return teilDavor(t, stelle) + t.slice(ab, danach < 0 ? undefined : ab + danach);
};
const stellen = (t: string, re: RegExp): number[] => [...t.matchAll(re)].map((m) => m.index).filter((i) => !VERNEINT.test(teilDavor(t, i)));

/** Wirft der Satz ihm vor, zu hart trainiert zu haben? */
export function tadelt(satz: string): boolean {
  const t = klar(satz);
  if (FRAGE.test(t) || BEDINGT.test(t) || ERKLAERT.test(t) || ANDERES_THEMA.test(t)) return false;
  if (stellen(t, ZU_VIEL).length > 0) return true;
  if (stellen(t, ZU_HOCH).some((i) => MASS.test(teilUm(t, i)))) return true;
  if (stellen(t, DARUEBER).some((i) => LAG.test(teilUm(t, i)) && MASS.test(t))) return true;
  return [...t.matchAll(NICHT_LOCKER)].some((m) => WAR.test(teilDavor(t, m.index)));
}

const KADENZ_FORM = /(?:kadenz|frequenz)-?(?:bloeck\w*|block|lauf\w*|einheit\w*|arbeit|form\w*|abschnitt\w*|fokus\w*|reiz\w*)/g;
const VORHABEN = wort(String.raw`heute steh(?:t|en)|morgen|uebermorgen|steh(?:t|en) (?:heute|morgen|am|die|der|das)|eingetragen|durchziehen|bleib(?:t|en)?|halte?|fahr|lauf|steuere?|achte?|versuch\w*|naechste\w*|war(?:en)? das ziel|soll(?:en|st|test)?|darf(?:st)?|steckte? in der`);
const KADENZ_URTEIL = wort(String.raw`war(?:st|en)?|lag(?:st|en)?|hielt(?:st|en)?|gehalten|gebracht|getroffen|(?:ge)?stimmt(?:e|en)?|sitz(?:t|en)|sass(?:en)?|gepasst|pass(?:t|te|en|ten)|ist (?:genau|exakt|perfekt|gut|top)|zu (?:tief|niedrig|hoch|langsam|schnell)|eingebrochen|abgefallen|gefallen|konstant|stabil`);
const KEINE_DATEN = /(?<![a-z])(?:nicht|kein\w*|ohne|nie)(?![a-z])[^.!?]{0,60}(?:aufgezeichnet|gemessen|aufzeichnung|daten|liefert|kommt|kommen|angekommen|uebermittelt|sagen|beurteilen)|(?:sehe|seh|weiss) ich[^.!?]{0,40}nicht/;

/** Sagt der Satz, wie seine Kadenz war? */
export function urteiltKadenz(satz: string): boolean {
  const t = klar(satz).replace(KADENZ_FORM, "form");
  if (FRAGE.test(t) || !betrifftKadenz(t) || KEINE_DATEN.test(t) || BEDINGT.test(t)) return false;
  return t.split(/[,;:—]| – /).some((teil) => betrifftKadenz(teil) && !VORHABEN.test(teil) && KADENZ_URTEIL.test(teil));
}

/** Saetze, die in dieser Auswertung nicht stehen duerfen. null, wenn keiner da ist. */
export function pruefeTadel(text: string, lage: TadelLage): Falschaussage[] | null {
  if (!lage.keinTadel && !lage.kadenzFehlt) return null;
  const out: Falschaussage[] = [];
  for (const { satz } of saetzeMitStelle(text)) {
    const s = satz.trim();
    if (lage.keinTadel && tadelt(s)) {
      out.push({
        art: "tadel",
        satz: s,
        hinweis: `Du schreibst «${kurzZitat(s)}», aber ${lage.keinTadel} Kein Wort davon, dass er zu hart, zu schnell oder über einer Grenze war. Lag ein Kontrollwert darüber, passten Vorgabe und Kontrollwert nicht zusammen: das lag am Plan.`,
        ersatz: "Die Einheit ist erledigt.",
      });
    } else if (lage.kadenzFehlt && urteiltKadenz(s)) {
      out.push({
        art: "tadel",
        satz: s,
        hinweis: `Du schreibst «${kurzZitat(s)}», aber zu dieser Einheit ist keine Tritt- oder Schrittfrequenz aufgezeichnet. Kein Urteil dazu, weder Lob noch Kritik.`,
        ersatz: "Die Einheit ist erledigt.",
      });
    }
  }
  return out.length > 0 ? out : null;
}
