// Meta: Werbekosten lesen, Conversions API und Instagram-Markierungen — ein Zugang.
//
// ── ZUGANG ─────────────────────────────────────────────────────────────────
//
// Ein System-Benutzer im Business-Portfolio des Betreibers mit einem Token,
// das nicht ablaeuft, und den Rechten ads_management, ads_read,
// business_management, instagram_basic, instagram_manage_comments,
// pages_show_list, pages_read_engagement. Fuer das EIGENE Werbekonto und das
// EIGENE Instagram-Konto reicht die Stufe „Limited Access“ — kein App-Review.
// instagram_manage_comments seit dem 20.10.2026:
// ohne es liefert GET /<ig>/tags (die markierten Beitraege) nichts.
// Das Token gibst du auf /admin/einstellungen ein; es liegt
// verschluesselt in lib/marketing/zugaenge.ts.
//
// ── VERSION ────────────────────────────────────────────────────────────────
//
// Graph API v26.0 (seit 29.07.2026). Beim Wechsel die Changelogs pruefen.
//
// ── NICHT GEGEN EIN ECHTES KONTO GEPRUEFT ──────────────────────────────────
//
// Gebaut nach der offiziellen Doku, getestet gegen aufgezeichnete Antworten.
//
// Anzeigen schalten und Beitraege veroeffentlichen kann dieser Adapter nicht:
// das gehoerte zum Marketing-Team, das seit dem 28.12.2026 ausserhalb der App
// laeuft.

import { holeJson } from "./netz";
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
