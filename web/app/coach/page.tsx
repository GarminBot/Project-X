import { redirect } from "next/navigation";
import CoachChat from "@/components/CoachChat";
import { requireExistingUser } from "@/lib/auth";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getAthleteProfile, getCoachMessages } from "@/lib/repo";
import { verbindungsStatusFuer } from "@/lib/verbindungsStatus";
import { nameFuerStil } from "@/lib/coachStil";

export const metadata = { title: "Coach — AI-Coach" };

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ prefill?: string; linked?: string; code?: string; error?: string; connected?: string; verbunden?: string }>;
}) {
  const user = await requireExistingUser();
  // Wie auf dem Dashboard: jeder Besuch holt einen liegengebliebenen
  // Hintergrund-Sync nach (eigene Invocation, blockiert das Rendern nicht).
  dispatchProactiveCheck(user.sub);
  const [profile, history, status, { prefill, linked, code, error, connected, verbunden: verbundenParam }] = await Promise.all([
    getAthleteProfile(user.sub),
    getCoachMessages(user.sub),
    verbindungsStatusFuer(user.sub),
    searchParams,
  ]);

  // Ohne abgeschlossene Einrichtung gibt es hier nichts zu besprechen: der
  // Coach kennt weder Sportart noch Ziel noch Charakter. Das Kennenlernen lief
  // frueher in diesem Chat (Fragenkatalog im System-Prompt) und ist seit
  // AUFTRAG-ONBOARDING.md ein eigener Ablauf in Code — /einrichten.
  if (!profile.coachIntroCompleted) redirect("/einrichten");

  // Begrüssung ist reine Anzeige (nicht gespeichert, kein Modellaufruf) —
  // deshalb darf sie ruhig konkret sein. Ein blosses "Was liegt dir auf dem
  // Herzen?" ist das Erste, was zehn neue Tester vom Coach sehen, und sagt
  // ihnen weder, dass er sie kennt, noch was sie hier fragen können.
  const greeting =
    history.length === 0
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

  // Status fuer die Verbindungs-Karte im Chat — dieselbe Auflösung wie im
  // ersten Schritt der Einrichtung (lib/verbindungsStatus.ts).

  return (
    <CoachChat
      initialMessages={filteredHistory.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))}
      greeting={greeting}
      prefill={prefill}
      verbindungen={status}
      linkCode={code}
      linkKanal={linked}
      verbindungsFehler={error}
      verbundenMit={connected ?? verbundenParam}
      botUsername={process.env.TELEGRAM_BOT_USERNAME}
      whatsappNumber={process.env.WHATSAPP_DISPLAY_NUMBER}
      coachName={nameFuerStil(profile.coachStyle)}
    />
  );
}
