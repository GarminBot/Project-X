// Ein Video zu einer Uebung, im Chat (23.11.2026).
//
// ── DER WUNSCH ──────────────────────────────────────────────────────────────
// Fynn, woertlich: "Der bot soll such auf youtube videos zugreiffen könne bzw
// nach videos suchen. Wenn jemand fragt wie die und die übung geht. Soll er
// antworten können mit einem video fals gefragt."
//
// ── WOHER DAS VIDEO KOMMT ───────────────────────────────────────────────────
// 1. Zuerst das Video, das Sniixx bei dieser Uebung auf /plan zeigt: die
//    gemeinsame Wahl (lib/uebungVideoWahl.ts), ausgesucht nach Quelle und von
//    Athleten ersetzt, wenn es nicht passte. Kostet kein Kontingent. Vorher
//    fragt oEmbed, ob es das Video noch gibt — im Chat fehlt der Knopf
//    "passt nicht", mit dem auf /plan ein totes Video verschwindet.
// 2. Gibt es keins, will der Athlet ein anderes oder etwas Bestimmtes (eine
//    Variante, eine Sprache), sucht der Server bei YouTube (lib/youtube.ts),
//    standardmaessig mit demselben Begriff wie der Link "Auf YouTube suchen"
//    auf /plan. Was bei dieser Uebung gesperrt ist, faellt weg, ebenso alles
//    ueber 15 Minuten: lib/uebungVideos.ts nennt als Gefahr einer blinden
//    Suche ausdruecklich "eine Stunde Workout".
//    Ein Suchtreffer wird NIE in uebung_videos uebernommen. Fuer alle gilt
//    nur, was ein Athlet auf /plan waehlt — das hier ist eine Antwort an
//    einen, keine Wahl fuer alle.
// 3. Geht beides nicht (kein Schluessel, Kontingent leer, Grenze erreicht,
//    kein Treffer), haengt ein Link auf die YouTube-Suche an — ehrlich als
//    Suche beschriftet, wie auf /plan.
//
// ── WARUM DAS MODELL KEINEN LINK SCHREIBT ───────────────────────────────────
// Das Ergebnis traegt den Marker [[video: …]]. Die Chat-Schleifen nehmen ihn
// heraus, BEVOR das Modell das Ergebnis liest, und haengen ihn an die fertige
// Antwort (trenneBeilagen und mitBeilagen in lib/chatMarker.ts), wie die PDFs
// des Essplans. Das Modell sieht also keine Video-Kennung und kann keine
// erfinden, und ohne Aufruf gibt es kein Video.
//
// ── DATENSCHUTZ ─────────────────────────────────────────────────────────────
// An Google geht vom Server nur der Suchbegriff bzw. die Video-Kennung, nicht
// die Nachricht des Athleten und nicht seine IP-Adresse. Im Web-Chat laedt das
// Video erst nach "Video laden" (components/coach/ChatVideo.tsx). Beschrieben
// in content/datenschutz.md, "Übungsvideos".

import type Anthropic from "@anthropic-ai/sdk";
import { leseMarker, videoMarker, videoSucheMarker, type ChatVideo } from "./chatMarker";
import { normiere } from "./uhr/garminKraft";
import { kuratiertesVideo, uebungsSchluessel, type UebungVideo } from "./uebungVideos";
import { istGesperrt, waehleVideo, type VideoLage } from "./uebungVideoWahl";
import { pruefeYoutubeVideo, sucheYoutube, youtubeDetails, type YoutubeDetails } from "./youtube";

/** Laenger ist keine Vorfuehrung mehr, sondern ein ganzes Workout. */
export const MAX_DAUER_SEK = 15 * 60;

/** So viele Treffer holt die Suche — je weiter unten, desto weniger passt es meist. */
const TREFFER = 10;

export const UEBUNG_VIDEO_TOOL: Anthropic.Tool = {
  name: "find_exercise_video",
  description:
    "Hängt ein YouTube-Video an deine Antwort, das eine Übung vorführt (Kraft, Athletik, Mobilisation, Dehnen, Lauf-ABC). Zuerst das Video, das Sniixx bei dieser Übung im Plan zeigt; gibt es keins, einen Treffer der YouTube-Suche. Nimm das, wenn der Athlet fragt, wie eine Übung geht, oder ein Video will. Das Video setzt der Code unter deine Antwort — schreib selbst nie einen YouTube-Link.",
  input_schema: {
    type: "object",
    properties: {
      uebung: {
        type: "string",
        description: "Name der Übung, wie er im Plan steht oder wie der Athlet sie nennt, z.B. 'Bulgarian Split Squat', 'Copenhagen Plank', 'Hüftmobilisation'.",
      },
      suchbegriff: {
        type: "string",
        description:
          "Nur, wenn der Athlet etwas Bestimmtes will (eine Variante, eine Sprache, für Anfänger): ein eigener Suchbegriff für YouTube, z.B. 'Copenhagen Plank Anfänger Variante'. Dann wird gesucht statt das Video aus dem Plan genommen. Sonst weglassen.",
      },
      anderes: {
        type: "boolean",
        description: "true, wenn der Athlet ein ANDERES Video will als das, das du ihm zuletzt geschickt hast.",
      },
    },
    required: ["uebung"],
  },
};

export type UebungVideoToolInput = { uebung?: unknown; suchbegriff?: unknown; anderes?: unknown };

/** Was das Werkzeug von aussen braucht — im Test gestellt, im Betrieb die echten Wege. */
export type VideoUmgebung = {
  apiSchluessel: string | undefined;
  abrufen: typeof fetch;
  /** Die gemeinsame Wahl zu diesen Schluesseln; null, wenn die Datenbank nicht antwortet (dann gilt die Liste). */
  ladeLage: (schluessel: string[]) => Promise<VideoLage | null>;
  /** Die Videos, die der Coach diesem Athleten zuletzt geschickt hat — fuer "ein anderes". */
  zuletztGeschickt: (userId: string) => Promise<string[]>;
  /** Darf dieser Athlet jetzt bei YouTube suchen? Zaehlt den Versuch (VIDEO_SUCHE_REGEL). */
  sucheErlaubt: (userId: string) => Promise<boolean>;
};

/**
 * Die echten Wege. Die Datenbank-Module erst im Ablauf geladen: so bleibt
 * dieses Modul ohne Datenbank pruefbar, und es entsteht kein Importkreis zur
 * Werkzeugliste (tests/werkzeugImportKreis.test.mjs).
 */
function betrieb(): VideoUmgebung {
  return {
    apiSchluessel: process.env.YOUTUBE_API_KEY?.trim() || undefined,
    abrufen: fetch,
    ladeLage: async (schluessel) => (await import("./uebungVideoRepo")).ladeVideoLageSicher(schluessel),
    zuletztGeschickt: async (userId) => {
      const { getCoachMessages } = await import("./repo");
      return zuletztGeschickteVideos(await getCoachMessages(userId, 2, 40));
    },
    sucheErlaubt: async (userId) => {
      const { pruefeUndZaehle, VIDEO_SUCHE_REGEL } = await import("./rateLimit");
      return (await pruefeUndZaehle("video-suche", userId, VIDEO_SUCHE_REGEL)).erlaubt;
    },
  };
}

/** Die Video-Kennungen aus den letzten Antworten des Coachs (aus den Markern, die gespeichert sind). */
export function zuletztGeschickteVideos(nachrichten: readonly { role: string; content: string }[], letzte = 6): string[] {
  const ids: string[] = [];
  const vomCoach = nachrichten.filter((n) => n.role === "assistant").slice(-letzte);
  for (const n of vomCoach) for (const v of leseMarker(n.content).videos) if (!ids.includes(v.id)) ids.push(v.id);
  return ids;
}

/** Eine Zeile, gekuerzt — was das Modell als Text schickt, oder "". */
function einzeilig(roh: unknown, max: number): string {
  return typeof roh === "string" ? roh.replace(/\s+/g, " ").trim().slice(0, max).trim() : "";
}

/** Woerter, die jede Suche nach einer Uebung traegt — sie machen einen Suchbegriff nicht "bestimmt". */
const FUELLWOERTER = new Set([
  "richtige", "richtig", "richtiger", "korrekte", "korrekt", "ausfuehrung", "anleitung", "technik", "erklaert", "erklaerung",
  "uebung", "uebungen", "video", "videos", "tutorial", "youtube", "zeigen", "wie", "geht", "die", "der", "das", "den", "eine", "ein",
  "how", "to", "do", "a", "the", "proper", "correct", "form", "exercise", "technique",
]);

/**
 * Will der Athlet mit dem Suchbegriff etwas BESTIMMTES — mehr als die Uebung
 * selbst? Nur dann geht die Suche vor das Video aus dem Plan.
 *
 * WARUM: Modelle fuellen freiwillige Felder gern aus. "Copenhagen Plank
 * Anleitung" zur Uebung "Copenhagen Plank" ist kein Wunsch, sondern dieselbe
 * Frage — und sie soll das ausgesuchte Video bekommen, nicht den ersten
 * Treffer der Suche. "Copenhagen Plank Anfänger" oder "Squat auf Englisch"
 * ist ein Wunsch.
 */
export function bestimmterWunsch(uebung: string, suchbegriff: string): boolean {
  const eigene = new Set(normiere(uebung).split(" "));
  return normiere(suchbegriff)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean)
    .some((w) => !eigene.has(w) && !FUELLWOERTER.has(w));
}

const SPRACHEN: Record<string, string> = {
  de: "deutsch",
  en: "englisch",
  fr: "französisch",
  it: "italienisch",
  es: "spanisch",
  ohne: "ohne Worte",
};

function dauerText(sek: number | null | undefined): string {
  if (!sek || sek <= 0) return "";
  return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")} Min`;
}

/** "(4:13 Min, englisch)" — nur, was bekannt ist. */
function eckdaten(dauerSek: number | null | undefined, sprache: string | null | undefined): string {
  const teile = [dauerText(dauerSek), sprache ? (SPRACHEN[sprache] ?? sprache) : ""].filter(Boolean);
  return teile.length > 0 ? ` (${teile.join(", ")})` : "";
}

const SO_GEHT_ES =
  "Das Video setzt der Code unter deine Antwort: im Web-Chat zum Abspielen, in Telegram und WhatsApp als Link. Schreib selbst keinen Link, keine Adresse und keine Video-Kennung, und versprich nichts über den Inhalt, was der Titel nicht sagt.";

function mitVideo(video: ChatVideo, zeilen: string[]): string {
  return [...zeilen, SO_GEHT_ES, videoMarker(video)].join("\n");
}

function herkunftListe(v: UebungVideo): string {
  if (v.herkunft === "athlet") {
    return `Herkunft: das Video, das Sniixx bei dieser Übung im Plan zeigt — von einem Athleten für alle gewählt${v.geprueft ? `, von ${v.gesehenVon} Athleten angesehen und von niemandem ersetzt` : ""}.`;
  }
  return `Herkunft: das Video, das Sniixx bei dieser Übung im Plan zeigt — ausgesucht nach der Quelle (Physiotherapie, Verbände, Sportmedizin)${v.geprueft ? `, von ${v.gesehenVon} Athleten angesehen und von niemandem ersetzt` : ""}.`;
}

function ohneVideo(begriff: string, grund: string): string {
  return [
    `Kein Video angehängt: ${grund}`,
    `Unter deine Antwort setzt der Code stattdessen einen Link auf die YouTube-Suche nach «${begriff}». Sag ehrlich, dass es eine Suche ist und kein ausgesuchtes Video, und schreib selbst keinen Link.`,
    videoSucheMarker(begriff),
  ].join("\n");
}

/** Passt ein Treffer nach seinen Details? Ohne Details (Abruf gescheitert) entscheidet nur die Suche. */
function passtNachDetails(d: YoutubeDetails | undefined): boolean {
  return Boolean(d && d.dauerSek !== null && d.dauerSek > 0 && d.dauerSek <= MAX_DAUER_SEK);
}

export async function executeUebungVideoTool(userId: string, input: UebungVideoToolInput, umgebung: Partial<VideoUmgebung> = {}): Promise<string> {
  const u: VideoUmgebung = { ...betrieb(), ...umgebung };
  const uebung = einzeilig(input.uebung, 80);
  if (uebung.length < 2) return "Keine Übung angegeben — nenne sie beim Namen, z.B. 'Bulgarian Split Squat'. Es ist kein Video angehängt.";
  const suchbegriff = einzeilig(input.suchbegriff, 100);
  const wunsch = suchbegriff.length >= 2 && bestimmterWunsch(uebung, suchbegriff);
  const anderes = input.anderes === true || input.anderes === "true";

  // Rahmen ("Einwärmen", "Mobilisation") hat keinen Schluessel und kein Video
  // im Plan — dann direkt zur Suche.
  const schluessel = uebungsSchluessel(uebung);
  const lage = schluessel ? await u.ladeLage([schluessel]).catch(() => null) : null;
  const geschickt = anderes ? await u.zuletztGeschickt(userId).catch(() => [] as string[]) : [];

  // ── 1. Das Video, das Sniixx bei dieser Uebung zeigt ────────────────────
  if (schluessel && !wunsch) {
    const v = lage ? waehleVideo(schluessel, lage) : kuratiertesVideo(schluessel);
    if (v && !geschickt.includes(v.id)) {
      const p = await pruefeYoutubeVideo(v.id, u.abrufen);
      // Gibt es das Video nicht mehr, weiter zur Suche. Antwortet YouTube nur
      // gerade nicht, bleibt es dabei: es war beim Waehlen geprueft.
      if (p.ok || p.grund === "netz") {
        const titel = p.ok ? p.titel : v.titel;
        const kanal = p.ok ? p.kanal : v.kanal;
        return mitVideo({ id: v.id, quelle: "liste", titel, kanal }, [
          `Video angehängt: «${titel}» von ${kanal || "unbekanntem Kanal"}${eckdaten(null, v.sprache)}.`,
          herkunftListe(v),
        ]);
      }
      console.warn(`find_exercise_video: das Video ${v.id} bei ${schluessel} gibt es nicht mehr (${p.grund}) — suche ein anderes`);
    }
  }

  // ── 2. Die YouTube-Suche ─────────────────────────────────────────────────
  const begriff = suchbegriff.length >= 2 ? suchbegriff : `${uebung} richtige Ausführung`;
  if (!u.apiSchluessel) return ohneVideo(begriff, "Die Suche auf YouTube ist bei Sniixx nicht eingerichtet.");
  if (!(await u.sucheErlaubt(userId).catch(() => true))) {
    return ohneVideo(begriff, "Die Videosuchen dieses Athleten sind für heute aufgebraucht (Grenze je Tag, damit das gemeinsame Kontingent für alle reicht).");
  }
  const r = await sucheYoutube(begriff, u.apiSchluessel, u.abrufen, TREFFER);
  if (!r.ok) {
    if (r.grund === "schluessel") console.error("find_exercise_video: der API-Schluessel wird abgelehnt (YOUTUBE_API_KEY pruefen)");
    return ohneVideo(
      begriff,
      r.grund === "kontingent" ? "Das Tageskontingent der YouTube-Suche ist für heute aufgebraucht." : "YouTube hat gerade nicht geantwortet.",
    );
  }
  const kandidaten = r.treffer.filter((t) => !geschickt.includes(t.id) && !(schluessel && lage && istGesperrt(schluessel, t.id, lage)));
  const details = kandidaten.length > 0 ? await youtubeDetails(kandidaten.map((t) => t.id), u.apiSchluessel, u.abrufen) : null;
  const passend = details ? kandidaten.filter((t) => passtNachDetails(details.get(t.id))) : kandidaten;
  const t = passend[0];
  if (!t) return ohneVideo(begriff, "Die Suche fand kein kurzes Video (höchstens 15 Minuten), das die Übung vorführt.");
  const d = details?.get(t.id);
  return mitVideo({ id: t.id, quelle: "suche", titel: t.titel, kanal: t.kanal }, [
    `Video angehängt: «${t.titel}» von ${t.kanal || "unbekanntem Kanal"}${eckdaten(d?.dauerSek, d?.sprache)}.`,
    `Herkunft: der erste passende Treffer der YouTube-Suche nach «${begriff}» — bei Sniixx hat ihn niemand ausgesucht oder angesehen. Sag das in einem Halbsatz dazu, mit der Bitte um Bescheid, wenn es nicht passt.`,
  ]);
}
