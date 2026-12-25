// Passt eine Angabe vom Morgen nicht zum Rest, und zaehlt sie schon? (R-130)
//
// ── DIE REGEL (Auftrag «Stabilisierung nach Audit», 22.12.2026) ───────────
// «Passt eine Eingabe nicht zu den Messwerten, wird sie zuerst bestaetigt und wirkt bis dahin nicht
// auf die Lastpruefung.» Sie gilt fuer Anstrengung, Stress und Muedigkeit. Die Anstrengung einer
// Einheit prueft lib/rpePruefung.ts gegen den Puls, diese Datei die Angaben vom Morgen:
//
//   Nacht:  hoechste Muedigkeit oder hoechster Stress, obwohl die Messwerte der Nacht sind wie sonst.
//   Skala:  Motivation 1, obwohl alles andere tief ist, also gut. Bei den drei Fragen darueber heisst
//           1 «alles gut», bei der Motivation heisst 1 «keine Lust». Kein Messwert widerlegt sie,
//           aber genau dort wurde danebengegriffen (gemessen am 25.12.2026: alle 13 Angaben
//           «Motivation 1» standen neben lauter tiefen Werten). Zwei solche Tage galten der
//           Lastpruefung als Warnzeichen.
//
// Gefragt wird EINMAL und neutral. Nennt er die Zahl nochmals, gilt sie: das Empfinden gehoert ihm.
// Im Zweifel wird nicht gefragt: ohne Messwerte der Nacht, nach einem langen oder harten Tag, bei
// Krankheit, oder wenn er dieselbe Zahl vor Kurzem schon bestaetigt hat.
//
// Der Stand liegt im Morgen-Check des Tages (health_metrics.morgen_check: offen, bestaetigt) und wird
// beim Eintragen gesetzt (lib/morgenKarteSpeichern.ts). Rein, ohne Datenbank: tests/morgenPruefung.test.mjs.

import type { MorgenCheck } from "@/db/schema";
import { angabeOffen, ITEM_MAX, ITEM_MIN, type MorgenKartenSchluessel, type MorgenStand } from "./morgenCheck";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";

const W = STARTWERTE.morgenPruefung;

/** Was neben der Angabe bekannt ist. */
export type MorgenLage = {
  /** Die Nacht auf diesen Tag gegen seine Norm (nachtGegenNorm, lib/overload.ts). */
  nacht: { gemessen: number; auffaellig: number };
  /** Gestern lang oder hart trainiert, oder krank: dann passt hoechste Muedigkeit auch zu einer ruhigen Nacht. */
  muedeMitGrund: boolean;
};

/** Kann an diesen Angaben ueberhaupt etwas nicht passen? Nur dann lohnt es sich, die Nacht zu laden. */
export function angabenPruefen(s: MorgenStand): boolean {
  return s.muedigkeit === ITEM_MAX || s.stress === ITEM_MAX || s.motivation === ITEM_MIN;
}

/** Welche Angaben passen nicht? In der Reihenfolge der Karte. */
export function unpassendeAngaben(s: MorgenStand, lage: MorgenLage): MorgenKartenSchluessel[] {
  const ruhigeNacht = lage.nacht.gemessen >= W.nachtwerteMindestens && lage.nacht.auffaellig === 0;
  const felder: MorgenKartenSchluessel[] = [];
  if (s.muedigkeit === ITEM_MAX && ruhigeNacht && !lage.muedeMitGrund) felder.push("muedigkeit");
  if (s.stress === ITEM_MAX && ruhigeNacht) felder.push("stress");
  const andere = [s.muedigkeit, s.muskelkater, s.stress];
  if (s.motivation === ITEM_MIN && andere.every((w) => w != null && w <= W.andereBis)) felder.push("motivation");
  return felder;
}

type Tag = { date: string; stressScore?: number | null; morgenCheck?: MorgenCheck | null };

/** Hat er dieselbe Zahl in den Tagen davor schon einmal bestaetigt? Dann kennt er die Skala. */
export function kuerzlichBestaetigt(tage: readonly Tag[], datum: string, feld: MorgenKartenSchluessel, wert: number | undefined): boolean {
  const ab = shiftIsoDate(datum, -W.bestaetigtGiltTage);
  return wert != null && tage.some((t) => t.date < datum && t.date >= ab && t.morgenCheck?.bestaetigt?.[feld] === wert);
}

const FRAGE: Partial<Record<MorgenKartenSchluessel, string>> = {
  muedigkeit: "Müdigkeit 5 heisst erschöpft, deine Werte der letzten Nacht sind wie sonst. Stimmt die 5?",
  stress: "Stress 5 heisst extrem, deine Werte der letzten Nacht sind wie sonst. Stimmt die 5?",
  motivation: "Motivation 1 heisst keine Lust, 5 heisst brennt. Stimmt die 1?",
};

/** Die eine Rueckfrage nach dem Tipp. Neutral: sie bezweifelt nicht, sie fragt nach. */
export function morgenNachfrage(feld: MorgenKartenSchluessel): string {
  return `${FRAGE[feld] ?? "Stimmt die Zahl?"} Tipp sie nochmals an, oder die, die besser passt.`;
}

const MODELL: Partial<Record<MorgenKartenSchluessel, string>> = {
  muedigkeit: "Muedigkeit 5/5 passt nicht zu den Messwerten der Nacht (unauffaellig). Skala: 1 = ausgeruht, 5 = erschoepft",
  stress: "Der hohe Stress passt nicht zu den Messwerten der Nacht (unauffaellig). Skala: 1 = entspannt, 10 = extrem",
  motivation: "Motivation 1/5 passt nicht zu den anderen Angaben (alle tief, also gut). Skala: 1 = keine Lust, 5 = brennt",
};

/** Dasselbe fuer das Modell, wenn er die Zahl im Chat genannt hat. */
export function morgenNachfragen(felder: readonly MorgenKartenSchluessel[]): string {
  if (felder.length === 0) return "";
  return (
    `${felder.map((f) => MODELL[f]).filter(Boolean).join(". ")}. Das zaehlt erst, wenn er es bestaetigt: frag EINMAL und neutral, ob die Zahl stimmt, ` +
    "und trag seine Antwort wieder mit log_health_metric ein. Kein Zweifel im Ton, und leite bis dahin nichts daraus ab."
  );
}

/** Die Angaben eines Tages, die in Lastpruefung und Tages-Gate zaehlen: ohne die noch nicht bestaetigten. */
export function wirksameAngaben(tag: Pick<Tag, "stressScore" | "morgenCheck">): { stress: number | null; check: MorgenCheck | null } {
  const c = tag.morgenCheck ?? null;
  const stress = angabeOffen(c, "stress") ? null : (tag.stressScore ?? null);
  if (!c?.offen?.length) return { stress, check: c };
  const check: MorgenCheck = { ...c };
  for (const feld of ["muedigkeit", "muskelkater", "motivation"] as const) if (angabeOffen(c, feld)) delete check[feld];
  return { stress, check };
}

/**
 * Seine Angaben der letzten Tage, wie sie in der Lastpruefung zaehlen, neuester Tag zuerst. Aeltere sagen
 * nichts mehr ueber heute: ohne Grenze hielten zwei Angaben von vor Wochen das Signal am Leben.
 */
export function angabenFuerLast(tage: readonly Tag[], heute: string): { date: string; stress: number | null; check: MorgenCheck | null }[] {
  const ab = shiftIsoDate(heute, -W.signalGiltTage);
  return tage.filter((t) => t.date >= ab && t.date <= heute).map((t) => ({ date: t.date, ...wirksameAngaben(t) }));
}

/**
 * Der Stress, der heute gilt: seine letzte bestaetigte Angabe von heute oder gestern. Bis zum
 * 25.12.2026 galt die letzte Angabe, egal wie alt: an 30 von 261 harten Tagen drueckte eine alte Zahl
 * das Pensum, einmal eine von vor 37 Tagen.
 */
export function wirksamerStress(tage: readonly Tag[], heute: string): number | null {
  const ab = shiftIsoDate(heute, -W.stressGiltTage);
  for (const t of tage) {
    if (t.date < ab || t.date > heute) continue;
    const { stress } = wirksameAngaben(t);
    if (stress != null) return stress;
  }
  return null;
}

