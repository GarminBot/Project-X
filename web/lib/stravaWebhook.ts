// Strava Push-Benachrichtigungen (Webhook Events API).
//
// WARUM: Bisher erfuhr die App nur durch Nachfragen (Polling) von einer neuen
// Aktivität — beim Öffnen des Dashboards oder durch den Aktivitäts-Cron.
// Nutzer-Feedback dazu war eindeutig: "ich möchte aber, dass ich die website
// eigentlich nicht einmal öffnen muss, sondern automatisch eine
// Telegramnachricht kommt, wenn ich eine Aktivität abgeschlossen habe."
// Mit einer Subscription meldet sich STRAVA von sich aus, sobald eine
// Aktivität hochgeladen wurde — Sekunden statt Minuten, und komplett
// unabhängig davon, ob irgendein Cron-Dienst gerade durchkommt.
//
// Das deckt auch Garmin-Trainings ab, solange Garmin automatisch zu Strava
// hochlädt (bei diesem Athleten nachweislich der Fall — jede Einheit liegt
// doppelt vor). Für Garmin selbst gibt es über die inoffizielle Anbindung
// keinen Push-Kanal.
//
// WICHTIG — eine Subscription gilt für die ANWENDUNG, nicht pro Athlet:
// Strava schickt Events für alle Athleten, die die App autorisiert haben. Die
// Zuordnung läuft über owner_id (= Strava-Athleten-ID), die beim Verbinden in
// connections.externalId landet (siehe app/api/connections/strava/callback).

import { publicAppUrl } from "./appUrl";
import { anbieterFetch } from "./anbieterFetch";

const SUBSCRIPTION_URL = "https://www.strava.com/api/v3/push_subscriptions";

export type StravaSubscription = { id: number; callback_url?: string; created_at?: string };

export function stravaCallbackUrl(): string {
  return `${publicAppUrl()}/api/webhooks/strava`;
}

// Eigenes Geheimnis wäre eine weitere Umgebungsvariable, die vergessen werden
// kann — deshalb bewusst CRON_SECRET wiederverwendet: es ist bereits gesetzt,
// serverseitig, und dient hier demselben Zweck (beweist, dass der Aufruf von
// uns veranlasst wurde). Ein eigener STRAVA_WEBHOOK_VERIFY_TOKEN hat Vorrang,
// falls jemand die beiden trennen möchte.
export function stravaVerifyToken(): string {
  // Bis zum 15.09.2026 gab es einen dritten Rueckfall, den festen Text
  // "ai-coach-verify" — ein oeffentlich lesbares Geheimnis, mit dem jeder den
  // Handshake bestehen konnte, sobald beide Variablen fehlten. Ohne Variable
  // gibt es jetzt keinen Token: der Handshake schlaegt fehl, sichtbar, statt
  // still mit einem geratenen Wert zu bestehen.
  return process.env.STRAVA_WEBHOOK_VERIFY_TOKEN || process.env.CRON_SECRET || "";
}

function credentials(): { client_id: string; client_secret: string } | null {
  const client_id = process.env.STRAVA_CLIENT_ID;
  const client_secret = process.env.STRAVA_CLIENT_SECRET;
  if (!client_id || !client_secret) return null;
  return { client_id, client_secret };
}

/** Nur Vorhandensein — die Hintergrund-Pruefung (lib/stravaRegistrierung.ts) braucht nie die Werte. */
export function stravaZugangVorhanden(): boolean {
  return credentials() !== null;
}

export async function listStravaSubscriptions(): Promise<StravaSubscription[]> {
  const creds = credentials();
  if (!creds) throw new Error("STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen.");
  const url = new URL(SUBSCRIPTION_URL);
  url.searchParams.set("client_id", creds.client_id);
  url.searchParams.set("client_secret", creds.client_secret);
  const res = await anbieterFetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Strava-Subscriptions konnten nicht gelesen werden (${res.status}): ${await res.text()}`);
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

// Strava erlaubt nur EINE Subscription pro Anwendung. Zeigt eine bestehende
// auf eine andere (z.B. alte) Adresse, muss sie erst weg — sonst lehnt Strava
// das Anlegen mit "already exists" ab.
export async function ensureStravaSubscription(): Promise<{ id: number; callbackUrl: string; recreated: boolean }> {
  const creds = credentials();
  if (!creds) throw new Error("STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen.");
  const callbackUrl = stravaCallbackUrl();
  if (callbackUrl.startsWith("http://localhost")) {
    throw new Error(
      "Die Rückruf-Adresse zeigt auf localhost — Strava muss sie aus dem Internet erreichen können. Setze APP_URL auf deine öffentliche Domain.",
    );
  }

  const existing = await listStravaSubscriptions();
  const match = existing.find((s) => s.callback_url === callbackUrl);
  if (match) return { id: match.id, callbackUrl, recreated: false };

  for (const stale of existing) {
    await deleteStravaSubscription(stale.id);
  }

  const body = new URLSearchParams({
    client_id: creds.client_id,
    client_secret: creds.client_secret,
    callback_url: callbackUrl,
    verify_token: stravaVerifyToken(),
  });
  const res = await anbieterFetch(SUBSCRIPTION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await res.text();
  if (!res.ok) {
    // Der häufigste Fall: Strava konnte die Callback-URL nicht validieren
    // (nicht erreichbar, falsches verify_token, zu langsame Antwort).
    throw new Error(`Strava hat die Anmeldung abgelehnt (${res.status}): ${text}`);
  }
  const data = JSON.parse(text) as { id: number };
  return { id: data.id, callbackUrl, recreated: existing.length > 0 };
}

export async function deleteStravaSubscription(id: number): Promise<void> {
  const creds = credentials();
  if (!creds) throw new Error("STRAVA_CLIENT_ID/STRAVA_CLIENT_SECRET fehlen.");
  const url = new URL(`${SUBSCRIPTION_URL}/${id}`);
  url.searchParams.set("client_id", creds.client_id);
  url.searchParams.set("client_secret", creds.client_secret);
  const res = await anbieterFetch(url, { method: "DELETE" });
  // 204 = geloescht. 404 = existiert nicht mehr, fuer uns dasselbe Ergebnis.
  if (!res.ok && res.status !== 404) {
    throw new Error(`Subscription ${id} konnte nicht geloescht werden (${res.status}): ${await res.text()}`);
  }
}
