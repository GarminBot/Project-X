// Was zu einem Schritt zu lesen ist — auf der Uhr, unter «Abschnitte» in Garmin
// Connect und auf /plan.
//
// Das Modell verteilt den Text eines Schritts auf drei Felder: `description` (die
// Beschriftung), `uebung` (der reine Name) und `hinweis` (die Ausfuehrung). An
// Garmin ging bis zum 24.12.2026 nur `description`: «Sprint (maximal)» oder
// «Stretching» stand in `uebung`, und der Abschnitt war auf der Uhr leer.
//
// NUR ZUM LESEN. Wiederholungen, Gewicht, Trittfrequenz und Schwimmstil liest der
// Code weiter aus `description`: "2 Wdh. in Reserve" ist ein Hinweis, keine Vorgabe
// (repsAusText in lib/uhr/garminKraft.ts machte daraus einen Satz zu 2).
//
// REINE FUNKTIONEN: keine Datenbank, kein Netz.
import type { WatchSingleStep, WatchSport } from "@/db/schema";
import { normiere } from "./garminKraft";

/** Interne Regel-Kennungen ("(R-66)") gehoeren nicht vor den Athleten. */
export const INTERN = /\s*\((?:R|S)-\d+[a-z]?\)/gi;

/** So lang darf eine Notiz werden. Am kleinen Bildschirm der Uhr ist das schon viel. */
const MAX_NOTIZ = 200;
/** Das Modell hat schon Rohdaten in ein Textfeld geschrieben ('… bleiben. **watchSteps** ```json {"steps"…'). */
const ROHDATEN = /\s*(?:\*\*\w+\*\*\s*)?(?:```|\{\s*")[\s\S]*$/;
/** Und die Art des Schritts statt eines Namens. */
const NUR_ART = /^(?:warm-?up|interval|recovery|cool-?down|rest)$/i;

const sauber = (t: string | null | undefined): string =>
  (t ?? "").replace(ROHDATEN, "").replace(INTERN, "").replace(/\s+/g, " ").trim().replace(NUR_ART, "");
/** Gekuerzt wird an einer Wortgrenze, nie mitten in einem Emoji. */
function gekuerzt(t: string): string {
  if (t.length <= MAX_NOTIZ) return t;
  const schnitt = t.slice(0, MAX_NOTIZ - 4);
  const wort = schnitt.lastIndexOf(" ");
  return `${(wort > 0 ? schnitt.slice(0, wort) : schnitt).replace(/[\s,;:—–\uD800-\uDBFF-]+$/, "")} ...`;
}
const woerter = (t: string): string[] => normiere(t).match(/[a-z0-9]+/g) ?? [];
const kern = (t: string): string => woerter(t).join("");
/** "Kniebeugen" steht auch in "Kniebeuge 55 kg", "Sprungkniebeuge" in "Sprung-Kniebeuge". */
const nennt = (text: string, name: string): boolean => kern(text).includes(kern(name).replace(/(?<=\w{4})(?:en|n|e|s)$/, ""));

/** Name und Ausfuehrung eines Schritts, nichts doppelt. null, wenn das Modell nichts geschrieben hat. */
export function schrittTeile(s: WatchSingleStep): { name: string; hinweis: string | null } | null {
  const uebung = sauber(s.uebung);
  const hinweis = sauber(s.hinweis);
  let text = sauber(s.description);
  let dazu = "";
  // Ein Hinweis steht oft schon gekuerzt als Beschriftung da (normalisiereSchritte).
  if (hinweis && kern(hinweis).startsWith(kern(text))) text = hinweis;
  else {
    const da = new Set(woerter(text));
    dazu = hinweis.split(/,\s+/).filter((teil) => woerter(teil).some((wort) => !da.has(wort))).join(", ");
  }
  if (uebung && !nennt(text, uebung)) return { name: uebung, hinweis: [text, dazu].filter(Boolean).join(" - ") || null };
  return text ? { name: text, hinweis: dazu || null } : null;
}

/** Dasselbe als eine Zeile: «Kadenz-Block: 95-105 U/min», «Kniebeuge 55 kg - Knie über den Zehen». */
export function schrittText(s: WatchSingleStep): string | null {
  const t = schrittTeile(s);
  if (!t) return null;
  return gekuerzt(t.hinweis ? `${t.name}${t.name === sauber(s.uebung) ? ": " : " - "}${t.hinweis}` : t.name);
}

/** Aufwaermen und Ausklang, wie die Sportart sie nennt. */
export function rahmenWort(sport: WatchSport, art: "warmup" | "cooldown"): string {
  if (sport === "running" || sport === "walking" || sport === "hiking") return art === "warmup" ? "Einlaufen" : "Auslaufen";
  if (sport === "cycling") return art === "warmup" ? "Einfahren" : "Ausfahren";
  if (sport === "swimming") return art === "warmup" ? "Einschwimmen" : "Ausschwimmen";
  return art === "warmup" ? "Aufwärmen" : "Ausklang";
}

/** Das Wort fuer einen Schritt ohne eigenen Text. */
export function schrittWort(s: WatchSingleStep, sport: WatchSport, imBlock: boolean): string {
  if (s.stepType === "warmup" || s.stepType === "cooldown") return rahmenWort(sport, s.stepType);
  if (s.stepType === "recovery") return "Erholung";
  if (s.stepType === "rest") return "Pause";
  return imBlock ? "Belastung" : "Hauptteil";
}

/**
 * Die Notiz eines Schritts bei Garmin. Aufwaermen, Erholung, Pause und Ausklang
 * beschriftet Garmin selbst. Eine Belastung heisst dort laut Nutzerberichten nur
 * "Other", deshalb bekommt sie immer ein Wort.
 */
export function schrittNotiz(s: WatchSingleStep, sport: WatchSport, imBlock: boolean): string | null {
  return schrittText(s) ?? (s.stepType === "interval" ? schrittWort(s, sport, imBlock) : null);
}

/** Der Name eines Wiederholungsblocks. */
export const blockNotiz = (t: string | undefined): string | null => gekuerzt(sauber(t)) || null;
