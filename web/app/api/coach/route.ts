import Anthropic from "@anthropic-ai/sdk";
import { buildAthleteContext, coachSystemPrompt, mockCoachReply } from "@/lib/coach";
import { getProfile } from "@/lib/profile";
import { getWeather, weatherToText } from "@/lib/weather";

export const runtime = "nodejs";
export const maxDuration = 60;

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const { messages } = (await req.json()) as { messages: ChatMessage[] };
  const { sport, level } = await getProfile();

  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response(mockCoachReply, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const client = new Anthropic();
  const weather = weatherToText(await getWeather());

  const stream = client.messages.stream({
    model: "claude-opus-4-8",
    max_tokens: 2048,
    thinking: { type: "adaptive" },
    system: [
      { type: "text", text: coachSystemPrompt, cache_control: { type: "ephemeral" } },
    ],
    messages: [
      // Athletenkontext als erste User-Nachricht, danach der Chatverlauf.
      { role: "user", content: `<athlete_context>\n${buildAthleteContext(weather, sport, level)}\n</athlete_context>` },
      { role: "assistant", content: "Verstanden, ich kenne den Athleten und seine Daten." },
      ...messages,
    ],
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        stream.on("text", (delta) => controller.enqueue(encoder.encode(delta)));
        await stream.finalMessage();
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
