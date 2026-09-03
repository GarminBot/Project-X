// Was fuer eine Datei hat der Athlet geschickt — und was faengt der Coach
// damit an?
//
// EIGENES MODUL OHNE IMPORTE, aus zwei Gruenden. Erstens ist das hier reine
// Entscheidung ohne Netz und ohne Datenbank, waehrend lib/telegram.ts den
// halben Abhaengigkeitsgraphen mitzieht (Chat, Plan, Repo) — pruefbar ist es
// nur getrennt. Zweitens ist genau diese Entscheidung die Stelle, an der der
// Fehler sass, den das hier beseitigt: bis zum 18.08. gab es fuer Dokumente
// ueberhaupt keinen Zweig, der Handler endete mit `if (!text) return;`, und
// ein PDF ueber Telegram verschwand spurlos — keine Antwort, kein Log.

// Der einzige Import ist ein TYP-Import (zur Laufzeit geloescht) — das Modul
// bleibt damit importfrei und ohne Netz und Datenbank pruefbar.
import type { AudioFormat } from "./llm/strukturiert";

/**
 * Audio, wie Telegram es liefert. Eine Sprachnachricht (Mikrofon-Knopf) ist
 * IMMER audio/ogg mit Opus darin; die anderen Typen kommen nur, wenn jemand
 * eine Audiodatei weiterleitet oder "als Datei" schickt.
 */
export type TgAudioTyp = "audio/ogg" | "audio/mpeg" | "audio/mp4" | "audio/wav" | "audio/flac" | "audio/aac" | "audio/aiff" | "audio/webm";

/** Was wir aus Telegram herunterladen und weiterreichen koennen. */
export type TgMediaType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | TgAudioTyp;

/** Bildtypen, die der Coach tatsaechlich verstehen kann (CoachImage). */
export type TgBildTyp = Extract<TgMediaType, "image/jpeg" | "image/png" | "image/webp">;

/**
 * Der Mime-Typ, wie Telegram ihn liefert — tolerant gelesen.
 *
 * Telegram haengt gelegentlich Parameter an ("application/pdf; qs=0.001"),
 * und die Gross-/Kleinschreibung ist nicht garantiert. Streng zu vergleichen
 * hiesse, ein gueltiges PDF als "unbekannt" abzuweisen.
 */
const normalisiert = (mimeType: string | undefined): string =>
  (mimeType ?? "").toLowerCase().split(";")[0].trim();

/**
 * Was ist das fuer eine Datei?
 *
 * DER DATEINAME ENTSCHEIDET BEI GPX, nicht der Mime-Typ. Streckendateien
 * kommen je nach Quelle als application/gpx+xml, als text/xml oder — am
 * haeufigsten — als application/octet-stream an. Nur die Endung ist
 * verlaesslich, und wer sie ignoriert, weist eine gueltige Strecke als
 * "unbekannt" ab.
 */
export function dokumentArt(mimeType: string | undefined, dateiname?: string): "bild" | "pdf" | "gpx" | "unbekannt" {
  const t = normalisiert(mimeType);
  if ((dateiname ?? "").toLowerCase().trim().endsWith(".gpx") || t.includes("gpx")) return "gpx";
  if (t === "image/jpeg" || t === "image/jpg" || t === "image/png" || t === "image/webp") return "bild";
  if (t === "application/pdf") return "pdf";
  return "unbekannt";
}

/**
 * Bildtyp fuer den Coach-Aufruf.
 *
 * `image/jpg` ist derselbe Typ wie `image/jpeg`, wird aber von manchen Geraeten
 * so gemeldet. Unbekanntes faellt auf jpeg zurueck statt zu werfen: erreichbar
 * ist das nur ueber den Bild-Zweig, der bereits geprueft hat — ein Rueckfall
 * ist dort trotzdem besser als eine Ausnahme mitten im Webhook.
 */
export function bildTypFuer(mimeType: string | undefined): TgBildTyp {
  const t = normalisiert(mimeType);
  return t === "image/png" ? "image/png" : t === "image/webp" ? "image/webp" : "image/jpeg";
}

/**
 * Kennzeichnet eine transkribierte Sprachnachricht im gespeicherten Verlauf.
 *
 * Drei Leser: der Web-Chat (der Athlet sieht, WAS verstanden wurde — bei
 * Mundart der einzige Weg, einen Hoerfehler zu erkennen), der System-Prompt
 * des Coachs (lib/coach.ts: hinter dem Marker steht ein Transkript, bei
 * Unklarheit nachfragen) und die Schnellantwort-Regeln (lib/engines/
 * quickReply.ts), fuer die ein gesprochenes "acht" dasselbe ist wie ein
 * getipptes. Liegt HIER, weil alle drei importfrei darauf zugreifen koennen.
 */
export const SPRACH_MARKER = "🎤 ";

/** Den Marker abstreifen — fuer Regeln, die den reinen Wortlaut brauchen. */
export const ohneSprachMarker = (text: string): string => text.replace(/^\s*🎤\s*/u, "");

/**
 * Welches Audioformat steckt dahinter — in der Kennung, die OpenRouter im
 * input_audio-Teil erwartet, plus der Mime-Typ fuer den Download.
 *
 * Telegrams Sprachnachricht ist der Normalfall: audio/ogg (Opus). Als "ogg"
 * live gegen Gemini belegt (03.09.2026) — die OpenRouter-Doku nennt das
 * Format "OGG Vorbis", der Anbieter dekodiert aber auch Opus im Ogg-Container.
 * Der Dateiname entscheidet, wenn der Mime-Typ fehlt oder nichtssagend ist
 * (application/octet-stream bei weitergeleiteten Dateien).
 *
 * Seit dem Web-Chat auch fuer Browser-Aufnahmen (lib/sprachnachrichtWeb.ts):
 * Chrome liefert audio/webm;codecs=opus, Safari audio/mp4 — beide live gegen
 * Gemini belegt. Die Parameter hinter dem Strichpunkt nimmt `normalisiert` weg.
 */
export function audioFormatAus(
  mimeType: string | undefined,
  dateiname?: string,
): { mime: TgAudioTyp; format: AudioFormat } | null {
  const t = normalisiert(mimeType);
  const name = (dateiname ?? "").toLowerCase().trim();
  const endung = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  if (t === "audio/ogg" || t === "audio/opus" || t === "audio/oga" || ["ogg", "oga", "opus"].includes(endung)) {
    return { mime: "audio/ogg", format: "ogg" };
  }
  if (t === "audio/mpeg" || t === "audio/mp3" || endung === "mp3") return { mime: "audio/mpeg", format: "mp3" };
  if (t === "audio/mp4" || t === "audio/x-m4a" || t === "audio/m4a" || endung === "m4a") return { mime: "audio/mp4", format: "m4a" };
  if (t === "audio/aac" || endung === "aac") return { mime: "audio/aac", format: "aac" };
  if (t === "audio/wav" || t === "audio/x-wav" || t === "audio/wave" || endung === "wav") return { mime: "audio/wav", format: "wav" };
  if (t === "audio/flac" || t === "audio/x-flac" || endung === "flac") return { mime: "audio/flac", format: "flac" };
  if (t === "audio/aiff" || t === "audio/x-aiff" || endung === "aiff" || endung === "aif") return { mime: "audio/aiff", format: "aiff" };
  if (t === "audio/webm" || endung === "webm") return { mime: "audio/webm", format: "webm" };
  return null;
}
