// Wettkaempfe im Kalender erkennen — regelbasiert, ohne Modellaufruf.
//
// WARUM DAS NOETIG IST: der Coach SIEHT den Kalender laengst, konnte daraus
// aber keinen Wettkampf machen. Drei Gruende, alle im Code belegt:
//   1. Der Sync holte nur 21 Tage (KALENDER_FENSTER_TAGE). Ein Marathon in
//      drei Monaten stand gar nicht erst in der Datenbank — und genau die
//      Wettkaempfe, die fuer die Planung zaehlen (A-Rennen mit Taper), stehen
//      Monate vorher im Kalender.
//   2. Titel sind pro Kalender abschaltbar und standardmaessig AUS. Ohne Titel
//      sieht der Coach "Sa 14:00-15:00 belegt" — daraus ist kein Wettkampf
//      erkennbar, egal wie gut das Modell ist.
//   3. Die Prompt-Regel sagte ausdruecklich das Gegenteil: "Frag nicht, was
//      ein Termin ist; plan um die belegte Zeit herum."
//
// ARBEITSTEILUNG WIE BEI DER REISE-ERKENNUNG (lib/engines/travel.ts): die
// Regel findet Kandidaten, der Coach fragt nach und traegt ein. Er soll NICHT
// selbst raten — und vor allem nie ungefragt eintragen: die Prioritaet (A/B/C)
// entscheidet ueber Taper und Jahresaufbau, das ist eine Entscheidung des
// Athleten, keine Ableitung aus einem Termintitel.

import type { Sport } from "../framework";

/**
 * Wie weit voraus nach Wettkaempfen gesucht wird.
 *
 * Bewusst viel weiter als die 21 Tage des normalen Kalenderblocks: ein
 * Zieltermin, der die Jahresplanung traegt, steht typischerweise ein halbes
 * Jahr vorher im Kalender. Gespeichert wird davon aber NICHT der ganze
 * Kalender — nur die Treffer (siehe lib/calendar/sync.ts).
 */
export const WETTKAMPF_FENSTER_TAGE = 400;

/**
 * Identitaet einer Veranstaltung: Datum + normalisierter Name.
 *
 * BEWUSST STRENGER als `nurNeue` weiter unten, das nur ueber das DATUM
 * entdoppelt — die Kostenfunktion ist umgekehrt. Ein verfehlter VORSCHLAG
 * kostet eine Zeile Text; eine falsche UEBERNAHME stempelt eine Kalender-
 * Herkunft auf eine fremde Zeile und macht sie damit fuer Regel 3 loeschbar.
 * Falsch ist destruktiv, verpasst ist nur laestig.
 *
 * Umlaute werden AUSGESCHRIEBEN, bevor die Diakritika fallen: NFKD macht aus
 * "Tägerig" sonst "tagerig", aus "Taegerig" aber "taegerig" — und genau diese
 * beiden Schreibweisen stehen im Bestand nebeneinander (ICS-Feed gegen
 * getippten Namen). Interpunktion wird zusammengefasst, damit "FC A - FC B"
 * und "FC A – FC B" (Halbgeviertstrich) denselben Schluessel ergeben.
 */
export function wettkampfSchluessel(datum: string, name: string): string {
  const n = name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${datum}|${n}`;
}

export type WettkampfKandidat = {
  /** Titel des Termins, so wie er im Kalender steht. */
  name: string;
  /** ISO-Tag. */
  datum: string;
  /** Letzter Tag bei mehrtaegigen Veranstaltungen, sonst gleich `datum`. */
  endDatum: string;
  /** Was den Ausschlag gab — geht in den Kontext, damit der Coach es begruenden kann. */
  signal: string;
  /** Sportart, falls aus dem Titel ableitbar. Sonst null — dann fragt der Coach. */
  sport: Sport | null;
  /** "sicher" = eindeutiges Wettkampfwort, "moeglich" = nur ein schwaches Signal. */
  sicherheit: "sicher" | "moeglich";
};

export type WettkampfTermin = {
  title: string | null;
  startDate: string;
  endDate: string;
  allDay: boolean;
};

/**
 * Eindeutige Wettkampfwoerter. Ein Treffer hier reicht.
 *
 * Deutsche Komposita: die Laengenregel ist dieselbe wie bei der
 * Reise-Erkennung — ab 6 Zeichen darf der Begriff mitten im Wort stehen
 * ("Stadtlauf", "Firmenlauf"), darunter braucht es eine Wortgrenze vorne,
 * sonst faengt "cup" auch "Kupfer" und "run" auch "Grundlage".
 */
const STARK: { muster: RegExp; sport: Sport | null; label: string }[] = [
  { muster: /marathon/i, sport: "laufsport", label: "Marathon" },
  { muster: /halbmarathon|\bhm\b/i, sport: "laufsport", label: "Halbmarathon" },
  { muster: /triathlon|ironman|\b70\.3\b/i, sport: "triathlon", label: "Triathlon" },
  { muster: /duathlon|aquathlon/i, sport: "triathlon", label: "Multisport" },
  { muster: /hyrox/i, sport: "hyrox", label: "Hyrox" },
  { muster: /\bwettkampf|wettkämpfe/i, sport: null, label: "Wettkampf" },
  { muster: /\brennen\b|\brace\b/i, sport: null, label: "Rennen" },
  { muster: /meisterschaft|championship/i, sport: null, label: "Meisterschaft" },
  { muster: /gran ?fondo|granfondo/i, sport: "radsport", label: "Radmarathon" },
  { muster: /\bzeitfahren\b|time ?trial/i, sport: "radsport", label: "Zeitfahren" },
  { muster: /crosslauf|traillauf|trailrun|ultratrail|\bultra\b/i, sport: "laufsport", label: "Trail/Ultra" },
  { muster: /regatta/i, sport: null, label: "Regatta" },
  { muster: /\bturnier\b|tournament/i, sport: null, label: "Turnier" },
  { muster: /motocross|\bmx\b.{0,12}(rennen|race|lauf)/i, sport: "mx", label: "Motocross-Rennen" },
  { muster: /volkslauf|stadtlauf|firmenlauf|silvesterlauf|berglauf/i, sport: "laufsport", label: "Laufveranstaltung" },
];

/**
 * Schwache Signale: allein KEIN Wettkampf, aber zusammen mit einer
 * Distanzangabe oder einem Startzeit-Hinweis schon.
 *
 * "Lauf" allein ist der haeufigste Fehlalarm ueberhaupt — jeder eigene
 * Trainingseintrag heisst so.
 */
const SCHWACH: { muster: RegExp; sport: Sport | null; label: string }[] = [
  { muster: /\blauf\b|\brun\b/i, sport: "laufsport", label: "Lauf" },
  // "cup" nur HINTEN begrenzt, nicht vorne: im Deutschen steht es fast immer
  // als Kompositum ("Neujahrscup", "Weltcup"). Mit \b vorne wurde genau der
  // haeufigste Fall nicht gefunden — beim Testen aufgefallen. Das Risiko ist
  // klein, weil dieses Signal ohnehin eine Distanzangabe daneben braucht.
  { muster: /cup\b|\bchallenge\b/i, sport: null, label: "Cup" },
  { muster: /\bstart\b|startnummer|startzeit/i, sport: null, label: "Start" },
  { muster: /\bmatch\b|\bspiel\b/i, sport: "fussball", label: "Spiel" },
];

/** Distanzangabe im Titel ("10 km", "21.1K", "5k") — starkes Zusatzsignal. */
const DISTANZ = /\b\d{1,3}([.,]\d)?\s?(km|k)\b/i;

/**
 * Woerter, die einen Treffer AUSSCHLIESSEN.
 *
 * Ohne die faengt "Anmeldung Marathon" oder "Marathon schauen" als Wettkampf —
 * beides sind Termine ueber einen Wettkampf, nicht der Wettkampf selbst.
 */
const AUSSCHLUSS =
  /anmeldung|anmelden|registrier|nachmeldung|startnummer.{0,10}abhol|zuschau|schauen|tv\b|übertragung|uebertragung|besprechung|meeting|planung|absage|abgesagt|verschoben|training(?!slager)|\btraining\b/i;

/**
 * Woerter, die den Termin als EIGENES TRAINING ausweisen.
 *
 * Beim Testen aufgefallen und der wichtigste Fehlalarm ueberhaupt: "Lauf 10 km
 * locker" wurde als Wettkampf vorgeschlagen, weil Laufwort + Distanzangabe die
 * schwache Regel erfuellen. Genau so heissen aber die eigenen Eintraege im
 * Kalender eines Athleten — und ein Coach, der jeden Trainingslauf als
 * Wettkampf anbietet, wird nach dem zweiten Mal ignoriert.
 *
 * Wirkt NUR auf die schwachen Signale. Ein "Marathon" bleibt ein Marathon,
 * auch wenn "locker" danebensteht.
 */
const TRAININGSMARKER =
  /\blocker\b|\bruhig\b|\beasy\b|\bga1\b|\bga2\b|\bz[1-5]\b|zone ?[1-5]|intervall|\btempo\b|wiederhol|regeneration|\brekom\b|dauerlauf|longrun|long run|shakeout|ausrollen|einlaufen|\bwarm ?up\b/i;

/** Titel enthaelt das Muster. */
function trifft(titel: string, muster: RegExp): boolean {
  return muster.test(titel);
}

export function erkenneWettkaempfe(termine: WettkampfTermin[]): WettkampfKandidat[] {
  const gefunden: WettkampfKandidat[] = [];

  for (const t of termine) {
    const titel = (t.title ?? "").trim();
    // OHNE TITEL GEHT GAR NICHTS. Das ist kein Mangel der Erkennung, sondern
    // die Folge der Titel-Freigabe pro Kalender — und der Athlet erfaehrt es
    // auf /verbindungen, statt sich zu wundern, warum nichts gefunden wird.
    if (titel.length < 3) continue;
    if (AUSSCHLUSS.test(titel)) continue;

    // NICHT der erste Treffer, sondern der aussagekraeftigste: bei
    // "Zeitfahren Kantonalmeisterschaft" passen beide Muster, und `.find()`
    // nahm "Meisterschaft" (ohne Sportart), weil es in der Liste weiter oben
    // steht. Ein Treffer MIT Sportart ist immer der spezifischere — der
    // Coach muss dann nicht mehr nachfragen, welche Sportart gemeint ist.
    const starkeTreffer = STARK.filter((s) => trifft(titel, s.muster));
    const stark = starkeTreffer.find((s) => s.sport != null) ?? starkeTreffer[0];
    if (stark) {
      gefunden.push({
        name: titel,
        datum: t.startDate,
        endDatum: t.endDate,
        signal: stark.label,
        sport: stark.sport,
        sicherheit: "sicher",
      });
      continue;
    }

    // Schwaches Signal + Distanz reicht — ausser der Titel weist den Termin
    // als eigenes Training aus. "Lauf 10 km locker" ist kein Wettkampf.
    const schwach = SCHWACH.find((s) => trifft(titel, s.muster));
    if (schwach && DISTANZ.test(titel) && !TRAININGSMARKER.test(titel)) {
      gefunden.push({
        name: titel,
        datum: t.startDate,
        endDatum: t.endDate,
        signal: `${schwach.label} mit Distanzangabe`,
        sport: schwach.sport,
        sicherheit: "moeglich",
      });
    }
  }

  // Nach Datum, und pro Tag nur EINEN Eintrag: eine Veranstaltung steht oft
  // mehrfach im Kalender (Anreise, Startblock, Siegerehrung).
  const proTag = new Map<string, WettkampfKandidat>();
  for (const k of gefunden.sort((a, b) => (a.sicherheit === b.sicherheit ? 0 : a.sicherheit === "sicher" ? -1 : 1))) {
    if (!proTag.has(k.datum)) proTag.set(k.datum, k);
  }
  return [...proTag.values()].sort((a, b) => a.datum.localeCompare(b.datum));
}

/**
 * Wie ein Kandidat aus der DATENBANK zurueckkommt.
 *
 * Bewusst lockerer als `WettkampfKandidat`: der Wert steht als jsonb in der
 * Spalte, und was dort steht, ist zur Laufzeit ungeprueft — eine aeltere
 * Fassung, ein manueller Eingriff, ein umbenannter Sportart-Schluessel. Ihn
 * als `Sport` zu deklarieren waere eine Behauptung ueber fremde Daten. Fuer
 * Entdoppeln und Anzeige reicht der lose Typ vollstaendig.
 */
export type GespeicherterKandidat = {
  name: string;
  datum: string;
  endDatum: string;
  signal: string;
  sport: string | null;
  sicherheit: string;
};

/**
 * Kandidaten, die noch NICHT als Wettkampf hinterlegt sind.
 *
 * Verglichen wird ueber das Datum, nicht ueber den Namen: derselbe Wettkampf
 * heisst im Kalender "Zuerich Marathon 2026" und in der App vielleicht nur
 * "Zuerich" — ueber den Namen wuerde er endlos erneut vorgeschlagen.
 */
export function nurNeue<T extends { datum: string }>(kandidaten: T[], vorhandene: { date: string }[]): T[] {
  const belegt = new Set(vorhandene.map((r) => r.date));
  return kandidaten.filter((k) => !belegt.has(k.datum));
}

/** Kurzer Kontextblock. Leer, wenn es nichts vorzuschlagen gibt. */
export function renderWettkampfKandidaten(kandidaten: GespeicherterKandidat[]): string {
  if (kandidaten.length === 0) return "";
  const zeilen = kandidaten
    .slice(0, 5)
    .map((k) => {
      const zeitraum = k.endDatum !== k.datum ? `${k.datum} bis ${k.endDatum}` : k.datum;
      return `- ${zeitraum}: "${k.name}" (${k.signal}${k.sport ? `, vermutlich ${k.sport}` : ""}${k.sicherheit === "moeglich" ? ", unsicher" : ""})`;
    })
    .join("\n");
  return `## Moegliche Wettkaempfe im Kalender\nNoch NICHT als Wettkampf hinterlegt — deshalb wirken Taper und Jahresaufbau dafuer nicht:\n${zeilen}`;
}

/**
 * Welcher Wettkampf des Tages IST dieser Kalendertermin?
 *
 * Zuerst ueber die Herkunft (races.source_event_id + source_calendar_id, vom
 * Wettkampfkalender gesetzt), sonst ueber Tag und Name — fuer Wettkaempfe, die
 * von Hand eingetragen wurden, waehrend derselbe Termin im Kalender steht.
 * Ein Trainingslager ist kein Wettkampf und wird nie zugeordnet.
 *
 * Gebraucht von der Tagesachse: ein Termin, der ein Wettkampf aus dem
 * Programm ist, wird dort wie der Wettkampf gezeigt und nicht als fremde
 * Belegung neben die Einheit gelegt.
 */
export function wettkampfZuKalendertermin<
  R extends { date: string; name: string; kind?: string | null; sourceCalendarId?: string | null; sourceEventId?: string | null },
>(rennen: R[], termin: { calendarId: string; externalId: string; title: string | null }, datum: string): R | null {
  const heute = rennen.filter((r) => r.date === datum && r.kind !== "trainingslager");
  return (
    heute.find((r) => r.sourceEventId != null && r.sourceEventId === termin.externalId && r.sourceCalendarId === termin.calendarId) ??
    heute.find((r) => termin.title != null && wettkampfSchluessel(datum, r.name) === wettkampfSchluessel(datum, termin.title)) ??
    null
  );
}
