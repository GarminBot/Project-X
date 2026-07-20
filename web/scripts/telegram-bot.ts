// Telegram-Bot: derselbe Coach wie im Web-Chat, aber auf dem Handy.
// Läuft als eigener Prozess neben dem Dev-Server:  cd web && npm run bot
//
// Setup (einmalig):
//   1. In Telegram @BotFather öffnen, /newbot senden, Namen wählen
//   2. Den Token in web/.env.local eintragen: TELEGRAM_BOT_TOKEN=123:ABC...
//   3. npm run bot — dann dem Bot in Telegram schreiben
//
// Long-Polling statt Webhook: funktioniert ohne öffentliche URL, ideal für
// den Prototyp. In Phase 1+ wird daraus ein Webhook auf dem Server.

import { existsSync, readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { buildAthleteContext, coachSystemPrompt, mockCoachReply } from "../lib/coach";
import { getWeather, weatherToText } from "../lib/weather";

// .env.local selbst laden — ausserhalb von Next.js passiert das nicht automatisch.
const envPath = new URL("../.env.local", import.meta.url);
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error(
    "Kein TELEGRAM_BOT_TOKEN gesetzt.\n\n" +
      "So richtest du den Bot ein:\n" +
      "  1. In Telegram @BotFather öffnen und /newbot senden\n" +
      "  2. Den Token in web/.env.local eintragen: TELEGRAM_BOT_TOKEN=...\n" +
      "  3. npm run bot erneut starten\n",
  );
  process.exit(1);
}

// Optional: nur diese Chats dürfen mit dem Coach sprechen (Datenschutz!).
const allowedChatIds = (process.env.TELEGRAM_ALLOWED_CHAT_IDS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map(Number);

// Optional: tägliches Briefing um HH:MM (solange der Bot läuft), z.B. "07:00".
const dailyBriefingAt = process.env.TELEGRAM_DAILY_BRIEFING ?? "";

const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

// Verlauf pro Chat, im Speicher — reicht für den Prototyp.
const histories = new Map<number, Anthropic.MessageParam[]>();
const MAX_HISTORY = 24;

const BRIEFING_PROMPT =
  "Erstelle mein kurzes Morgen-Briefing für heute: gestriges Training einordnen, heutige Trainingsempfehlung, Wetter berücksichtigen, anstehende Termine. Maximal 5 Sätze.";

async function tg(method: string, params?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

async function sendMessage(chatId: number, text: string) {
  // Telegram erlaubt max. 4096 Zeichen pro Nachricht.
  for (let i = 0; i < text.length; i += 4000) {
    await tg("sendMessage", { chat_id: chatId, text: text.slice(i, i + 4000) });
  }
}

async function askCoach(history: Anthropic.MessageParam[]): Promise<string> {
  if (!anthropic) {
    return mockCoachReply;
  }
  const weather = weatherToText(await getWeather());
  const msg = await anthropic.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system: [
      {
        type: "text",
        text:
          coachSystemPrompt +
          "\n- Du schreibst per Telegram: kurze Nachrichten, kein Markdown, keine Tabellen.",
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      // Gleicher Aufbau wie im Web-Chat (app/api/coach/route.ts).
      { role: "user", content: `<athlete_context>\n${buildAthleteContext(weather)}\n</athlete_context>` },
      { role: "assistant", content: "Verstanden, ich kenne den Athleten und seine Daten." },
      ...history,
    ],
  });
  return msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
}

async function coachReply(chatId: number, userText: string) {
  const history = histories.get(chatId) ?? [];
  history.push({ role: "user", content: userText });

  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  const reply = await askCoach(history);

  history.push({ role: "assistant", content: reply });
  histories.set(chatId, history.slice(-MAX_HISTORY));
  await sendMessage(chatId, reply);
}

type TgUpdate = {
  update_id: number;
  message?: {
    chat: { id: number; first_name?: string };
    text?: string;
  };
};

async function handleUpdate(update: TgUpdate) {
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id;

  if (allowedChatIds.length > 0 && !allowedChatIds.includes(chatId)) {
    console.log(`Abgewiesene Anfrage von Chat ${chatId} (${msg.chat.first_name ?? "?"})`);
    await sendMessage(
      chatId,
      `Dieser Coach ist privat. Falls das dein Bot ist: Trage die Chat-ID ${chatId} in TELEGRAM_ALLOWED_CHAT_IDS in web/.env.local ein.`,
    );
    return;
  }

  const text = msg.text.trim();
  if (text === "/start") {
    await sendMessage(
      chatId,
      `Hey ${msg.chat.first_name ?? "du"}! Ich bin dein AI-Coach. Schreib mir einfach — ich kenne dein Training, deinen Schlaf und deinen Plan.\n\n/briefing — Morgen-Briefing abrufen\n\n(Deine Chat-ID: ${chatId})${anthropic ? "" : "\n\nHinweis: Demo-Modus — kein ANTHROPIC_API_KEY gesetzt."}`,
    );
    if (!histories.has(chatId)) histories.set(chatId, []);
    return;
  }

  await coachReply(chatId, text === "/briefing" ? BRIEFING_PROMPT : text);
}

// Tägliches Briefing: prüft nach jedem Poll-Durchlauf, ob die Uhrzeit erreicht ist.
let lastBriefingDate = "";
async function maybeSendDailyBriefing() {
  if (!dailyBriefingAt) return;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (lastBriefingDate === today || hhmm < dailyBriefingAt) return;

  const targets = allowedChatIds.length > 0 ? allowedChatIds : [...histories.keys()];
  if (targets.length === 0) return; // noch kein bekannter Chat

  lastBriefingDate = today;
  console.log(`Sende Morgen-Briefing an ${targets.length} Chat(s)…`);
  for (const chatId of targets) {
    try {
      await coachReply(chatId, BRIEFING_PROMPT);
    } catch (err) {
      console.error(`Briefing an ${chatId} fehlgeschlagen:`, err);
    }
  }
}

async function main() {
  const me = (await tg("getMe")) as { username: string };
  console.log(`Coach-Bot läuft als @${me.username}`);
  console.log(anthropic ? "Claude verbunden (claude-opus-4-8)." : "Demo-Modus — kein ANTHROPIC_API_KEY.");
  if (allowedChatIds.length === 0) {
    console.log("Achtung: TELEGRAM_ALLOWED_CHAT_IDS ist leer — jeder kann mit dem Coach sprechen.");
  }
  if (dailyBriefingAt) console.log(`Tägliches Briefing um ${dailyBriefingAt} aktiviert.`);

  let offset = 0;
  for (;;) {
    try {
      const updates = (await tg("getUpdates", { offset, timeout: 50 })) as TgUpdate[];
      for (const update of updates) {
        offset = update.update_id + 1;
        try {
          await handleUpdate(update);
        } catch (err) {
          console.error("Fehler beim Verarbeiten einer Nachricht:", err);
        }
      }
      await maybeSendDailyBriefing();
    } catch (err) {
      console.error("Polling-Fehler (versuche es in 5 s erneut):", err);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

main();
