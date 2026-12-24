// Was Coach und Athlet zuletzt geschrieben haben — fuer die Nachrichten, die
// der Coach von sich aus schickt.
//
// ── DER GEMELDETE FALL (16.09.2026) ────────────────────────────────────────
// Um 10:33 erzaehlte der Athlet vom Match des Vortags (90 Min, RPE 9,
// Einbruch in der Schlussphase), um 10:37 schrieb er "jetzt habe ich nur
// schwere beine sonst nichts". Um 10:50 kam die Morgennachricht:
//   "Hi Fynn — hi, ich melde mich heute etwas spaeter, sorry dafuer."
//   "... Ruhepuls 56, das sind 9 Schlaege ueber deiner Norm ... Beobachte das"
//   "Und kurz in Zahlen von 1 bis 5: Muedigkeit, Muskelkater, Stress ...?"
// Dreizehn Minuten nach dem Gespraech: eine Begruessung wie beim ersten
// Kontakt, ein erhoehter Ruhepuls als Raetsel (die Ursache war gerade
// erzaehlt worden) und eine Frage nach dem Befinden, die schon beantwortet
// war.
//
// URSACHE: der Morgengruss las den Verlauf als
// `getCoachMessages(...).filter(m => m.role === "assistant")` — also
// ausschliesslich SEINE EIGENEN letzten drei Nachrichten, gedacht als Schutz
// gegen Wiederholung. Was der Athlet geschrieben hatte, fiel durch den
// Filter. Die drei anderen proaktiven Pfade (Nachricht nach dem Training,
// Gesundheitsalarm, Naehrstoff-Hinweis) lasen ueberhaupt keinen Verlauf.
//
// Der Chat sieht dagegen seit dem Wegfall der Verdichtung den vollen
// 4-Tage-Verlauf beider Rollen (lib/conversation.ts). Genau diese Asymmetrie
// hat der Athlet beschrieben: "wenn ich wieder etwas schreibe, dann hat er
// wieder diesen entscheidenden Kontext".
//
// ── DIE LETZTEN ZEHN BEITRAEGE (R-141, 24.12.2026) ─────────────────────────
// Bis dahin galten die letzten 24 Stunden. Wer sich am Montag ueber die Wade
// geaeussert und seither nichts geschrieben hatte, war am Mittwoch fuer jede
// automatische Nachricht ein Unbekannter: «Wie geht es der Wade?», obwohl der
// Chat die Antwort noch sah. Jetzt sieht jeder Schreiber die letzten zehn
// Beitraege, hoechstens vier Tage zurueck — dieselbe Grenze wie der Chat. An
// einem gespraechigen Tag bleibt es bei allem von heute, bis zu zwoelf. Was
// laenger her und trotzdem wichtig ist, steht im Gedaechtnis (memory_entries).
//
// ── WARUM DIE KAPPUNG UNGLEICH IST ─────────────────────────────────────────
// Athleten-Nachrichten gehen fast vollstaendig mit, eigene werden kuerzer
// gekappt. In seinen Nachrichten stehen die FAKTEN, die sonst nirgends
// stehen ("RPE 9", "schwere Beine", "ich arbeite bis 17 Uhr"); die eigenen
// braucht der Coach nur, um sich nicht zu wiederholen, und dafuer reicht der
// Anfang.
//
// ── WAS ES KOSTET ──────────────────────────────────────────────────────────
// Zehn bis zwoelf Nachrichten, nach der Kappung rund 1'800 Zeichen ≈ 500
// Tokens. Bei GLM ueber OpenRouter sind das Bruchteile eines
// Rappens pro Nachricht. Die ausfuehrliche Rechnung steht in
// lib/conversation.ts — dort wurde aus demselben Grund die Verdichtung des
// Chat-Verlaufs ganz abgeschafft.
//
// NICHT dabei: die KI-Zweitmeinung (lib/zweitmeinung.ts). Sie ist eine
// Analyse der Messreihen, keine Nachricht an den Athleten — sie soll Muster
// in Zahlen finden, nicht auf Gesagtes antworten. Was aus einem Gespraech
// dauerhaft zaehlt, steht ohnehin im Gedaechtnis, und das bekommt sie.
//
// KEIN DB-IMPORT: diese Datei importiert nur reine Helfer. Geladen wird der
// Verlauf vom Aufrufer (lib/engines/state.ts einmal je Phase, sonst per
// getCoachMessages) — sonst zoege jeder Test dieses Moduls repo → db mit.

import { STARTWERTE } from "./startwerte";
import { wannText } from "./time";
import { ohneCodeMarker } from "./chatMarker";

const { beitraege: BEITRAEGE, beitraegeTage: BEITRAEGE_TAGE } = STARTWERTE.gespraech;
/** So viel zurueck laedt der Aufrufer (getCoachMessages): genug fuer einen gespraechigen Tag. */
export const PROAKTIV_VERLAUF_LADEN = { tage: BEITRAEGE_TAGE, zeilen: 80 } as const;

/** Was innerhalb eines Tages gesagt wurde, geht auch ueber die zehn Beitraege hinaus mit … */
const EIN_TAG_MS = 24 * 3600_000;
/** … bis zu dieser Obergrenze gegen einen aussergewoehnlich gespraechigen Tag. */
const MAX_NACHRICHTEN = 12;
const MAX_ZEICHEN_ATHLET = 600;
const MAX_ZEICHEN_COACH = 300;

export type VerlaufsZeile = {
  // Bewusst string und nicht die Union: so passen die Rohzeilen aus
  // getCoachMessages ohne Zusicherung hierher. Alles ausser "user" gilt beim
  // Rendern als eigene Nachricht.
  role: string;
  content: string;
  createdAt: Date | string;
};

function kuerze(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Die letzten zehn Beitraege der letzten vier Tage, juengster zuletzt — an einem gespraechigen Tag
 * alles aus den letzten 24 Stunden, hoechstens zwoelf.
 *
 * Erwartet die Rohzeilen aus getCoachMessages (aufsteigend sortiert) und
 * filtert selbst auf das Zeitfenster — so kann der Aufrufer dieselbe
 * Abfrage fuer mehrere Zwecke benutzen.
 */
export function jungerVerlauf(zeilen: VerlaufsZeile[], jetzt: Date = new Date()): VerlaufsZeile[] {
  const alter = (z: VerlaufsZeile): number => jetzt.getTime() - (z.createdAt instanceof Date ? z.createdAt : new Date(z.createdAt)).getTime();
  const gueltig = zeilen.filter((z) => Boolean(z.content?.trim()) && alter(z) <= BEITRAEGE_TAGE * EIN_TAG_MS);
  const vonHeute = gueltig.filter((z) => alter(z) <= EIN_TAG_MS).length;
  return gueltig.slice(-Math.max(BEITRAEGE, Math.min(vonHeute, MAX_NACHRICHTEN)));
}

/**
 * Der Block fuer den Prompt.
 *
 * `undefined` heisst "nicht nachgesehen" und rendert GAR NICHTS — eine leere
 * Liste heisst dagegen "nachgesehen, nichts da" und sagt das ausdruecklich.
 * Dieselbe Unterscheidung wie bei den geplanten Nachrichten (10.09.2026):
 * ein Leersatz, den niemand geprueft hat, ist eine Falschaussage.
 */
export function renderProaktivVerlauf(
  zeilen: VerlaufsZeile[] | undefined,
  tz: string | null | undefined,
  jetzt: Date = new Date(),
): string {
  if (!zeilen) return "";
  if (zeilen.length === 0) {
    return `<letzte_wortwechsel>\nIhr habt in den letzten ${BEITRAEGE_TAGE} Tagen nicht miteinander geschrieben.\n</letzte_wortwechsel>`;
  }
  const rendered = zeilen.map((z) => {
    const t = z.createdAt instanceof Date ? z.createdAt : new Date(z.createdAt);
    const wann = wannText(t, jetzt, tz).replace("heute ", "");
    const wer = z.role === "user" ? "Er" : "Du";
    const max = z.role === "user" ? MAX_ZEICHEN_ATHLET : MAX_ZEICHEN_COACH;
    return `[${wann}] ${wer}: ${kuerze(ohneCodeMarker(z.content).trim().replace(/\s+/g, " "), max)}`;
  });
  return `<letzte_wortwechsel>\nWas ihr zuletzt geschrieben habt, juengste Zeile zuletzt (Ortszeit, "Du" bist du selbst):\n${rendered.join("\n")}\n</letzte_wortwechsel>`;
}

/**
 * Die Regel dazu — geteilt von allen proaktiven Pfaden.
 *
 * Die drei Saetze bilden genau die drei beobachteten Fehler ab: Begruessung
 * wie beim ersten Kontakt, ein Symptom als raetselhaft behandeln, dessen
 * Ursache gerade erzaehlt wurde, und eine Frage stellen, die vor Minuten
 * beantwortet war.
 */
export const PROAKTIV_VERLAUF_HINWEIS =
  "Unter <letzte_wortwechsel> steht, was ihr zuletzt geschrieben habt. Nimm den Faden auf, statt neu anzufangen: " +
  "habt ihr vor Kurzem geschrieben, begruesse ihn nicht wie beim ersten Kontakt am Tag; " +
  "frag nichts, was er dort schon beantwortet hat (auch nicht in anderen Worten); " +
  "und behandle nichts als unklar, dessen Ursache er dir genannt hat — erwaehnte er etwa ein hartes Spiel oder eine schlechte Nacht, " +
  "ist ein erhoehter Ruhepuls damit erklaert und kein Raetsel. Steht dort nichts, ist das der normale Fall und kein Thema fuer die Nachricht.";
