import { redirect } from "next/navigation";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import CoachChat from "@/components/CoachChat";
import { requireExistingUser } from "@/lib/auth";
import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { hatAdminZugang } from "@/lib/rollen";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getAthleteProfile, getCoachMessages, getConnections, getRpeStand, hasActivitiesFromSource } from "@/lib/repo";
import { GARMIN, mitGarminDaten, OHNE_MODELL } from "@/lib/garminNennung";
import { leseMarker } from "@/lib/chatMarker";
import { morgenKarteOffen } from "@/lib/morgenCheck";
import { ladeMorgenStand } from "@/lib/morgenKarteSpeichern";
import { baldFuerKarte, verbindungsStatusFuer } from "@/lib/verbindungsStatus";
import { kanalVerbindbar } from "@/lib/messengerKanaele";
import { nameFuerStil, stilFuer } from "@/lib/coachStil";
import { todayIsoIn } from "@/lib/time";
import { briefingLage } from "@/lib/briefingLage";
import CoachEinstellungen, { type MessengerZeile } from "@/components/coach/CoachEinstellungen";
import ScrollZuAnbieter from "@/components/ScrollZuAnbieter";
import { sportBeispiele } from "@/lib/sportBeispiele";

export const metadata = { title: "Coach" };

/** "14:32" in der Zeitzone des Athleten. */
function uhrIn(d: Date, zone: string): string {
  return new Intl.DateTimeFormat("de-CH", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(d);
}

/** "2026-09-06" in der Zeitzone des Athleten — der Schluessel fuer die Tages-Trenner. */
function tagIn(d: Date, zone: string): string {
  return d.toLocaleDateString("sv-SE", { timeZone: zone });
}

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ prefill?: string; linked?: string; code?: string; error?: string; connected?: string; verbunden?: string }>;
}) {
  const user = await requireExistingUser();
  // Wie auf dem Dashboard: jeder Besuch holt einen liegengebliebenen
  // Hintergrund-Sync nach (eigene Invocation, blockiert das Rendern nicht).
  dispatchProactiveCheck(user.sub);
  const [profile, history, status, connections, garminEinheiten, { prefill, linked, code, error, connected, verbunden: verbundenParam }] =
    await Promise.all([
      getAthleteProfile(user.sub),
      getCoachMessages(user.sub),
      verbindungsStatusFuer(user.sub),
      getConnections(user.sub),
      hasActivitiesFromSource(user.sub, GARMIN),
      searchParams,
    ]);

  // Ohne abgeschlossene Einrichtung gibt es hier nichts zu besprechen: der
  // Coach kennt weder Sportart noch Ziel noch Charakter. Das Kennenlernen lief
  // frueher in diesem Chat (Fragenkatalog im System-Prompt) und ist seit
  // AUFTRAG-ONBOARDING.md ein eigener Ablauf in Code — /einrichten.
  // Die Einwilligung (lib/einwilligung.ts) kommt VOR allem anderen, auch vor
  // der Einrichtung: ohne sie arbeitet Sniixx nicht mit Gesundheitsdaten.
  const einwilligung = einwilligungsAdresse(profile, "/coach");
  if (einwilligung) redirect(einwilligung);
  if (!profile.coachIntroCompleted) redirect(await zielOhneEinrichtung(user.sub, profile));

  // Begrüssung ist reine Anzeige (nicht gespeichert, kein Modellaufruf) —
  // deshalb darf sie ruhig konkret sein. Ein blosses "Was liegt dir auf dem
  // Herzen?" ist das Erste, was zehn neue Tester vom Coach sehen, und sagt
  // ihnen weder, dass er sie kennt, noch was sie hier fragen können.
  // Beispiele der eigenen Sportart (lib/sportBeispiele.ts): vorher war es auch fuer Radfahrer ein Lauf.
  const beispiele = sportBeispiele(profile.sport);
  const greeting =
    history.length === 0
        ? `Hey ${profile.name}! Schön, dass du da bist.\n\n` +
          (profile.goal
            ? `Dein Ziel habe ich: ${profile.goal}. Deinen Plan dafür findest du unter «Plan» — sag mir einfach, wenn etwas nicht passt, dann ändere ich ihn direkt.\n\n`
            : `Sag mir, worauf du hinarbeitest, dann bauen wir den Plan darauf auf.\n\n`) +
          `Du kannst mir alles erzählen, was mit deinem Training zu tun hat: ${beispiele.wieWar}, dass du krank bist, was du gegessen hast, wann du keine Zeit hast. Ich trage das ein und passe an — du musst nichts selbst pflegen.`
        : `Hey ${profile.name}! Was liegt dir auf dem Herzen?`;

  // Leere Nachrichten rausfiltern: eine leere Assistant-Antwort im Verlauf
  // (Altlast eines früheren Bugs) würde als leerer Text-Block Teil des
  // Kontexts jeder künftigen Coach-Anfrage werden und diese pauschal
  // ablehnen lassen ("text content blocks must be non-empty").
  const filteredHistory = history.filter((m) => m.content.trim().length > 0);

  // Die Skala nach dem Training (components/coach/RpeSkala.tsx) zeigt, was
  // schon gewaehlt ist — auch per Telegram oder von der Uhr. Eine Abfrage fuer
  // alle Einheiten, nach denen der Verlauf fragt.
  const rpeIds = [
    ...new Set(filteredHistory.flatMap((m) => (m.role === "assistant" ? [leseMarker(m.content).rpe].filter((x): x is string => Boolean(x)) : []))),
  ];
  const rpeStand = await getRpeStand(user.sub, rpeIds, profile.performanceSettings);

  // Zeit und Tag je Nachricht in der Zeitzone des Athleten — der Client zieht
  // daraus die Tages-Trenner ("Heute", "Gestern", "Mi 03.09.") und die Uhrzeit
  // an der Blase. Vorher stand der Verlauf von vier Tagen ohne jede Zeitangabe da.
  const zone = profile.timezone || "Europe/Zurich";
  const heuteIso = todayIsoIn(zone);

  // Die Morgen-Karte (components/coach/MorgenKarte.tsx): was je Tag gewaehlt
  // ist — auch per Telegram — und ob sie sich noch beantworten laesst.
  const morgenDaten = [
    ...new Set(
      filteredHistory.flatMap((m) => (m.role === "assistant" ? [leseMarker(m.content).morgenCheck].filter((x): x is string => Boolean(x)) : [])),
    ),
  ];
  const morgenStaende = await ladeMorgenStand(user.sub, morgenDaten);
  const morgenKarten = Object.fromEntries(
    morgenDaten.map((d) => [d, { stand: morgenStaende[d] ?? {}, offen: morgenKarteOffen(d, heuteIso) }]),
  );

  // Status fuer die Verbindungs-Karte im Chat — dieselbe Auflösung wie im
  // ersten Schritt der Einrichtung (lib/verbindungsStatus.ts).

  // ── TELEGRAM, AUFTRETEN, MORGENNACHRICHT (15.09.2026) ──────────────────
  // Lag vorher auf /verbindungen (Telegram) und /profil (der Rest). Alles
  // drei betrifft, wie und wo der Coach spricht — also hierher.
  const coachName = nameFuerStil(profile.coachStyle);
  // WhatsApp vor der Freigabe: ein Admin darf es schon verknuepfen, um es zu
  // testen (ANLEITUNG-WHATSAPP.md, Schritt 12). Dieselbe Regel fuer das Panel
  // und die Karte im Chat — sie steht in lib/messengerKanaele.ts.
  const admin = hatAdminZugang(profile.role);
  status.whatsapp = { ...status.whatsapp, verbindbar: kanalVerbindbar("whatsapp", { admin }) };
  const messenger = (id: "telegram" | "whatsapp"): MessengerZeile => {
    const c = connections.find((x) => x.provider === id);
    return {
      seit: c ? new Date(c.connectedAt).toLocaleDateString("de-CH") : null,
      konfiguriert: status[id]?.konfiguriert ?? false,
      verbindbar: id === "telegram" ? true : kanalVerbindbar("whatsapp", { admin }),
    };
  };
  // Ortsdatum, nicht Serverdatum — dieselbe Regel wie frueher auf /profil.
  const morgenLage = briefingLage(
    {
      aktiv: profile.morningBriefingEnabled,
      datum: profile.morningBriefingLastSentDate,
      reserviertSeit: profile.morningBriefingClaimedAt,
      lauf: profile.proactiveLastRun,
    },
    heuteIso,
    undefined,
    "athlet",
  );
  const einstellungen = (
    <CoachEinstellungen
      coachName={coachName}
      telegram={messenger("telegram")}
      whatsapp={messenger("whatsapp")}
      code={code}
      codeKanal={linked}
      botUsername={process.env.TELEGRAM_BOT_USERNAME}
      whatsappNumber={process.env.WHATSAPP_DISPLAY_NUMBER}
      coachStyle={profile.coachStyle}
      replyLength={stilFuer(profile).length}
      essenHinweise={profile.essenHinweise}
      textVorlieben={profile.textVorlieben}
      methodologyPreference={profile.methodologyPreference ?? ""}
      morgenAktiv={profile.morningBriefingEnabled}
      morgenZeit={profile.morningBriefingTime ?? ""}
      morgenSpaetestens={profile.morningBriefingLatest ?? ""}
      morgenLage={morgenLage}
      anweisungBeispiel={beispiele.anweisung}
    />
  );

  return (
    <>
      {/* Ein frisch erzeugter Code steht in der Einstellungs-Spalte. Auf dem
          Handy liegt die UNTER dem Chat, also ausserhalb des Bildschirms —
          ohne den Sprung klickt man "Telegram verknuepfen" und sieht nichts. */}
      {code ? <ScrollZuAnbieter id="coach-telegram" /> : null}
    <CoachChat
      einstellungen={einstellungen}
      essenFrage={beispiele.essenFrage}
      initialMessages={filteredHistory.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
        uhr: uhrIn(m.createdAt, zone),
        tag: tagIn(m.createdAt, zone),
      }))}
      greeting={greeting}
      heuteIso={heuteIso}
      zeitzone={zone}
      prefill={prefill}
      verbindungen={status}
      baldGeraete={baldFuerKarte(status)}
      linkCode={code}
      linkKanal={linked}
      verbindungsFehler={error}
      verbundenMit={connected ?? verbundenParam}
      botUsername={process.env.TELEGRAM_BOT_USERNAME}
      whatsappNumber={process.env.WHATSAPP_DISPLAY_NUMBER}
      coachName={nameFuerStil(profile.coachStyle)}
      rpeStand={rpeStand}
      morgenKarten={morgenKarten}
      quelle={garminEinheiten || connections.some((c) => c.provider === "garmin") ? mitGarminDaten(OHNE_MODELL) : null}
    />
    </>
  );
}
