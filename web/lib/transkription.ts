// Sprachnachricht -> Text.
//
// Der Athlet spricht in Telegram, ein Modell schreibt mit, und der TEXT geht
// wie eine getippte Nachricht an den Coach — der antwortet wie immer in
// Text. Keine Sprachausgabe zurueck, so entschieden am 03.09.2026: der
// Morgengruss lebt von Zahlen, die man ueberfliegt, und die Formatierung
// (fett, kursiv) hat in Audio keinen Platz.
//
// WARUM EIN EIGENES MODELL: keines der Chat-Modelle versteht Audio —
// DeepSeek und GLM sind text/image, Claude text/image/file (input_modalities
// live geprueft). Es schreibt Gemini 3.1 Flash-Lite in der EU-Region mit,
// und scheitert es, Gemini 3.5 Flash-Lite in derselben Region. Bis zum
// 20.10.2026 war es Gemini 2.5 Flash-Lite allein — als OpenRouter dessen
// EU-Region strich, scheiterte neun Tage lang jede Sprachnachricht. Siehe
// TRANSKRIPTION in lib/llm/modelle.ts.
//
// WAS DIESER WEG NICHT KANN: Schweizerdeutsch ist fuer jedes Modell schwerer
// als Hochdeutsch. Der Prompt verlangt die Uebertragung ins Hochdeutsche, der
// Marker (SPRACH_MARKER) haelt im gespeicherten Verlauf fest, dass es ein
// Transkript ist, und der System-Prompt des Coachs sagt ihm, bei einem Wort,
// das nicht zum Rest passt, nachzufragen statt zu raten. Wie gut es bei
// Mundart wirklich ist, zeigt erst eine echte Nachricht.
//
// KOSTEN: Audio-Tokens kosten $0.55 je Mio. (3.1 Flash-Lite, EU-Region),
// Gemini rechnet ~32 je Sekunde. Eine 30-Sekunden-Nachricht liegt damit
// unter einem Zehntelrappen. Der
// Aufruf laeuft ueber strukturierterAufruf und ist damit in api_usage,
// Budget-Waechter und Art.-9-Pinning wie jeder andere.

import { strukturierterAufruf, type AudioFormat } from "./llm/strukturiert";
import { BudgetUeberschritten } from "./llm/kontext";
import { schluesselVorhanden } from "./llm/aufruf";
import { TRANSKRIPTION, istBekannt, kannAudio, modellErlaubt } from "./llm/modelle";
import { MAX_AUFNAHME_SEKUNDEN } from "./sprachAufnahme";

/**
 * Laengste Aufnahme, die noch verarbeitet wird — dieselbe Grenze wie im
 * Browser (lib/sprachAufnahme.ts, dort definiert, weil das Modul importfrei
 * ist und ins Client-Bundle darf).
 *
 * Fuenf Minuten sind rund 750 gesprochene Woerter — mehr ist kein Nachtrag
 * zum Training, sondern ein Vortrag, und die Verarbeitung (Download,
 * Transkription, Coach-Antwort) muss ins Zeitbudget des Webhooks passen.
 * Telegram selbst erlaubt laengere Aufnahmen; die Absage ist deshalb ehrlich
 * formuliert ("sag es mir in zwei Teilen").
 */
export const MAX_SPRACH_SEKUNDEN = MAX_AUFNAHME_SEKUNDEN;

/**
 * Groessengrenze fuer den Download. Telegrams getFile liefert ueber 20 MB
 * ohnehin keinen Pfad mehr; 15 MB ist die enger gezogene Grenze — eine
 * Sprachnachricht ist bei Opus rund 3 KB je Sekunde, also nie in der Naehe,
 * nur eine als Audiodatei geschickte Aufnahme in hoher Qualitaet.
 */
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

/** 5 Minuten Sprache sind ~1'500 Tokens; Luft nach oben, aber gedeckelt. */
const MAX_TOKENS = 3000;

/**
 * Der Auftrag an das Modell. Bewusst nur Transkription, keine Deutung: die
 * Deutung ist Sache des Coachs, der den ganzen Kontext hat. Und bewusst
 * ASCII-transliteriert wie alle Prompts dieses Projekts.
 */
export const TRANSKRIPTIONS_PROMPT = [
  "Du bist ein Transkriptionsdienst fuer einen Trainings-Coach. Gib NUR den gesprochenen Text wieder, woertlich und vollstaendig.",
  "- Sprache: Hochdeutsch mit Schweizer Rechtschreibung (ss statt ß). Schweizerdeutsch oder andere Mundart uebertraegst du sinngetreu ins Hochdeutsche. Spricht jemand eine andere Sprache (Englisch, Franzoesisch), bleibt sie.",
  "- Zahlen als Ziffern (45 Minuten, 6 von 10, 12.5 km). Eigennamen und Fachbegriffe (Longrun, Intervalle, RPE, Zone 2, Watt) unveraendert.",
  "- Keine Einleitung, keine Anfuehrungszeichen, keine Zusammenfassung, keine Kommentare, nichts hinzuerfinden. Fuellwoerter und Versprecher darfst du weglassen.",
  "- Ist nichts Verstaendliches zu hoeren (Stille, nur Geraeusche, Musik), antworte mit genau: [unverstaendlich]",
].join("\n");

const UNVERSTAENDLICH = /\[unverst(ae|ä)ndlich\]/i;

/**
 * Welches Modell transkribiert.
 *
 * Kein Feld auf /admin (die Modellwahl dort kennt Chat, Bild, Plan, proaktiv,
 * intern — ein sechstes Feld fuer einen Zweck, den es einmal gibt, waere
 * Oberflaeche ohne Bedarf). Umstellbar ueber COACH_TRANSKRIPTIONS_MODELL,
 * aber NUR auf ein bekanntes Modell, das Audio kann — sonst faellt es auf die
 * Vorgabe zurueck und sagt es im Log. Ein Tippfehler in der Umgebungs-
 * variable darf keine Sprachnachricht verschlucken.
 */
export function transkriptionsModell(): string {
  const wunsch = (process.env.COACH_TRANSKRIPTIONS_MODELL || "").trim();
  if (!wunsch) return TRANSKRIPTION;
  if (istBekannt(wunsch) && kannAudio(wunsch)) return wunsch;
  console.warn(
    `[transkription] COACH_TRANSKRIPTIONS_MODELL="${wunsch}" ist unbekannt oder kann kein Audio — Vorgabe ${TRANSKRIPTION}.`,
  );
  return TRANSKRIPTION;
}

export type Transkript =
  | { ok: true; text: string; dauerMs: number }
  | {
      ok: false;
      /**
       * nicht-verfuegbar: OpenRouter nicht scharf oder Schluessel fehlt —
       *   der Athlet soll wissen, dass es an der Einrichtung liegt, nicht an
       *   seiner Aufnahme.
       * leer: das Modell hat nichts Verstaendliches gehoert.
       * fehler: Netz, Anbieter, Frist — der Aufruf ist gescheitert.
       */
      grund: "nicht-verfuegbar" | "leer" | "fehler";
      detail?: string;
    };

/**
 * Anfuehrungszeichen und Rahmen-Whitespace weg, Mehrfach-Leerzeichen zusammen —
 * und ß zu ss. Der Prompt verlangt Schweizer Rechtschreibung, das Modell hielt
 * sich im Live-Test trotzdem nicht daran ("Spaß", "heißt"). Die Ersetzung ist
 * deterministisch und verlustfrei: die Schweizer Schreibung kennt kein ß.
 */
function saeubere(roh: string): string {
  return roh
    .trim()
    .replace(/^[„"“»«']+|[“"”»«']+$/g, "")
    .replace(/ß/g, "ss")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/**
 * Drei Gruende, drei Saetze — der Athlet soll wissen, ob es an ihm lag.
 * Fuer Telegram UND den Web-Chat derselbe Wortlaut.
 */
export function sprachFehlerText(t: Extract<Transkript, { ok: false }>): string {
  switch (t.grund) {
    case "leer":
      return "Ich habe nichts verstanden — war die Aufnahme leer oder sehr leise? Versuch es nochmal oder schreib es mir.";
    case "nicht-verfuegbar":
      return "Sprachnachrichten sind hier noch nicht eingeschaltet — schreib es mir bitte als Text.";
    default:
      return "Die Sprachnachricht konnte ich gerade nicht verarbeiten — schreib es mir kurz als Text.";
  }
}

/**
 * Eine Aufnahme in Text.
 *
 * Gibt IMMER ein Ergebnis zurueck statt zu werfen (wie lib/trainingHistory.ts):
 * der Aufrufer sitzt im Telegram-Webhook und muss dem Athleten in jedem Fall
 * etwas sagen — eine Ausnahme dort hiesse Schweigen.
 */
export async function transkribiere(
  userId: string,
  audio: { base64: string; format: AudioFormat; dauerSek?: number },
): Promise<Transkript> {
  const model = transkriptionsModell();
  const erlaubt = modellErlaubt(model, { fremdErlaubt: true });
  if (!erlaubt.ok) return { ok: false, grund: "nicht-verfuegbar", detail: erlaubt.grund };
  if (!schluesselVorhanden(model)) return { ok: false, grund: "nicht-verfuegbar", detail: "OPENROUTER_API_KEY fehlt" };

  try {
    const r = await strukturierterAufruf({
      userId,
      label: "transkription",
      // Die Nachricht des Athleten IST der Anlass — sie darf bei knappem
      // Call-Budget nicht als Nebenaufruf abgeschnitten werden.
      notwendig: true,
      herkunft: "transkription",
      model,
      maxTokens: MAX_TOKENS,
      system: TRANSKRIPTIONS_PROMPT,
      inhalt: [
        { art: "audio", format: audio.format, base64: audio.base64 },
        { art: "text", text: "Transkribiere diese Sprachnachricht." },
      ],
    });
    const text = saeubere(r.text);
    if (!text || UNVERSTAENDLICH.test(text)) return { ok: false, grund: "leer" };
    return { ok: true, text, dauerMs: r.dauerMs };
  } catch (err) {
    console.error(`[transkription] fehlgeschlagen fuer ${userId} (${model}):`, err);
    const detail = String(err).slice(0, 200);
    if (!istEigeneGrenze(err)) await meldeAusfall(userId, detail);
    return { ok: false, grund: "fehler", detail };
  }
}

/** Eine Grenze, die WIR setzen (Budget, Notbremse, Zeit, Abo-Pause) — kein Ausfall des Anbieters. */
function istEigeneGrenze(err: unknown): boolean {
  if (err instanceof BudgetUeberschritten) return true;
  return err instanceof Error && ["ZeitbudgetErschoepft", "GesamtbudgetErreicht", "NotbremseErreicht", "AboPausiert"].includes(err.name);
}

/**
 * Scheitern beide hoerenden Modelle, erfaehrt es der Betreiber — hoechstens
 * einmal am Tag (sendeOpsAlarm). Vom 21. bis 29.10.2026 scheiterte jede
 * Sprachnachricht, und niemand merkte es: der Athlet las "schreib es mir kurz
 * als Text", und ohne Antwort bekommt api_usage keine Zeile.
 *
 * Dynamisch geladen: opsAlarm zieht lib/telegram.ts, und das laedt diese
 * Datei — statisch waere das ein Importkreis.
 */
async function meldeAusfall(userId: string, detail: string): Promise<void> {
  try {
    const { sendeOpsAlarm } = await import("./opsAlarm");
    await sendeOpsAlarm(
      "transkription",
      [
        "⚠️ Eine Sprachnachricht liess sich nicht in Text umwandeln — beide Modelle sind gescheitert.",
        "",
        `Konto ${userId.slice(0, 8)}: ${detail}`,
        "",
        // Die Modellseite, nicht die API-Adresse: openrouter.ai/api gehoert
        // allein der Provider-Schicht (scripts/guard-llm.mjs), und die Seite
        // zeigt dieselben Anbieter lesbar.
        "Der Athlet hat «schreib es mir kurz als Text» bekommen. Kommt das wieder, fuehrt OpenRouter das Modell " +
          `womöglich nicht mehr in der EU-Region (so am 20.10. bei Gemini 2.5 Flash-Lite). Anbieter des Modells: https://openrouter.ai/${TRANSKRIPTION}`,
      ].join("\n"),
    );
  } catch (err) {
    console.error("[transkription] Betreiber-Meldung fehlgeschlagen:", err);
  }
}
