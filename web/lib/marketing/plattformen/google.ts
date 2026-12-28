// Google Ads (REST): Werbekosten lesen und Conversions zurueckmelden.
//
// ── ZUGANG ─────────────────────────────────────────────────────────────────
//
// Seit dem 09.09.2026 haengt die Zugriffsstufe der Ads-API am Google-Cloud-
// Projekt, nicht mehr am Developer-Token. Die Stufe „Explorer“ erlaubt ohne
// Antrag 2'880 Operationen am Tag auf echten Konten — fuer ein Konto mit ein
// paar Kampagnen reicht das um ein Vielfaches. Der Developer-Token wird noch
// mitgeschickt, wenn er gesetzt ist (GOOGLE_ADS_DEVELOPER_TOKEN); Google
// ignoriert ihn derzeit.
//
// OAuth-Client: MARKETING_GOOGLE_CLIENT_ID / MARKETING_GOOGLE_CLIENT_SECRET
// (eigenes Cloud-Projekt „Sniixx Marketing“, nicht das des Kalenders: die
// Zugriffsstufe gehoert zum Projekt). Der Refresh-Token liegt verschluesselt
// in lib/marketing/zugaenge.ts.
//
// ── VERSION ────────────────────────────────────────────────────────────────
//
// v25 (Juli 2026, Sunset August 2027). Google veroeffentlicht seit 2026
// monatlich; wer hochzieht, prueft die Release Notes auf geaenderte Felder.
//
// ── NICHT GEGEN EIN ECHTES KONTO GEPRUEFT ──────────────────────────────────
//
// Gebaut nach der offiziellen REST-Doku, getestet gegen aufgezeichnete
// Antworten (tests/marketingPlattformen.test.mjs). Der erste echte Lauf
// passiert, wenn du das Konto verbindest.
//
// Kampagnen anlegen oder aendern kann dieser Adapter nicht: das gehoerte zum
// Marketing-Team, das seit dem 28.12.2026 ausserhalb der App laeuft.

import { holeJson } from "./netz";
import { geheimnis, NichtVerbunden } from "../zugaenge";
import type { MarketingEinstellungen } from "../einstellungen";

export const GOOGLE_ADS_VERSION = process.env.GOOGLE_ADS_API_VERSION || "v25";
const ADS = () => `https://googleads.googleapis.com/${GOOGLE_ADS_VERSION}`;
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/adwords"];

export function googleClient(): { id: string; secret: string } | null {
  const id = process.env.MARKETING_GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.MARKETING_GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

// Das Zugangs-Token (eine Stunde gueltig) im Modulscope, bewusst: ein Takt
// ruft die Google-Ads-API mehrmals hintereinander, und jedes Mal ein neues
// Token zu holen kostet einen Rundlauf. Gilt nur in der warmen Instanz; eine
// kalte holt sich ein frisches aus dem Refresh-Token in der Datenbank (Google
// erneuert hier — anders als WHOOP — nicht einweg, zwei Instanzen stoeren
// sich also nicht). Das Token verlaesst den Prozess nie.
let tokenCache: { token: string; bis: number } | null = null;

export function vergissGoogleToken(): void {
  tokenCache = null;
}

async function zugangsToken(): Promise<string> {
  if (tokenCache && tokenCache.bis > Date.now() + 60_000) return tokenCache.token;
  const refresh = await geheimnis("google");
  const client = googleClient();
  if (!refresh || !client) throw new NichtVerbunden("Google");
  const r = await holeJson<{ access_token: string; expires_in: number }>("Google OAuth", "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, refresh_token: refresh, grant_type: "refresh_token" }).toString(),
  });
  tokenCache = { token: r.access_token, bis: Date.now() + (r.expires_in ?? 3600) * 1000 };
  return r.access_token;
}

const ohneStriche = (id: string | undefined) => (id ?? "").replace(/\D/g, "");

type Konto = { kunde: string; manager: string };

function konto(e: Pick<MarketingEinstellungen, "konten">): Konto {
  const kunde = ohneStriche(e.konten.googleAdsKunde);
  if (!kunde) throw new NichtVerbunden("Google Ads (Kundennummer fehlt in den Einstellungen)");
  return { kunde, manager: ohneStriche(e.konten.googleAdsManager) };
}

async function kopf(k: Konto): Promise<Record<string, string>> {
  const h: Record<string, string> = { authorization: `Bearer ${await zugangsToken()}`, "content-type": "application/json" };
  const dev = process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim();
  if (dev) h["developer-token"] = dev;
  if (k.manager) h["login-customer-id"] = k.manager;
  return h;
}

/** GAQL-Abfrage mit allen Seiten. */
export async function gaql<T = Record<string, unknown>>(e: Pick<MarketingEinstellungen, "konten">, query: string): Promise<T[]> {
  const k = konto(e);
  const raus: T[] = [];
  let seite: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await holeJson<{ results?: T[]; nextPageToken?: string }>("Google Ads", `${ADS()}/customers/${k.kunde}/googleAds:search`, {
      method: "POST",
      headers: await kopf(k),
      body: JSON.stringify({ query, ...(seite ? { pageToken: seite } : {}) }),
    });
    raus.push(...(r.results ?? []));
    if (!r.nextPageToken) break;
    seite = r.nextPageToken;
  }
  return raus;
}

const zahl = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0) || 0;
const microsZuRappen = (m: unknown) => Math.round(zahl(m) / 10_000);

export type GoogleKostenTag = { datum: string; kampagneId: string; kampagneName: string; kostenRappen: number; klicks: number; impressionen: number; conversions: number };

/** Kosten je Tag und Kampagne — fuer marketing_kosten. */
export async function googleKostenTage(e: Pick<MarketingEinstellungen, "konten">, von: string, bis: string): Promise<GoogleKostenTag[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(von) || !/^\d{4}-\d{2}-\d{2}$/.test(bis)) throw new Error("Datum im Format JJJJ-MM-TT");
  type Z = { campaign?: { id?: string; name?: string }; metrics?: Record<string, unknown>; segments?: { date?: string } };
  const zeilen = await gaql<Z>(
    e,
    `SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${von}' AND '${bis}'`,
  );
  return zeilen.map((z) => ({
    datum: z.segments?.date ?? von,
    kampagneId: String(z.campaign?.id ?? ""),
    kampagneName: z.campaign?.name ?? "",
    kostenRappen: microsZuRappen(z.metrics?.costMicros),
    klicks: zahl(z.metrics?.clicks),
    impressionen: zahl(z.metrics?.impressions),
    conversions: zahl(z.metrics?.conversions),
  }));
}

/** Datum mit Zeitzonen-Versatz, wie die Ads-API es verlangt: "2026-10-09 14:03:00+02:00". */
export function adsZeit(d: Date, zone = "Europe/Zurich"): string {
  const teile = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const versatz = (teile.timeZoneName as string).replace("GMT", "") || "+00:00";
  return `${teile.year}-${teile.month}-${teile.day} ${teile.hour}:${teile.minute}:${teile.second}${versatz}`;
}

export type KlickConversion = {
  schluessel: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  aktion: string;
  zeit: Date;
  wertChf?: number;
};

/**
 * Meldet Conversions mit Klick-ID — immer mit `adUserData: GRANTED`, weil nur
 * Konten mit Haekchen hier ankommen (lib/marketing/herkunftRepo.ts). Keine
 * IP-Adresse: Google verbietet IP-Abgleich fuer die Schweiz ohnehin.
 * Liefert je Schluessel ok oder den Fehler der Plattform.
 */
export async function googleConversionsHochladen(e: Pick<MarketingEinstellungen, "konten">, liste: KlickConversion[]): Promise<Map<string, string | null>> {
  const k = konto(e);
  const conversions = liste.map((c) => ({
    ...(c.gclid ? { gclid: c.gclid } : c.gbraid ? { gbraid: c.gbraid } : { wbraid: c.wbraid }),
    conversionAction: `customers/${k.kunde}/conversionActions/${ohneStriche(c.aktion)}`,
    conversionDateTime: adsZeit(c.zeit),
    ...(c.wertChf !== undefined ? { conversionValue: c.wertChf, currencyCode: "CHF" } : {}),
    orderId: c.schluessel.slice(0, 64),
    consent: { adUserData: "GRANTED" },
  }));
  const r = await holeJson<{ partialFailureError?: { details?: { errors?: { location?: { fieldPathElements?: { index?: number }[] }; message?: string }[] }[] } }>(
    "Google Ads",
    `${ADS()}/customers/${k.kunde}:uploadClickConversions`,
    { method: "POST", headers: await kopf(k), body: JSON.stringify({ conversions, partialFailure: true }) },
  );
  const ergebnis = new Map<string, string | null>(liste.map((c) => [c.schluessel, null]));
  for (const d of r.partialFailureError?.details ?? []) {
    for (const f of d.errors ?? []) {
      const i = f.location?.fieldPathElements?.find((x) => typeof x.index === "number")?.index;
      if (typeof i === "number" && liste[i]) ergebnis.set(liste[i].schluessel, f.message ?? "abgelehnt");
    }
  }
  return ergebnis;
}
