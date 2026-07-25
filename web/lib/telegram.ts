// Gemeinsame Telegram-Logik — genutzt sowohl von der Webhook-Route
// (app/api/telegram/webhook/route.ts, für produktives Hosting) als auch vom
// optionalen lokalen Polling-Skript (scripts/telegram-bot.ts, für Tests ohne
// öffentliche URL). Die eigentliche Coach-Logik ist in lib/chatbot.ts
// geteilt (auch von WhatsApp genutzt).
//
// Essensfoto-Handling (neu): Telegram liefert Fotos nie als URL/Base64 im
// Webhook-Payload, nur eine file_id — der eigentliche Download läuft über
// einen zweiten API-Call (getFile -> file_path -> eigener HTTP-Download,
// siehe downloadTelegramFile). Beim ALLERERSTEN Essensfoto eines Athleten
// (athleteProfiles.indexFingerCm noch null) hält handleMealPhoto die
// file_id in connections.meta (siehe getPendingMealCalibration in repo.ts)
// und fragt per Text nach der Zeigefinger-Länge, statt sofort zu
// analysieren — die Antwort (eine Zahl) wird beim nächsten eingehenden
// Text abgefangen, BEVOR er als normale Coach-Chat-Nachricht behandelt wird.

import { askCoach, tryLinkCode } from "./chatbot";
import { analyzeMealPhoto } from "./meal";
import {
  clearPendingMealCalibration,
  getAthleteProfile,
  getPendingMealCalibration,
  getUserIdByExternalId,
  setPendingMealCalibration,
  updateAthleteProfile,
  type PendingMealCalibration,
} from "./repo";

function token(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN fehlt (siehe web/.env.local).");
  return t;
}

async function tg(method: string, params?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

export async function sendMessage(chatId: number, text: string) {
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

export async function downloadTelegramFile(fileId: string): Promise<{ data: string; mediaType: "image/jpeg" }> {
  const filePath = await getFilePath(fileId);
  const res = await fetch(`https://api.telegram.org/file/bot${token()}/${filePath}`);
  if (!res.ok) throw new Error(`Telegram-Datei-Download fehlgeschlagen (${res.status}).`);
  const buffer = await res.arrayBuffer();
  // Fotos, die Telegram im "photo"-Feld einer Nachricht schickt, sind immer
  // JPEG-komprimiert (anders als Dokument-Uploads, die den Originaltyp
  // behalten) — für unseren Anwendungsfall (Essensfotos aus der Handy-Kamera
  // über das photo-Feld) reicht die feste Annahme.
  return { data: Buffer.from(buffer).toString("base64"), mediaType: "image/jpeg" };
}

export type TgUpdate = {
  update_id: number;
  message?: {
    chat: { id: number; first_name?: string };
    text?: string;
    photo?: { file_id: string; width: number; height: number; file_size?: number }[];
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

// Akzeptiert "7.5", "7,5", "ca. 8 cm", "8cm" etc. — lehnt unrealistische
// Werte ab (Zeigefinger sind nicht 0 oder >30cm lang), damit ein Tippfehler
// nicht eine dauerhaft falsche Referenzgrösse für alle künftigen Fotos setzt.
function parseFingerLengthCm(text: string): number | null {
  const match = text.replace(",", ".").match(/(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0 || value > 30) return null;
  return Math.round(value * 10) / 10;
}

async function analyzeAndReply(userId: string, chatId: number, fileId: string, calibrationCm: number) {
  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  try {
    const { data, mediaType } = await downloadTelegramFile(fileId);
    const analysis = await analyzeMealPhoto(userId, data, mediaType, { calibrationCm });
    await sendMessage(
      chatId,
      `🍽 ${analysis.dish} — ~${analysis.calories} kcal\nKohlenhydrate ${analysis.carbs} g · Protein ${analysis.protein} g · Fett ${analysis.fat} g\n\n${analysis.verdict}\n💡 ${analysis.tip}`,
    );
  } catch (err) {
    console.error(`Telegram-Essensfoto: Analyse fehlgeschlagen für User ${userId}:`, err);
    await sendMessage(chatId, "Die Analyse ist leider fehlgeschlagen — versuch's gleich nochmal.");
  }
}

async function handleMealPhoto(userId: string, chatId: number, fileId: string) {
  const profile = await getAthleteProfile(userId);
  if (profile.indexFingerCm == null) {
    // Erstes Foto: zwischenspeichern statt sofort zu analysieren, erst die
    // Referenzlänge erfragen (siehe Modul-Kommentar oben).
    await setPendingMealCalibration(userId, fileId);
    await sendMessage(
      chatId,
      "Das ist dein erstes Essensfoto — bevor ich Portionsgrössen richtig einschätzen kann: wie lang ist dein Zeigefinger in cm (Fingerspitze bis zum untersten Knick)? Am besten war auf diesem Foto schon die ganze Hand mit drauf — antworte einfach mit der Zahl. Ab dem nächsten Mal reicht dann nur noch der Zeigefinger im Bild.",
    );
    return;
  }
  await analyzeAndReply(userId, chatId, fileId, profile.indexFingerCm);
}

async function handleCalibrationReply(userId: string, chatId: number, pending: PendingMealCalibration, text: string) {
  const cm = parseFingerLengthCm(text);
  if (cm == null) {
    await sendMessage(chatId, 'Das habe ich nicht als Länge erkannt — schick mir einfach die Zahl in cm, z.B. "7.5".');
    return;
  }
  await updateAthleteProfile(userId, { indexFingerCm: cm });
  await clearPendingMealCalibration(userId);
  await analyzeAndReply(userId, chatId, pending.fileId, cm);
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
  if (!userId) {
    if (text || (msg.photo && msg.photo.length > 0)) {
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
    await sendMessage(chatId, "Kalibrierung zurückgesetzt — dein nächstes Essensfoto fragt wieder nach der Zeigefinger-Länge.");
    return;
  }

  if (msg.photo && msg.photo.length > 0) {
    // Telegram liefert dasselbe Foto in mehreren Auflösungen, kleinste
    // zuerst — die letzte (grösste) für die Analyse verwenden.
    await handleMealPhoto(userId, chatId, msg.photo[msg.photo.length - 1].file_id);
    return;
  }

  if (text) {
    const pending = await getPendingMealCalibration(userId);
    if (pending) {
      await handleCalibrationReply(userId, chatId, pending, text);
      return;
    }
  }

  if (!text) return;

  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  const reply = await askCoach(userId, text);
  await sendMessage(chatId, reply);
}
