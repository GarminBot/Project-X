// Google: Ads (REST) und Search Console — ein OAuth-Zugang fuer beide.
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
// passiert, wenn du das Konto verbindest — und dann mit Stufe 1, also nur
// nach deinem Ja.

import { holeJson, PlattformFehler } from "./netz";
import { geheimnis, NichtVerbunden } from "../zugaenge";
import type { MarketingEinstellungen } from "../einstellungen";

export const GOOGLE_ADS_VERSION = process.env.GOOGLE_ADS_API_VERSION || "v25";
const ADS = () => `https://googleads.googleapis.com/${GOOGLE_ADS_VERSION}`;
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/webmasters.readonly"];

/** Schweiz und Deutsch als Konstanten der Ads-API. */
export const GEO_SCHWEIZ = "geoTargetConstants/2756";
export const SPRACHE_DEUTSCH = "languageConstants/1001";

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

async function mutate(e: Pick<MarketingEinstellungen, "konten">, dienst: string, operations: unknown[]): Promise<string[]> {
  const k = konto(e);
  const r = await holeJson<{ results?: { resourceName: string }[] }>("Google Ads", `${ADS()}/customers/${k.kunde}/${dienst}:mutate`, {
    method: "POST",
    headers: await kopf(k),
    body: JSON.stringify({ operations }),
  });
  return (r.results ?? []).map((x) => x.resourceName);
}

const zahl = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0) || 0;
const microsZuRappen = (m: unknown) => Math.round(zahl(m) / 10_000);
const rappenZuMicros = (r: number) => String(Math.round(r) * 10_000);
const id = (resource: string) => resource.split("/").pop() ?? resource;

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

export type GoogleKampagne = {
  id: string;
  name: string;
  status: string;
  tagesbudgetRappen: number;
  budgetResource: string;
  kosten30Rappen: number;
  klicks30: number;
  impressionen30: number;
  conversions30: number;
  anzeigengruppen: { id: string; name: string; status: string }[];
};

export async function googleKampagnen(e: Pick<MarketingEinstellungen, "konten">): Promise<GoogleKampagne[]> {
  type Z = { campaign?: { id?: string; name?: string; status?: string }; campaignBudget?: { amountMicros?: string; resourceName?: string }; metrics?: Record<string, unknown> };
  const kampagnen = await gaql<Z>(
    e,
    "SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros, campaign_budget.resource_name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM campaign WHERE campaign.status != 'REMOVED' AND segments.date DURING LAST_30_DAYS",
  );
  type G = { adGroup?: { id?: string; name?: string; status?: string }; campaign?: { id?: string } };
  const gruppen = await gaql<G>(e, "SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group WHERE ad_group.status != 'REMOVED'");
  const map = new Map<string, GoogleKampagne>();
  for (const z of kampagnen) {
    const kid = String(z.campaign?.id ?? "");
    const k = map.get(kid) ?? {
      id: kid,
      name: z.campaign?.name ?? "",
      status: z.campaign?.status ?? "",
      tagesbudgetRappen: microsZuRappen(z.campaignBudget?.amountMicros),
      budgetResource: z.campaignBudget?.resourceName ?? "",
      kosten30Rappen: 0,
      klicks30: 0,
      impressionen30: 0,
      conversions30: 0,
      anzeigengruppen: [],
    };
    k.kosten30Rappen += microsZuRappen(z.metrics?.costMicros);
    k.klicks30 += zahl(z.metrics?.clicks);
    k.impressionen30 += zahl(z.metrics?.impressions);
    k.conversions30 += zahl(z.metrics?.conversions);
    map.set(kid, k);
  }
  for (const g of gruppen) {
    const k = map.get(String(g.campaign?.id ?? ""));
    if (k) k.anzeigengruppen.push({ id: String(g.adGroup?.id ?? ""), name: g.adGroup?.name ?? "", status: g.adGroup?.status ?? "" });
  }
  return [...map.values()];
}

export async function googleSuchbegriffe(e: Pick<MarketingEinstellungen, "konten">): Promise<{ begriff: string; kampagneId: string; klicks: number; kostenRappen: number; conversions: number }[]> {
  type Z = { searchTermView?: { searchTerm?: string }; campaign?: { id?: string }; metrics?: Record<string, unknown> };
  const z = await gaql<Z>(
    e,
    "SELECT search_term_view.search_term, campaign.id, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date DURING LAST_30_DAYS ORDER BY metrics.cost_micros DESC LIMIT 100",
  );
  return z.map((x) => ({
    begriff: x.searchTermView?.searchTerm ?? "",
    kampagneId: String(x.campaign?.id ?? ""),
    klicks: zahl(x.metrics?.clicks),
    kostenRappen: microsZuRappen(x.metrics?.costMicros),
    conversions: zahl(x.metrics?.conversions),
  }));
}

export async function googleKeywordIdeen(e: Pick<MarketingEinstellungen, "konten">, saat: string[]): Promise<{ begriff: string; suchenProMonat: number; wettbewerb: string; gebotVonRappen: number; gebotBisRappen: number }[]> {
  const k = konto(e);
  const r = await holeJson<{ results?: { text?: string; keywordIdeaMetrics?: Record<string, unknown> }[] }>("Google Ads", `${ADS()}/customers/${k.kunde}:generateKeywordIdeas`, {
    method: "POST",
    headers: await kopf(k),
    body: JSON.stringify({
      language: SPRACHE_DEUTSCH,
      geoTargetConstants: [GEO_SCHWEIZ],
      keywordPlanNetwork: "GOOGLE_SEARCH",
      keywordSeed: { keywords: saat.slice(0, 20) },
    }),
  });
  return (r.results ?? []).slice(0, 60).map((x) => ({
    begriff: x.text ?? "",
    suchenProMonat: zahl(x.keywordIdeaMetrics?.avgMonthlySearches),
    wettbewerb: String(x.keywordIdeaMetrics?.competition ?? ""),
    gebotVonRappen: microsZuRappen(x.keywordIdeaMetrics?.lowTopOfPageBidMicros),
    gebotBisRappen: microsZuRappen(x.keywordIdeaMetrics?.highTopOfPageBidMicros),
  }));
}

async function budgetVon(e: Pick<MarketingEinstellungen, "konten">, kampagneId: string): Promise<{ resource: string; rappen: number }> {
  if (!/^\d+$/.test(kampagneId)) throw new Error(`Ungueltige Kampagnen-ID ${kampagneId}`);
  type Z = { campaignBudget?: { resourceName?: string; amountMicros?: string } };
  const [z] = await gaql<Z>(e, `SELECT campaign_budget.resource_name, campaign_budget.amount_micros FROM campaign WHERE campaign.id = ${kampagneId}`);
  if (!z?.campaignBudget?.resourceName) throw new PlattformFehler("Google Ads", 404, `Kampagne ${kampagneId} nicht gefunden`);
  return { resource: z.campaignBudget.resourceName, rappen: microsZuRappen(z.campaignBudget.amountMicros) };
}

/** Das aktuelle Tagesbudget — fuer die Tempo-Regel, bevor eine Aenderung vorgeschlagen wird. */
export async function googleTagesbudget(e: Pick<MarketingEinstellungen, "konten">, kampagneId: string): Promise<number> {
  return (await budgetVon(e, kampagneId)).rappen;
}

export async function googleBudgetSetzen(e: Pick<MarketingEinstellungen, "konten">, kampagneId: string, rappen: number) {
  const alt = await budgetVon(e, kampagneId);
  await mutate(e, "campaignBudgets", [{ update: { resourceName: alt.resource, amountMicros: rappenZuMicros(rappen) }, updateMask: "amountMicros" }]);
  return { ergebnis: { kampagneId, vorherRappen: alt.rappen, jetztRappen: rappen }, rueckgaengig: { typ: "google.budget", kampagneId, rappen: alt.rappen } };
}

export async function googleStatusSetzen(e: Pick<MarketingEinstellungen, "konten">, kampagneId: string, status: "PAUSED" | "ENABLED") {
  const k = konto(e);
  if (!/^\d+$/.test(kampagneId)) throw new Error(`Ungueltige Kampagnen-ID ${kampagneId}`);
  await mutate(e, "campaigns", [{ update: { resourceName: `customers/${k.kunde}/campaigns/${kampagneId}`, status }, updateMask: "status" }]);
  return { ergebnis: { kampagneId, status }, rueckgaengig: { typ: "google.status", kampagneId, status: status === "PAUSED" ? "ENABLED" : "PAUSED" } };
}

export async function googleAusschluesse(e: Pick<MarketingEinstellungen, "konten">, kampagneId: string, begriffe: string[]) {
  const k = konto(e);
  const kampagne = `customers/${k.kunde}/campaigns/${kampagneId}`;
  const r = await mutate(
    e,
    "campaignCriteria",
    begriffe.map((text) => ({ create: { campaign: kampagne, negative: true, keyword: { text, matchType: "PHRASE" } } })),
  );
  return { ergebnis: { kampagneId, begriffe: begriffe.length }, rueckgaengig: { typ: "google.kriterien-entfernen", ressourcen: r } };
}

const matchTyp = (art: string) => (art === "genau" ? "EXACT" : "PHRASE");

export async function googleSuchbegriffeHinzufuegen(e: Pick<MarketingEinstellungen, "konten">, anzeigengruppeId: string, begriffe: { text: string; art: string }[]) {
  const k = konto(e);
  const gruppe = `customers/${k.kunde}/adGroups/${anzeigengruppeId}`;
  const r = await mutate(
    e,
    "adGroupCriteria",
    begriffe.map((b) => ({ create: { adGroup: gruppe, status: "ENABLED", keyword: { text: b.text, matchType: matchTyp(b.art) } } })),
  );
  return { ergebnis: { anzeigengruppeId, begriffe: r.length }, rueckgaengig: { typ: "google.anzeigengruppen-kriterien-entfernen", ressourcen: r } };
}

export async function googleAnzeigeAnlegen(e: Pick<MarketingEinstellungen, "konten">, anzeigengruppeId: string, titel: string[], beschreibungen: string[], url: string) {
  const k = konto(e);
  const [r] = await mutate(e, "adGroupAds", [
    {
      create: {
        adGroup: `customers/${k.kunde}/adGroups/${anzeigengruppeId}`,
        status: "ENABLED",
        ad: { finalUrls: [url], responsiveSearchAd: { headlines: titel.map((text) => ({ text })), descriptions: beschreibungen.map((text) => ({ text })) } },
      },
    },
  ]);
  return { ergebnis: { anzeige: r }, rueckgaengig: { typ: "google.anzeige-pausieren", ressource: r } };
}

/**
 * Eine Suchkampagne von Grund auf: Budget → Kampagne (Suche, manueller CPC,
 * nur Google-Suche, Schweiz, Deutsch) → Anzeigengruppe mit Hoechstgebot →
 * Suchbegriffe, Ausschluesse, Anzeige.
 *
 * Manueller CPC mit Hoechstgebot statt „Conversions maximieren“: ohne
 * Conversion-Daten hat Googles Gebotsstrategie nichts zu lernen, und das
 * Hoechstgebot ist die einzige harte Grenze pro Klick, die sich aus der
 * Rechnung (AUFTRAG Abschnitt 2) ableiten laesst.
 *
 * Scheitert ein Schritt nach der Kampagne, bleibt sie PAUSIERT stehen statt
 * halbfertig Geld auszugeben (sie wird erst am Schluss eingeschaltet).
 */
export async function googleKampagneAnlegen(
  e: Pick<MarketingEinstellungen, "konten">,
  n: {
    name: string;
    tagesbudgetChf: number;
    maxCpcChf: number;
    suchbegriffe: { text: string; art: string }[];
    ausschluesse: string[];
    titel: string[];
    beschreibungen: string[];
    url: string;
  },
) {
  const k = konto(e);
  const [budget] = await mutate(e, "campaignBudgets", [
    { create: { name: `${n.name} · Budget · ${Date.now()}`, amountMicros: rappenZuMicros(Math.round(n.tagesbudgetChf * 100)), deliveryMethod: "STANDARD", explicitlyShared: false } },
  ]);
  const [kampagne] = await mutate(e, "campaigns", [
    {
      create: {
        name: n.name,
        status: "PAUSED",
        advertisingChannelType: "SEARCH",
        campaignBudget: budget,
        manualCpc: {},
        networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
        geoTargetTypeSetting: { positiveGeoTargetType: "PRESENCE", negativeGeoTargetType: "PRESENCE" },
        containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
      },
    },
  ]);
  await mutate(e, "campaignCriteria", [
    { create: { campaign: kampagne, location: { geoTargetConstant: GEO_SCHWEIZ } } },
    { create: { campaign: kampagne, language: { languageConstant: SPRACHE_DEUTSCH } } },
    ...n.ausschluesse.map((text) => ({ create: { campaign: kampagne, negative: true, keyword: { text, matchType: "PHRASE" } } })),
  ]);
  const [gruppe] = await mutate(e, "adGroups", [
    { create: { name: `${n.name} · Gruppe`, campaign: kampagne, status: "ENABLED", type: "SEARCH_STANDARD", cpcBidMicros: rappenZuMicros(Math.round(n.maxCpcChf * 100)) } },
  ]);
  await mutate(
    e,
    "adGroupCriteria",
    n.suchbegriffe.map((b) => ({ create: { adGroup: gruppe, status: "ENABLED", keyword: { text: b.text, matchType: matchTyp(b.art) } } })),
  );
  await mutate(e, "adGroupAds", [
    {
      create: {
        adGroup: gruppe,
        status: "ENABLED",
        ad: { finalUrls: [n.url], responsiveSearchAd: { headlines: n.titel.map((text) => ({ text })), descriptions: n.beschreibungen.map((text) => ({ text })) } },
      },
    },
  ]);
  await mutate(e, "campaigns", [{ update: { resourceName: kampagne, status: "ENABLED" }, updateMask: "status" }]);
  void k;
  return {
    ergebnis: { kampagneId: id(kampagne), anzeigengruppeId: id(gruppe), budget: id(budget) },
    rueckgaengig: { typ: "google.status", kampagneId: id(kampagne), status: "PAUSED" },
  };
}

/** Rueckgaengig: angelegte Kriterien (Ausschluesse, Suchbegriffe) wieder entfernen. */
export async function googleEntfernen(e: Pick<MarketingEinstellungen, "konten">, dienst: "campaignCriteria" | "adGroupCriteria", ressourcen: string[]) {
  if (ressourcen.length === 0) return;
  await mutate(e, dienst, ressourcen.map((r) => ({ remove: r })));
}

/** Rueckgaengig: eine Anzeige pausieren (entfernen wuerde ihre Zahlen mitnehmen). */
export async function googleAnzeigeStatus(e: Pick<MarketingEinstellungen, "konten">, ressource: string, status: "PAUSED" | "ENABLED") {
  await mutate(e, "adGroupAds", [{ update: { resourceName: ressource, status }, updateMask: "status" }]);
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

// ── Search Console ─────────────────────────────────────────────────────────

export type Suchzeile = { schluessel: string; klicks: number; impressionen: number; ctr: number; position: number };

export async function suchanalyse(e: Pick<MarketingEinstellungen, "konten">, a: { von: string; bis: string; dimension: "query" | "page"; zeilen?: number }): Promise<Suchzeile[]> {
  const seite = e.konten.searchConsoleSeite || "sc-domain:sniixx.com";
  const r = await holeJson<{ rows?: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }[] }>(
    "Search Console",
    `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(seite)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${await zugangsToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ startDate: a.von, endDate: a.bis, dimensions: [a.dimension], rowLimit: Math.min(500, a.zeilen ?? 100) }),
    },
  );
  return (r.rows ?? []).map((z) => ({
    schluessel: z.keys?.[0] ?? "",
    klicks: z.clicks ?? 0,
    impressionen: z.impressions ?? 0,
    ctr: z.ctr ?? 0,
    position: z.position ?? 0,
  }));
}
