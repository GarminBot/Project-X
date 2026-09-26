// Welche Anbieter verbunden und welche serverseitig ueberhaupt eingerichtet
// sind — EINE Auflösung fuer die Verbindungs-Karte im Chat (/coach) und den
// ersten Schritt der Einrichtung (/einrichten).
//
// "konfiguriert" heisst: die Zugangsdaten der App liegen als
// Umgebungsvariablen vor. Fehlen sie, waere ein Verbinden-Knopf eine
// Sackgasse ("provider not enabled") und wird gar nicht erst angeboten.

import type { VerbindungsStatus } from "@/components/ChatVerbindungen";
import { getConnections } from "./repo";
import { kanalVerbindbar, whatsappKonfiguriert } from "./messengerKanaele";

/**
 * `admin`: fuer WhatsApp vor der Freigabe (ANLEITUNG-WHATSAPP.md, Schritt 12)
 * — ein Admin darf es schon verknuepfen, um es zu testen.
 */
export async function verbindungsStatusFuer(userId: string, opts: { admin?: boolean } = {}): Promise<VerbindungsStatus> {
  const verbindungen = await getConnections(userId);
  const verbunden = new Set(verbindungen.map((c) => c.provider));
  const gesetzt = (...namen: string[]) => namen.every((n) => Boolean(process.env[n]));
  return {
    strava: { verbunden: verbunden.has("strava"), konfiguriert: gesetzt("STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET") },
    whoop: { verbunden: verbunden.has("whoop"), konfiguriert: gesetzt("WHOOP_CLIENT_ID", "WHOOP_CLIENT_SECRET") },
    oura: { verbunden: verbunden.has("oura"), konfiguriert: gesetzt("OURA_CLIENT_ID", "OURA_CLIENT_SECRET") },
    polar: { verbunden: verbunden.has("polar"), konfiguriert: gesetzt("POLAR_CLIENT_ID", "POLAR_CLIENT_SECRET") },
    suunto: { verbunden: verbunden.has("suunto"), konfiguriert: gesetzt("SUUNTO_CLIENT_ID", "SUUNTO_CLIENT_SECRET") },
    wahoo: { verbunden: verbunden.has("wahoo"), konfiguriert: gesetzt("WAHOO_CLIENT_ID", "WAHOO_CLIENT_SECRET") },
    google_health: {
      verbunden: verbunden.has("google_health"),
      konfiguriert: gesetzt("GOOGLE_HEALTH_CLIENT_ID", "GOOGLE_HEALTH_CLIENT_SECRET"),
    },
    google_calendar: {
      verbunden: verbunden.has("google_calendar"),
      konfiguriert: gesetzt("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
    },
    microsoft_calendar: {
      verbunden: verbunden.has("microsoft_calendar"),
      konfiguriert: gesetzt("MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"),
    },
    garmin: { verbunden: verbunden.has("garmin"), konfiguriert: true },
    // Kein API-Schluessel noetig — Login ueber E-Mail/Passwort, wie bei Garmin.
    zwift: { verbunden: verbunden.has("zwift"), konfiguriert: true },
    mywhoosh: { verbunden: verbunden.has("mywhoosh"), konfiguriert: true },
    apple_health: { verbunden: verbunden.has("apple_health"), konfiguriert: true },
    apple_calendar: { verbunden: verbunden.has("apple_calendar"), konfiguriert: true },
    telegram: { verbunden: verbunden.has("telegram"), konfiguriert: gesetzt("TELEGRAM_BOT_TOKEN"), verbindbar: true },
    // Die Karte im Chat laeuft im Browser und kennt die Umgebung nicht — die
    // Freigabe kommt deshalb fertig vom Server (lib/messengerKanaele.ts).
    whatsapp: {
      verbunden: verbunden.has("whatsapp"),
      konfiguriert: whatsappKonfiguriert(),
      verbindbar: kanalVerbindbar("whatsapp", opts),
    },
  };
}

/** Anzahl der verbundenen Datenquellen (Geraete und Apps, ohne Messenger und Kalender). */
export function verbundeneQuellen(status: VerbindungsStatus): string[] {
  const quellen = ["garmin", "strava", "whoop", "oura", "polar", "suunto", "wahoo", "zwift", "mywhoosh", "apple_health", "google_health"];
  return quellen.filter((q) => status[q]?.verbunden);
}
