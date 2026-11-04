// Meta: Werbekonto (Marketing API), Conversions API und Instagram — ein Zugang.
//
// ── ZUGANG ─────────────────────────────────────────────────────────────────
//
// Ein System-Benutzer im Business-Portfolio des Betreibers mit einem Token,
// das nicht ablaeuft, und den Rechten ads_management, ads_read,
// business_management, instagram_basic, instagram_content_publish,
// instagram_manage_comments, pages_show_list, pages_read_engagement. Fuer das
// EIGENE Werbekonto und das EIGENE Instagram-Konto reicht die Stufe „Limited
// Access“ — kein App-Review. instagram_manage_comments seit dem 20.10.2026:
// ohne es liefert GET /<ig>/tags (die markierten Beitraege) nichts.
// Das Token gibst du auf /admin/marketing/einstellungen ein; es liegt
// verschluesselt in lib/marketing/zugaenge.ts.
//
// ── VERSION ────────────────────────────────────────────────────────────────
//
// Graph API v26.0 (seit 29.07.2026). Beim Wechsel die Changelogs pruefen.
//
// ── NICHT GEGEN EIN ECHTES KONTO GEPRUEFT ──────────────────────────────────
//
// Gebaut nach der offiziellen Doku, getestet gegen aufgezeichnete Antworten.

import { holeJson, PlattformFehler } from "./netz";
import { geheimnis, NichtVerbunden } from "../zugaenge";
import type { MarketingEinstellungen } from "../einstellungen";

export const META_VERSION = process.env.META_GRAPH_VERSION || "v26.0";
const GRAPH = () => `https://graph.facebook.com/${META_VERSION}`;

async function token(): Promise<string> {
  const t = await geheimnis("meta");
  if (!t) throw new NichtVerbunden("Meta");
  return t;
}

const act = (e: Pick<MarketingEinstellungen, "konten">) => {
  const id = (e.konten.metaWerbekonto ?? "").replace(/^act_/, "").replace(/\D/g, "");
  if (!id) throw new NichtVerbunden("Meta (Werbekonto-ID fehlt in den Einstellungen)");
  return `act_${id}`;
};

async function hole<T>(pfad: string, params: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams({ ...params, access_token: await token() });
  return holeJson<T>("Meta", `${GRAPH()}/${pfad}?${q.toString()}`);
}

async function sende<T>(pfad: string, body: Record<string, unknown>): Promise<T> {
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    form.set(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  form.set("access_token", await token());
  return holeJson<T>("Meta", `${GRAPH()}/${pfad}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
}

const zahl = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : 0) || 0;
/** Meta rechnet Betraege in der kleinsten Einheit der Kontowaehrung — bei CHF in Rappen; spend kommt als Franken-Text. */
const frankenZuRappen = (v: unknown) => Math.round(zahl(v) * 100);

/** Wer das Token ist — die Pruefung beim Verbinden. */
export async function metaIch(): Promise<{ id: string; name: string }> {
  return hole<{ id: string; name: string }>("me", { fields: "id,name" });
}

export async function metaWaehrung(e: Pick<MarketingEinstellungen, "konten">): Promise<string> {
  const r = await hole<{ currency?: string }>(act(e), { fields: "currency" });
  return r.currency ?? "";
}

export type MetaKostenTag = { datum: string; kampagneId: string; kampagneName: string; kostenRappen: number; klicks: number; impressionen: number; conversions: number };

export async function metaKostenTage(e: Pick<MarketingEinstellungen, "konten">, von: string, bis: string): Promise<MetaKostenTag[]> {
  type Z = { date_start?: string; campaign_id?: string; campaign_name?: string; spend?: string; clicks?: string; impressions?: string; actions?: { action_type: string; value: string }[] };
  const r = await hole<{ data?: Z[] }>(`${act(e)}/insights`, {
    level: "campaign",
    time_increment: "1",
    time_range: JSON.stringify({ since: von, until: bis }),
    fields: "campaign_id,campaign_name,spend,clicks,impressions,actions",
    limit: "500",
  });
  return (r.data ?? []).map((z) => ({
    datum: z.date_start ?? von,
    kampagneId: z.campaign_id ?? "",
    kampagneName: z.campaign_name ?? "",
    kostenRappen: frankenZuRappen(z.spend),
    klicks: zahl(z.clicks),
    impressionen: zahl(z.impressions),
    conversions: (z.actions ?? []).filter((a) => a.action_type === "offsite_conversion.fb_pixel_complete_registration" || a.action_type === "complete_registration").reduce((s, a) => s + zahl(a.value), 0),
  }));
}

export type MetaUebersicht = {
  kampagnen: { id: string; name: string; status: string }[];
  anzeigengruppen: { id: string; name: string; status: string; kampagneId: string; tagesbudgetRappen: number }[];
  anzeigen: { id: string; name: string; status: string; anzeigengruppeId: string; kosten30Rappen: number; klicks30: number; impressionen30: number; ctr30: number }[];
};

export async function metaUebersicht(e: Pick<MarketingEinstellungen, "konten">): Promise<MetaUebersicht> {
  const a = act(e);
  const [k, g, ads, ins] = await Promise.all([
    hole<{ data?: { id: string; name: string; effective_status?: string }[] }>(`${a}/campaigns`, { fields: "id,name,effective_status", limit: "100" }),
    hole<{ data?: { id: string; name: string; effective_status?: string; campaign_id: string; daily_budget?: string }[] }>(`${a}/adsets`, { fields: "id,name,effective_status,campaign_id,daily_budget", limit: "200" }),
    hole<{ data?: { id: string; name: string; effective_status?: string; adset_id: string }[] }>(`${a}/ads`, { fields: "id,name,effective_status,adset_id", limit: "300" }),
    hole<{ data?: { ad_id?: string; spend?: string; clicks?: string; impressions?: string; ctr?: string }[] }>(`${a}/insights`, {
      level: "ad",
      date_preset: "last_30d",
      fields: "ad_id,spend,clicks,impressions,ctr",
      limit: "500",
    }),
  ]);
  const leistung = new Map((ins.data ?? []).map((x) => [x.ad_id ?? "", x]));
  return {
    kampagnen: (k.data ?? []).map((x) => ({ id: x.id, name: x.name, status: x.effective_status ?? "" })),
    anzeigengruppen: (g.data ?? []).map((x) => ({ id: x.id, name: x.name, status: x.effective_status ?? "", kampagneId: x.campaign_id, tagesbudgetRappen: zahl(x.daily_budget) })),
    anzeigen: (ads.data ?? []).map((x) => {
      const l = leistung.get(x.id);
      return {
        id: x.id,
        name: x.name,
        status: x.effective_status ?? "",
        anzeigengruppeId: x.adset_id,
        kosten30Rappen: frankenZuRappen(l?.spend),
        klicks30: zahl(l?.clicks),
        impressionen30: zahl(l?.impressions),
        ctr30: zahl(l?.ctr),
      };
    }),
  };
}

export async function metaTagesbudget(anzeigengruppeId: string): Promise<number> {
  if (!/^\d+$/.test(anzeigengruppeId)) throw new Error(`Ungueltige ID ${anzeigengruppeId}`);
  const r = await hole<{ daily_budget?: string }>(anzeigengruppeId, { fields: "daily_budget" });
  return zahl(r.daily_budget);
}

export async function metaBudgetSetzen(anzeigengruppeId: string, rappen: number) {
  const alt = await metaTagesbudget(anzeigengruppeId);
  await sende(anzeigengruppeId, { daily_budget: String(Math.round(rappen)) });
  return { ergebnis: { anzeigengruppeId, vorherRappen: alt, jetztRappen: rappen }, rueckgaengig: { typ: "meta.budget", anzeigengruppeId, rappen: alt } };
}

export async function metaStatusSetzen(objektId: string, status: "PAUSED" | "ACTIVE") {
  if (!/^\d+$/.test(objektId)) throw new Error(`Ungueltige ID ${objektId}`);
  await sende(objektId, { status });
  return { ergebnis: { objektId, status }, rueckgaengig: { typ: "meta.status", objektId, status: status === "PAUSED" ? "ACTIVE" : "PAUSED" } };
}

/**
 * Kampagne + Anzeigengruppe, optimiert auf „Einrichtung abgeschlossen“
 * (Standard-Ereignis CompleteRegistration). Meta zaehlt Klicks nur 7 Tage —
 * das Abo nach der Probezeit (14 Tage) erreicht keine Anzeige mehr, die
 * Einrichtung schon (lib/marketing/herkunftRepo.ts).
 *
 * advantage_audience = 0 mit fester Altersspanne: mit 1 wuerde Meta das
 * Alter nur als Vorschlag nehmen und verlangt je nach Fall ein Hoechstalter
 * von 65 — eine Grenze, die wir nicht vorhersagen koennen. Breit ist die
 * Zielgruppe trotzdem: ganze Schweiz, Deutsch, keine Interessen.
 *
 * Beides PAUSIERT angelegt; eingeschaltet wird mit der ersten Anzeige.
 */
export async function metaKampagneAnlegen(e: Pick<MarketingEinstellungen, "konten">, n: { name: string; tagesbudgetChf: number; alterVon: number; alterBis: number }) {
  const pixel = (e.konten.metaPixel ?? "").replace(/\D/g, "");
  if (!pixel) throw new NichtVerbunden("Meta (Pixel-/Datensatz-ID fehlt in den Einstellungen)");
  const kampagne = await sende<{ id: string }>(`${act(e)}/campaigns`, {
    name: n.name,
    objective: "OUTCOME_LEADS",
    status: "PAUSED",
    special_ad_categories: [],
    is_adset_budget_sharing_enabled: false,
  });
  const gruppe = await sende<{ id: string }>(`${act(e)}/adsets`, {
    name: `${n.name} · Gruppe`,
    campaign_id: kampagne.id,
    daily_budget: String(Math.round(n.tagesbudgetChf * 100)),
    billing_event: "IMPRESSIONS",
    optimization_goal: "OFFSITE_CONVERSIONS",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    promoted_object: { pixel_id: pixel, custom_event_type: "COMPLETE_REGISTRATION" },
    targeting: {
      geo_locations: { countries: ["CH"] },
      age_min: n.alterVon,
      age_max: n.alterBis,
      locales: [5],
      targeting_automation: { advantage_audience: 0 },
    },
    status: "PAUSED",
  });
  return {
    ergebnis: { kampagneId: kampagne.id, anzeigengruppeId: gruppe.id },
    rueckgaengig: { typ: "meta.status", objektId: kampagne.id, status: "PAUSED" },
  };
}

/** Bild als Bytes hochladen (die Vorlage rendert unser eigener Endpunkt) → Hash fuer die Anzeige. */
export async function metaBildHochladen(e: Pick<MarketingEinstellungen, "konten">, png: Uint8Array, name: string): Promise<string> {
  const r = await sende<{ images?: Record<string, { hash?: string }> }>(`${act(e)}/adimages`, {
    bytes: Buffer.from(png).toString("base64"),
    name,
  });
  const hash = Object.values(r.images ?? {})[0]?.hash;
  if (!hash) throw new PlattformFehler("Meta", 500, "Bild hochgeladen, aber kein Hash zurueck");
  return hash;
}

export async function metaAnzeigeAnlegen(
  e: Pick<MarketingEinstellungen, "konten">,
  n: { anzeigengruppeId: string; name: string; bildHash: string; haupttext: string; titel: string; url: string },
) {
  const seite = (e.konten.metaSeite ?? "").replace(/\D/g, "");
  if (!seite) throw new NichtVerbunden("Meta (Facebook-Seiten-ID fehlt in den Einstellungen)");
  const ig = (e.konten.instagramKonto ?? "").replace(/\D/g, "");
  const creative = await sende<{ id: string }>(`${act(e)}/adcreatives`, {
    name: n.name,
    object_story_spec: {
      page_id: seite,
      ...(ig ? { instagram_user_id: ig } : {}),
      link_data: { link: n.url, message: n.haupttext, name: n.titel, image_hash: n.bildHash, call_to_action: { type: "SIGN_UP", value: { link: n.url } } },
    },
  });
  const anzeige = await sende<{ id: string }>(`${act(e)}/ads`, {
    name: n.name,
    adset_id: n.anzeigengruppeId,
    creative: { creative_id: creative.id },
    status: "ACTIVE",
  });
  // Mit der ersten Anzeige gehen Gruppe und Kampagne an — beide wurden pausiert angelegt.
  await sende(n.anzeigengruppeId, { status: "ACTIVE" });
  const gruppe = await hole<{ campaign_id?: string }>(n.anzeigengruppeId, { fields: "campaign_id" });
  if (gruppe.campaign_id) await sende(gruppe.campaign_id, { status: "ACTIVE" });
  return { ergebnis: { anzeigeId: anzeige.id, creativeId: creative.id }, rueckgaengig: { typ: "meta.status", objektId: anzeige.id, status: "PAUSED" } };
}

// ── Conversions API ────────────────────────────────────────────────────────

export type MetaEreignis = {
  schluessel: string;
  name: "Lead" | "CompleteRegistration" | "Subscribe";
  zeit: Date;
  fbc: string;
  userAgent: string;
  wertChf?: number;
};

/**
 * Meldet Ereignisse an Metas Conversions API. Nur Klick-Kennung (fbc) und
 * User-Agent — keine E-Mail, kein Name (Datenschutzerklaerung „Woher du zu
 * Sniixx kamst“). event_id = unser Schluessel, damit Meta Doppel verwirft.
 * Meta nimmt Website-Ereignisse nur bis 7 Tage alt an — aelter wird nicht
 * gesendet, sondern als „uebersprungen“ vermerkt (Aufrufer).
 */
export async function metaEreignisseSenden(e: Pick<MarketingEinstellungen, "konten">, liste: MetaEreignis[]): Promise<{ angenommen: number }> {
  const pixel = (e.konten.metaPixel ?? "").replace(/\D/g, "");
  if (!pixel) throw new NichtVerbunden("Meta (Pixel-/Datensatz-ID fehlt)");
  const r = await sende<{ events_received?: number }>(`${pixel}/events`, {
    data: liste.map((x) => ({
      event_name: x.name,
      event_time: Math.floor(x.zeit.getTime() / 1000),
      event_id: x.schluessel,
      action_source: "website",
      event_source_url: "https://app.sniixx.com/login",
      user_data: { fbc: x.fbc, client_user_agent: x.userAgent },
      ...(x.wertChf !== undefined ? { custom_data: { value: x.wertChf, currency: "CHF" } } : {}),
    })),
  });
  return { angenommen: r.events_received ?? 0 };
}

// ── Instagram ──────────────────────────────────────────────────────────────

async function warteAufContainer(id: string): Promise<void> {
  for (let i = 0; i < 10; i++) {
    const r = await hole<{ status_code?: string }>(id, { fields: "status_code" });
    if (r.status_code === "FINISHED" || r.status_code === undefined) return;
    if (r.status_code === "ERROR" || r.status_code === "EXPIRED") throw new PlattformFehler("Instagram", 500, `Container ${r.status_code}`);
    await new Promise((res) => setTimeout(res, 1500));
  }
  throw new PlattformFehler("Instagram", 504, "Container nach 15 s nicht fertig");
}

/**
 * Ein Beitrag (ein Bild) oder ein Karussell (2–10 Bilder). Instagram holt die
 * Bilder selbst ueber oeffentliche Adressen — unser Bild-Endpunkt mit
 * Signatur (app/api/marketing/bild).
 */
export async function instagramVeroeffentlichen(e: Pick<MarketingEinstellungen, "konten">, bildUrls: string[], beschriftung: string): Promise<{ mediaId: string; permalink: string | null }> {
  const ig = (e.konten.instagramKonto ?? "").replace(/\D/g, "");
  if (!ig) throw new NichtVerbunden("Instagram (Konto-ID fehlt in den Einstellungen)");
  let container: string;
  if (bildUrls.length === 1) {
    container = (await sende<{ id: string }>(`${ig}/media`, { image_url: bildUrls[0], caption: beschriftung })).id;
  } else {
    const kinder: string[] = [];
    for (const url of bildUrls.slice(0, 10)) {
      kinder.push((await sende<{ id: string }>(`${ig}/media`, { image_url: url, is_carousel_item: "true" })).id);
    }
    for (const k of kinder) await warteAufContainer(k);
    container = (await sende<{ id: string }>(`${ig}/media`, { media_type: "CAROUSEL", children: kinder.join(","), caption: beschriftung })).id;
  }
  await warteAufContainer(container);
  const r = await sende<{ id: string }>(`${ig}/media_publish`, { creation_id: container });
  const link = await hole<{ permalink?: string }>(r.id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
  return { mediaId: r.id, permalink: link.permalink ?? null };
}

// ── Markierte Beitraege (lib/instagramFreigabe.ts, seit dem 20.10.2026) ──────

export type MarkierterBeitrag = {
  mediaId: string;
  /** IMAGE | VIDEO | CAROUSEL_ALBUM */
  mediaType: string | null;
  nutzer: string | null;
  permalink: string | null;
  beschriftung: string | null;
  /** Das Bild zum Zeigen: media_url, bei Videos das Titelbild. Die Adresse laeuft ab — nie speichern. */
  bildUrl: string | null;
  zeit: string | null;
};

/** Mehr Seiten liest eine Suche nicht — 500 Beitraege; ist es mehr, gilt sie als unvollstaendig. */
export const MARKIERUNGEN_SEITEN_MAX = 10;

/**
 * Die Beitraege, in denen jemand das Instagram-Konto von Sniixx markiert hat
 * (GET /<ig>/tags). Private Beitraege liefert Meta nie. `media_url` kann bei
 * Reels mit lizenzierter Musik fehlen — dann bleibt das Titelbild.
 *
 * Meta schickt hier weder `next` noch `previous`, nur Cursor (Doku der Kante
 * „tags“) — weitergeblaettert wird von Hand. `vollstaendig` heisst: die Suche
 * kam bis zum Ende. Nur eine vollstaendige Suche darf etwas als „weg“ zaehlen.
 */
export async function instagramMarkierungen(
  e: Pick<MarketingEinstellungen, "konten">,
  seitenMax = MARKIERUNGEN_SEITEN_MAX,
): Promise<{ beitraege: MarkierterBeitrag[]; vollstaendig: boolean }> {
  const ig = (e.konten.instagramKonto ?? "").replace(/\D/g, "");
  if (!ig) throw new NichtVerbunden("Instagram (Konto-ID fehlt in den Einstellungen)");
  type Z = { id?: string; media_type?: string; media_url?: string; thumbnail_url?: string; permalink?: string; timestamp?: string; username?: string; caption?: string };
  const beitraege: MarkierterBeitrag[] = [];
  const gesehen = new Set<string>();
  let nach: string | null = null;
  for (let seite = 0; seite < seitenMax; seite++) {
    const r: { data?: Z[]; paging?: { cursors?: { after?: string } } } = await hole(`${ig}/tags`, {
      fields: "id,media_type,media_url,thumbnail_url,permalink,timestamp,username,caption",
      limit: "50",
      ...(nach ? { after: nach } : {}),
    });
    const daten = r.data ?? [];
    for (const z of daten) {
      if (!z.id || gesehen.has(z.id)) continue;
      gesehen.add(z.id);
      beitraege.push({
        mediaId: z.id,
        mediaType: z.media_type ?? null,
        nutzer: z.username ?? null,
        permalink: z.permalink ?? null,
        beschriftung: z.caption ?? null,
        bildUrl: (z.media_type === "VIDEO" ? z.thumbnail_url : z.media_url) ?? z.thumbnail_url ?? null,
        zeit: z.timestamp ?? null,
      });
    }
    // Zu Ende ist die Suche erst ohne neuen Cursor. Eine kurze oder leere Seite
    // MIT Cursor ist laut Doku normal — weiterblaettern.
    const weiter: string | null = r.paging?.cursors?.after ?? null;
    if (!weiter || weiter === nach) return { beitraege, vollstaendig: true };
    nach = weiter;
  }
  return { beitraege, vollstaendig: false };
}

/** Der Instagram-Name des eigenen Kontos — fuer „@… folgen“ auf der Website. */
export async function instagramKontoName(e: Pick<MarketingEinstellungen, "konten">): Promise<string | null> {
  const ig = (e.konten.instagramKonto ?? "").replace(/\D/g, "");
  if (!ig) return null;
  const r = await hole<{ username?: string }>(ig, { fields: "username" });
  return r.username ?? null;
}

export async function instagramEinsichten(mediaId: string): Promise<Record<string, number>> {
  const r = await hole<{ data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(`${mediaId}/insights`, {
    metric: "reach,likes,comments,saved,shares",
  });
  const raus: Record<string, number> = {};
  for (const m of r.data ?? []) raus[m.name] = m.total_value?.value ?? m.values?.[0]?.value ?? 0;
  return raus;
}
