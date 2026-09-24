// Was die Knoepfe am Uebungsvideo tun — ohne Anmeldung und ohne Next.
//
// Die Server Actions (lib/uebungVideoActions.ts) pruefen nur, wer angemeldet
// ist, und rufen dann diese Funktionen mit seiner ID. So laesst sich der
// ganze Weg gegen die lokale Datenbank pruefen, mit einem gestellten Abruf
// statt YouTube (tests/uebungVideoFluss.test.mjs).
//
// Jede Funktion prueft ihre Eingaben selbst: eine Server Action ist ein
// oeffentlicher Endpunkt, egal was die Oberflaeche anbietet. Aus der
// Pruefer-Runde vom 24.09.2026 dazu:
//   - gesperrt werden kann nur das Video, das diese Uebung GERADE zeigt —
//     sonst liessen sich per Direktaufruf gute Videos vorab sperren, bevor sie
//     jemand waehlt, oder die ganze Liste in einem Zug leeren;
//   - hoechstens TAGESGRENZE Eingriffe (sperren, waehlen) je Athlet und Tag,
//     gezaehlt in der Datenbank — beides wirkt sofort fuer alle;
//   - Waehlen und Ersetzen laufen in EINER Transaktion: bricht die Verbindung
//     dazwischen ab, ist das alte Video nicht fuer alle weg, ohne dass ein
//     neues gespeichert ist.

import { db } from "@/db";
import { istGueltigerSchluessel, istVideoId, kuratiertesVideo } from "./uebungVideos";
import { istGesperrt, waehleVideo, youtubeIdAus } from "./uebungVideoWahl";
import {
  ablehnendeAthleten,
  eingriffeLetzteStunden,
  entsperreVideo,
  istBekanntesVideo,
  ladeVideoLage,
  loescheUrteil,
  merkeUrteil,
  merkeWahl,
  sperreVideo,
} from "./uebungVideoRepo";
import { pruefeYoutubeVideo, sucheYoutube, type YoutubeTreffer } from "./youtube";

export type Ergebnis<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Was ein Athlet beim Ablehnen waehlen kann — "ersetzt" setzt nur die Wahl selbst. */
export const ABLEHN_GRUENDE = ["andere_uebung", "schlecht_erklaert", "anderes"] as const;

/** Sperren und Waehlen zusammen, je Athlet in 24 Stunden. Ersetzen zaehlt doppelt (sperren + waehlen). */
export const TAGESGRENZE = 30;

const UNGUELTIG = "Das ging nicht — lade die Seite neu und versuch es nochmals.";
const ZU_VIEL = "Für heute hast du genug Videos geändert — morgen geht es weiter.";

/**
 * "Passt nicht": das Video, das diese Uebung gerade zeigt, zeigt sie danach
 * niemandem mehr. Die Sperre bleibt, auch wenn das Konto spaeter geloescht wird.
 */
export async function lehneVideoAb(userId: string, schluessel: string, videoId: string, grund: string): Promise<Ergebnis> {
  if (!istGueltigerSchluessel(schluessel) || !istVideoId(videoId) || !(ABLEHN_GRUENDE as readonly string[]).includes(grund)) {
    return { ok: false, error: UNGUELTIG };
  }
  const aktuell = waehleVideo(schluessel, await ladeVideoLage([schluessel]));
  if (aktuell?.id !== videoId) return { ok: false, error: "Dieses Video zeigt die Übung gerade nicht mehr — lade die Seite neu." };
  if ((await eingriffeLetzteStunden(userId)) >= TAGESGRENZE) return { ok: false, error: ZU_VIEL };
  await db.transaction(async (tx) => {
    await merkeUrteil(userId, schluessel, videoId, "abgelehnt", grund, tx);
    await sperreVideo(schluessel, videoId, aktuell.titel, aktuell.kanal, grund, tx);
  });
  return { ok: true };
}

/**
 * Das eigene "passt nicht" zuruecknehmen. Die Sperre faellt nur, wenn sonst
 * niemand (mit bestehendem Konto) dieses Video bei dieser Uebung abgelehnt hat.
 */
export async function nimmAblehnungZurueck(userId: string, schluessel: string, videoId: string): Promise<Ergebnis> {
  if (!istGueltigerSchluessel(schluessel) || !istVideoId(videoId)) return { ok: false, error: UNGUELTIG };
  await db.transaction(async (tx) => {
    const eigene = await loescheUrteil(userId, schluessel, videoId, "abgelehnt", tx);
    if (eigene === 0) return;
    if ((await ablehnendeAthleten(schluessel, videoId, tx)).length === 0) await entsperreVideo(schluessel, videoId, tx);
  });
  return { ok: true };
}

/**
 * Abgespielt — zaehlt fuer "geprueft". Nur fuer Videos, die zu dieser Uebung
 * gehoeren; sonst liesse sich jede beliebige ID als geprueft markieren.
 */
export async function merkeVideoGesehen(userId: string, schluessel: string, videoId: string): Promise<Ergebnis> {
  if (!istGueltigerSchluessel(schluessel) || !istVideoId(videoId)) return { ok: false, error: UNGUELTIG };
  if (!(await istBekanntesVideo(schluessel, videoId))) return { ok: false, error: UNGUELTIG };
  await merkeUrteil(userId, schluessel, videoId, "gesehen");
  return { ok: true };
}

/**
 * Suchen in der App — nur mit einem API-Schluessel. Was bei dieser Uebung
 * gesperrt ist, faellt aus den Treffern.
 */
export async function sucheVideos(
  schluessel: string,
  begriff: string,
  opt: { apiSchluessel: string | undefined; abrufen?: typeof fetch },
): Promise<Ergebnis<{ treffer: YoutubeTreffer[] }>> {
  if (!istGueltigerSchluessel(schluessel)) return { ok: false, error: UNGUELTIG };
  const q = typeof begriff === "string" ? begriff.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  if (q.length < 2) return { ok: false, error: "Gib einen Suchbegriff ein." };
  if (!opt.apiSchluessel) return { ok: false, error: "Die Suche in der App ist nicht eingerichtet — füge einen Link von YouTube ein." };
  const r = await sucheYoutube(q, opt.apiSchluessel, opt.abrufen);
  if (!r.ok) {
    if (r.grund === "kontingent") return { ok: false, error: "Die Suche ist für heute ausgeschöpft — füge einen Link von YouTube ein." };
    if (r.grund === "schluessel") {
      console.error("YouTube-Suche: der API-Schluessel wird abgelehnt (YOUTUBE_API_KEY pruefen)");
      return { ok: false, error: "Die Suche geht gerade nicht — füge einen Link von YouTube ein." };
    }
    return { ok: false, error: "YouTube hat nicht geantwortet — versuch es gleich nochmals oder füge einen Link ein." };
  }
  const lage = await ladeVideoLage([schluessel]);
  return { ok: true, treffer: r.treffer.filter((t) => !istGesperrt(schluessel, t.id, lage)) };
}

// ── Der Betreiber (/admin/videos) ────────────────────────────────────────────
//
// Ein Athlet kann nur seine EIGENE Sperre zuruecknehmen. Sperrt jemand aus
// Versehen ein gutes Video, oder hat er sein Konto inzwischen geloescht, hebt
// nur der Betreiber die Sperre auf. Die Rolle prueft die Server Action
// (requireAdmin); hier nur, was mit den Daten passiert.

/**
 * Sperre aufheben. `zeigen`: das Video gleich wieder zum gezeigten machen
 * (als juengste Wahl) — sonst gewinnt eine neuere Wahl weiter, und das
 * entsperrte Video waere nur wieder ein Kandidat.
 */
export async function entsperreAlsBetreiber(schluessel: string, videoId: string, zeigen: boolean): Promise<Ergebnis> {
  if (!istGueltigerSchluessel(schluessel) || !istVideoId(videoId)) return { ok: false, error: UNGUELTIG };
  const lage = await ladeVideoLage([schluessel]);
  const zeile = lage.videos.find((v) => v.schluessel === schluessel && v.videoId === videoId);
  if (!zeile || !zeile.gesperrt) return { ok: false, error: "Dieses Video ist bei dieser Übung nicht gesperrt." };
  await db.transaction(async (tx) => {
    await entsperreVideo(schluessel, videoId, tx);
    if (zeigen) await merkeWahl(schluessel, videoId, zeile.titel, zeile.kanal, tx);
  });
  return { ok: true };
}

/**
 * Sperren als Betreiber — jedes Video, das zu dieser Uebung gehoert (aus der
 * Liste oder gewaehlt), nicht nur das gezeigte. Zaehlt fuer keine Tagesgrenze
 * und steht unter keiner Person.
 */
export async function sperreAlsBetreiber(schluessel: string, videoId: string): Promise<Ergebnis> {
  if (!istGueltigerSchluessel(schluessel) || !istVideoId(videoId)) return { ok: false, error: UNGUELTIG };
  const lage = await ladeVideoLage([schluessel]);
  const zeile = lage.videos.find((v) => v.schluessel === schluessel && v.videoId === videoId);
  const liste = kuratiertesVideo(schluessel);
  const video = zeile ?? (liste?.id === videoId ? { titel: liste.titel, kanal: liste.kanal } : null);
  if (!video) return { ok: false, error: "Dieses Video gehört nicht zu dieser Übung." };
  await sperreVideo(schluessel, videoId, video.titel, video.kanal, "betreiber");
  return { ok: true };
}

/**
 * Ein Video waehlen — aus der Suche oder als eingefuegter Link. Es gilt danach
 * fuer ALLE bei dieser Uebung. `ersetzt` ist das Video, das der Athlet gerade
 * sah: IST es noch das gezeigte, wird es mit der Wahl gesperrt ("ersetzt");
 * hat inzwischen jemand anders gewaehlt, bleibt dessen Wahl unberuehrt.
 */
export async function waehleVideoFuerAlle(
  userId: string,
  schluessel: string,
  eingabe: string,
  ersetzt: string | null,
  opt: { abrufen?: typeof fetch } = {},
): Promise<Ergebnis<{ video: { id: string; titel: string; kanal: string } }>> {
  if (!istGueltigerSchluessel(schluessel)) return { ok: false, error: UNGUELTIG };
  const id = youtubeIdAus(eingabe);
  if (!id) return { ok: false, error: "Das ist kein Link zu einem YouTube-Video." };
  if (ersetzt === id) return { ok: false, error: "Das ist das Video, das schon da ist." };

  const lage = await ladeVideoLage([schluessel]);
  // Gesperrt darf es nur der zurueckholen, der es selbst gesperrt hat — und
  // nur, wenn sonst niemand. Hat der, der sperrte, sein Konto geloescht, steht
  // die Sperre ohne Person da und bleibt.
  const dagegen = await ablehnendeAthleten(schluessel, id);
  const eigeneSperre = istGesperrt(schluessel, id, lage) && dagegen.length > 0 && dagegen.every((u) => u === userId);
  if (istGesperrt(schluessel, id, lage) && !eigeneSperre) {
    return { ok: false, error: "Dieses Video hat schon jemand bei dieser Übung als unpassend markiert — nimm ein anderes." };
  }
  if ((await eingriffeLetzteStunden(userId)) >= TAGESGRENZE) return { ok: false, error: ZU_VIEL };

  const pruefung = await pruefeYoutubeVideo(id, opt.abrufen);
  if (!pruefung.ok) {
    if (pruefung.grund === "nicht_einbettbar") return { ok: false, error: "Dieses Video erlaubt YouTube nicht in anderen Seiten — nimm ein anderes." };
    if (pruefung.grund === "nicht_gefunden") return { ok: false, error: "Dieses Video gibt es nicht (mehr) oder es ist privat." };
    return { ok: false, error: "YouTube hat nicht geantwortet — versuch es gleich nochmals." };
  }

  const aktuell = waehleVideo(schluessel, lage);
  const ersetztWirklich = ersetzt && aktuell && aktuell.id === ersetzt ? aktuell : null;
  await db.transaction(async (tx) => {
    if (eigeneSperre) {
      await loescheUrteil(userId, schluessel, id, "abgelehnt", tx);
      await entsperreVideo(schluessel, id, tx);
    }
    await merkeWahl(schluessel, id, pruefung.titel, pruefung.kanal, tx);
    if (ersetztWirklich) {
      await merkeUrteil(userId, schluessel, ersetztWirklich.id, "abgelehnt", "ersetzt", tx);
      await sperreVideo(schluessel, ersetztWirklich.id, ersetztWirklich.titel, ersetztWirklich.kanal, "ersetzt", tx);
    }
    await merkeUrteil(userId, schluessel, id, "gewaehlt", null, tx);
    await merkeUrteil(userId, schluessel, id, "gesehen", null, tx);
  });
  return { ok: true, video: { id, titel: pruefung.titel, kanal: pruefung.kanal } };
}
