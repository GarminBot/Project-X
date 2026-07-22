import Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { buildAthleteContext, coachSystemPrompt, mockCoachReply } from "@/lib/coach";
import { generateWeekPlan } from "@/lib/planner";
import { addCoachMessage, getActivities, getAthleteProfile, getHealthMetrics, getRaces, updateAthleteProfile } from "@/lib/repo";
import { extractTrainingHistoryFromPdf } from "@/lib/trainingHistory";
import { getWeather, weatherToText } from "@/lib/weather";

export const runtime = "nodejs";
export const maxDuration = 60;

// Anhänge werden NICHT in der DB gespeichert (keine Bild-/PDF-Bytes im
// coach_messages-Verlauf) — Fotos werden nur für diese eine Antwort an Claude
// geschickt (siehe imageAttachments unten), PDFs werden einmalig
// zusammengefasst und dauerhaft in trainingHistoryNotes abgelegt (siehe
// lib/trainingHistory.ts), damit das Wissen über dieses Gespräch hinaus
// erhalten bleibt. Grössenlimits halten die Anfrage unter Vercels
// Function-Payload-Grenze (~4.5 MB) — grössere Dateien laufen über /profil
// (Server Action mit höherem bodySizeLimit, siehe next.config.ts).
type Attachment = { name: string; mediaType: string; dataBase64: string };
type ChatMessage = { role: "user" | "assistant"; content: string; attachments?: Attachment[] };

const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  const user = await requireUser();
  const { messages } = (await req.json()) as { messages: ChatMessage[] };
  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
  const attachments = (lastUserMessage?.attachments ?? []).slice(0, MAX_ATTACHMENTS);

  for (const a of attachments) {
    const approxBytes = (a.dataBase64.length * 3) / 4;
    if (approxBytes > MAX_ATTACHMENT_BYTES) {
      return new Response(`${a.name} ist zu gross (max. 4 MB pro Anhang).`, { status: 413 });
    }
    if (a.mediaType !== "application/pdf" && a.mediaType !== "image/jpeg") {
      return new Response(`${a.name}: nicht unterstützter Dateityp.`, { status: 415 });
    }
  }

  const [profile, activities, healthDays, races] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivities(user.sub),
    getHealthMetrics(user.sub),
    getRaces(user.sub),
  ]);

  // PDFs sofort zusammenfassen und in die dauerhafte Trainingshistorie
  // aufnehmen, BEVOR der Athletenkontext für diese Antwort gebaut wird —
  // damit der Coach in derselben Antwort schon darauf eingehen kann.
  const pdfAttachments = attachments.filter((a) => a.mediaType === "application/pdf");
  if (pdfAttachments.length > 0 && process.env.ANTHROPIC_API_KEY) {
    const today = new Date().toISOString().slice(0, 10);
    const summaries: string[] = [];
    for (const pdf of pdfAttachments) {
      const summary = await extractTrainingHistoryFromPdf(pdf.dataBase64);
      if (summary) summaries.push(`${pdf.name}:\n${summary}`);
    }
    if (summaries.length > 0) {
      profile.trainingHistoryNotes = [profile.trainingHistoryNotes, `[${today}, aus Coach-Chat hochgeladen]\n${summaries.join("\n\n")}`]
        .filter(Boolean)
        .join("\n\n---\n\n");
      profile.coachIntroCompleted = true;
      await updateAthleteProfile(user.sub, {
        trainingHistoryNotes: profile.trainingHistoryNotes,
        coachIntroCompleted: true,
      });
      revalidatePath("/");
      revalidatePath("/plan");
      revalidatePath("/profil");
    }
  }

  const plan = generateWeekPlan(profile.sport, profile.level, profile.mesocycleWeek);

  if (lastUserMessage) {
    const note = attachments.length > 0 ? `\n\n📎 ${attachments.map((a) => a.name).join(", ")}` : "";
    await addCoachMessage(user.sub, "user", lastUserMessage.content + note);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    await addCoachMessage(user.sub, "assistant", mockCoachReply);
    return new Response(mockCoachReply, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const client = new Anthropic();
  const weather = weatherToText(await getWeather(profile.city));

  // Bild-Anhänge gehen direkt (unpersistiert) in die aktuelle Nachricht, damit
  // der Coach sie in dieser Antwort "sieht" — frühere Nachrichten im Verlauf
  // bleiben reiner Text (der Client schickt Bild-Bytes nur für die neueste
  // Nachricht, siehe components/CoachChat.tsx).
  const imageAttachments = attachments.filter((a) => a.mediaType === "image/jpeg");
  const priorMessages = messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
  const newestMessage = messages[messages.length - 1];
  const newestTurn = newestMessage
    ? [
        {
          role: newestMessage.role,
          content:
            imageAttachments.length > 0
              ? [
                  ...imageAttachments.map((a) => ({
                    type: "image" as const,
                    source: { type: "base64" as const, media_type: "image/jpeg" as const, data: a.dataBase64 },
                  })),
                  { type: "text" as const, text: newestMessage.content || "(siehe Foto)" },
                ]
              : newestMessage.content,
        },
      ]
    : [];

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
      ...priorMessages,
      ...newestTurn,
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
