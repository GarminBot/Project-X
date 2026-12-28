// Endet heute eine Sperre «kein Rad», fragt der Coach, ob es ab morgen wieder geht (Fynns Ja vom 28.12.2026).
//
// WARUM: die Sperre hat ein Ende, oft ein geschaetztes: eine Woche unterwegs, zwei Wochen Werkstatt
// (lib/engines/geraetFehlt.ts). Danach stand wieder Rad im Plan, ob eines da war oder nicht, und gefragt hatte niemand.
//
// Die Frage ist fester Text und kommt am letzten Tag genau einmal (lib/radFragePflege.ts). «Noch nicht» verlaengert die
// Sperre (lib/radAntwort.ts). Ohne Antwort endet sie, wie es in der Frage steht. Nur das Rad: nach dem Motorrad fragt
// schon die Rueckfrage vor dem Fahrtag (lib/fahrtagPlanB.ts).
//
// Rein, ohne Datenbank: die Regeln stehen in tests/radFrage.test.mjs.

import type { SkelettRegel } from "@/db/schema";
import { saetzeMitStelle } from "./engines/aussagen";
import { flach, RAD, type GeraetLuecke, type GeraetStand } from "./engines/geraetFehlt";
import { tageIm } from "./engines/planAussage";
import { fragtNach } from "./engines/quickReply";
import { regelGiltAm } from "./festeRegeln";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, tageZwischenIso, weekdayShortZurich, zurichDayKey } from "./time";

export const RAD_FRAGE = "rad-frage";
const { frageAbTagen, verlaengerungTage, antwortTage } = STARTWERTE.geraet;

type Fenster = Extract<SkelettRegel, { art: "fenster" }>;
export type RadSperre = Fenster & { bis: string };

/** Eine Zeit lang gar kein Rad, oder keines dieser Art (`mit`: «Rolle»). */
const istRadSperre = (r: SkelettRegel): r is Fenster => r.art === "fenster" && r.einheit === "rad" && r.wann.length === 0 && r.ausgesetzt == null;

/** Nach dieser wird gefragt: sie endet, und sie kommt nicht von seinem Trainer. */
export const istFragbar = (r: SkelettRegel): r is RadSperre => istRadSperre(r) && r.bis != null && r.von !== "trainer" && !r.ausser;

/** Haelt an diesem Tag schon eine Sperre das Rad auf? `mit`: es genuegt eine fuer dasselbe Geraet. */
export const radGesperrtAm = (regeln: readonly SkelettRegel[] | null | undefined, tag: string, mit?: readonly string[]): boolean =>
  (regeln ?? []).some((r) => istRadSperre(r) && regelGiltAm(r, tag) && !r.ausser && (!r.mit || r.mit.some((w) => mit?.includes(w))));

/** «Am Wochenende kein Rad» endet, wie er es gesagt hat: danach fragt niemand. Ohne bekannten Beginn schon. */
function langGenug(r: RadSperre): boolean {
  const seit = r.ab ?? r.am;
  return seit == null || tageZwischenIso(seit, r.bis) + 1 >= frageAbTagen;
}

/** Die Sperre, die heute endet und nach der gefragt wird. Endet die fuers ganze Rad und eine fuer die Rolle, zaehlt die groessere. */
export function endendeRadSperre(regeln: readonly SkelettRegel[] | null | undefined, heute: string): RadSperre | null {
  const heuteZuEnde = (regeln ?? []).filter(istFragbar).filter((r) => r.bis === heute && langGenug(r) && !radGesperrtAm(regeln, shiftIsoDate(heute, 1), r.mit));
  return heuteZuEnde.find((r) => !r.mit) ?? heuteZuEnde[0] ?? null;
}

const gross = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** «Rad», «Rolle», «Rolle und Peloton». */
const womit = (r: Pick<Fenster, "mit">): string => (r.mit?.length ? r.mit.map(gross).join(" und ") : "Rad");
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export const RAD_FRAGE_ANTWORTEN = ["Ja, wieder da", "Noch nicht"] as const;

/**
 * Welche Sperre gemeint ist, steht mit ihrer Kennung als Marker in der gespeicherten Frage. Setzt nur der Code; die
 * Anzeige nimmt ihn heraus (RE_RESTMARKER), fuer das Modell ohneCodeMarker (lib/chatMarker.ts).
 */
const MARKER = /\[\[\s*rad-frage\s*:\s*([^\]\s]{1,80})\s*\]\]/i;

export function radFrageText(r: RadSperre): string {
  const was = womit(r);
  return (
    `Heute ist der letzte Tag, an dem ich ohne ${was} plane. ${r.mit ? "Geht es damit ab morgen wieder?" : "Hast du ab morgen wieder eines?"} ` +
    `Wenn nicht, sag es mir, dann plane ich weiter ohne. Höre ich nichts, plane ich ab morgen wieder mit ${was}.` +
    `\n\n[[rad-frage: ${r.id}]]\n[[antworten: ${RAD_FRAGE_ANTWORTEN.join("|")}]]`
  );
}

type Zeile = { role: string; content: string; createdAt: Date | string };
/** `id`: die Sperre, nach der gefragt wurde. `offen`: seither hat der Coach nichts anderes gefragt. `direkt`: es kam gar nichts mehr von ihm. */
export type RadFrage = { id: string; offen: boolean; direkt: boolean };

/** Die juengste Frage im Verlauf, aelteste Zeile zuerst. */
export function letzteRadFrage(zeilen: readonly Pick<Zeile, "role" | "content">[]): RadFrage | null {
  const coach = zeilen.filter((z) => z.role === "assistant");
  const i = coach.findLastIndex((z) => MARKER.test(z.content));
  if (i < 0) return null;
  const danach = coach.slice(i + 1);
  return { id: MARKER.exec(coach[i].content)![1], offen: !danach.some((z) => fragtNach(z.content)), direkt: danach.length === 0 };
}

/** Die Sperre, zu der die Antwort gehoert. Keine mehr, wenn sie seither geaendert wurde (dann heisst sie anders) oder schon Tage vorbei ist. */
export function gefragteSperre(regeln: readonly SkelettRegel[] | null | undefined, frage: RadFrage, heute: string): RadSperre | null {
  const r = (regeln ?? []).filter(istFragbar).find((x) => x.id === frage.id);
  return r && heute <= shiftIsoDate(r.bis, antwortTage) ? r : null;
}

const KNOPF: Record<string, boolean> = { "ja wieder da": true, "wieder da": true, "noch nicht": false };
const WORT: Record<string, boolean> = {
  ja: true, "ja klar": true, klar: true, "ja habe ich": true, "ja hab ich": true, "ja ist wieder da": true, "ist wieder da": true, "rad ist wieder da": true,
  nein: false, "nein noch nicht": false, "nein leider nicht": false, "leider nein": false, "leider nicht": false, "leider noch nicht": false, "noch kein rad": false, "nein noch kein rad": false,
};

/**
 * true = wieder da, false = noch nicht, null = eine Antwort in eigenen Worten: die liest der Coach. So auch «Nein, 12.1.».
 * Ein blosses «Ja» oder «Nein» gehoert nur `direkt` nach der Frage zu ihr.
 */
export function leseRadAntwort(eingang: string, direkt: boolean): boolean | null {
  if (/\d/.test(eingang)) return null;
  const t = eingang.toLowerCase().replace(/^[^a-zäöü]+|[^a-zäöü]+$/gu, "").replace(/[\s,]+/g, " ");
  return KNOPF[t] ?? (direkt ? (WORT[t] ?? null) : null);
}

const JA = /^(?:ja|jep|jo|klar|genau|sicher|natuerlich|wieder)\b/;
const ABER = /\b(?:aber|erst|nur|ausser)\b/;
const NEIN = /\b(?:nein|nee|noe|nope|leider|nicht|nie|kein\w*|ohne|noch|erst|weg|dauert|kaputt|defekt|werkstatt|reparatur|service|(?:ab|bis)(?! (?:sofort|jetzt|heute|morgen)\b))\b/;

/** Eine Antwort in eigenen Worten, die nach «noch nicht» klingt: «erst am 12.», «bin bis Mittwoch weg», «ab Freitag». */
export function klingtNachNochNicht(text: string): boolean {
  const f = flach(text).trim();
  return NEIN.test(f) && (!JA.test(f) || ABER.test(f));
}

const NENNT_RAD = new RegExp(`\\b(?:${RAD}|bikes?)(?![\\w-])`);

/**
 * Er verneint die Frage in eigenen Worten, und nach den Werkzeugen dieses Zuges haelt ab morgen keine Regel das Rad auf
 * (lib/engines/nachfassen.ts). Ob schon wieder Rad im Plan steht, zaehlt nicht: die naechste Woche ist oft noch nicht
 * geplant. Schrieb der Coach dazwischen etwas anderes, muss die Antwort das Rad nennen.
 */
export function frageLuecke(text: string, frage: RadFrage, { heute, regeln }: GeraetStand): GeraetLuecke | null {
  if (!klingtNachNochNicht(text) || !(frage.direkt || NENNT_RAD.test(flach(text)))) return null;
  const sperre = gefragteSperre(regeln, frage, heute);
  if (!sperre || radGesperrtAm(regeln, shiftIsoDate(heute, 1), sperre.mit)) return null;
  return { art: "frage", einheiten: ["rad"], einheit: "rad", ...(sperre.mit ? { mit: sperre.mit } : {}), satz: text, kurz: false, heute, tage: [], mehr: 0 };
}

const WIEDER = /\b(?:wieder|zurueck|zur verfuegung|verfuegbar|griffbereit|repariert|abgeholt)\b/;
const UNKLAR = /\d|\b(?:nicht|nie|kein\w*|ohne|leider|kaputt|defekt|werkstatt|reparatur|erst|wenn|falls|hoffentlich|vielleicht|naechste\w*)\b/;
/** «Ab morgen hab ich mein Velo wieder.» Nennt er einen spaeteren Tag, ist die Frage noch offen. */
const sagtWiederDa = (satz: string, am: string, morgen: string): boolean => !satz.endsWith("?") && !UNKLAR.test(satz) && tageIm(satz, am).every((d) => d <= morgen);

/**
 * Ist es schon besprochen (R-141)? Er hat gestern oder heute gesagt, dass es wieder geht. Oder der Coach hat heute selbst
 * danach gefragt, und die Antwort klang nicht nach «noch nicht»: dann bleibt die Frage, denn die Sperre endet trotzdem.
 */
export function radBesprochen(zeilen: readonly Zeile[], heute: string): boolean {
  const tag = (z: Zeile) => zurichDayKey(new Date(z.createdAt));
  const saetze = (z: Zeile) => saetzeMitStelle(z.content).map(({ satz }) => flach(satz).trim()).filter((s) => NENNT_RAD.test(s) && WIEDER.test(s));
  return zeilen.some((z, i) => {
    if (z.role === "user") return tag(z) >= shiftIsoDate(heute, -1) && saetze(z).some((s) => sagtWiederDa(s, tag(z), shiftIsoDate(heute, 1)));
    if (tag(z) !== heute || !saetze(z).some((s) => s.endsWith("?"))) return false;
    const antwort = zeilen.slice(i + 1).find((x) => x.role === "user");
    return !antwort || !klingtNachNochNicht(antwort.content);
  });
}

/** Dieselbe Sperre mit neuem Ende. Der Beginn bleibt: so loest sie die alte ab, statt danebenzustehen (mergeRegeln). */
export const verlaengert = (r: RadSperre, heute: string): RadSperre => ({ ...r, am: heute, bis: shiftIsoDate(heute, verlaengerungTage) });

/** steht: im Plan steht nichts dagegen. heute-abend: die Wochenplanung baut ihn gleich neu. neu: er entsteht jetzt. */
export type PlanFolge = "steht" | "heute-abend" | "neu";
const FOLGE: Record<PlanFolge, string> = {
  steht: "",
  "heute-abend": " Die neue Woche plane ich heute Abend schon so.",
  neu: " Den Plan stelle ich jetzt um, in ein paar Minuten steht er unter «Plan».",
};

export const wiederDaText = (r: RadSperre, heute: string): string => `Gut, ${heute <= r.bis ? "ab morgen plane ich" : "dann plane ich"} wieder mit ${womit(r)}.`;

export const nochNichtText = (neu: RadSperre, folge: PlanFolge): string =>
  `Danke. Dann plane ich bis und mit ${kurz(neu.bis)} weiter ohne ${womit(neu)} und frage dich dann wieder. Geht es schon vorher, schreib es mir.${FOLGE[folge]}`;
