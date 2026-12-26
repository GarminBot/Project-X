// Der Renntag in der Planung (R-155): der Auftrag an das Modell, und was der Code danach geradezieht.
//
// Im Plan steht an einem Renntag EINE Zeile, das Rennen, mit dem Aufwaermen am Anfang ihres Textes. Bis zum
// 26.12.2026 war ein leerer Renntag ein «fixer Termin» von 90 Minuten ohne ein Wort zum Aufwaermen, und eine
// eigene Zeile «Einlaufen» waere als zweites Training auf die Uhr gegangen.
//
// Rein, ohne Datenbank.

import { falte } from "./falte";
import type { NormalisierbarerTag } from "./planNormalize";
import {
  aufwaermen,
  einlaufMinuten,
  istRennen,
  mitDistanz,
  nenntAuslaufen,
  nenntEinlaufen,
  paceAusRennen,
  rennArt,
  rennenAm,
  rennKm,
  renntagUhr,
  type RenntagAthlet,
  type RenntagRennen,
} from "./renntag";
import { weekdayShortZurich } from "./time";

export type Renntage = { rennen: readonly RenntagRennen[]; athlet: RenntagAthlet };

/** So lang gilt ein Rennen, dessen Dauer niemand kennt: die Schaetzung wie beim festen Vereinstermin. */
const DAUER_UNBEKANNT_MIN = 90;

/** Die Rennen, die der Code ordnet. Ein Spiel plant das Team, und wo wir zum Aufwaermen nichts sagen, bleibt der Tag, wie er war. */
const zuOrdnen = (r: RenntagRennen, athlet: RenntagAthlet): boolean => istRennen(r) && aufwaermen(r, athlet).satz !== "";

/** Der Auftrag fuer die Renntage im Fenster, ans Ende des Planungs-Kontexts. Leer ohne Rennen. */
export function renntagAuftrag({ rennen, athlet }: Renntage, von: string, bis: string): string {
  const imFenster = rennen.filter((r) => r.date >= von && r.date <= bis && zuOrdnen(r, athlet)).sort((a, b) => a.date.localeCompare(b.date));
  if (imFenster.length === 0) return "";
  return (
    "\n\n## Renntage in dieser Planung\n\n" +
    imFenster.map((r) => `- ${r.date} (${weekdayShortZurich(r.date)}), ${r.name}: das detail beginnt mit "${aufwaermen(r, athlet).satz}"`).join("\n") +
    '\n\nJe Rennen genau EINE Zeile: sessionTyp "wettkampf", title ist der Name des Rennens. Nach dem Aufwaermen steht im detail das Rennen (Einteilung, Pace, Verpflegung). ' +
    "durationMin zaehlt Aufwaermen und Rennen zusammen. Keine eigene Zeile fuer Einlaufen, Aktivierung oder Auslaufen. " +
    "Startzeit und was auf die Uhr geht, regelt der Code: davon steht nichts im detail."
  );
}

const RENN_WORT = /(?<![a-zäöüß])(?:wettkampf|renntag|rennen|race)(?![a-zäöüß])/i;
/** Was neben «Einlaufen» und «Aufwaermen» noch dasselbe meint. */
const AKTIVIERUNG = /aktivierung|shake-?\s?out|vorbelastung/i;

/** Nennt der Titel dieses Rennen? Ein eigenes Wort des Namens genuegt: «Stauseelauf» fuer «Gippingen Stauseelauf». */
export function nenntRennen(titel: string, name: string): boolean {
  const t = falte(titel);
  const ganz = falte(name).trim();
  return t.includes(ganz) || name.split(/[^\p{L}]+/u).some((wort) => wort.length >= 5 && t.includes(falte(wort)));
}

type Zeile = { title: string; sessionTyp?: string | null; durationMin?: number | null };
const istRuhe = (w: Zeile): boolean => w.sessionTyp === "ruhe" || (w.durationMin === 0 && /ruhe/i.test(w.title));
/** Eine eigene Zeile fuer Einlaufen, Aktivierung oder Auslaufen: die gehoert in den Text des Rennens. */
export const istAufwaermzeile = (w: Zeile): boolean => nenntEinlaufen(w.title) || AKTIVIERUNG.test(w.title) || nenntAuslaufen(w.title);
/** Was am Renntag kein eigenes Training ist, sondern zum Rennen gehoert (oder ihm widerspricht). */
const gehoertZumRennen = (w: Zeile): boolean => istAufwaermzeile(w) || istRuhe(w);
/** Ist diese Zeile das Rennen des Tages? Nach dem Typ oder dem Titel. */
export const istRennzeile = (w: Zeile, amTag: readonly RenntagRennen[]): boolean =>
  !gehoertZumRennen(w) && (w.sessionTyp === "wettkampf" || RENN_WORT.test(w.title) || amTag.some((r) => nenntRennen(w.title, r.name)));

/** Wie lange das Rennen etwa geht: das Zeitbudget, beim Lauf auch Distanz mal Zielpace. null, wenn es niemand weiss. */
export function rennMinuten(r: RenntagRennen, athlet: RenntagAthlet): number | null {
  const ziel = r.wettkampfDaten?.zeitbudget?.zielSek;
  if (ziel) return Math.round(ziel / 60);
  const km = rennKm(r);
  const pace = paceAusRennen(r);
  return rennArt(r, athlet.sport) === "lauf" && km && pace ? Math.round((km * pace) / 60) : null;
}

/**
 * Bringt die Zeilen eines Renntags auf EINE Rennzeile. Dieselbe Liste zurueck heisst: nichts zu tun.
 *
 * - Eine Rennzeile bekommt den Typ «wettkampf», das Aufwaermen in den Text, wenn es fehlt, und die Uhr-Angaben
 *   aus der Regel statt aus dem Vorschlag des Modells.
 * - Eigene Zeilen fuer Einlaufen, Auslaufen oder Ruhe gehen in ihr auf.
 * - Fehlt sie, tritt das Rennen an die Stelle dessen, was das Modell geplant hat: das Rennen IST die Belastung.
 *
 * Vereinbarte Zeilen (mit id) und feste Termine bleiben, wie sie sind. `ergaenzen` ist aus, wo der Plan des
 * Modells schon zu Ende ist: ein leerer Tag bleibt dort leer.
 */
export function ordneRenntag(amTag: NormalisierbarerTag[], datum: string, { rennen, athlet }: Renntage, ergaenzen: boolean): NormalisierbarerTag[] {
  const heute = rennen.filter((r) => r.date === datum && zuOrdnen(r, athlet));
  if (heute.length === 0) return amTag;

  const vereinbart = amTag.filter((w) => w.id != null);
  const eigene = amTag.filter((w) => w.id == null);

  if (vereinbart.some((w) => istRennzeile(w, heute))) {
    const bleibt = amTag.filter((w) => w.id != null || !gehoertZumRennen(w));
    return bleibt.length === amTag.length ? amTag : bleibt;
  }
  const zeile = eigene.find((w) => istRennzeile(w, heute)) ?? null;
  if (!zeile && (vereinbart.length > 0 || (amTag.length === 0 && !ergaenzen))) return amTag;

  const r = rennenAm(heute, datum, zeile?.title)!;
  const mitKm = mitDistanz(r, zeile?.title ?? "");
  const nebenbei = eigene.filter((w) => w !== zeile && gehoertZumRennen(w));

  const text = zeile?.detail?.trim() ?? "";
  const stehtDa = nenntEinlaufen(text);
  // Hat der Coach das Einlaufen in eine eigene Zeile geschrieben, gilt sein Text; sonst der Satz aus der Regel.
  const vorher = stehtDa ? "" : (nebenbei.map((w) => w.detail.trim()).find(nenntEinlaufen) ?? aufwaermen(mitKm, athlet).satz);
  const aus = nenntAuslaufen(text) ? undefined : nebenbei.find((w) => nenntAuslaufen(w.title) && !nenntEinlaufen(w.title) && (w.durationMin ?? 0) > 0);
  const detail = [vorher, text, aus ? `Danach ${aus.durationMin} Min locker auslaufen.` : ""].filter(Boolean).join(" ");

  const vorherMin = einlaufMinuten(mitKm, detail, athlet);
  const rennMin = rennMinuten(mitKm, athlet);
  const geschaetzt = rennMin == null ? null : rennMin + vorherMin;
  const bisher = zeile?.durationMin || null;
  const durationMin = bisher == null ? (geschaetzt ?? DAUER_UNBEKANNT_MIN) : stehtDa ? bisher : geschaetzt == null ? bisher + vorherMin : Math.max(bisher, geschaetzt);

  const title = zeile?.title ?? r.name;
  const uhr = renntagUhr(r, { title, detail }, athlet);
  // Steht das Rennen da, bleibt eine weitere Einheit daneben stehen; fehlte es, tritt es an ihre Stelle.
  const rest = eigene.filter((w) => w !== zeile && !gehoertZumRennen(w) && (zeile != null || w.sessionTyp === "fix"));
  const rennzeile: NormalisierbarerTag = {
    ...(zeile ?? { date: datum, day: weekdayShortZurich(datum), slot: "ganztags" as const }),
    title,
    detail,
    durationMin,
    sessionTyp: "wettkampf",
    watchEligible: uhr.auf,
    watchSport: uhr.auf ? uhr.plan.sport : undefined,
  };
  if (!zeile && rest.length > 0) {
    const morgens = rest.some((w) => w.slot === "am");
    rennzeile.slot = morgens ? "pm" : "am";
    for (const w of rest) if (!w.slot || w.slot === "ganztags") w.slot = morgens ? "am" : "pm";
  }
  return [rennzeile, ...vereinbart, ...rest];
}
