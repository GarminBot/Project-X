import Anthropic from "@anthropic-ai/sdk";
import { requireUser } from "@/lib/auth";
import { buildAthleteContext, coachSystemPrompt, mockCoachReply } from "@/lib/coach";
import { generateWeekPlan } from "@/lib/planner";
import { addCoachMessage, getActivities, getAthleteProfile, getHealthMetrics, getRaces } from "@/lib/repo";
import { getWeather, weatherToText } from "@/lib/weather";

export const runtime = "nodejs";
export const maxDuration = 60;

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const user = await requireUser();
  const { messages } = (await req.json()) as { messages: ChatMessage[] };
  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");

  const [profile, activities, healthDays, races] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivities(user.sub),
    getHealthMetrics(user.sub),
    getRaces(user.sub),
  ]);
  const plan = generateWeekPlan(profile.sport, profile.level, profile.mesocycleWeek);

  if (lastUserMessage) {
    await addCoachMessage(user.sub, "user", lastUserMessage.content);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    await addCoachMessage(user.sub, "assistant", mockCoachReply);
    return new Response(mockCoachReply, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const client = new Anthropic();
  const weather = weatherToText(await getWeather(profile.city));

  const stream = client.messages.stream({
    model: "claude-sonnet-5",
    max_tokens: 2048,
    system: [{ type: "text", text: coachSystemPrompt, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: `<athlete_context>\n${buildAthleteContext({ profile, activities, healthDays, races, plan, weather })}\n</athlete_context>`,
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
      ...messages,
    ],
  });

  const encoder = new TextEncoder();
  let fullReply = "";
  const readable = new ReadableStream({
    async start(controller) {
      try {
        stream.on("text", (delta) => {
          fullReply += delta;
          controller.enqueue(encoder.encode(delta));
        });
        await stream.finalMessage();
        if (fullReply) await addCoachMessage(user.sub, "assistant", fullReply);
        controller.close();
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            "\n\n(Fehler beim Coach-Aufruf: " + (err instanceof Error ? err.message : "unbekannt") + ")",
          ),
        );
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
