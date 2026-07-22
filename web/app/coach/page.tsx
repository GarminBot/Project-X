import CoachChat from "@/components/CoachChat";
import { requireUser } from "@/lib/auth";
import { getAthleteProfile, getCoachMessages } from "@/lib/repo";

export const metadata = { title: "Coach — AI-Coach" };

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ prefill?: string }>;
}) {
  const user = await requireUser();
  const [profile, history, { prefill }] = await Promise.all([
    getAthleteProfile(user.sub),
    getCoachMessages(user.sub),
    searchParams,
  ]);

  const greeting = !profile.onboardingCompleted
    ? `Hey ${profile.name}! Ich bin dein AI-Coach. Bevor wir loslegen, schau kurz auf deinem Profil vorbei und wähle Sportart & Level — dann kann ich dir gezielt helfen.`
    : !profile.coachIntroCompleted
      ? `Hey ${profile.name}! Bevor ich dir Trainings vorschlage, will ich dich erst kennenlernen — erzähl mir von deinem bisherigen Training, wie du am liebsten trainierst und wann du Zeit hast. Oder trag es unter „Kennenlernen" ein, wenn dir das lieber ist.`
      : `Hey ${profile.name}! Was liegt dir auf dem Herzen?`;

  // Leere Nachrichten rausfiltern: eine leere Assistant-Antwort im Verlauf
  // (Altlast eines früheren Bugs) würde als leerer Text-Block Teil des
  // Kontexts jeder künftigen Coach-Anfrage werden und diese pauschal
  // ablehnen lassen ("text content blocks must be non-empty").
  const filteredHistory = history.filter((m) => m.content.trim().length > 0);

  return (
    <CoachChat
      initialMessages={filteredHistory.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))}
      greeting={greeting}
      prefill={prefill}
    />
  );
}
