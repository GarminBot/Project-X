// Was der Coach ihm in den letzten sechs Stunden schon gesagt hat (R-141, 24.12.2026).
//
// WARUM: «Fynn, die Nacht war ja schon kurz Thema — zur Vollständigkeit die Zahlen: 9.7 h Schlaf, Score
// 88, Ruhepuls 46 …» Gemessen an 5700 Nachrichten: 47 von 533 automatischen Nachrichten mit Messwerten
// nannten dieselben noch einmal, 19 davon der Morgengruss nach einem Gespraech ueber die Nacht.
//
// Darum entfaellt der Abschnitt: der Code sieht vor dem Modellaufruf nach, was schon gesagt ist, und
// prueft den fertigen Text. Ob eine FRAGE noch einmal gestellt werden darf, sagt lib/engines/frageTor.ts.
//
// Rein, ohne Datenbank: die Regeln stehen in tests/besprochen.test.mjs.

import { essenImText } from "../essensvorschlag";
import { STARTWERTE } from "../startwerte";
import { zonenTeile } from "../time";
import { saetzeMitStelle } from "./aussagen";
import { klar, ohneMarker } from "./fragen";

type Zeile = { role: string; content: string; createdAt: Date | string };

export type NachtArt = "schlaf" | "score" | "ruhepuls" | "hrv";
export type NachtWert = { art: NachtArt; wert: string };

const NAMEN: Record<NachtArt, string> = { schlaf: "Schlaf", score: "Schlafscore", ruhepuls: "Ruhepuls", hrv: "HRV" };

/** «7:24», «7 h 24», «9.7 h», «8 Stunden». Ohne Einheit nur als h:mm: in «Ruhepuls 46, Schlaf 9.7 h» ist 46 keine Dauer. */
const DAUER = String.raw`(\d{1,2}(?::\d{2}| ?(?:h|std\.?) ?\d{1,2})|\d{1,2}(?:[.,]\d{1,2})? ?(?:h|std|stunden))\b`;

/** Wort plus Zahl im selben Satzteil. «Norm 56» und «+4» stehen dahinter und zaehlen nicht. */
const MUSTER: readonly [NachtArt, RegExp][] = [
  ["schlaf", new RegExp(String.raw`\b${DAUER}[^.!?;,\n\d]{0,12}\b(?:schlaf|geschlafen)\b|\b(?:schlaf|schlafdauer|geschlafen)\b[^.!?;\n\d]{0,20}\b${DAUER}`)],
  ["score", /\b(?:schlafscore|schlaf-score|score)\b[^.!?;\n\d]{0,16}\b(\d{2,3})\b/],
  ["ruhepuls", /\bruhepuls\w*\b[^.!?;\n\d]{0,24}\b(\d{2,3})\b/],
  ["hrv", /\b(?:hrv|herzfrequenzvariabilitaet)\b[^.!?;\n\d]{0,24}\b(\d{2,3})(?:[.,]\d)?\b/],
];

/** «7 h 24», «7:24» und «7.4» sind derselbe Wert. */
function alsStunden(roh: string): string {
  const m = /^(\d{1,2})(?::| ?(?:h|std\.?) ?)(\d{1,2})/.exec(roh);
  const h = m ? Number(m[1]) + Number(m[2]) / 60 : Number.parseFloat(roh.replace(",", "."));
  return h.toFixed(1);
}

/** Welche Werte der Nacht dieser Text nennt. */
export function nachtwerteIm(text: string): NachtWert[] {
  const out: NachtWert[] = [];
  for (const satz of saetzeMitStelle(ohneMarker(text))) {
    const n = klar(satz.satz);
    for (const [art, re] of MUSTER) {
      const roh = re.exec(n)?.slice(1).find((x) => x != null);
      if (roh == null) continue;
      const wert = art === "schlaf" ? alsStunden(roh) : roh;
      if (!out.some((w) => w.art === art && w.wert === wert)) out.push({ art, wert });
    }
  }
  return out;
}

const zeit = (z: Zeile): number => (z.createdAt instanceof Date ? z.createdAt : new Date(z.createdAt)).getTime();
const frisch = (zeilen: readonly Zeile[], jetzt: Date): Zeile[] =>
  zeilen.filter((z) => {
    const alter = jetzt.getTime() - zeit(z);
    return alter >= 0 && alter <= STARTWERTE.gespraech.themaStunden * 3_600_000;
  });

/**
 * Nur, was heute geschrieben wurde. Kurz nach dem Aufstehen reichen sechs Stunden bis gestern Abend:
 * derselbe Ruhepuls von der Nacht davor ist nicht der von heute, und das Abendessen nicht der Vorschlag.
 */
export function vonHeute<Z extends Zeile>(zeilen: readonly Z[], jetzt: Date, zone: string): Z[] {
  const tag = zonenTeile(jetzt, zone).iso;
  return zeilen.filter((z) => zonenTeile(new Date(zeit(z)), zone).iso === tag);
}

/** Diese Werte der Nacht hat der Coach ihm in den letzten sechs Stunden schon genannt. */
export function schonGenannt(zeilen: readonly Zeile[], jetzt: Date): NachtWert[] {
  const out: NachtWert[] = [];
  for (const z of frisch(zeilen, jetzt)) {
    if (z.role === "user") continue;
    for (const w of nachtwerteIm(z.content)) if (!out.some((x) => x.art === w.art && x.wert === w.wert)) out.push(w);
  }
  return out;
}

const gleich = (a: NachtWert, b: NachtWert): boolean => a.art === b.art && (a.wert === b.wert || (a.art === "schlaf" && Math.abs(Number(a.wert) - Number(b.wert)) <= 0.1));

/** Ist dieser eine Messwert schon besprochen? Fuer den Alarm (lib/healthAlert.ts). */
export const wertGenannt = (zeilen: readonly Zeile[], art: NachtArt, wert: number, jetzt: Date): boolean =>
  schonGenannt(zeilen, jetzt).some((w) => gleich(w, { art, wert: art === "schlaf" ? wert.toFixed(1) : String(Math.round(wert)) }));

export type NachtHeute = { sleepHours?: number | null; restingHr?: number | null; hrv?: number | null };

/**
 * Aus den Morgenzahlen die Zeilen mit einem Wert, den er noch nicht gehoert hat: nachgereicht oder
 * korrigiert, seit ihr davon gesprochen habt. Der Schlafscore allein ist keine Neuigkeit.
 */
export const nochNichtGenannt = (morgenzahlen: readonly string[], zeilen: readonly Zeile[], jetzt: Date): string[] => {
  const genannt = schonGenannt(zeilen, jetzt);
  return morgenzahlen.filter((m) => nachtwerteIm(m).some((w) => w.art !== "score" && !genannt.some((g) => gleich(w, g))));
};

/**
 * Ist die Nacht schon besprochen? Dann laesst der Morgengruss seinen Abschnitt weg. Zwei der heutigen
 * Werte muessen gefallen sein, oder der einzige, den es gibt: ein Ruhepuls nebenbei ist kein Gespraech.
 */
export function nachtBesprochen(zeilen: readonly Zeile[], heute: NachtHeute | null | undefined, jetzt: Date): boolean {
  const da: NachtWert[] = [];
  if (heute?.sleepHours != null) da.push({ art: "schlaf", wert: heute.sleepHours.toFixed(1) });
  if (heute?.restingHr != null) da.push({ art: "ruhepuls", wert: String(Math.round(heute.restingHr)) });
  if (heute?.hrv != null) da.push({ art: "hrv", wert: String(Math.round(heute.hrv)) });
  if (da.length === 0) return false;
  const genannt = schonGenannt(zeilen, jetzt);
  return da.filter((d) => genannt.some((g) => gleich(d, g))).length >= Math.min(2, da.length);
}

const ESSEN_VON_IHM = /\b(?:gegessen|getrunken|fruehstueck\w*|mittagessen|abendessen|zmorg\w*|zmittag\w*|znacht\w*|znuni|zvieri|snack\w*|mahlzeit\w*|kohlenhydrat\w*|protein\w*|hunger\w*|kcal)\b/;

/** Ging es in den letzten sechs Stunden schon ums Essen, und hat der Coach dazu etwas gesagt? */
export function essenBesprochen(zeilen: readonly Zeile[], jetzt: Date): boolean {
  const z = frisch(zeilen, jetzt);
  return z.some((x, i) => x.role !== "user" && (essenImText(x.content).length > 0 || (z[i - 1]?.role === "user" && ESSEN_VON_IHM.test(klar(z[i - 1].content)))));
}

/** Hat der Coach ihm in den letzten sechs Stunden gesagt, dass heute Energie fehlt? Dann wiederholt es der Hinweis am Abend nicht. */
export function luckeBesprochen(zeilen: readonly Zeile[], jetzt: Date): boolean {
  const FEHLT = /\b(?:fehl(?:t|en)|zu wenig|noch (?:rund |etwa |gut |ca )?\d+ ?(?:g|gramm|kcal)|iss (?:heute )?(?:noch|mehr)|nachlegen|auffuellen|leg nach)\b/;
  return frisch(zeilen, jetzt).some((x) => x.role !== "user" && essenImText(x.content).some((s) => FEHLT.test(klar(s))));
}

/** Fuer das Modell: eine Zeile, oder null. */
export function schonGenanntZeile(zeilen: readonly Zeile[], jetzt: Date): string | null {
  const genannt = schonGenannt(zeilen, jetzt);
  if (genannt.length === 0) return null;
  return `Diese Werte der Nacht hast du ihm in den letzten ${STARTWERTE.gespraech.themaStunden} Stunden schon genannt, nenn sie nicht noch einmal: ${genannt.map((w) => `${NAMEN[w.art]} ${w.wert}${w.art === "schlaf" ? " h" : ""}`).join(", ")}.`;
}

/** So viel Text muss ohne die Wiederholung noch dastehen. */
const REST_ZEICHEN = 40;

/**
 * Dieselbe Nachricht ohne die Saetze, die solche Werte noch einmal aufzaehlen. Ein einzelner Wert in
 * einem Satz mit anderem Inhalt darf stehen («trotz HRV 35 lief es locker»): erst zwei sind eine
 * Wiederholung. Bliebe nichts von Gehalt, bleibt der Text, wie er ist.
 */
export function ohneSchonGenanntes(text: string, zeilen: readonly Zeile[], jetzt: Date): string {
  const genannt = schonGenannt(zeilen, jetzt);
  if (genannt.length === 0) return text;
  let aus = text;
  for (const s of saetzeMitStelle(text).reverse()) {
    const werte = nachtwerteIm(s.satz);
    if (werte.length < 2 || !werte.every((w) => genannt.some((g) => gleich(w, g)))) continue;
    const danach = /^[ \t]+/.exec(aus.slice(s.bis))?.[0].length ?? 0;
    aus = aus.slice(0, s.von) + aus.slice(s.bis + danach);
  }
  if (aus === text) return text;
  aus = aus.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  return ohneMarker(aus).replace(/[^a-zäöüA-ZÄÖÜ]/g, "").length >= REST_ZEICHEN ? aus : text;
}
