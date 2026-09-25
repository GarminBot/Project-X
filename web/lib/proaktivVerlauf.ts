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
// ── WARUM 24 STUNDEN UND NICHT DIE 4 TAGE DES CHATS ────────────────────────
// Der proaktive Kanal braucht den FADEN ("worueber haben wir zuletzt
// gesprochen"), nicht das Archiv. Was laenger her und trotzdem wichtig ist,
// gehoert ins Gedaechtnis (memory_entries) — und das steht in JEDEM Kontext,
// auch im proaktiven. Diese Arbeitsteilung gilt im Projekt bereits; ein
// zweites, laengeres Verlaufsfenster daneben wuerde sie aufweichen.
// 24 Stunden decken beide Faelle ab, die hier zaehlen: das Gespraech von
// heute frueh und die Rueckmeldung von gestern Abend.
//
// ── WARUM DIE KAPPUNG UNGLEICH IST ─────────────────────────────────────────
// Athleten-Nachrichten gehen fast vollstaendig mit, eigene werden kuerzer
// gekappt. In seinen Nachrichten stehen die FAKTEN, die sonst nirgends
// stehen ("RPE 9", "schwere Beine", "ich arbeite bis 17 Uhr"); die eigenen
// braucht der Coach nur, um sich nicht zu wiederholen, und dafuer reicht der
// Anfang.
//
// ── WAS ES KOSTET ──────────────────────────────────────────────────────────
// Ein aktiver Tag hat 8 bis 12 Nachrichten, nach der Kappung rund 1'800
// Zeichen ≈ 500 Tokens. Bei GLM ueber OpenRouter sind das Bruchteile eines
// Rappens pro Nachricht. Die ausfuehrliche Rechnung steht in
// lib/conversation.ts — dort wurde aus demselben Grund die Verdichtung des
// Chat-Verlaufs ganz abgeschafft.
//
// NICHT dabei: die KI-Zweitmeinung (lib/zweitmeinung.ts). Sie ist eine
// Analyse der Messreihen, keine Nachricht an den Athleten — sie soll Muster
// in Zahlen finden, nicht auf Gesagtes antworten. Was aus einem Gespraech
// dauerhaft zaehlt, steht ohnehin im Gedaechtnis, und das bekommt sie.
//
// KEIN DB-IMPORT: diese Datei importiert nur lib/time.ts. Geladen wird der
// Verlauf vom Aufrufer (lib/engines/state.ts einmal je Phase, sonst per
// getCoachMessages) — sonst zoege jeder Test dieses Moduls repo → db mit.

import { zonenTeile } from "./time";
import { ohneCodeMarker } from "./chatMarker";

/** Wie weit die proaktiven Pfade zurueckschauen. */
export const PROAKTIV_VERLAUF_STUNDEN = 24;

/** Obergrenze gegen einen aussergewoehnlich gespraechigen Tag. */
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
 * Die Nachrichten der letzten 24 Stunden, juengste zuletzt.
 *
 * Erwartet die Rohzeilen aus getCoachMessages (aufsteigend sortiert) und
 * filtert selbst auf das Zeitfenster — so kann der Aufrufer dieselbe
 * Abfrage fuer mehrere Zwecke benutzen.
 */
export function jungerVerlauf(zeilen: VerlaufsZeile[], jetzt: Date = new Date()): VerlaufsZeile[] {
  const grenze = jetzt.getTime() - PROAKTIV_VERLAUF_STUNDEN * 3600_000;
  return zeilen
    .filter((z) => {
      if (!z.content?.trim()) return false;
      const t = z.createdAt instanceof Date ? z.createdAt : new Date(z.createdAt);
      return Number.isFinite(t.getTime()) && t.getTime() >= grenze;
    })
    .slice(-MAX_NACHRICHTEN);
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
  const heute = zonenTeile(jetzt, tz).iso;
  if (zeilen.length === 0) {
    return `<letzte_wortwechsel>\nIhr habt in den letzten ${PROAKTIV_VERLAUF_STUNDEN} Stunden nicht miteinander geschrieben.\n</letzte_wortwechsel>`;
  }
  const rendered = zeilen.map((z) => {
    const t = z.createdAt instanceof Date ? z.createdAt : new Date(z.createdAt);
    const teile = zonenTeile(t, tz);
    const uhr = `${String(teile.hour).padStart(2, "0")}:${String(teile.minute).padStart(2, "0")}`;
    const wann = teile.iso === heute ? uhr : `gestern ${uhr}`;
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
