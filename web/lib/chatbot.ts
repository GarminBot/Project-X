// Gemeinsame Coach-Logik für alle Messaging-Kanäle (Telegram, WhatsApp).
// Ein Bot/eine Nummer bedient alle Nutzer — welcher Account zu welchem Chat
// gehört, steht in der connections-Tabelle (Verknüpfung über Code-Flow,
// siehe tryLinkCode unten und /verbindungen).

import Anthropic from "@anthropic-ai/sdk";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { buildAthleteContext, coachSystemPrompt, mockCoachReply } from "./coach";
import { getActivePlan } from "./plan";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  getCoachMessages,
  getHealthMetrics,
  getMemoryEntries,
  getRaces,
  type ConnectionProvider,
  upsertConnection,
} from "./repo";
import { getWeather, weatherToText } from "./weather";

export async function tryLinkCode(
  channel: Extract<ConnectionProvider, "telegram" | "whatsapp">,
  code: string,
  externalId: string,
  meta?: Record<string, unknown>,
): Promise<boolean> {
  const [row] = await db
    .select()
    .from(linkCodes)
    .where(and(eq(linkCodes.code, code.toUpperCase()), eq(linkCodes.channel, channel), gt(linkCodes.expiresAt, new Date())))
    .limit(1);

  if (!row || row.usedAt) return false;

  await upsertConnection(row.userId, channel, { externalId, meta: meta ?? null });
  await db.update(linkCodes).set({ usedAt: new Date() }).where(eq(linkCodes.id, row.id));
  return true;
}

export async function askCoach(userId: string, userText: string): Promise<string> {
  const [profile, activities, healthDays, races, history, memory] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId),
    getHealthMetrics(userId),
    getRaces(userId),
    getCoachMessages(userId, 20),
    getMemoryEntries(userId),
  ]);
  const { plan, isCustom, source } = await getActivePlan(userId, profile.sport, profile.level, profile.mesocycleWeek);

  await addCoachMessage(userId, "user", userText);

  if (!process.env.ANTHROPIC_API_KEY) {
    await addCoachMessage(userId, "assistant", mockCoachReply);
    return mockCoachReply;
  }

  const anthropic = new Anthropic();
  const weather = weatherToText(await getWeather(profile.city));

  // Zweiter Cache-Breakpoint auf der letzten Verlaufsnachricht: ohne ihn
  // wächst der ungecachte Anteil mit jeder Nachricht weiter, siehe
  // app/api/coach/route.ts für die ausführliche Begründung. Explizite
  // Typannotation nötig, sonst verwechselt sich TS bei der Vereinheitlichung
  // des gespreadeten Arrays mit den umgebenden Objektliteralen.
  const chatMessages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `<athlete_context>\n${buildAthleteContext({ profile, memory, activities, healthDays, races, plan, planIsCustom: isCustom, planSource: source, weather })}\n</athlete_context>`,
    },
    {
      role: "assistant",
      content: [
        {
          type: "text",
          text: "Verstanden, ich kenne den Athleten und seine Daten.",
          cache_control: { type: "ephemeral" },
        },
      ],
    },
    ...history.map((m, i, arr) => ({
      role: m.role as "user" | "assistant",
      content: [
        i === arr.length - 1
          ? { type: "text" as const, text: m.content, cache_control: { type: "ephemeral" as const } }
          : { type: "text" as const, text: m.content },
      ],
    })),
    { role: "user", content: userText },
  ];

  const msg = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 2048,
    system: [
      {
        type: "text",
        text: coachSystemPrompt + "\n- Du schreibst per Messenger: kurze Nachrichten, kein Markdown, keine Tabellen.",
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: chatMessages,
  });

  const reply = msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  await addCoachMessage(userId, "assistant", reply);
  return reply;
}
