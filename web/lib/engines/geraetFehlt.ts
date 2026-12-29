// Sagt der Athlet, dass ihm ein Geraet fehlt («ich hab gerade kein Rad da»), oder dass er unterwegs
// ist («ich bin jetzt in Portugal»)?
//
// WARUM (27.12.2026, REGELN.md «Fehlt ihm ein Gerät»): beides stand als Notiz im Gedaechtnis, und der Wochenvertrag verlangte
// weiter eine Radeinheit. Der Planlauf stellte einen Lauf auf Rad um, bei jemandem, der fuenf Tage
// davor geschrieben hatte, er habe keines. Aufhalten kann das nur die feste Regel ("fenster" mit
// leerem `wann`, lib/festeRegeln.ts). Hier wird der Satz erkannt; gesetzt wird sie im Gespraech.
//
// Rein, ohne Datenbank: die Saetze stehen in tests/geraetFehlt.test.mjs.

import type { RegelEinheit, SkelettRegel } from "@/db/schema";
import { regelText } from "../festeRegeln";
import { einheitPasst, nenntGeraet, type RegelZeile } from "../festeRegelnPruefung";
import { STARTWERTE } from "../startwerte";
import { shiftIsoDate, weekdayShortZurich } from "../time";
import { kurzZitat } from "./aussagen";

/** Klein und ohne Umlaute, die Satzzeichen bleiben (anders als flach in themen.ts). */
export function flach(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

export type GeraetFehlt = {
  /** fehlt: er sagt, es ist nicht da. unterwegs: er ist weg, vom Geraet sagt er nichts. frage: er verneint die Frage am letzten Tag einer Sperre (lib/radFrage.ts). */
  art: "fehlt" | "unterwegs" | "frage";
  /** Wofuer es gebraucht wird. «Bike» ist bei den einen das Velo, bei den anderen das Motorrad. */
  einheiten: RegelEinheit[];
  /** Nur Einheiten, die dieses Geraet nennen («Laufband»). */
  mit?: string;
  /** Der Satz, wie er ihn schrieb. */
  satz: string;
  /** Gilt es bloss heute oder morgen («hab heute kein Rad dabei»)? */
  kurz: boolean;
};

export const RAD = "(?:renn|fahr|gravel)?(?:rad|raeder|velos?)|rennvelos?|mountainbikes?|gravelbikes?|mtb|rolle|rollentrainer|smart ?trainer|heimtrainer|hometrainer|ergometer|peloton|spinning-?(?:rad|bike)";
const GERAETE: { wort: string; einheiten: RegelEinheit[]; mit?: string }[] = [
  { wort: RAD, einheiten: ["rad"] },
  { wort: "bikes?", einheiten: ["rad", "mx"] },
  { wort: "motorrad|toeff|mx-?bike|motocross-?(?:bike|maschine)", einheiten: ["mx"] },
  { wort: "laufband", einheiten: ["lauf"], mit: "laufband" },
  { wort: "laufschuhe?", einheiten: ["lauf"] },
  { wort: "hallenbad|schwimmbad|freibad|pool|schwimmbecken", einheiten: ["schwimmen"] },
];

const BEIWORT = "(?:(?:eigene|richtige|passende|gute|funktionierende|brauchbare|vernuenftige)\\w* )?";
/** «Kein Rad» allein ist auch der Plan von heute. Erst mit einem dieser Woerter fehlt es. */
const HABEN = /\b(?:hab|habe|haben|hat|gibts?|dabei|griffbereit|verfuegbar|verfuegung|vorhanden|hier|dort|vor ort|zugriff|zugang|hotel|ferien|urlaub|naehe)\b/;
const WEG = "kaputt|defekt|gestohlen|geklaut|verkauft|verliehen|in (?:der |die )?(?:reparatur|werkstatt|revision)|im service|(?:beim|zum) (?:mechaniker|haendler|service)|(?:zu ?hause|daheim) gelassen|nicht (?:dabei|hier|mitgenommen|verfuegbar|griffbereit|zur verfuegung|vor ort|fahrbereit|einsatzbereit)|steht (?:noch )?(?:zu ?hause|daheim)";
/** Kein fehlendes Geraet: der Plan, die Vergangenheit, «das spielt keine Rolle». */
const ANDERS = /\b(?:\w*plan|\w*geplant\w*|hatte|hatten|haette|war|waren|gehabt|repariert|(?:ge)?spiel\w*|nicht mehr (?:kaputt|defekt|in)|wieder (?:da|hier|ganz|heil|fahrbereit|verfuegbar))\b/;
/** Am Arbeitsplatz keines zu haben ist ein Zeitfenster, kein fehlendes Geraet (regelErkennung.ts FENSTER). */
const ARBEIT = /\b\w?rbeit\w*|\b(?:buero|geschaeft|schule)\b/;
/** «Kein Rennrad, nur einen Ergometer»: er hat eines. */
const EINES_DA = new RegExp(`\\b(?:nur|aber|dafuer|sondern|stattdessen)(?: noch)? (?!kein|ohne)(?:\\w+ )?(?:${RAD}|bikes?)(?![\\w-])`);
const LAND =
  "aegypten|albanien|algarve|amerika|argentinien|australien|azoren|bali|belgien|brasilien|bulgarien|chile|china|costa rica|daenemark|deutschland|dubai|elba|england|finnland|florida|frankreich|" +
  "fuerteventura|gran canaria|griechenland|holland|ibiza|indien|indonesien|irland|island|israel|italien|japan|jordanien|kalifornien|kanada|kanaren|kapverden|kenia|korsika|kreta|kroatien|kuba|" +
  "lanzarote|madeira|malaysia|malediven|mallorca|malta|marokko|mauritius|menorca|mexiko|namibia|neuseeland|niederlande|norwegen|oesterreich|oman|peru|polen|portugal|rhodos|sansibar|sardinien|" +
  "schottland|schweden|sizilien|slowenien|spanien|sri lanka|suedafrika|suedtirol|teneriffa|thailand|tschechien|tuerkei|tunesien|ungarn|usa|vietnam|zypern";
/** Wo er gerade ist («kein Velo im Fitnessraum»). Es zaehlt nur neben dem Geraet: «Kraft im Gym und kein Rad» ist, was er will. */
const ORT = `(?:(?:im|in (?:de[rm]|diese[rm]|unsere[rm]|meine[rm]))(?: \\w+)? (?:\\w*gym|\\w*studio|fitness\\w*|hotel\\w*|unterkunft|\\w*wohnung|airbnb|app?arte?ments?)|(?:in|auf) (?:der |den )?(?:${LAND}))`;
const ORT_DANACH = new RegExp(`^(?: (?:mehr|leider|da|hier|dort))?(?: (?:oder(?: kein\\w*)?|und kein\\w*|noch) \\w+)? ${ORT}\\b`);
const ORT_DAVOR = new RegExp(`\\b${ORT}(?: (?:leider|ja|auch|hier|dort|ist|sind|steht|stehen|hat|habe|haben|gibts?|es|ich|wir|gerade|aktuell|momentan|derzeit)){0,4} $`);
/** Danach geht es um das Training, nicht um das Geraet: «hab heute kein Rad gemacht». */
const TAETIGKEIT = new RegExp(`^\\s*(?:${ORT} )?(?:gefahren|gemacht|trainiert|fahren|machen|trainieren)\\b`);
const REISE = new RegExp(
  `\\b(?:(?:in|nach|auf) (?:der |den |die )?(?:${LAND})|in (?:den |die )?ferien|(?:im|in den) urlaub|im ausland|im hotel|auf (?:\\w+ )?(?:reisen|geschaeftsreise|dienstreise|rundreise|kreuzfahrt)|verreist)\\b`,
);
const BIN = /\b(?:bin|sind|ist|fliegen?|fahren?|reisen?|verreisen?|gehen?|bleiben?)\b/;

const HEUTE = /\b(?:heute|morgen)\b/;
const LAENGER = /\b(?:aktuell|momentan|gerade|derzeit|zurzeit|zur zeit|vorerst|nun|jetzt|noch|bis|tage|wochen?|monate?|immer|generell)\b/;

const saetze = (text: string): string[] =>
  text
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** `weg`: er sagt in derselben Nachricht, dass er unterwegs ist. Dann genuegt «leider kein Rad». `heute`: der Satz spricht von heute oder morgen. */
function fehltIn(satz: string, weg: boolean): (Omit<GeraetFehlt, "satz" | "kurz" | "art"> & { heute: boolean }) | null {
  if (ARBEIT.test(satz) || EINES_DA.test(satz) || (/\b(?:wenn|falls)\b/.test(satz) && satz.endsWith("?"))) return null;
  // Je Teilsatz: «kein Rad heute, ich habe Halsweh» sagt nichts ueber ein Geraet.
  for (const f of satz.split(/[,:()]|\s[-–—]\s/)) {
    if (ANDERS.test(f)) continue;
    for (const g of GERAETE) {
      const wort = `(?:${g.wort})(?![\\w-])`;
      const kein = new RegExp(`\\b(?:kein\\w*|weder) ${BEIWORT}${wort}`).exec(f);
      const danach = kein ? f.slice(kein.index + kein[0].length) : "";
      const amOrt = kein != null && (ORT_DANACH.test(danach) || ORT_DAVOR.test(f.slice(0, kein.index)));
      const fehlt =
        (kein && (weg || HABEN.test(f) || amOrt) && !TAETIGKEIT.test(danach)) ||
        (new RegExp(`\\bohne (?:mein\\w* )?${wort}`).test(f) && (weg || /\b(?:unterwegs|hier|dort)\b/.test(f))) ||
        new RegExp(`\\b${wort}.{0,40}\\b(?:${WEG})\\b`).test(f);
      // Im Gym steht auch morgen keines: «kein Rad im Gym, bin heute gelaufen» gilt nicht nur heute.
      if (fehlt) return { einheiten: g.einheiten, ...(g.mit ? { mit: g.mit } : {}), heute: HEUTE.test(amOrt ? f : satz) };
    }
  }
  return null;
}

/** Was ihm fehlt, oder dass er unterwegs ist. Nennt er unterwegs ein Rad, das er hat, fehlt keines. */
export function geraetFehlt(text: string): GeraetFehlt | null {
  const alle = saetze(text).map((satz) => ({ satz, f: flach(satz) }));
  const reise = alle.find(({ f }) => REISE.test(f) && BIN.test(f) && !ANDERS.test(f) && !f.endsWith("?"));
  for (const { satz, f } of alle) {
    const g = fehltIn(f, reise != null);
    if (!g) continue;
    const { heute, ...geraet } = g;
    return { art: "fehlt", ...geraet, satz, kurz: !reise && heute && !LAENGER.test(f) };
  }
  if (!reise || alle.some(({ f }) => new RegExp(`\\b(?:${RAD}|bikes?)(?![\\w-])`).test(f))) return null;
  return { art: "unterwegs", einheiten: ["rad"], satz: reise.satz, kurz: false };
}

/** Was der Code dazu weiss: sein Tag, seine festen Regeln und der Plan, NACH den Werkzeugen dieses Zuges. */
export type GeraetStand = { heute: string; regeln: readonly SkelettRegel[]; plan: readonly (RegelZeile & { detail?: string | null })[] };
/** `einheit`: worauf die Regel zielt. «Bike» ist das, was im Plan steht. */
export type GeraetLuecke = Omit<GeraetFehlt, "mit"> & { mit?: string | readonly string[]; einheit: RegelEinheit; heute: string; tage: string[]; mehr: number };

/** Steht schon als feste Regel da, dass diese Einheit eine Zeit lang gar nicht geht? */
function sperreSteht(g: GeraetFehlt, regeln: readonly SkelettRegel[], heute: string, ende: string): boolean {
  return regeln.some(
    (r) => r.art === "fenster" && r.wann.length === 0 && r.ausgesetzt == null && g.einheiten.includes(r.einheit) && (r.bis == null || r.bis >= heute) && (r.ab == null || r.ab <= ende),
  );
}

/** Im Plan stehen Einheiten auf dem Geraet, und keine feste Regel haelt sie auf. */
export function geraetLuecke(g: GeraetFehlt, { heute, regeln, plan }: GeraetStand): GeraetLuecke | null {
  const ende = shiftIsoDate(heute, STARTWERTE.geraet.blickTage - 1);
  if (g.kurz || sperreSteht(g, regeln, heute, ende)) return null;
  // Ein fremder Termin und ein Wettkampf bleiben auch mit der Regel stehen (festeRegelnPruefung.ts fensterGiltFuer).
  const offen = plan.filter((z) => z.date >= heute && z.date <= ende && z.outcome == null && z.sessionTyp !== "fix" && z.sessionTyp !== "wettkampf");
  for (const einheit of g.einheiten) {
    const tage = offen
      .filter((z) => einheitPasst(z, einheit) && (!g.mit || nenntGeraet(`${z.title}\n${z.detail ?? ""}`, g.mit)))
      .map((z) => `${weekdayShortZurich(z.date)} ${z.date.slice(8, 10)}.${z.date.slice(5, 7)}. "${z.title}"`);
    if (tage.length > 0) return { ...g, einheit, heute, tage: tage.slice(0, 4), mehr: Math.max(0, tage.length - 4) };
  }
  return null;
}

/**
 * Die Rueckmeldung des Werkzeugs, wenn es eine Einheit ganz sperrt. Zwei Dinge gingen in der Modellprobe vom
 * 27.12.2026 schief: aus «mein Velo ist in der Werkstatt» wurde «bis morgen», und uebermorgen stand wieder eine
 * Ausfahrt da. Und mit der Sperre hob der Coach die Abmachung «Rad mindestens 1» gleich mit auf (`wochenzahlen`).
 */
export function sperrHinweis(r: Extract<SkelettRegel, { art: "fenster" }>, wochenzahlen: readonly string[], heute: string): string[] {
  const { fehltTage, reiseTage } = STARTWERTE.geraet;
  // Fehlt nur die Rolle, geht das Rad draussen weiter, und die Zahl gilt.
  const ruht = wochenzahlen.length > 0 && !r.mit && !r.ausser ? [`«${wochenzahlen.join("», «")}» ruht so lange von selbst: lass es stehen, ausser er will es auf Dauer nicht mehr.`] : [];
  if (!r.bis) {
    return [`«${regelText(r)}» gilt jetzt ohne Ende. Fehlt es ihm nur eine Weile, frag ihn in derselben Antwort, wann er es wieder hat, und setz die Regel dann noch einmal mit bis. Ist es wieder da, heb sie auf (festeRegelnAufheben ${r.id}).`, ...ruht];
  }
  // Was erst noch beginnt, hat er datiert.
  if (r.bis >= shiftIsoDate(heute, reiseTage - 1) || (r.ab ?? heute) > heute) return ruht;
  return [`«${regelText(r)}» endet schon am ${r.bis}, danach kann so eine Einheit wieder im Plan stehen. Hat er dieses Ende selbst genannt, stimmt es so. Sonst setz die Regel gleich noch einmal mit bis:'${shiftIsoDate(heute, fehltTage - 1)}' und frag ihn, wann es wieder geht.`, ...ruht];
}

/** Der Nachsatz fuer die Nachfass-Runde (lib/engines/nachfassen.ts haengt an, was gilt, wenn nichts zu tun ist). */
export function geraetNachfassHinweis(l: GeraetLuecke): string {
  const liste = `${l.tage.join(", ")}${l.mehr > 0 ? ` und ${l.mehr} weitere` : ""}`;
  const mit = [l.mit ?? []].flat();
  const regel = (bis: string) =>
    `update_athlete_settings mit festeRegeln [{art:'fenster', einheit:'${l.einheit}', wann:[], ${mit.length > 0 ? `mit:['${mit.join("', '")}'], ` : ""}ab:'${l.heute}', bis:'${bis}', wortlaut:'<seine Worte>'}]`;
  if (l.art === "frage") {
    const was = mit.join(" und ") || "Rad";
    return (
      `[System] Du hast gefragt, ob es ab morgen mit ${was} wieder geht. Seine Antwort («${kurzZitat(l.satz)}») klingt nach «noch nicht», und ab morgen haelt keine feste Regel es mehr auf. ` +
      `Setz jetzt ${regel(shiftIsoDate(l.heute, STARTWERTE.geraet.verlaengerungTage))}. bis ist der letzte Tag ohne ${was}; sagt er, ab wann es wieder geht, ist es der Tag davor. Nennt er keinen Tag, gilt das Datum hier, und du fragst ihn in derselben Antwort danach. ` +
      "Geht es doch schon wieder oder meint er etwas anderes, stimmt die Antwort so."
    );
  }
  if (l.art === "unterwegs") {
    return (
      `[System] Er ist unterwegs («${kurzZitat(l.satz)}»), und im Plan stehen Einheiten auf dem Rad: ${liste}. Ob er dort eines hat, hat er in dieser Nachricht nicht gesagt. ` +
      "Eine Frage allein genuegt nicht: antwortet er auf etwas anderes, bleibt der Plan so stehen. " +
      `Setz jetzt ${regel(shiftIsoDate(l.heute, STARTWERTE.geraet.reiseTage - 1))}. ab ist der erste Tag der Reise, bis der letzte; das Datum hier gilt, wenn er keines nennt. ` +
      "Sag ihm in einem Satz, dass du so lange ohne Rad planst, und frag ihn, ob er dort eines hat und wie lange er bleibt. " +
      "Weisst du schon, dass er dort eines hat, oder liegen diese Einheiten nicht in der Reise, stimmt die Antwort so."
    );
  }
  return (
    `[System] Er schreibt, ihm fehle ein Geraet («${kurzZitat(l.satz)}»), im Plan steht es aber weiter: ${liste}. ` +
    "Eine Antwort oder eine Notiz haelt die Planung nicht auf, nur eine feste Regel. " +
    `Setz jetzt ${regel(shiftIsoDate(l.heute, STARTWERTE.geraet.fehltTage - 1))}. bis ist der letzte Tag ohne das Geraet; hat er keinen genannt, gilt das Datum hier, und du fragst ihn in derselben Antwort, wann er es wieder hat. Hat er dauerhaft keines, lass bis weg. ` +
    "Fehlt nur die Rolle und er faehrt draussen weiter, kommt mit:['rolle'] dazu. " +
    "Geht es bloss um den heutigen Tag, aendere die Einheit mit edit_planned_workouts."
  );
}
