// Gemeinsame Telegram-Logik — genutzt sowohl von der Webhook-Route
// (app/api/telegram/webhook/route.ts, für produktives Hosting) als auch vom
// optionalen lokalen Polling-Skript (scripts/telegram-bot.ts, für Tests ohne
// öffentliche URL). Die eigentliche Coach-Logik ist in lib/chatbot.ts
// geteilt (auch von WhatsApp genutzt).
//
// Foto-Handling: Telegram liefert Fotos nie als URL/Base64 im Webhook-
// Payload, nur eine file_id — der eigentliche Download läuft über einen
// zweiten API-Call (getFile -> file_path -> eigener HTTP-Download, siehe
// downloadTelegramFile).
//
// Ein Foto geht danach als BILD an den Coach, der selbst entscheidet, worum
// es geht. Früher galt hier jedes Foto pauschal als Essensfoto, mit einem
// eigenen Zustandsautomaten für die Zeigefinger-Kalibrierung — ein
// fotografierter Trainingsplan wurde deshalb mit "das ist dein erstes
// Essensfoto" beantwortet. Das Referenzmass bleibt erhalten
// (athleteProfiles.indexFingerCm), wird jetzt aber als Hinweis mitgegeben
// und vom Coach über update_athlete_settings gesetzt, wenn der Athlet die
// Zahl nennt.

import { askCoach, coachNameFuer, linkCodeEinloesen } from "./chatbot";
import { bewertungsKnopf } from "./bewertungAntwort";
import { CHAT_REGEL, DOKUMENT_REGEL, PDF_REGEL, pruefeUndZaehle, sperrText } from "./rateLimit";
import { ESSPLAN_VERWEIS } from "./essplan";
import { PDF_NAMEN, type PdfArt } from "./essplanDatei";
import { dispatchProactiveCheck } from "./proactive";
import { publicAppUrl } from "./appUrl";

/**
 * Was ein verknuepfter, aber noch nicht eingerichteter Athlet per Messenger liest.
 * Der Weg in die App ist ein Knopf (Telegram) bzw. eine Adresse (WhatsApp).
 */
export function einrichtungHinweis(): string {
  return "Bevor wir loslegen, richte dich kurz in der App ein — das dauert etwa fünf Minuten.\n\nDanach schreibe ich dir hier.\n\n[[link: Einrichtung öffnen | /einrichten]]";
}
import {
  addCoachMessage,
  addMemoryEntry,
  beanspruecheUpdate,
  getAthleteProfile,
  getUserIdByExternalId,
  gibUpdateFrei,
  hatNachrichtNach,
} from "./repo";
import { aboPauseAntwort } from "./budget";
import { chatBefehleNachVerknuepfen } from "./telegramProfil";
import { hilfeText } from "./engines/quickReply";
import { extractTrainingHistoryFromPdf } from "./trainingHistory";
import { strippeMarker } from "./chatMarker";
import { bildTyp } from "./bildTyp";
import { fotoNachricht, portionsHinweis } from "./fotoHinweis";
import { bewerteEinheit, rueckfrageMitSkala } from "./rpeAblauf";
import {
  aboBestaetigungsTasten,
  leseTastenDaten,
  morgenFrage,
  morgenNotiert,
  morgenTasten,
  nachfrageTasten,
  nachfrageText,
  nachWahl,
  ohneAntworten,
  tastenText,
  telegramFassung,
  type Tastatur,
} from "./telegramTasten";
import { rpeBestaetigung } from "./rpeSkala";
import { MORGEN_KARTE, morgenKarteOffen } from "./morgenCheck";
import { speichereMorgenItem } from "./morgenKarteSpeichern";
import { todayIsoIn } from "./time";
import { entferneFormat, teileText, zuTelegramHtml } from "./textFormat";
import { audioFormatAus, bildTypFuer, dokumentArt, SPRACH_MARKER, type TgBildTyp, type TgMediaType } from "./telegramDatei";
import { MAX_AUDIO_BYTES, MAX_SPRACH_SEKUNDEN, sprachFehlerText, transkribiere } from "./transkription";
import { verarbeiteGpxAnhang } from "./gpxAnhang";
import { durchsVorliebenTor } from "./gespraechsStand";
import { anbieterFetch } from "./anbieterFetch";

/**
 * Welcher Bot spricht: der des Coachs (TELEGRAM_BOT_TOKEN) oder der eigene
 * der Marketing-Zentrale (MARKETING_TELEGRAM_BOT_TOKEN). WELCHER fuer das
 * Marketing gilt, entscheidet nur lib/marketing/telegramBot.ts (marketingBot);
 * hier steht bloss, welcher Schluessel zu welchem Bot gehoert.
 */
export type TelegramBot = "coach" | "marketing";

function token(bot: TelegramBot = "coach"): string {
  if (bot === "marketing") {
    const m = process.env.MARKETING_TELEGRAM_BOT_TOKEN?.trim();
    if (!m) throw new Error("MARKETING_TELEGRAM_BOT_TOKEN fehlt.");
    return m;
  }
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN fehlt (siehe web/.env.local).");
  return t;
}

const VERBORGEN = "<Bot-Schlüssel>";

/**
 * Entfernt jeden Bot-Schluessel aus einem Text.
 *
 * Der Schluessel steht in JEDER Telegram-Adresse (api.telegram.org/bot<TOKEN>/…).
 * Ein Fehler, der die Adresse nennt — am greifbarsten „Failed to parse URL
 * from https://api.telegram.org/bot…“, wenn in Vercel ein Leerzeichen oder
 * Zeilenumbruch mitkopiert wurde —, truege ihn sonst ins Protokoll, in eine
 * Meldung auf /admin oder in eine Adresse (?fehler=…). Ersetzt werden die
 * beiden gesetzten Schluessel (roh, getrimmt, URL-kodiert) und alles, was
 * die Form eines BotFather-Schluessels hat.
 */
export function ohneTelegramSchluessel(text: string): string {
  let s = text;
  for (const roh of [process.env.TELEGRAM_BOT_TOKEN, process.env.MARKETING_TELEGRAM_BOT_TOKEN]) {
    for (const w of new Set([roh, roh?.trim(), roh ? encodeURIComponent(roh.trim()) : undefined])) {
      if (w && w.length >= 8) s = s.split(w).join(VERBORGEN);
    }
  }
  return s.replace(/\d{5,}(?::|%3A)[A-Za-z0-9_-]{20,}/gi, VERBORGEN);
}

/** Bereinigt einen geworfenen Fehler AN ORT UND STELLE — die Klasse bleibt (TelegramApiError, AnbieterTimeoutError). */
function ohneSchluesselImFehler(err: unknown): unknown {
  let e: unknown = err;
  for (let tiefe = 0; tiefe < 3 && e instanceof Error; tiefe++) {
    try {
      e.message = ohneTelegramSchluessel(e.message);
      if (e.stack) e.stack = ohneTelegramSchluessel(e.stack);
    } catch {
      // eingefrorenes Fehlerobjekt: dann bleibt es, wie es ist
    }
    e = e.cause;
  }
  return err;
}

/**
 * Eine Ablehnung DURCH TELEGRAM (die Antwort kam an, sie lautet nur nein) —
 * im Unterschied zu einem Netzfehler oder einer Zeitueberschreitung, bei
 * denen wir gar nicht wissen, ob die Nachricht angekommen ist.
 *
 * Diese Unterscheidung ist der Grund fuer die Klasse: nur bei einem 400
 * steht fest, dass NICHTS zugestellt wurde — und nur dann darf sendeStueck
 * einen zweiten Versuch machen, ohne eine Doppelnachricht zu riskieren.
 */
export class TelegramApiError extends Error {
  // Felder ausgeschrieben statt als Parameter-Properties: Nodes
  // Strip-Only-Modus (--experimental-strip-types, die Testumgebung) kann sie
  // nicht und bricht schon beim IMPORT ab. Genau daran scheitert das
  // Garmin-SDK, weshalb tests/hook.mjs es ersetzen muss — dieselbe Falle.
  readonly status: number;
  readonly description: string;

  constructor(message: string, status: number, description: string) {
    super(message);
    this.name = "TelegramApiError";
    this.status = status;
    this.description = description;
  }
}

async function tg(method: string, params?: Record<string, unknown>, bot: TelegramBot = "coach") {
  let res: Response;
  let data: { ok: boolean; result?: unknown; description?: string };
  try {
    res = await anbieterFetch(`https://api.telegram.org/bot${token(bot)}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: params ? JSON.stringify(params) : undefined,
    });
    data = (await res.json()) as typeof data;
  } catch (err) {
    throw ohneSchluesselImFehler(err);
  }
  if (!data.ok) {
    const grund = ohneTelegramSchluessel(data.description ?? "");
    throw new TelegramApiError(`Telegram ${method}: ${grund}`, res.status, grund);
  }
  return data.result;
}

/**
 * Ein roher Bot-Aufruf fuer die Marketing-Zentrale (lib/marketing/freigabeTelegram.ts,
 * lib/marketing/telegramBotAblauf.ts): Freigaben mit eigenen Knoepfen senden,
 * nach der Entscheidung umschreiben, den eigenen Bot verbinden.
 * Bewusst NICHT ueber sendMessage — deren Marker-Logik gehoert zum Coach,
 * und eine Freigabe an den Betreiber ist keine Coach-Nachricht.
 *
 * `bot`: welcher Bot spricht. Dieselbe Aufruflogik fuer beide — eine zweite
 * Kopie liefe auseinander (wie die Token-Beschaffung vor anbieterZugang.ts).
 */
export async function telegramAufruf(
  method:
    | "sendMessage"
    | "editMessageText"
    | "editMessageCaption"
    | "editMessageReplyMarkup"
    | "sendPhoto"
    | "sendMediaGroup"
    | "answerCallbackQuery"
    | "getMe"
    | "getWebhookInfo"
    | "setWebhook",
  params: Record<string, unknown>,
  bot: TelegramBot = "coach",
) {
  return tg(method, params, bot);
}

/**
 * Wie gross ein ROHES Stueck sein darf, bevor es uebersetzt wird.
 *
 * Telegrams Grenze liegt bei 4096 Zeichen — gemeint ist die FERTIGE
 * Nachricht, also nach dem HTML-Escaping. Aus einem "&" werden fuenf Zeichen,
 * aus "<" vier. Der Abstand nach unten ist der Puffer dafuer; reicht er im
 * Ausnahmefall nicht, greift die Laengenpruefung in sendeStueck().
 */
const TELEGRAM_ROH_MAX = 3000;

/**
 * Ein einzelnes Stueck — formatiert, mit einem eng begrenzten Rueckfall.
 *
 * DER RUECKFALL: eine von Telegram abgelehnte Nachricht kommt GAR NICHT an.
 * Sollte die Uebersetzung wider Erwarten Markup erzeugen, das Telegram nicht
 * annimmt, geht der Text ohne parse_mode und ohne Auszeichnung raus — der
 * Athlet verliert dann die Formatierung, nicht die Nachricht.
 *
 * ER GILT AUSSCHLIESSLICH FUER EINEN 400. Das ist der Kern, und ein Rueckfall
 * "bei jedem Fehler" waere schlechter als gar keiner: bei einer
 * Zeitueberschreitung (anbieterFetch bricht nach 15 s ab) kann Telegram die
 * Nachricht laengst zugestellt haben — der zweite Versuch schickt sie dann
 * ein ZWEITES Mal. Reproduziert: der Athlet bekam denselben Text einmal
 * formatiert und einmal unformatiert. Bei einem 400 dagegen steht fest, dass
 * nichts zugestellt wurde. 429 und 5xx gehoeren ebenfalls nicht hierher: sie
 * wuerden die Last verdoppeln, ohne etwas retten zu koennen — die
 * Wiederholung liegt in lib/deliver.ts.
 */
async function sendeStueck(chatId: number, roh: string, tastatur: Tastatur | null = null, zusatzOhneTastatur = "", vorschau: string | null = null) {
  const klartext = entferneFormat(roh);
  // Ein leeres Stueck lehnt Telegram mit 400 ab. Frueher lief die Schleife
  // fuer einen leeren Text gar nicht erst — ohne diese Zeile wuerden daraus
  // zwei sichere Fehlschlaege.
  if (!klartext.trim()) return;
  // Ein Video zur Antwort (lib/telegramTasten.ts, `vorschau`): die Vorschau
  // zeigt genau dieses Video, gross, mit dem Spieler — auch wenn im Text davor
  // ein anderer Link steht. Die Vorschau holt Telegram selbst bei YouTube ab,
  // nicht das Telefon des Athleten.
  const beigaben = {
    ...(tastatur ? { reply_markup: tastatur } : {}),
    ...(vorschau ? { link_preview_options: { url: vorschau, prefer_large_media: true } } : {}),
  };

  const html = zuTelegramHtml(roh);
  // Gibt es gar nichts zu uebersetzen (kein Marker, nichts zu maskieren),
  // dann waere ein Rueckfall wortgleich — also gleich schlicht senden.
  if (html !== klartext) {
    try {
      await tg("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", ...beigaben });
      return;
    } catch (err) {
      if (!(err instanceof TelegramApiError) || err.status !== 400) throw err;
      console.error("Telegram: formatierte Nachricht abgelehnt (400), sende sie unformatiert:", err.description);
    }
  }
  try {
    await tg("sendMessage", { chat_id: chatId, text: klartext, ...beigaben });
    return;
  } catch (err) {
    // Ohne Knoepfe und ohne Vorschau gibt es nichts mehr wegzulassen — der
    // Fehler geht nach oben wie bisher (lib/deliver.ts wiederholt).
    if ((!tastatur && !vorschau) || !(err instanceof TelegramApiError) || err.status !== 400) throw err;
    console.error("Telegram: Nachricht mit Knoepfen oder Vorschau abgelehnt (400), sende sie ohne:", err.description);
  }
  // Der letzte Rueckfall, wieder NUR nach einem 400: ohne Knoepfe, die
  // Antworten ausgeschrieben wie vor dem 25.09.2026 — lieber abtippen als gar
  // keine Nachricht. Auch ohne Vorschau-Angabe: der Link steht im Text, und
  // Telegram nimmt dann von selbst den ersten.
  await tg("sendMessage", { chat_id: chatId, text: zusatzOhneTastatur ? `${klartext}\n\n${zusatzOhneTastatur}` : klartext });
}

export async function sendMessage(chatId: number, rohtext: string) {
  // Steuermarker des Coachs ([[antworten: …]], [[verbinden]], dazu die vom
  // Code gesetzten [[rpe: …]] und [[link: …]]) werden HIER aufgeloest, nicht
  // beim Aufrufer.
  //
  // Seit dem 25.09.2026 werden sie in Telegram Knoepfe unter der Nachricht
  // (lib/telegramTasten.ts) statt einer ausgeschriebenen Zeile. Es gibt
  // mehrere Ausgaenge (Chat-Antwort, proaktive Nachrichten ueber
  // lib/deliver.ts, die Antworten des eingehenden Webhooks), und ein einzelner
  // vergessener waere sofort beim Athleten sichtbar. Diese Funktion ist die
  // Stelle, an der ALLE zusammenlaufen — deshalb steht die Regel hier.
  //
  // Aus demselben Grund steht auch die Formatierung hier: **fett**, __kursiv__
  // und ~~unterstrichen~~ werden nach Telegram-HTML uebersetzt (lib/textFormat.ts).
  // Geteilt wird der ROHE Text und erst danach uebersetzt — ein Schnitt im
  // fertigen HTML koennte mitten in einem <b> landen, und unbalanciertes
  // Markup lehnt Telegram komplett ab. Die Knoepfe haengen am LETZTEN Stueck:
  // sie gehoeren unter die Frage, und die steht am Ende.
  // Leer heisst: nichts zu sagen. askCoach gibt das zurueck, wenn dieselbe Nachricht schon
  // laeuft (lib/gleicheNachricht.ts) — Telegram lehnt eine leere Nachricht ohnehin ab.
  if (!rohtext.trim()) return;
  const fassung = telegramFassung(rohtext, publicAppUrl());
  const stuecke = teileText(fassung.text, TELEGRAM_ROH_MAX);
  for (let i = 0; i < stuecke.length; i++) {
    const letztes = i === stuecke.length - 1;
    await sendeStueck(chatId, stuecke[i], letztes ? fassung.tastatur : null, letztes ? fassung.zusatzOhneTastatur : "", letztes ? fassung.vorschau : null);
  }
  if (fassung.morgenDatum) await sendeMorgenKarte(chatId, fassung.morgenDatum);
  if (fassung.pdfSofort.length > 0) {
    // Die Datei gehoert dem Athleten dieses Chats — aufgeloest ueber die
    // Verknuepfung, wie bei jedem Knopf. Ohne Verknuepfung gibt es keine.
    const userId = await getUserIdByExternalId("telegram", String(chatId)).catch(() => null);
    for (const p of fassung.pdfSofort) if (userId) await sendeEssplanPdf(chatId, userId, p.art, p.start);
  }
}

/**
 * Ein PDF zum Essplan als eigene Nachricht (28.09.2026) — nach der Antwort,
 * zu der es gehoert, oder auf einen Tipp auf "Einkaufsliste (PDF)".
 *
 * WIRFT NIE, aus demselben Grund wie die Morgen-Karte: lib/deliver.ts
 * wiederholt bei einem Fehler die GANZE Zustellung. Scheitert die Datei,
 * kommt stattdessen ein Satz mit dem Weg zur Seite — der Athlet hat danach
 * gefragt und soll nicht im Leeren stehen.
 */
async function sendeEssplanPdf(chatId: number, userId: string, art: PdfArt, start: string): Promise<boolean> {
  try {
    const drossel = await pruefeUndZaehle("pdf", userId, PDF_REGEL);
    if (!drossel.erlaubt) {
      await sendeStueck(chatId, sperrText(drossel.sperreSekunden));
      return false;
    }
    // Erst hier geladen: pdf-lib soll nicht bei jeder Telegram-Nachricht mit.
    const { ladeEssplanPdf } = await import("./essplanPdfLaden");
    const datei = await ladeEssplanPdf(userId, art, start);
    if (!datei) {
      await sendMessage(chatId, "Diesen Essplan gibt es nicht mehr — der aktuelle steht in der App.\n\n" + ESSPLAN_VERWEIS);
      return false;
    }
    if (await sendDocument(chatId, datei.bytes, datei.dateiname, datei.beschriftung)) return true;
  } catch (err) {
    console.warn(`Telegram: PDF ${art} ${start} nicht zugestellt:`, err instanceof Error ? err.message : err);
  }
  await sendMessage(chatId, `Die Datei konnte ich gerade nicht schicken — in der App liegt sie bereit.\n\n${ESSPLAN_VERWEIS}`).catch(() => {});
  return false;
}

/**
 * Eine Datei in den Chat. Multipart wie sendPhoto — tg() schickt JSON, und
 * eine neue Datei nimmt Telegram nur als multipart/form-data an. Wirft nicht.
 */
async function sendDocument(chatId: number, bytes: Uint8Array, dateiname: string, caption?: string): Promise<boolean> {
  try {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    if (caption) form.set("caption", strippeMarker(caption).slice(0, 1000));
    form.set("document", new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), dateiname);
    const res = await anbieterFetch(`https://api.telegram.org/bot${token()}/sendDocument`, { method: "POST", body: form });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      console.warn(`[telegram] sendDocument abgelehnt: ${data.description ?? res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[telegram] sendDocument fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/**
 * Die Karte fuer die vier Morgen-Items — eine eigene kurze Nachricht direkt
 * unter der Morgennachricht (26.09.2026). Eigene Nachricht, weil jeder Tipp
 * sie zum naechsten Schritt umschreibt; die Morgennachricht selbst bleibt
 * unangetastet.
 *
 * WIRFT NIE: lib/deliver.ts wiederholt bei einem Fehler die GANZE Zustellung
 * — scheiterte hier nur die Karte, kaeme die Morgennachricht doppelt. Ohne
 * Karte bleibt die Karte im Web-Chat, und getippte Zahlen traegt der Coach ein.
 */
async function sendeMorgenKarte(chatId: number, datum: string): Promise<void> {
  try {
    await tg("sendMessage", {
      chat_id: chatId,
      text: zuTelegramHtml(morgenFrage([])),
      parse_mode: "HTML",
      reply_markup: morgenTasten(datum, []),
    });
  } catch (err) {
    console.warn(`Telegram: Morgen-Karte nicht zugestellt (${datum}):`, err instanceof Error ? err.message : err);
  }
}

/**
 * Ein Bild in den Chat — heute die aufgezeichnete Strecke nach dem Training.
 *
 * MULTIPART STATT JSON, weil tg() den Rumpf als JSON schickt und Telegram eine
 * Datei nur als multipart/form-data oder als bereits hochgeladene file_id
 * annimmt. Deshalb hier ein eigener Aufruf statt tg().
 *
 * WIRFT NICHT. Ein Bild ist eine Zugabe: scheitert es, soll die Nachricht
 * trotzdem rausgehen. Der Aufrufer bekommt false und kann es erwaehnen oder
 * weglassen — er darf daran aber nicht scheitern.
 */
export async function sendPhoto(
  chatId: number,
  bild: Buffer,
  opts: { dateiname?: string; caption?: string } = {},
): Promise<boolean> {
  try {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    if (opts.caption) {
      // Telegram deckelt die Bildunterschrift bei 1024 Zeichen — laenger lehnt
      // es die GANZE Anfrage ab, das Bild kaeme also gar nicht an.
      form.set("caption", strippeMarker(opts.caption).slice(0, 1000));
    }
    const typ = bildTyp(bild);
    form.set("photo", new Blob([new Uint8Array(bild)], { type: typ.mime }), opts.dateiname ?? `strecke.${typ.endung}`);
    const res = await anbieterFetch(`https://api.telegram.org/bot${token()}/sendPhoto`, { method: "POST", body: form });
    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      console.warn(`[telegram] sendPhoto abgelehnt: ${data.description ?? res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[telegram] sendPhoto fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

export async function getMe() {
  return tg("getMe") as Promise<{ username: string }>;
}

// Telegrams file_id ist dauerhaft gültig, aber nicht selbst herunterladbar —
// getFile liefert einen file_path, der zeitlich begrenzt (typ. ~1h) über
// einen zweiten, unauthentifizierten Host abrufbar ist. Deshalb wird das
// Bild bei der Kalibrierungs-Rückfrage NUR als file_id gehalten (klein,
// erneut auflösbar), nicht als heruntergeladene Bilddatei.
async function getFilePath(fileId: string): Promise<string> {
  const result = (await tg("getFile", { file_id: fileId })) as { file_path?: string };
  if (!result.file_path) throw new Error("Telegram lieferte keinen Dateipfad.");
  return result.file_path;
}

export async function downloadTelegramFile(
  fileId: string,
  /**
   * Nur fuer Dokument-Uploads noetig. Telegram komprimiert alles im
   * `photo`-Feld zu JPEG, ein Upload "als Datei" behaelt dagegen seinen
   * Originaltyp — und ein PDF als "image/jpeg" auszugeben waere ein 400 bei
   * Anthropic, nicht bloss eine ungenaue Angabe.
   */
  mediaType: TgMediaType = "image/jpeg",
): Promise<{ data: string; mediaType: TgMediaType }> {
  const filePath = await getFilePath(fileId);
  const res = await anbieterFetch(`https://api.telegram.org/file/bot${token()}/${filePath}`);
  if (!res.ok) throw new Error(`Telegram-Datei-Download fehlgeschlagen (${res.status}).`);
  // Deckel VOR dem Lesen (Content-Length) und danach (tatsaechliche Groesse):
  // Bilder "als Datei" umgingen bis zum 15.09.2026 jede Groessenpruefung, und
  // arrayBuffer() liest sonst alles, was Telegram schickt.
  const angekuendigt = Number(res.headers.get("content-length") ?? 0);
  if (angekuendigt > MAX_DOKUMENT_BYTES) throw new Error("Die Datei ist zu gross (max. 10 MB).");
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_DOKUMENT_BYTES) throw new Error("Die Datei ist zu gross (max. 10 MB).");
  // Fotos, die Telegram im "photo"-Feld einer Nachricht schickt, sind immer
  // JPEG-komprimiert (anders als Dokument-Uploads, die den Originaltyp
  // behalten) — für unseren Anwendungsfall (Essensfotos aus der Handy-Kamera
  // über das photo-Feld) reicht die feste Annahme.
  return { data: Buffer.from(buffer).toString("base64"), mediaType };
}

export type TgUpdate = {
  update_id: number;
  message?: {
    /** type: "private" | "group" | "supergroup" | "channel" — nur "private" wird bedient. */
    chat: { id: number; first_name?: string; type?: string };
    text?: string;
    // Bildunterschrift: sagt der Athlet beim Foto dazu, worum es geht
    // ("mein alter Plan", "Mittagessen"), ist das die beste Information, die
    // wir haben — vorher wurde sie gar nicht gelesen.
    caption?: string;
    photo?: { file_id: string; width: number; height: number; file_size?: number }[];
    /**
     * Alles, was "als Datei" geschickt wird — PDF, aber auch ein Foto ohne
     * Telegram-Kompression.
     *
     * FEHLTE BIS ZUM 18.08. KOMPLETT, und der Handler endete mit
     * `if (!text) return;`: ein PDF ueber Telegram verschwand damit spurlos —
     * keine Antwort, kein Log, nichts. Das war der stillste Ausfall im System.
     */
    document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
    /**
     * Sprachnachricht (Mikrofon-Knopf). Telegram liefert sie IMMER als
     * OGG/Opus mit mime_type "audio/ogg"; `duration` in Sekunden.
     *
     * FEHLTE bis zum 03.09.2026 komplett — der Handler endete mit
     * `if (!text) return;`, eine Sprachnachricht verschwand ohne jede
     * Antwort. Dieselbe Klasse wie das Dokument oben.
     */
    voice?: { file_id: string; duration: number; mime_type?: string; file_size?: number };
    /** Eine Audiodatei (Player-Darstellung), z.B. ein weitergeleitetes Memo. */
    audio?: { file_id: string; duration: number; mime_type?: string; file_size?: number; file_name?: string };
    /** Nummer dieser Nachricht im Chat — Telegram setzt sie immer; hier fuer die Antwort darauf. */
    message_id?: number;
    /**
     * Die Nachricht, auf die geantwortet wird („Antworten“ im Telegram-Menue).
     * Ist sie eine Freigabe der Marketing-Zentrale, heisst die Antwort „Ändern“
     * (seit dem 01.11.2026, lib/marketing/telegramBotAblauf.ts marketingAntwort).
     */
    reply_to_message?: { message_id: number };
  };
  /**
   * Ein Tipp auf einen Knopf unter einer unserer Nachrichten (seit dem
   * 25.09.2026, lib/telegramTasten.ts). Kommt nur an, weil der Webhook
   * `callback_query` abonniert (lib/telegramWebhook.ts, TELEGRAM_UPDATES).
   * `message` ist UNSERE Nachricht mit ihren Knoepfen — daraus kommt der Text
   * der Antwort zurueck.
   */
  callback_query?: {
    id: string;
    from?: { id: number };
    data?: string;
    message?: {
      message_id: number;
      /** Unix-Sekunden, wann Telegram die Nachricht verschickt hat. */
      date: number;
      chat: { id: number; type?: string };
      reply_markup?: Tastatur;
    };
  };
};

async function linkAndReply(chatId: number, code: string) {
  const userId = await linkCodeEinloesen("telegram", code, String(chatId), { chatId });
  if (!userId) {
    await sendMessage(chatId, "Dieser Code ist ungültig oder abgelaufen. Hol dir im Coach-Chat unter „Telegram“ einen neuen.\n\n[[link: Coach-Chat öffnen | /coach]]");
    return;
  }
  // Der Bot heisst fuer alle "Sniixx" — der Coach dahinter stellt sich mit
  // SEINEM Namen vor (Kai, Ruben, Mila), damit der Athlet weiss, wer schreibt.
  // Faellt der Abruf aus, bleibt die Verknuepfung trotzdem stehen; dann ohne
  // Namen, nie ohne Bestaetigung.
  const name = await coachNameFuer(userId).catch(() => "");
  await sendMessage(
    chatId,
    `${name ? `Hey, ich bin ${name} — dein Coach. ` : "Verbunden! "}Ab jetzt schreibe ich dir hier: morgens, nach dem Training, und wenn etwas auffällt. Du kannst mir jederzeit schreiben, Fotos oder Sprachnachrichten schicken — ich kenne dein Training, deinen Plan und deine Daten.\n\nIm Menü unten links stehen Kurzbefehle wie /heute und /woche — die Antwort kommt sofort.`,
  );
  // Ab jetzt das Menue des Athleten statt /start und /link (lib/telegramProfil.ts).
  await chatBefehleNachVerknuepfen(userId, chatId);
}

// Ein Foto kann ALLES sein: Essen, ein abfotografierter Trainingsplan, ein
// Uhren-Display, ein Screenshot. Früher lief hier jedes Foto stur in die
// Essens-Analyse — ein fotografierter Trainingsplan wurde deshalb mit "das
// ist dein erstes Essensfoto" beantwortet. Jetzt sieht der Coach das Bild
// selbst und entscheidet: Essen erfasst er mit log_meal, einen Plan liest er
// und ändert damit den Trainingsplan, alles andere beantwortet er normal.
//
// Die Essens-Analyse ist damit nicht weg — sie ist nur nicht mehr die
// erzwungene Annahme, sondern eine von mehreren Möglichkeiten.
/**
 * "tippt ..." anzeigen, solange `arbeit` laeuft.
 *
 * WARUM WIEDERHOLT: Telegrams Tipp-Anzeige erlischt nach rund fuenf Sekunden
 * von selbst. Bisher wurde sie einmal gesetzt — bei einer Antwort in drei
 * Sekunden reichte das. Mit eingeschaltetem Denken dauert ein Aufruf gemessene
 * 30 bis 55 Sekunden, und der Athlet sass danach fast eine Minute vor einem
 * stillen Chat, ohne zu wissen, ob seine Nachricht ueberhaupt angekommen ist.
 *
 * Der Timer wird in JEDEM Fall gestoppt (finally) — ein Intervall, das in
 * einer Vercel-Function weiterlaeuft, haelt die Invocation offen.
 */
async function mitTippanzeige<T>(chatId: number, arbeit: () => Promise<T>): Promise<T> {
  const zeigen = () => tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  void zeigen();
  const timer = setInterval(zeigen, 4000);
  try {
    return await arbeit();
  } finally {
    clearInterval(timer);
  }
}

async function handlePhoto(userId: string, chatId: number, fileId: string, caption: string, typ: TgBildTyp = "image/jpeg") {
  try {
    const { data } = await downloadTelegramFile(fileId, typ);
    const profile = await getAthleteProfile(userId);
    const reply = await mitTippanzeige(chatId, () =>
      // Das Referenzmass getrennt von der Nachricht: gespeichert wird nur, was er schrieb (lib/fotoHinweis.ts).
      askCoach(userId, fotoNachricht(caption), [{ data, mediaType: typ }], portionsHinweis(profile.indexFingerCm)),
    );
    await sendMessage(chatId, reply);
  } catch (err) {
    console.error(`Telegram-Foto: Verarbeitung fehlgeschlagen für User ${userId}:`, err);
    await sendMessage(chatId, "Das Foto konnte ich gerade nicht verarbeiten — versuch's nochmal.");
  }
}

/**
 * Obergrenze fuer ein Dokument aus Telegram.
 *
 * Telegrams getFile liefert oberhalb von 20 MB gar keinen Pfad mehr. 10 MB
 * ist die enger gezogene Grenze: darueber wird die Auswertung so langsam,
 * dass sie das Zeitbudget der Function frisst — und ein Trainingsplan, der
 * groesser ist als das, ist ein Scan, kein Dokument.
 *
 * Bewusst grosszuegiger als die 4 MB im Web-Chat: dort ist die Grenze Vercels
 * Payload-Limit fuer die eingehende Anfrage, hier laedt der Server die Datei
 * selbst herunter.
 */
export const MAX_DOKUMENT_BYTES = 10 * 1024 * 1024;

/**
 * Ein "als Datei" geschicktes Dokument.
 *
 * Drei Faelle, und keiner davon darf still enden: ein Bild geht denselben Weg
 * wie ein Foto, ein PDF wird gelesen und dauerhaft abgelegt, alles andere
 * bekommt eine ehrliche Absage.
 */
async function handleDocument(
  userId: string,
  chatId: number,
  doc: { file_id: string; file_name?: string; mime_type?: string; file_size?: number },
  caption: string,
) {
  const art = dokumentArt(doc.mime_type, doc.file_name);
  const name = doc.file_name ?? "Dokument";

  // Ein Foto, das jemand ohne Kompression schickt, ist immer noch ein Foto —
  // aber dieselbe Groessengrenze wie jedes andere Dokument gilt auch hier
  // (bis zum 15.09.2026 lief der Bild-Zweig VOR der Pruefung).
  if (art === "bild") {
    if ((doc.file_size ?? 0) > MAX_DOKUMENT_BYTES) {
      await sendMessage(chatId, `${name} ist zu gross (max. 10 MB). Schick das Foto als Bild statt als Datei — Telegram verkleinert es dann.`);
      return;
    }
    await handlePhoto(userId, chatId, doc.file_id, caption, bildTypFuer(doc.mime_type));
    return;
  }
  // Streckendatei: der Server laedt sie selbst herunter, Vercels
  // Payload-Grenze greift hier also gar nicht (anders als im Web-Chat).
  if (art === "gpx") {
    if ((doc.file_size ?? 0) > MAX_DOKUMENT_BYTES) {
      await sendMessage(chatId, `${name} ist zu gross (max. 10 MB). Nimm eine vereinfachte Streckendatei.`);
      return;
    }
    try {
      await mitTippanzeige(chatId, async () => {
        // Der mediaType interessiert hier nicht — er steht nur im Rueckgabewert
        // und geht an Anthropic. Gebraucht wird allein der Inhalt, und GPX ist
        // Text.
        const { data } = await downloadTelegramFile(doc.file_id, "application/pdf");
        const roh = Buffer.from(data, "base64").toString("utf8");
        const ergebnis = await verarbeiteGpxAnhang(userId, name, roh, caption);
        await sendMessage(chatId, await durchsVorliebenTor(userId, (ergebnis.ok ? "🗺️ " : "") + ergebnis.text));
      });
    } catch (err) {
      console.error(`Telegram-GPX: Verarbeitung fehlgeschlagen fuer User ${userId}:`, err);
      await sendMessage(chatId, `${name} konnte ich gerade nicht verarbeiten — versuch es nochmal.`);
    }
    return;
  }
  if (art !== "pdf") {
    await sendMessage(
      chatId,
      `${name} kann ich nicht lesen — ich verstehe PDFs, Fotos, GPX-Streckendateien und Sprachnachrichten. Text schreibst du mir am besten direkt hier rein.`,
    );
    return;
  }
  if ((doc.file_size ?? 0) > MAX_DOKUMENT_BYTES) {
    await sendMessage(chatId, `${name} ist zu gross (max. 10 MB). Schick mir die relevanten Seiten einzeln oder als Text.`);
    return;
  }
  // Eigener Zaehler VOR dem Download: die PDF-Auswertung ist der teuerste
  // Einzelaufruf des Projekts (bis 20'000 Tokens plus OCR) und lief bisher
  // VOR der Chat-Drossel in askCoach — also ohne jede Grenze. Derselbe Bucket
  // wie im Web-Chat und auf /profil (DOKUMENT_REGEL).
  const dokDrossel = await pruefeUndZaehle("dokument", userId, DOKUMENT_REGEL);
  if (!dokDrossel.erlaubt) {
    await sendMessage(chatId, sperrText(dokDrossel.sperreSekunden));
    return;
  }

  try {
    await mitTippanzeige(chatId, async () => {
      const { data } = await downloadTelegramFile(doc.file_id, "application/pdf");
      const ergebnis = await extractTrainingHistoryFromPdf(data, userId);
      if (!ergebnis.ok) {
        await sendMessage(chatId, `${name} konnte ich nicht lesen: ${ergebnis.error}`);
        return;
      }
      await addMemoryEntry(userId, `${name}:
${ergebnis.summary}`, `pdf:${name}`);
      // Die Bestaetigung geht ZUERST und als eigene Nachricht — sie haengt
      // damit an nichts, was beim folgenden Coach-Aufruf noch schiefgehen
      // kann. Genau daran ist es im Web gescheitert (siehe route.ts).
      await sendMessage(chatId, await durchsVorliebenTor(userId, `📄 ${name} gelesen — ${ergebnis.summary.length} Zeichen liegen jetzt dauerhaft in meinem Gedaechtnis.`));
      const reply = await askCoach(
        userId,
        caption.trim() || `(Ich habe dir "${name}" geschickt — es steht jetzt in deinem Gedaechtnis.)`,
      );
      await sendMessage(chatId, reply);
    });
  } catch (err) {
    console.error(`Telegram-Dokument: Verarbeitung fehlgeschlagen fuer User ${userId}:`, err);
    await sendMessage(chatId, `${name} konnte ich gerade nicht verarbeiten — versuch es nochmal.`);
  }
}

/**
 * Eine Sprachnachricht: herunterladen (derselbe getFile-Weg wie bei Fotos),
 * transkribieren, und den TEXT wie eine getippte Nachricht an den Coach
 * geben. Zurueck kommt eine normale Textantwort — keine Sprachausgabe, so
 * gewuenscht (03.09.2026).
 *
 * Der Marker "🎤 " bleibt in der gespeicherten Nachricht: im Web-Chat sieht
 * der Athlet damit, WAS verstanden wurde, und der System-Prompt sagt dem
 * Coach, dass hinter dem Marker ein Transkript steht (siehe SPRACH_MARKER).
 * Ein Echo des Transkripts in der Telegram-Antwort gibt es bewusst nicht —
 * es wuerde jede Antwort verlaengern, um einen seltenen Hoerfehler sichtbar
 * zu machen, der im Web-Chat ohnehin sichtbar ist.
 */
async function handleSprachnachricht(
  userId: string,
  chatId: number,
  ton: { file_id: string; duration: number; mime_type?: string; file_size?: number },
  dateiname?: string,
) {
  const format = audioFormatAus(ton.mime_type, dateiname);
  if (!format) {
    await sendMessage(
      chatId,
      `Dieses Audioformat (${ton.mime_type ?? "unbekannt"}) kann ich nicht lesen — eine normale Sprachnachricht über den Mikrofon-Knopf geht.`,
    );
    return;
  }
  if (ton.duration > MAX_SPRACH_SEKUNDEN) {
    await sendMessage(
      chatId,
      `Die Aufnahme ist ${Math.round(ton.duration / 60)} Minuten lang — ich höre bis ${MAX_SPRACH_SEKUNDEN / 60} Minuten zu. Sag es mir in zwei Teilen.`,
    );
    return;
  }
  if ((ton.file_size ?? 0) > MAX_AUDIO_BYTES) {
    await sendMessage(chatId, "Die Aufnahme ist zu gross. Nimm sie als normale Sprachnachricht auf, nicht als Audiodatei.");
    return;
  }
  // Derselbe "transkription"-Zaehler wie die Web-Route: die Transkription
  // (Gemini) lief bisher vor askCoach und damit vor der einzigen Drossel des
  // Messenger-Pfads. Vor dem Download, damit eine gesperrte Anfrage nicht
  // erst 15 MB holt.
  const trDrossel = await pruefeUndZaehle("transkription", userId, CHAT_REGEL);
  if (!trDrossel.erlaubt) {
    await sendMessage(chatId, sperrText(trDrossel.sperreSekunden));
    return;
  }
  try {
    await mitTippanzeige(chatId, async () => {
      const { data } = await downloadTelegramFile(ton.file_id, format.mime);
      const t = await transkribiere(userId, { base64: data, format: format.format, dauerSek: ton.duration });
      if (!t.ok) {
        await sendMessage(chatId, sprachFehlerText(t));
        return;
      }
      const reply = await askCoach(userId, `${SPRACH_MARKER}${t.text}`);
      await sendMessage(chatId, reply);
    });
  } catch (err) {
    console.error(`Telegram-Sprachnachricht: Verarbeitung fehlgeschlagen fuer User ${userId}:`, err);
    await sendMessage(chatId, "Die Sprachnachricht konnte ich gerade nicht verarbeiten — schreib es mir kurz als Text.");
  }
}

/**
 * Spiel zwischen "unsere Nachricht ging raus" (Telegrams Zeitstempel, ganze
 * Sekunden) und "danach kam etwas Neues" (unsere Datenbank). Zwei Uhren —
 * ohne das Spiel koennte die eigene Nachricht als "neuer" zaehlen.
 */
const UEBERHOLT_SPIEL_MS = 5_000;

/**
 * Ein Tipp auf einen Knopf (lib/telegramTasten.ts).
 *
 * Telegram zeigt am Knopf einen Ladekreis, bis wir antworten
 * (answerCallbackQuery) — deshalb zuerst die Quittung, dann die Arbeit.
 *
 * DIE REGEL VOM WEB-CHAT: Antwort-Knoepfe gelten nur fuer die JUENGSTE
 * Nachricht (components/CoachChat.tsx), weil eine Antwort auf eine alte Frage
 * den Gespraechsfaden zerreisst. Kam seither etwas Neues — vom Coach oder vom
 * Athleten —, gibt es keinen Modellaufruf: die Knoepfe verschwinden, ein
 * kurzer Hinweis erscheint. Die Skala nach dem Training gilt dagegen, bis sie
 * beantwortet ist: sie gehoert zu EINER Einheit, nicht zum Gespraech.
 */
async function handleKnopf(k: NonNullable<TgUpdate["callback_query"]>) {
  const quittiere = (text?: string) =>
    tg("answerCallbackQuery", { callback_query_id: k.id, ...(text ? { text } : {}) }).catch((err) =>
      console.warn("Telegram: answerCallbackQuery fehlgeschlagen:", err instanceof Error ? err.message : err),
    );
  const nachricht = k.message;
  const daten = leseTastenDaten(k.data);
  // Nur private Chats, wie bei Nachrichten — und nur Knoepfe, die von uns stammen.
  if (!nachricht || (nachricht.chat.type && nachricht.chat.type !== "private") || !daten || !k.data) {
    await quittiere();
    return;
  }
  const chatId = nachricht.chat.id;
  if (daten.art === "erledigt") {
    await quittiere("Schon erledigt.");
    return;
  }
  const userId = await getUserIdByExternalId("telegram", String(chatId));
  if (!userId) {
    await quittiere("Dieser Chat ist mit keinem Konto mehr verknüpft.");
    return;
  }
  if (daten.art === "marketing") {
    // Freigaben der Marketing-Zentrale: NUR ein Admin entscheidet. Ein Knopf
    // aus einer weitergeleiteten Nachricht in einem fremden Chat bewirkt nichts.
    // Dieselbe Regel wie im eigenen Marketing-Bot (marketingKnopf) — hier
    // landen die Knoepfe alter Nachrichten und die des Ersatzwegs.
    const { marketingKnopf } = await import("./marketing/telegramBotAblauf");
    const r = await marketingKnopf(chatId, daten.aktionId, daten.entscheid);
    await quittiere(r.kurz.slice(0, 190));
    return;
  }
  if (daten.art === "bewertung") {
    // Freigabe einer Bewertung — dieselbe Admin-Regel wie im Marketing-Bot.
    // Hier landen die Knoepfe des Ersatzwegs (Marketing-Bot durfte nicht schreiben).
    const { entscheideBewertung } = await import("./bewertungFreigabe");
    const r = await entscheideBewertung(chatId, daten.bewertungId, daten.entscheid);
    await quittiere(r.kurz.slice(0, 190));
    return;
  }
  if (daten.art === "instagram") {
    // Ein markierter Instagram-Beitrag — dieselbe Admin-Regel wie im
    // Marketing-Bot; hier landen die Knoepfe des Ersatzwegs.
    const { entscheideInstagram } = await import("./instagramFreigabe");
    const r = await entscheideInstagram(chatId, daten.beitragId, daten.entscheid);
    await quittiere(r.kurz.slice(0, 190));
    return;
  }
  if (daten.art === "abo") {
    await handleAboKnopf(userId, chatId, nachricht.message_id, daten.schritt, quittiere);
    return;
  }
  try {
    dispatchProactiveCheck(userId);
  } catch {
    // ausserhalb eines Request-Kontexts (lokaler Polling-Bot): bewusst still
  }
  const stand = await getAthleteProfile(userId).catch(() => null);
  if (stand && !stand.coachIntroCompleted) {
    await quittiere();
    await sendMessage(chatId, einrichtungHinweis());
    return;
  }
  const knoepfeNeu = (reply_markup: Tastatur) =>
    tg("editMessageReplyMarkup", { chat_id: chatId, message_id: nachricht.message_id, reply_markup }).catch((err) =>
      console.warn("Telegram: Knoepfe liessen sich nicht aendern:", err instanceof Error ? err.message : err),
    );

  if (daten.art === "pdf") {
    // Der Knopf bleibt stehen: wer die Datei verlegt hat, tippt nochmal. Die
    // Drossel in sendeEssplanPdf haelt das in Grenzen.
    await quittiere(`${PDF_NAMEN[daten.datei]} kommt …`);
    await sendeEssplanPdf(chatId, userId, daten.datei, daten.start);
    return;
  }

  if (daten.art === "morgen" || daten.art === "morgenAntwort") {
    // Die Morgen-Karte: das eben getippte Item speichern, dann die Nachricht
    // zum naechsten Schritt umschreiben — nach dem vierten zur Rueckfrage, wenn
    // eine Zahl nicht zum Rest passt (R-130), sonst zum Haken.
    const antwort = daten.art === "morgenAntwort";
    const feld = antwort ? daten.feld : MORGEN_KARTE[daten.werte.length - 1].schluessel;
    const wert = antwort ? daten.wert : daten.werte[daten.werte.length - 1];
    // Heute und die zwei Tage davor — ein Morgen von letzter Woche ist vorbei.
    if (!morgenKarteOffen(daten.datum, todayIsoIn(stand?.timezone))) {
      await quittiere("Dieser Morgen ist vorbei.");
      await knoepfeNeu({ inline_keyboard: [] });
      return;
    }
    const r = await speichereMorgenItem(userId, daten.datum, feld, wert, antwort);
    if (!r.ok) {
      await quittiere(r.fehler.slice(0, 190));
      return;
    }
    await quittiere(`${MORGEN_KARTE.find((k) => k.schluessel === feld)?.name}: ${wert}`);
    const weiter = daten.art === "morgen" && daten.werte.length < MORGEN_KARTE.length ? daten.werte : null;
    const offen = r.stand.nachfrage?.[0];
    await tg("editMessageText", {
      chat_id: chatId,
      message_id: nachricht.message_id,
      ...(weiter
        ? { text: zuTelegramHtml(morgenFrage(weiter)), parse_mode: "HTML", reply_markup: morgenTasten(daten.datum, weiter) }
        : offen
          ? { text: nachfrageText(offen), reply_markup: nachfrageTasten(daten.datum, offen) }
          : { text: morgenNotiert(r.stand), reply_markup: { inline_keyboard: [] } }),
    }).catch((err) => console.warn("Telegram: Morgen-Karte liess sich nicht weiterschalten:", err instanceof Error ? err.message : err));
    return;
  }

  if (daten.art === "rpe") {
    // Ueber userId gefiltert: bewerten laesst sich nur eine EIGENE Einheit.
    const { ok, rueckfrage } = await bewerteEinheit(userId, daten.activityId, daten.wert, "knopf");
    if (!ok) {
      await quittiere("Diese Einheit gibt es nicht mehr.");
      return;
    }
    await quittiere(`Notiert: ${daten.wert}/10`);
    await knoepfeNeu(nachWahl(nachricht.reply_markup, "rpe", rpeBestaetigung(daten.wert)));
    // Passt die Zahl nicht zum Puls, fragt EINE Nachricht nach, mit derselben Skala (R-130).
    if (rueckfrage) {
      const frage = rueckfrageMitSkala(rueckfrage, daten.activityId);
      await addCoachMessage(userId, "assistant", frage);
      await sendMessage(chatId, frage);
    }
    return;
  }

  const antwort = tastenText(nachricht.reply_markup, k.data);
  if (!antwort) {
    await quittiere();
    return;
  }
  // Ein Knopf unter einer Nachricht der Bewertung gilt, solange die Bewertung
  // offen ist — auch wenn seither eine andere Nachricht kam (abends fast immer
  // die Rueckmeldung zum Training). Deshalb VOR der Regel „nur die juengste
  // Frage“ unten; ohne Modell (lib/bewertungAntwort.ts bewertungsKnopf).
  const bewertung = await bewertungsKnopf(userId, antwort, new Date(nachricht.date * 1000)).catch((err) => {
    console.error(`Bewertung per Knopf fehlgeschlagen für ${userId}:`, err);
    return null;
  });
  if (bewertung) {
    await quittiere();
    await knoepfeNeu(nachWahl(nachricht.reply_markup, "antwort", antwort));
    await sendMessage(chatId, bewertung.text);
    return;
  }
  if (await hatNachrichtNach(userId, new Date(nachricht.date * 1000 + UEBERHOLT_SPIEL_MS))) {
    await quittiere("Diese Frage ist schon weiter — schreib mir einfach.");
    await knoepfeNeu(ohneAntworten(nachricht.reply_markup));
    return;
  }
  // Zwei Tipps kurz hintereinander (auch auf zwei verschiedene Knoepfe)
  // duerfen nur EINE Antwort ausloesen — sonst zwei bezahlte Modellaufrufe.
  if (!(await beanspruecheUpdate("telegram-knopf", `${chatId}:${nachricht.message_id}`))) {
    await quittiere();
    return;
  }
  await quittiere();
  await knoepfeNeu(nachWahl(nachricht.reply_markup, "antwort", antwort));
  // Ab hier wie eine getippte Nachricht: derselbe Weg, derselbe Verlauf.
  const reply = await mitTippanzeige(chatId, () => askCoach(userId, antwort));
  await sendMessage(chatId, reply);
}

/**
 * Die Knoepfe der Abo-Pause (lib/aboPause.ts, 03.11.2026): „Abo wieder
 * aktivieren“ zeigt, was es kostet, „Ja, aktivieren“ fuehrt es aus,
 * „Abbrechen“ laesst die Pause laufen. Ohne Modell; was gilt, rechnet
 * lib/aboPauseAblauf.ts aus dem Abo des Kontos, das zu DIESEM Chat gehoert —
 * dieselbe Verknuepfung, mit der jeder Knopf sein Konto findet.
 *
 * Dynamisch geladen: der Ablauf zieht Stripe mit, und das braucht nur, wer
 * tatsaechlich tippt.
 */
async function handleAboKnopf(
  userId: string,
  chatId: number,
  messageId: number,
  schritt: "angebot" | "ja" | "nein",
  quittiere: (text?: string) => Promise<unknown>,
) {
  const knoepfeWeg = () =>
    tg("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch((err) =>
      console.warn("Telegram: Abo-Knoepfe liessen sich nicht entfernen:", err instanceof Error ? err.message : err),
    );
  if (schritt === "nein") {
    await quittiere("Die Pause läuft weiter.");
    await knoepfeWeg();
    return;
  }
  const { reaktivierungsAngebot, reaktiviereAbo } = await import("./aboPauseAblauf");
  if (schritt === "angebot") {
    const r = await reaktivierungsAngebot(userId);
    if (!r.ok) {
      // Der Knopf hat keinen Zweck mehr (die Pause ist vorbei) oder fuehrt erst
      // weiter, wenn der Athlet etwas tut (gekuendigt: zuerst die Kuendigung
      // zuruecknehmen). Als Nachricht wie bei WhatsApp — der Hinweis am Knopf
      // verschwindet nach zwei Sekunden und fasst nur 200 Zeichen.
      await quittiere();
      await knoepfeWeg();
      await sendMessage(chatId, r.text);
      return;
    }
    await quittiere();
    await tg("sendMessage", { chat_id: chatId, text: r.text, reply_markup: aboBestaetigungsTasten() });
    return;
  }
  // Zwei Tipps auf „Ja“ (oder ein Doppeltipp) ergeben EINEN Aufruf bei Stripe.
  const schluessel = `${chatId}:${messageId}`;
  if (!(await beanspruecheUpdate("telegram-abo", schluessel))) {
    await quittiere();
    return;
  }
  await quittiere("Einen Moment …");
  await knoepfeWeg();
  const r = await mitTippanzeige(chatId, () => reaktiviereAbo(userId));
  // Gescheitert (Karte abgelehnt, Stripe stumm): derselbe Knopf darf es
  // nochmals versuchen, sobald der Grund behoben ist.
  if (!r.ok) await gibUpdateFrei("telegram-abo", schluessel);
  await sendMessage(chatId, r.text);
}

export async function handleTelegramUpdate(update: TgUpdate) {
  if (update.callback_query) {
    await handleKnopf(update.callback_query);
    return;
  }
  const msg = update.message;
  if (!msg) return;
  const chatId = msg.chat.id;
  const text = msg.text?.trim();

  // ── NUR PRIVATE CHATS (24.09.2026) ──────────────────────────────────────
  //
  // Bis hierher las der Code den Chattyp nie. Wer den Bot in eine Gruppe
  // holte und dort /link CODE schickte, haette die GRUPPE mit seinem Konto
  // verknuepft — und der Coach haette Plan, Gesundheitswerte und Gespraeche
  // in einen Chat geschrieben, den jedes Mitglied liest. In Produktion war
  // keine Gruppe gekoppelt (gemessen: 6 Kopplungen, keine negative Chat-ID).
  //
  // Nur auf einen Befehl hin ein kurzer Satz, warum nichts passiert; jede
  // andere Nachricht in einer Gruppe bleibt unbeantwortet, sonst redet der
  // Bot in jedes Gespraech hinein. Fehlt der Typ (aeltere Nutzlast, lokaler
  // Polling-Bot), gilt der Chat wie bisher als privat — Telegram setzt ihn
  // bei jeder echten Nachricht.
  if (msg.chat.type && msg.chat.type !== "private") {
    if (text?.startsWith("/")) {
      await sendMessage(chatId, "Ich arbeite nur im privaten Chat — dort sieht niemand sonst, was ich über dein Training weiss. Schreib mir direkt.");
    }
    return;
  }

  if (text?.startsWith("/start")) {
    // Deep-Link (t.me/<bot>?start=CODE) schickt den Code als Parameter direkt
    // mit — Telegram sendet ihn als "/start CODE". Ohne Parameter: normale
    // Begrüssung (z.B. wenn jemand den Bot manuell sucht und öffnet).
    const payload = text.slice("/start".length).trim();
    if (payload) {
      await linkAndReply(chatId, payload);
      return;
    }
    // Schon verknuepft (z.B. nach "Verlauf leeren" zeigt Telegram wieder den
    // START-Knopf): keine Anleitung zum Verknuepfen, sondern was geht — und
    // das Menue gleich richtig setzen, falls der Takt es noch nicht getan hat.
    const verknuepft = await getUserIdByExternalId("telegram", String(chatId));
    if (verknuepft) {
      await sendMessage(chatId, `Wir sind schon verbunden — schreib mir einfach.\n\n${hilfeText()}`);
      await chatBefehleNachVerknuepfen(verknuepft, chatId);
      return;
    }
    await sendMessage(
      chatId,
      `Hey ${msg.chat.first_name ?? "du"}! Hier schreibt dir dein Sniixx-Coach.\n\nUm mich mit deinem Konto zu verknüpfen: öffne in der App den Coach-Chat → „Telegram verknüpfen“ und tippe auf den Link, der dort erscheint.\n\n[[link: Coach-Chat öffnen | /coach]]`,
    );
    return;
  }

  if (text?.startsWith("/link")) {
    const code = text.replace("/link", "").trim();
    if (!code) {
      await sendMessage(chatId, "Bitte so verwenden: /link DEINCODE");
      return;
    }
    await linkAndReply(chatId, code);
    return;
  }

  // Eine Antwort auf eine Freigabe der Marketing-Zentrale, die ueber DIESEN Bot
  // kam (alte Nachrichten, Ersatzweg bei 403): sie ist „Ändern“ mit ihrem Text
  // und geht an die Rolle, nicht an den Coach — dieselbe Regel wie im
  // Marketing-Bot (marketingAntwort). Jede andere Antwort geht wie immer an
  // den Coach, auch wenn die Pruefung scheitert.
  if (text && !text.startsWith("/") && msg.reply_to_message?.message_id) {
    const { marketingAntwort } = await import("./marketing/telegramBotAblauf");
    const r = await marketingAntwort(chatId, msg.reply_to_message.message_id, text, "coach").catch((err) => {
      console.warn("[Telegram] Antwort auf eine Freigabe nicht geprüft:", ohneTelegramSchluessel(err instanceof Error ? err.message : String(err)));
      return null;
    });
    if (r) {
      await telegramAufruf(
        "sendMessage",
        { chat_id: chatId, text: r.kurz, ...(msg.message_id ? { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } } : {}) },
        "coach",
      );
      return;
    }
  }

  const userId = await getUserIdByExternalId("telegram", String(chatId));
  if (userId) {
    // Jede eingehende Nachricht ist ein Lebenszeichen des Athleten — und damit
    // die Gelegenheit, einen liegengebliebenen Hintergrund-Sync nachzuholen
    // (die Faelligkeits-/Frischepruefung liegt in runDueProactiveWork, hier
    // wird nur angestossen). try/catch, weil dieselbe Funktion auch vom
    // lokalen Polling-Bot (npm run bot) ohne Request-Kontext laeuft — dort
    // gibt es kein after() und der Anstoss entfaellt einfach.
    try {
      dispatchProactiveCheck(userId);
    } catch {
      // ausserhalb eines Request-Kontexts: bewusst still
    }
  }
  if (!userId) {
    if (text || (msg.photo && msg.photo.length > 0) || msg.document || msg.voice || msg.audio) {
      await sendMessage(
        chatId,
        "Dieser Chat ist noch nicht mit einem Konto verknüpft. Öffne in der App den Coach-Chat → „Telegram verknüpfen“, dann erscheint dort ein Link — oder schick mir /link DEINCODE.\n\n[[link: Coach-Chat öffnen | /coach]]",
      );
    }
    return;
  }

  // ── EINRICHTUNG NOCH OFFEN: KEIN COACH-GESPRAECH ─────────────────────
  //
  // Die Einrichtung laeuft in der App (/einrichten, AUFTRAG-ONBOARDING.md),
  // nicht mehr im Chat. Bis sie abgeschlossen ist, kennt der Coach den
  // Athleten nicht — eine Antwort, die so tut, als waere alles bereit, waere
  // der erste Eindruck. Deshalb ein Hinweis mit dem Weg, und sonst nichts:
  // kein Modellaufruf, keine Werkzeuge.
  const stand = await getAthleteProfile(userId).catch(() => null);
  if (stand && !stand.coachIntroCompleted) {
    await sendMessage(chatId, einrichtungHinweis());
    return;
  }

  // ── ABO PAUSIERT: DIE AUTOMATISCHE ANTWORT (lib/aboPause.ts) ─────────
  //
  // Fynn, 03.11.2026: "wenn er schreibt, kommt eine automatische nachricht,
  // dass es pausiert ist, und dort kann er mit einem button das abo wieder
  // aktivieren". HIER und nicht erst in askCoach: Foto, PDF und
  // Sprachnachricht rufen sonst schon VORHER ein Modell (Bild, Lesen,
  // Transkription) — genau, was in der Pause nichts kosten soll.
  if (text || (msg.photo && msg.photo.length > 0) || msg.document || msg.voice || msg.audio) {
    const pause = await aboPauseAntwort(userId);
    if (pause) {
      await sendMessage(chatId, pause);
      return;
    }
  }

  // /kalibrieren, /heute, /woche … beantwortet lib/engines/quickReply.ts —
  // ueber askCoach unten, damit der Web-Chat denselben Verlauf zeigt.

  if (msg.photo && msg.photo.length > 0) {
    // Telegram liefert dasselbe Foto in mehreren Auflösungen, kleinste
    // zuerst — die letzte (grösste) verwenden.
    await handlePhoto(userId, chatId, msg.photo[msg.photo.length - 1].file_id, msg.caption ?? "");
    return;
  }

  if (msg.document) {
    await handleDocument(userId, chatId, msg.document, msg.caption ?? "");
    return;
  }

  const ton = msg.voice ?? msg.audio;
  if (ton) {
    await handleSprachnachricht(userId, chatId, ton, msg.audio?.file_name);
    return;
  }

  if (!text) return;

  const reply = await mitTippanzeige(chatId, () => askCoach(userId, text));
  await sendMessage(chatId, reply);
}
