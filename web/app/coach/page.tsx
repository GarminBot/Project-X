import CoachChat from "@/components/CoachChat";
import { requireUser } from "@/lib/auth";
import { getAthleteProfile, getCoachMessages } from "@/lib/repo";

export const metadata = { title: "Coach — AI-Coach" };

export default async function CoachPage() {
  const user = await requireUser();
  const [profile, history] = await Promise.all([getAthleteProfile(user.sub), getCoachMessages(user.sub)]);

  const greeting = profile.onboardingCompleted
    ? `Hey ${profile.name}! Was liegt dir auf dem Herzen?`
    : `Hey ${profile.name}! Ich bin dein AI-Coach. Bevor wir loslegen, schau kurz auf deinem Profil vorbei und wähle Sportart & Level — dann kann ich dir gezielt helfen.`;

  return (
    <CoachChat
      initialMessages={history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))}
      greeting={greeting}
    />
  );
}
