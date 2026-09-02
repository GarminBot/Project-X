import CoachChat from "@/components/CoachChat";
import type { VerbindungsStatus } from "@/components/ChatVerbindungen";
import { requireExistingUser } from "@/lib/auth";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getAthleteProfile, getCoachMessages, getConnections } from "@/lib/repo";
import { nameFuerStil } from "@/lib/coachStil";

export const metadata = { title: "Coach — AI-Coach" };

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{
    prefill?: string;
    senden?: string;
    linked?: string;
    code?: string;
    error?: string;
    connected?: string;
    verbunden?: string;
  }>;
}) {
  const user = await requireExistingUser();
  // Wie auf dem Dashboard: jeder Besuch holt einen liegengebliebenen
  // Hintergrund-Sync nach (eigene Invocation, blockiert das Rendern nicht).
  dispatchProactiveCheck(user.sub);
  const [profile, history, verbindungen, { prefill, senden, linked, code, error, connected, verbunden: verbundenParam }] = await Promise.all([
    getAthleteProfile(user.sub),
    getCoachMessages(user.sub),
    getConnections(user.sub),
    searchParams,
  ]);

  // Begrüssung ist reine Anzeige (nicht gespeichert, kein Modellaufruf) —
  // deshalb darf sie ruhig konkret sein. Ein blosses "Was liegt dir auf dem
  // Herzen?" ist das Erste, was zehn neue Tester vom Coach sehen, und sagt
  // ihnen weder, dass er sie kennt, noch was sie hier fragen können.
  const greeting = !profile.coachIntroCompleted
    ? `Hey ${profile.name}! Ich bin dein Coach — schön, dass du da bist.\n\n` +
      `Ich lerne dich in ein paar kurzen Fragen kennen, eine nach der anderen. Keine Formulare: was du mir sagst, trage ich selbst ein.\n\n` +
      `Fangen wir mit deinen Geräten an. Wenn du eine Uhr oder App verbindest, kenne ich deine Einheiten, deinen Schlaf und deinen Puls automatisch — du musst mir dann nichts mehr erzählen. Ohne geht es aber genauso gut.\n[[verbinden]]`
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

  // Status fuer die Verbindungs-Karte im Chat. "konfiguriert" heisst: die
  // Zugangsdaten der App liegen serverseitig vor — fehlen sie, waere ein
  // Verbinden-Knopf eine Sackgasse und wird deshalb gar nicht erst angeboten.
  const verbunden = new Set(verbindungen.map((c) => c.provider));
  const gesetzt = (...namen: string[]) => namen.every((n) => Boolean(process.env[n]));
  const status: VerbindungsStatus = {
    strava: { verbunden: verbunden.has("strava"), konfiguriert: gesetzt("STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET") },
    whoop: { verbunden: verbunden.has("whoop"), konfiguriert: gesetzt("WHOOP_CLIENT_ID", "WHOOP_CLIENT_SECRET") },
    oura: { verbunden: verbunden.has("oura"), konfiguriert: gesetzt("OURA_CLIENT_ID", "OURA_CLIENT_SECRET") },
    polar: { verbunden: verbunden.has("polar"), konfiguriert: gesetzt("POLAR_CLIENT_ID", "POLAR_CLIENT_SECRET") },
    suunto: { verbunden: verbunden.has("suunto"), konfiguriert: gesetzt("SUUNTO_CLIENT_ID", "SUUNTO_CLIENT_SECRET") },
    wahoo: { verbunden: verbunden.has("wahoo"), konfiguriert: gesetzt("WAHOO_CLIENT_ID", "WAHOO_CLIENT_SECRET") },
    google_calendar: { verbunden: verbunden.has("google_calendar"), konfiguriert: gesetzt("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET") },
    microsoft_calendar: { verbunden: verbunden.has("microsoft_calendar"), konfiguriert: gesetzt("MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET") },
    garmin: { verbunden: verbunden.has("garmin"), konfiguriert: true },
    // Kein API-Schluessel noetig — Login ueber E-Mail/Passwort, wie bei Garmin.
    zwift: { verbunden: verbunden.has("zwift"), konfiguriert: true },
    mywhoosh: { verbunden: verbunden.has("mywhoosh"), konfiguriert: true },
    apple_health: { verbunden: verbunden.has("apple_health"), konfiguriert: true },
    apple_calendar: { verbunden: verbunden.has("apple_calendar"), konfiguriert: true },
    telegram: { verbunden: verbunden.has("telegram"), konfiguriert: gesetzt("TELEGRAM_BOT_TOKEN") },
    whatsapp: { verbunden: verbunden.has("whatsapp"), konfiguriert: gesetzt("WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID") },
  };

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
      autoSenden={senden === "1"}
    />
  );
}
