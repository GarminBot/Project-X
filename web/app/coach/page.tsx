import CoachChat from "@/components/CoachChat";
import { requireExistingUser } from "@/lib/auth";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getAthleteProfile, getCoachMessages } from "@/lib/repo";

export const metadata = { title: "Coach — AI-Coach" };

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ prefill?: string }>;
}) {
  const user = await requireExistingUser();
  // Wie auf dem Dashboard: jeder Besuch holt einen liegengebliebenen
  // Hintergrund-Sync nach (eigene Invocation, blockiert das Rendern nicht).
  dispatchProactiveCheck(user.sub);
  const [profile, history, { prefill }] = await Promise.all([
    getAthleteProfile(user.sub),
    getCoachMessages(user.sub),
    searchParams,
  ]);

  // Begrüssung ist reine Anzeige (nicht gespeichert, kein Modellaufruf) —
  // deshalb darf sie ruhig konkret sein. Ein blosses "Was liegt dir auf dem
  // Herzen?" ist das Erste, was zehn neue Tester vom Coach sehen, und sagt
  // ihnen weder, dass er sie kennt, noch was sie hier fragen können.
  const greeting = !profile.coachIntroCompleted
    ? `Hey ${profile.name}! Ich bin dein Coach — schön, dass du da bist.\n\n` +
      `Bevor ich dir Trainings vorschlage, will ich dich kurz kennenlernen: ein paar Fragen, keine Formulare, dauert keine 10 Minuten. Ich trage alles selbst ein.\n\n` +
      `Legen wir los: Welche Sportart trainierst du hauptsächlich — und trainierst du noch etwas daneben (z.B. Laufen und Rad)? Wie würdest du dein Level einschätzen: Einsteiger, Amateur oder fortgeschritten?\n\n` +
      `Falls du schon nach einem Plan trainierst (anderer Coach, andere App): den kannst du mir gleich hier schicken — Text, PDF oder Foto — und wir machen genau dort weiter, wo du stehst.`
    : history.length === 0
        ? `Hey ${profile.name}! Schön, dass du da bist.\n\n` +
          (profile.goal
            ? `Dein Ziel habe ich: ${profile.goal}. Deinen Plan dafür findest du unter Trainingsplan — sag mir einfach, wenn etwas nicht passt, dann ändere ich ihn direkt.\n\n`
            : `Sag mir, worauf du hinarbeitest, dann bauen wir den Plan darauf auf.\n\n`) +
          `Du kannst mir alles erzählen, was mit deinem Training zu tun hat: wie ein Lauf war, dass du krank bist, was du gegessen hast, wann du keine Zeit hast. Ich trage das ein und passe an — du musst nichts selbst pflegen.`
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
