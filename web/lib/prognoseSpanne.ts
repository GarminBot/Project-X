// Die Spanne um eine gerechnete Wettkampfzeit (R-133, R-134).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
//
// Die Prognose (lib/eigenePrognose.ts) nannte eine Zeit auf die Sekunde. So genau ist sie nicht:
// 5 und 10 km treffen auf wenige Prozent, Halbmarathon und Marathon deutlich ungenauer (Eichung
// vom 23.09.2026, dort beschrieben). Der Coach las die eine Zahl als Grenze und nannte ein Ziel
// daneben «nicht erreichbar», neun Tage vor dem Start und nach einem einzigen Lauf (Dezember 2026).
// Seither gehoert zu jeder Zeit eine Spanne, und ein Ziel wird an der Spanne gemessen.
//
// ── WAS SIE BREITER MACHT ────────────────────────────────────────────────────
//
//   die Distanz          je laenger, desto mehr haengt an Ausdauer, Verpflegung und Tag
//   die Grundlage        nur aus dem Puls geschaetzt: auf beiden Seiten; keine harte Leistung oder
//                        eine, die nicht voll gelaufen war: nach der schnellen Seite, denn die
//                        Zeit ist dann eine Untergrenze
//   das Alter            der Altersabzug ist eine Annahme; die Zeit ohne ihn bleibt in der Spanne
//   unbekannte Ausdauer  Laeufe erst seit kurzem aufgezeichnet: die Zeit ohne Ausdauerabschlag
//                        bleibt in der Spanne, denn dass der Umfang fehlt, weiss niemand
//
// Schmaler wird sie nur, wenn er die Strecke selbst so schnell gelaufen ist. Die Zahlen stehen in
// lib/startwerte.ts (prognose).
//
// Rein, ohne Datenbank. Von eigenePrognose.ts kommen nur Typen: diese Datei wird dort geladen.

import type { Anker } from "./eigenePrognose";
import { STARTWERTE } from "./startwerte";

const P = STARTWERTE.prognose;

/** War das eine volle Leistung? Ohne Puls ist es nicht bekannt, und dann ist die Antwort nein. */
export function vollGelaufen(sekunden: number, pulsAnteil: number | null): boolean {
  if (pulsAnteil == null) return false;
  const stufe = P.vollAb.find(([bisMin]) => sekunden <= bisMin * 60) ?? P.vollAb[P.vollAb.length - 1];
  return pulsAnteil >= stufe[1];
}

/** Eine Zeit mit ihrer Spanne, alles in Sekunden. schnell <= mitte <= langsam. */
export type Zeitspanne = { km: number; mitte: number; schnell: number; langsam: number };

/** Die halbe Breite in Prozent fuer eine Distanz: zwischen den gesetzten Punkten ueber den Logarithmus der Distanz. */
export function grundbreite(km: number): number {
  const punkte = P.breite;
  if (km <= punkte[0][0]) return punkte[0][1];
  for (let i = 1; i < punkte.length; i++) {
    const [bisKm, bisProzent] = punkte[i];
    const [vonKm, vonProzent] = punkte[i - 1];
    if (km <= bisKm) return vonProzent + ((bisProzent - vonProzent) * Math.log(km / vonKm)) / Math.log(bisKm / vonKm);
  }
  return punkte[punkte.length - 1][1];
}

/**
 * Die Spanne um eine Zeit.
 *
 * `voll`: die Leistung dahinter war ausbelastet (ein Test, ein Rennen; vollGelaufen).
 * `belegt`: er ist mindestens 80 % dieser Strecke in den letzten Wochen etwa so schnell gelaufen.
 * `abzug`: der Altersabzug des Ankers (0 bis 1).
 * `ohneAbschlagSek`: die Zeit ohne Ausdauerabschlag, nur wenn ueber seine Ausdauer zu wenig bekannt ist.
 */
export function spanneUm(a: {
  km: number;
  sekunden: number;
  art: Anker["art"];
  voll: boolean;
  belegt: boolean;
  abzug: number;
  ohneAbschlagSek?: number | null;
}): Zeitspanne {
  const breite = a.belegt ? Math.min(P.breiteBelegt, grundbreite(a.km)) : grundbreite(a.km);
  const puls = a.art === "puls" ? P.zuschlagPuls : 0;
  const untergrenze = a.art === "schnellster" ? P.zuschlagUntergrenze : a.art === "hart" && !a.voll ? P.zuschlagNichtVoll : 0;
  const schnellProzent = breite + puls + untergrenze + 100 * Math.max(0, a.abzug);
  const langsamProzent = breite + puls;
  const schnell = a.sekunden * (1 - schnellProzent / 100);
  return {
    km: a.km,
    mitte: a.sekunden,
    schnell: Math.round(a.ohneAbschlagSek != null ? Math.min(schnell, a.ohneAbschlagSek) : schnell),
    langsam: Math.round(a.sekunden * (1 + langsamProzent / 100)),
  };
}

// ── DIE SCHREIBWEISE ─────────────────────────────────────────────────────────

const zwei = (n: number) => String(n).padStart(2, "0");

/**
 * Auf eine Stufe, die man noch sagt: unter 15 Minuten 5 Sekunden, unter einer Stunde 10, darueber
 * die Minute. Die schnelle Seite rundet nach unten und die langsame nach oben, damit die Spanne
 * durch das Runden nie enger wird, als sie gerechnet ist.
 */
export function rundeZeit(sek: number, richtung: "ab" | "auf"): number {
  const schritt = sek < 900 ? 5 : sek < 3600 ? 10 : 60;
  return (richtung === "ab" ? Math.floor(sek / schritt) : Math.ceil(sek / schritt)) * schritt;
}

/** «39:30 bis 41:50», ab einer Stunde «1:31 bis 1:40 h». */
export function zeitspanneText(z: Pick<Zeitspanne, "schnell" | "langsam">): string {
  // Reicht die langsame Seite ueber die Stunde, stehen beide in derselben Schreibweise: «59:20 bis
  // 1:03 h» liest niemand auf Anhieb richtig.
  if (rundeZeit(z.langsam, "auf") >= 3600) {
    const minuten = (min: number) => `${Math.floor(min / 60)}:${zwei(min % 60)}`;
    return `${minuten(Math.floor(z.schnell / 60))} bis ${minuten(Math.ceil(z.langsam / 60))} h`;
  }
  const text = (sek: number) => `${Math.floor(sek / 60)}:${zwei(sek % 60)}`;
  return `${text(rundeZeit(z.schnell, "ab"))} bis ${text(rundeZeit(z.langsam, "auf"))}`;
}

/** Ein Tempo in Sekunden je Kilometer als «4:01». */
export function tempoText(sekJeKm: number): string {
  const s = Math.round(sekJeKm);
  return `${Math.floor(s / 60)}:${zwei(s % 60)}`;
}

/** Dasselbe als Tempo: «3:55 bis 4:09/km». */
export function tempospanneText(z: Pick<Zeitspanne, "km" | "schnell" | "langsam">): string {
  return `${tempoText(Math.floor(z.schnell / z.km))} bis ${tempoText(Math.ceil(z.langsam / z.km))}/km`;
}

/** Eine Zielzeit, wie er sie nennt: «35:00», «1:35 h», «1:29:30 h». */
export function zielzeitText(sek: number): string {
  const s = Math.round(sek);
  if (s < 3600) return `${Math.floor(s / 60)}:${zwei(s % 60)}`;
  const rest = s % 60;
  return `${Math.floor(s / 3600)}:${zwei(Math.floor((s % 3600) / 60))}${rest > 0 ? `:${zwei(rest)}` : ""} h`;
}
