// Sprachnachricht im Browser: welches Format, wie lang, wie gross.
//
// EIGENES MODUL OHNE IMPORTE. Es wird von der Client-Komponente
// (components/SprachAufnahme.tsx) UND vom Server (lib/transkription.ts,
// lib/sprachnachrichtWeb.ts) gelesen. lib/transkription.ts zieht die ganze
// LLM-Schicht samt Anthropic-SDK mit — die gehoert in kein Browser-Bundle,
// deshalb liegen die gemeinsamen Grenzen hier und nicht dort.
//
// WARUM KEINE UMWANDLUNG IM BROWSER: was MediaRecorder liefert, nimmt
// OpenRouter direkt an — live gegen Gemini belegt (03.09.2026) mit echten
// Chromium-Aufnahmen: audio/webm;codecs=opus als "webm" und
// audio/mp4;codecs=mp4a.40.2 als "m4a", beide woertlich richtig transkribiert.
// Eine Umwandlung nach WAV haette die Datei verzehnfacht (16 kHz PCM sind
// 32 KB je Sekunde, bei Vercels 4-MB-Grenze also zwei Minuten statt fuenf).

/**
 * Laengste Aufnahme — fuer Telegram (lib/transkription.ts) und Web dieselbe.
 * Fuenf Minuten sind rund 750 gesprochene Woerter; mehr ist kein Nachtrag
 * zum Training, sondern ein Vortrag.
 */
export const MAX_AUFNAHME_SEKUNDEN = 5 * 60;

/**
 * Obergrenze fuer den Upload aus dem Browser. Vercels Grenze fuer den
 * Anfragekoerper eines Route Handlers liegt bei ~4.5 MB und ist nicht
 * konfigurierbar — dieselbe Grenze wie bei den Foto-Anhaengen im Chat.
 * Bei 48 kbit/s sind fuenf Minuten rund 1.8 MB, also weit darunter; nur ein
 * Browser, der die Bitrate ignoriert, kommt in die Naehe.
 */
export const MAX_WEB_AUFNAHME_BYTES = 4 * 1024 * 1024;

/**
 * Bitrate fuer die Aufnahme. Opus ist bei 48 kbit/s fuer Sprache praktisch
 * transparent; ohne die Vorgabe nimmt Chromium ~128 kbit/s (gemessen: 190 KB
 * fuer 12 Sekunden), was fuenf Minuten ueber die Upload-Grenze truege.
 */
export const AUFNAHME_BITRATE = 48_000;

/** Die Formatkennung, wie OpenRouter sie im input_audio-Teil erwartet. */
export type AufnahmeFormat = "webm" | "ogg" | "m4a";

export type AufnahmeKandidat = { mime: string; format: AufnahmeFormat; endung: string };

/**
 * Reihenfolge = Praeferenz. Opus zuerst (kleiner und fuer Sprache besser als
 * AAC bei gleicher Bitrate), dann AAC fuer Safari/iOS, das kein Opus
 * aufnimmt. Chromium kann seit 2025 auch audio/mp4 — es faellt trotzdem auf
 * webm, weil das die erste Zeile ist, die es unterstuetzt.
 */
export const AUFNAHME_KANDIDATEN: readonly AufnahmeKandidat[] = [
  { mime: "audio/webm;codecs=opus", format: "webm", endung: "webm" },
  { mime: "audio/ogg;codecs=opus", format: "ogg", endung: "ogg" },
  { mime: "audio/mp4;codecs=mp4a.40.2", format: "m4a", endung: "m4a" },
  { mime: "audio/mp4", format: "m4a", endung: "m4a" },
];

/**
 * Das erste Format, das dieser Browser aufnehmen kann.
 *
 * Die Pruefung kommt als Funktion herein (MediaRecorder.isTypeSupported),
 * damit die Auswahl ohne Browser pruefbar ist — Chrome, Safari und Firefox
 * antworten auf dieselbe Liste verschieden, und genau diese Antworten sind
 * der Test.
 */
export function waehleAufnahmeFormat(istUnterstuetzt: (mime: string) => boolean): AufnahmeKandidat | null {
  for (const k of AUFNAHME_KANDIDATEN) {
    try {
      if (istUnterstuetzt(k.mime)) return k;
    } catch {
      // ein Browser, der bei einer unbekannten Kennung wirft statt false zu sagen
    }
  }
  return null;
}

/** Gibt es hier ueberhaupt Mikrofon und Recorder? Auf dem Server: nein. */
export function kannAufnehmen(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator | undefined;
  return typeof MediaRecorder !== "undefined" && typeof nav?.mediaDevices?.getUserMedia === "function";
}

/** 67 -> "1:07". */
export function formatDauer(sekunden: number): string {
  const s = Math.max(0, Math.floor(sekunden));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
