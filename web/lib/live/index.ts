// Alle Live-Werkzeuge an einer Stelle (Phase 10).
//
// AUSGANGSLAGE: bei sechs von sieben abrufbaren Anbietern endete der Blick des
// Coachs am letzten Sync. Nur Garmin hatte ein Live-Werkzeug.
//
// ── WARUM ES ELF SIND UND NICHT ZWANZIG ────────────────────────────────────
//
// Der Auftrag nennt einen Korridor von 15-20 zusaetzlichen Werkzeugen. Das ist
// eine Obergrenze, kein Soll. Gebaut ist, was einen Wert liefert, den die
// Datenbank NICHT hat — Schuhkilometer, Strava-Zonen, WHOOPs Tages-Strain,
// Ouras Readiness-Bestandteile, Polars eigenes Lasturteil, Termine ueber das
// 21-Tage-Fenster hinaus. Bei elf war die Liste zu Ende; die naechsten
// Kandidaten waeren Wiederholungen dessen, was der Sync ohnehin ablegt.
//
// Zahlen aufzufuellen haette einen Preis: Anthropic nennt als Faustregel, dass
// die Treffsicherheit bei der Werkzeug-Auswahl ab 30-50 Werkzeugen leidet, und
// die wiederkehrende Stoerung dieses Projekts ist nicht "das Werkzeug fehlt",
// sondern "das Modell hat es nicht aufgerufen".
//
// ERHOEHEN geht jederzeit: Modul unter lib/live/ anlegen, in ALLE eintragen —
// Definition, Suchbegriffe und Ausfuehrung liegen dort beieinander.

import type Anthropic from "@anthropic-ai/sdk";
import { mitZugang, type LiveWerkzeug } from "./hilfe";
import { STRAVA_LIVE } from "./strava";
import { WHOOP_LIVE } from "./whoop";
import { OURA_LIVE } from "./oura";
import { POLAR_LIVE } from "./polar";
import { SUUNTO_LIVE } from "./suunto";
import { GOOGLE_HEALTH_LIVE } from "./googleHealth";
import { KALENDER_LIVE } from "./kalender";

const ALLE: LiveWerkzeug[] = [
  ...STRAVA_LIVE,
  ...WHOOP_LIVE,
  ...OURA_LIVE,
  ...POLAR_LIVE,
  ...SUUNTO_LIVE,
  ...GOOGLE_HEALTH_LIVE,
  ...KALENDER_LIVE,
];

const NACH_NAME = new Map(ALLE.map((w) => [w.definition.name, w]));

/** Die Definitionen — werden in ALLE_WERKZEUGE (lib/coachTools.ts) gespreadet. */
export const LIVE_TOOLS: Anthropic.Tool[] = ALLE.map((w) => w.definition);

/**
 * Welcher Anbieter muss verbunden sein, damit das Werkzeug etwas liefern kann?
 *
 * `null` heisst: haengt an keiner EINZELNEN Verbindung. Der Kalender ist der
 * Fall — ein Athlet kann ein ICS-Abo, einen CalDAV- und einen Google-Kalender
 * gleichzeitig haben, das Werkzeug holt seine Zugaenge selbst.
 *
 * Genutzt von coachTools(), um Werkzeuge fuer nicht verbundene Apps gar nicht
 * erst mitzuschicken.
 */
export const LIVE_PROVIDER: Record<string, string | null> = Object.fromEntries(
  ALLE.map((w) => [w.definition.name, w.provider ?? null]),
);

/** Suchbegriffe je Werkzeugname, fuer das Nachladen ueber die Tool-Suche. */
export const LIVE_SUCHBEGRIFFE: Record<string, string> = Object.fromEntries(
  ALLE.map((w) => [w.definition.name, w.suchbegriffe]),
);

/**
 * Ausfuehren — oder `null`, wenn der Name zu keinem Live-Werkzeug gehoert.
 *
 * `null` statt einer Fehlermeldung, damit der Dispatch in coachTools danach
 * weitersuchen kann, statt hier zu enden.
 */
export async function fuehreLiveWerkzeugAus(
  userId: string,
  name: string,
  input: unknown,
): Promise<string | null> {
  const w = NACH_NAME.get(name);
  if (!w) return null;
  return mitZugang(w, userId, (input ?? {}) as Record<string, unknown>);
}
