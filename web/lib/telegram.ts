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

import { askCoach, tryLinkCode } from "./chatbot";
import { dispatchProactiveCheck } from "./proactive";
import {
  addMemoryEntry,
  clearPendingMealCalibration,
  getAthleteProfile,
  getUserIdByExternalId,
  updateAthleteProfile,
} from "./repo";
import { extractTrainingHistoryFromPdf } from "./trainingHistory";
import { strippeMarker } from "./chatMarker";
import { bildTypFuer, dokumentArt, type TgBildTyp, type TgMediaType } from "./telegramDatei";
import { verarbeiteGpxAnhang } from "./gpxAnhang";
import { anbieterFetch } from "./anbieterFetch";

function token(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN fehlt (siehe web/.env.local).");
  return t;
}

async function tg(method: string, params?: Record<string, unknown>) {
  const res = await anbieterFetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

export async function sendMessage(chatId: number, rohtext: string) {
  // Steuermarker des Coachs ([[antworten: …]], [[verbinden]]) hier entfernen,
  // nicht beim Aufrufer.
  //
  // Sie sind für die Web-Oberfläche gedacht, die daraus Knöpfe baut — bei
  // Telegram stünde der Rohtext wörtlich in der Nachricht. Es gibt mehrere
  // Ausgänge (Chat-Antwort, proaktive Nachrichten über lib/deliver.ts, die
  // Antworten des eingehenden Webhooks), und ein einzelner vergessener wäre
  // sofort beim Athleten sichtbar. Diese Funktion ist die Stelle, an der ALLE
  // zusammenlaufen — deshalb steht die Regel hier.
  const text = strippeMarker(rohtext);
  for (let i = 0; i < text.length; i += 4000) {
    await tg("sendMessage", { chat_id: chatId, text: text.slice(i, i + 4000) });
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
  const buffer = await res.arrayBuffer();
  // Fotos, die Telegram im "photo"-Feld einer Nachricht schickt, sind immer
  // JPEG-komprimiert (anders als Dokument-Uploads, die den Originaltyp
  // behalten) — für unseren Anwendungsfall (Essensfotos aus der Handy-Kamera
  // über das photo-Feld) reicht die feste Annahme.
  return { data: Buffer.from(buffer).toString("base64"), mediaType };
}

export type TgUpdate = {
  update_id: number;
  message?: {
    chat: { id: number; first_name?: string };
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
  };
};

async function linkAndReply(chatId: number, code: string) {
  const ok = await tryLinkCode("telegram", code, String(chatId), { chatId });
  await sendMessage(
    chatId,
    ok
      ? "Verbunden! Schreib mir einfach — ich kenne jetzt dein Training, deinen Plan und deine Daten."
      : "Dieser Code ist ungültig oder abgelaufen. Generiere einen neuen im Dashboard unter Verbindungen.",
  );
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
    // Das Referenzmass wandert als Hinweis in die Nachricht statt in einen
    // eigenen Zustandsautomaten: fehlt es und geht es um Essen, fragt der
    // Coach von sich aus nach der Portionsgrösse — das ist natürlicher als
    // eine feste Rückfrage vor jeder ersten Analyse.
    const hint =
      profile.indexFingerCm != null
        ? `\n\n(Hinweis für dich: Referenzmass für Portionsgrössen — der Zeigefinger des Athleten ist ${profile.indexFingerCm} cm lang.)`
        : "\n\n(Hinweis für dich: Es ist kein Referenzmass für Portionsgrössen hinterlegt. Falls das ein Essensfoto ist und die Menge unklar bleibt, frag kurz nach der Portionsgrösse.)";
    const reply = await mitTippanzeige(chatId, () =>
      askCoach(userId, `${caption || "(Foto ohne Text geschickt)"}${hint}`, [{ data, mediaType: typ }]),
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
const MAX_DOKUMENT_BYTES = 10 * 1024 * 1024;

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

  // Ein Foto, das jemand ohne Kompression schickt, ist immer noch ein Foto.
  if (art === "bild") {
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
        await sendMessage(chatId, (ergebnis.ok ? "🗺️ " : "") + ergebnis.text);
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
      `${name} kann ich nicht lesen — ich verstehe PDFs, Fotos und GPX-Streckendateien. Text schreibst du mir am besten direkt hier rein.`,
    );
    return;
  }
  if ((doc.file_size ?? 0) > MAX_DOKUMENT_BYTES) {
    await sendMessage(chatId, `${name} ist zu gross (max. 10 MB). Schick mir die relevanten Seiten einzeln oder als Text.`);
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
      await sendMessage(chatId, `📄 ${name} gelesen — ${ergebnis.summary.length} Zeichen liegen jetzt dauerhaft in meinem Gedaechtnis.`);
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

export async function handleTelegramUpdate(update: TgUpdate) {
  const msg = update.message;
  if (!msg) return;
  const chatId = msg.chat.id;
  const text = msg.text?.trim();

  if (text?.startsWith("/start")) {
    // Deep-Link (t.me/<bot>?start=CODE) schickt den Code als Parameter direkt
    // mit — Telegram sendet ihn als "/start CODE". Ohne Parameter: normale
    // Begrüssung (z.B. wenn jemand den Bot manuell sucht und öffnet).
    const payload = text.slice("/start".length).trim();
    if (payload) {
      await linkAndReply(chatId, payload);
      return;
    }
    await sendMessage(
      chatId,
      `Hey ${msg.chat.first_name ?? "du"}! Ich bin dein AI-Coach.\n\nUm mich mit deinem Account zu verknüpfen: öffne im Dashboard "Verbindungen" → Telegram → "Verbinden" und tippe auf den Link, der dort erscheint.`,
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
    if (text || (msg.photo && msg.photo.length > 0) || msg.document) {
      await sendMessage(
        chatId,
        "Dieser Chat ist noch nicht mit einem Konto verknüpft. Öffne dein Dashboard → Verbindungen → Telegram, um einen Code zu bekommen, und schick mir dann /link DEINCODE.",
      );
    }
    return;
  }

  if (text?.startsWith("/kalibrieren")) {
    await updateAthleteProfile(userId, { indexFingerCm: null });
    await clearPendingMealCalibration(userId);
    await sendMessage(chatId, "Referenzmass zurückgesetzt — beim nächsten Essensfoto frage ich wieder nach der Portionsgrösse.");
    return;
  }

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

  if (!text) return;

  const reply = await mitTippanzeige(chatId, () => askCoach(userId, text));
  await sendMessage(chatId, reply);
}
