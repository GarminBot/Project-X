// Welches Video eine Uebung zeigt — die EINE Regel, fuer alle Athleten gleich.
//
// ── WARUM ES DAS BRAUCHT ─────────────────────────────────────────────────────
// Gemeldet am 24.09.2026: beim Nordic Hamstring Curl kam ein Rugby-Video. Der
// Wunsch dazu, woertlich: ein neues suchen koennen, und das soll "zwischen
// allen nutzern gespeichert werden", damit das Rugby-Video nicht mehr kommt;
// Videos, die niemand aendert, sollen "als gut abgestuft werden", damit man
// "nicht immer neu nach den videos suchen" muss und es "nach einer weile
// 'gepruefte' videos" sind.
//
// ── DIE REGEL ────────────────────────────────────────────────────────────────
//   1. Ein Video, das jemand bei dieser Uebung gesperrt hat ("passt nicht"
//      oder ersetzt), zeigt sie niemandem mehr. Pro Uebung: das Rugby-Video
//      kann bei einer anderen Uebung durchaus passen. Die Sperre steht am
//      Video (uebung_videos.gesperrt_am), nicht an der Person — sie ueberlebt
//      also, wenn der Athlet, der gesperrt hat, sein Konto loescht.
//   2. Von den uebrigen gewinnt die JUENGSTE Wahl eines Athleten, sonst das
//      Video aus der Liste (lib/uebungVideos.ts). Wer ein Video waehlt,
//      ersetzt damit das bisherige (die Aktion markiert es) — die Wahl ist
//      eine Kette, keine Abstimmung. So sieht der, der gewaehlt hat, sofort
//      sein Video, und nicht eins, das zufaellig mehr Klicks hat.
//   3. Angesehen von GEPRUEFT_AB verschiedenen Athleten und von niemandem
//      ersetzt → "geprueft". Das ist eine Auszeichnung, keine Rangfolge.
//
// REINE FUNKTIONEN: keine Datenbank, kein Netz. Die Daten kommen aus
// lib/uebungVideoRepo.ts, angewendet wird die Wahl auf /plan (mitVideoWahl).

import { istVideoId, kuratiertesVideo, type UebungVideo } from "./uebungVideos";
import type { Wochenband } from "./planKlartext";

/** Ab so vielen verschiedenen Athleten, die es angesehen und nicht ersetzt haben. */
export const GEPRUEFT_AB = 3;

/** Ein Video, wie es in uebung_videos steht — gewaehlt, gesperrt oder beides. */
export type VideoZeile = {
  schluessel: string;
  videoId: string;
  titel: string;
  kanal: string;
  /** Zuletzt gewaehlt — die juengste Wahl gewinnt. null: nie gewaehlt (nur gesperrt). */
  gewaehltAm: Date | null;
  /** Gesperrt: zeigt diese Uebung niemandem mehr. */
  gesperrt: boolean;
};

/** Aus uebung_video_urteile: wie viele verschiedene Athleten es abgespielt haben. */
export type VideoGesehen = { schluessel: string; videoId: string; athleten: number };

export type VideoLage = { videos: VideoZeile[]; gesehen: VideoGesehen[] };

/** Ist dieses Video bei dieser Uebung gesperrt? */
export function istGesperrt(schluessel: string, videoId: string, lage: VideoLage): boolean {
  return lage.videos.some((v) => v.schluessel === schluessel && v.videoId === videoId && v.gesperrt);
}

/**
 * Das Video zu EINEM Schluessel. null heisst: es gibt keins mehr (alle
 * gesperrt, oder nie eins) — dann bietet die Seite die Suche an.
 */
export function waehleVideo(schluessel: string, lage: VideoLage): UebungVideo | null {
  const athleten = lage.videos
    .filter((v): v is VideoZeile & { gewaehltAm: Date } => v.schluessel === schluessel && v.gewaehltAm !== null && !v.gesperrt)
    .sort((a, b) => b.gewaehltAm.getTime() - a.gewaehltAm.getTime());
  const liste = kuratiertesVideo(schluessel);

  let video: UebungVideo | null = null;
  if (athleten[0]) {
    const g = athleten[0];
    // Wieder gewaehlt, aber das Video aus der Liste (z.B. vom Betreiber
    // "entsperrt und gezeigt"): Herkunft bleibt die Liste.
    const ausListe = liste?.id === g.videoId;
    video = ausListe ? { ...liste } : { id: g.videoId, titel: g.titel, kanal: g.kanal, sprache: null, herkunft: "athlet" };
  } else if (liste && !istGesperrt(schluessel, liste.id, lage)) {
    video = liste;
  }
  if (!video) return null;
  const id = video.id;
  const gesehenVon = lage.gesehen.find((g) => g.schluessel === schluessel && g.videoId === id)?.athleten ?? 0;
  return { ...video, gesehenVon, geprueft: gesehenVon >= GEPRUEFT_AB };
}

/** Alle Schluessel eines Bands, die ein Video haben koennen. */
export function schluesselIm(band: Wochenband): string[] {
  const s = new Set<string>();
  for (const w of band.wochen)
    for (const t of w.tage)
      for (const e of t.einheiten)
        for (const b of e.aufbau?.bloecke ?? []) for (const z of b.zeilen) if (z.schluessel) s.add(z.schluessel);
  return [...s];
}

/**
 * Das Band mit der gemeinsamen Wahl. Aendert nur Video und Suchbegriff der
 * Uebungszeilen; alles andere bleibt, wie ladePlanSicht es gebaut hat.
 */
export function mitVideoWahl(band: Wochenband, lage: VideoLage | null, videoSucheIntern: boolean): Wochenband {
  const cache = new Map<string, UebungVideo | null>();
  const wahl = (s: string) => {
    if (!cache.has(s)) cache.set(s, lage ? waehleVideo(s, lage) : kuratiertesVideo(s));
    return cache.get(s) ?? null;
  };
  return {
    ...band,
    videoSucheIntern,
    wochen: band.wochen.map((w) => ({
      ...w,
      tage: w.tage.map((t) => ({
        ...t,
        einheiten: t.einheiten.map((e) =>
          e.aufbau
            ? {
                ...e,
                aufbau: {
                  ...e.aufbau,
                  bloecke: e.aufbau.bloecke.map((b) => ({
                    ...b,
                    zeilen: b.zeilen.map((z) => {
                      if (!z.schluessel) return z;
                      const video = wahl(z.schluessel);
                      return { ...z, video, suche: video ? null : `${z.name} richtige Ausführung` };
                    }),
                  })),
                },
              }
            : e,
        ),
      })),
    })),
  };
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/**
 * Die Video-ID aus dem, was ein Athlet einfuegt: eine nackte ID, youtu.be/…,
 * watch?v=…, /shorts/…, /embed/…, /live/… — sonst null. Andere Seiten als
 * YouTube gehen nie durch, auch wenn der Pfad passt.
 */
export function youtubeIdAus(eingabe: unknown): string | null {
  if (typeof eingabe !== "string") return null;
  const roh = eingabe.trim();
  if (!roh || roh.length > 300) return null;
  if (istVideoId(roh)) return roh;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(roh) ? roh : `https://${roh}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;
  let id: string | null = null;
  if (host.endsWith("youtu.be")) {
    id = url.pathname.split("/")[1] ?? null;
  } else if (url.pathname === "/watch") {
    id = url.searchParams.get("v");
  } else {
    const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
    id = m?.[1] ?? null;
  }
  return istVideoId(id) ? id : null;
}
