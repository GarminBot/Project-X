// YouTube von unserem Server aus: ein Video pruefen, Videos suchen.
//
// ── WARUM UEBER DEN SERVER ───────────────────────────────────────────────────
// Beides laeuft hier, nicht im Browser des Athleten: an Google geht dabei nur
// die Video-ID bzw. der Suchbegriff, nicht seine IP-Adresse und kein Cookie.
// Erst beim Abspielen verbindet sich sein Geraet selbst (components/plan/
// UebungVideo.tsx, mit Einwilligung).
//
// ── PRUEFEN (oEmbed, ohne Schluessel) ────────────────────────────────────────
// Jedes Video, das ein Athlet waehlt, geht vorher durch oEmbed: existiert es,
// darf es eingebettet werden, wie heisst es. Dieselbe Pruefung wie
// `npm run videos:pruefen` fuer die Liste. 401/403 = Einbetten gesperrt,
// 400/404 = gibt es nicht (oder privat).
//
// ── SUCHEN (YouTube Data API v3, mit Schluessel) ─────────────────────────────
// Nur, wenn YOUTUBE_API_KEY gesetzt ist (DEPLOYMENT.md 10i). Kostenlos, aber
// mit Kontingent: 10 000 Einheiten am Tag, eine Suche kostet 100 — rund 100
// Suchen am Tag fuer ALLE Athleten zusammen. Ist es aufgebraucht, sagt die
// Karte das und bietet "Link einfuegen" an; der Weg geht immer.
//
// ── DETAILS (videos.list, mit Schluessel) ────────────────────────────────────
// Seit dem 23.11.2026 fuer die Suche des Coachs im Chat (lib/uebungVideoTool.ts):
// Dauer und gesprochene Sprache der Treffer. Die Suche liefert beides nicht,
// und ohne Dauer kaeme "eine Stunde Workout" statt einer Vorfuehrung durch —
// genau das, was lib/uebungVideos.ts an einer blinden Suche befuerchtet.
// Kostet EINE Einheit fuer bis zu 50 Videos.

import { istVideoId } from "./uebungVideos";

type Abruf = typeof fetch;

export type VideoPruefung =
  | { ok: true; titel: string; kanal: string }
  | { ok: false; grund: "nicht_gefunden" | "nicht_einbettbar" | "netz" };

/** Existiert das Video, darf es eingebettet werden, wie heisst es? */
export async function pruefeYoutubeVideo(id: string, abrufen: Abruf = fetch): Promise<VideoPruefung> {
  if (!istVideoId(id)) return { ok: false, grund: "nicht_gefunden" };
  const ziel = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  let antwort: Response;
  try {
    antwort = await abrufen(ziel, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  } catch {
    return { ok: false, grund: "netz" };
  }
  if (antwort.status === 401 || antwort.status === 403) return { ok: false, grund: "nicht_einbettbar" };
  if (antwort.status === 400 || antwort.status === 404) return { ok: false, grund: "nicht_gefunden" };
  if (!antwort.ok) return { ok: false, grund: "netz" };
  try {
    const j = (await antwort.json()) as { title?: unknown; author_name?: unknown };
    const titel = typeof j.title === "string" ? j.title.trim().slice(0, 200) : "";
    const kanal = typeof j.author_name === "string" ? j.author_name.trim().slice(0, 120) : "";
    if (!titel) return { ok: false, grund: "nicht_gefunden" };
    return { ok: true, titel, kanal };
  } catch {
    return { ok: false, grund: "netz" };
  }
}

export type YoutubeTreffer = { id: string; titel: string; kanal: string };

export type YoutubeSuche =
  | { ok: true; treffer: YoutubeTreffer[] }
  | { ok: false; grund: "kontingent" | "schluessel" | "netz" };

/** Die Data API liefert Titel mit HTML-Entitaeten ("Rock &amp; Roll", "&#39;"). */
export function entitaetenAufloesen(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Sucht einbettbare Videos. `schluessel` ist der API-Schluessel des
 * Betreibers — er verlaesst den Server nie.
 */
export async function sucheYoutube(begriff: string, schluessel: string, abrufen: Abruf = fetch, anzahl = 8): Promise<YoutubeSuche> {
  const q = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    safeSearch: "strict",
    relevanceLanguage: "de",
    maxResults: String(anzahl),
    q: begriff,
    key: schluessel,
  });
  let antwort: Response;
  try {
    antwort = await abrufen(`https://www.googleapis.com/youtube/v3/search?${q}`, { signal: AbortSignal.timeout(10000), cache: "no-store" });
  } catch {
    return { ok: false, grund: "netz" };
  }
  if (!antwort.ok) {
    let gruende: string[] = [];
    try {
      const j = (await antwort.json()) as { error?: { errors?: { reason?: string }[] } };
      gruende = (j.error?.errors ?? []).map((e) => e.reason ?? "");
    } catch {
      // kein JSON — dann entscheidet der Status
    }
    if (gruende.some((g) => /quota|rateLimit|dailyLimit/i.test(g))) return { ok: false, grund: "kontingent" };
    if (antwort.status === 400 || antwort.status === 403) return { ok: false, grund: "schluessel" };
    return { ok: false, grund: "netz" };
  }
  try {
    const j = (await antwort.json()) as { items?: { id?: { videoId?: unknown }; snippet?: { title?: unknown; channelTitle?: unknown } }[] };
    const treffer: YoutubeTreffer[] = [];
    for (const it of j.items ?? []) {
      const id = it.id?.videoId;
      if (!istVideoId(id)) continue;
      const titel = typeof it.snippet?.title === "string" ? entitaetenAufloesen(it.snippet.title).trim() : "";
      if (!titel) continue;
      const kanal = typeof it.snippet?.channelTitle === "string" ? entitaetenAufloesen(it.snippet.channelTitle).trim() : "";
      treffer.push({ id, titel: titel.slice(0, 200), kanal: kanal.slice(0, 120) });
    }
    return { ok: true, treffer };
  } catch {
    return { ok: false, grund: "netz" };
  }
}

export type YoutubeDetails = {
  /** Laenge in Sekunden; 0 bei einer Live-Uebertragung, null wenn unlesbar. */
  dauerSek: number | null;
  /** Gesprochene Sprache als Kuerzel ("de", "en") — nur, wenn der Kanal sie angibt. */
  sprache: string | null;
};

/** ISO-8601-Dauer, wie YouTube sie liefert ("PT4M13S", "PT1H2M", "P0D") → Sekunden; null, wenn unlesbar. */
export function isoDauerSekunden(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const t = iso.trim();
  if (t === "P" || t === "PT" || t.endsWith("T")) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(t);
  if (!m) return null;
  const [, tage, std, min, sek] = m;
  return Number(tage ?? 0) * 86400 + Number(std ?? 0) * 3600 + Number(min ?? 0) * 60 + Math.round(Number(sek ?? 0));
}

/** "de-CH", "de", "en-US" → "de", "en"; "zxx" (ohne Sprache) und Unbekanntes → null. */
function sprachKuerzel(roh: unknown): string | null {
  if (typeof roh !== "string") return null;
  const m = /^([a-z]{2})(?:[-_]|$)/i.exec(roh.trim());
  return m ? m[1].toLowerCase() : null;
}

/**
 * Dauer und Sprache zu bis zu 50 Videos. Wirft nie: bei einem Fehler null —
 * dann fehlt der Filter, nicht das Video. Ein Video, das YouTube nicht mehr
 * herausgibt (geloescht, privat), fehlt in der Antwort und damit in der Karte.
 */
export async function youtubeDetails(
  ids: readonly string[],
  schluessel: string,
  abrufen: Abruf = fetch,
): Promise<Map<string, YoutubeDetails> | null> {
  const gueltig = [...new Set(ids.filter((id) => istVideoId(id)))].slice(0, 50);
  if (gueltig.length === 0) return new Map();
  const q = new URLSearchParams({
    part: "contentDetails,snippet",
    id: gueltig.join(","),
    // Nur die drei Felder — die Beschreibung eines Videos ist sonst schnell
    // ein paar Kilobyte, je Treffer.
    fields: "items(id,contentDetails/duration,snippet/defaultAudioLanguage,snippet/defaultLanguage)",
    key: schluessel,
  });
  let antwort: Response;
  try {
    antwort = await abrufen(`https://www.googleapis.com/youtube/v3/videos?${q}`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
  } catch {
    return null;
  }
  if (!antwort.ok) return null;
  try {
    const j = (await antwort.json()) as {
      items?: { id?: unknown; contentDetails?: { duration?: unknown }; snippet?: { defaultAudioLanguage?: unknown; defaultLanguage?: unknown } }[];
    };
    const raus = new Map<string, YoutubeDetails>();
    for (const it of j.items ?? []) {
      if (!istVideoId(it.id)) continue;
      raus.set(it.id, {
        dauerSek: isoDauerSekunden(it.contentDetails?.duration),
        sprache: sprachKuerzel(it.snippet?.defaultAudioLanguage) ?? sprachKuerzel(it.snippet?.defaultLanguage),
      });
    }
    return raus;
  } catch {
    return null;
  }
}
