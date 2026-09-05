/**
 * /einrichten — die Einrichtung eines neuen Athleten, Schritt fuer Schritt.
 *
 * Ersetzt das Kennenlernen im Chat (AUFTRAG-ONBOARDING.md). Der Ablauf ist
 * in Code: welcher Schritt dran ist, steht in athlete_profiles.setup_schritt
 * und wird hier serverseitig aufgeloest — kein Zustand im Browser, kein
 * Modell, das eine Reihenfolge einhalten muesste. Wer den Tab schliesst,
 * landet beim naechsten offenen Schritt; ?schritt= fuehrt zu jedem bereits
 * erledigten zurueck, aber nie am naechsten offenen vorbei.
 *
 * Jeder Schritt speichert seine Angaben sofort ueber die Wege, die auch
 * /profil nimmt. "Weiter" merkt nur den Fortschritt.
 *
 * KEINE VORGABE SIEHT AUS WIE EINE ANGABE. Die Spaltenvorgaben (laufsport,
 * einsteiger, partner) sind ein Standard fuer Code, der einen Wert braucht —
 * hier werden sie erst als gewaehlt gezeigt, wenn der Schritt erledigt ist
 * oder der Wert von der Vorgabe abweicht. Vorbelegt wird nur aus
 * Geraetedaten, und dann steht es dabei.
 */
import { redirect } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import { getActivities, getAthleteProfile, getLatestWeight, getRaces } from "@/lib/repo";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { verbindungsStatusFuer, verbundeneQuellen } from "@/lib/verbindungsStatus";
import { classifySport } from "@/lib/trainingLoad";
import { eingabenAusHistorie } from "@/lib/levelRule";
import { SPORTS, type Level } from "@/lib/framework";
import { COACH_STIL_ANZEIGE } from "@/lib/coachStil";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "@/lib/time";
import {
  aktuellerSchritt,
  distanzOptionenFuer,
  rasterAusSkelett,
  SCHRITTE,
  schrittErledigt,
  schrittIndex,
  schrittInfo,
  sportVorschlag,
  stundenOptionFuer,
} from "@/lib/einrichten";
import ChatVerbindungen from "@/components/ChatVerbindungen";
import Navigation from "@/components/einrichten/Navigation";
import SchrittKoerper from "@/components/einrichten/SchrittKoerper";
import SchrittSport from "@/components/einrichten/SchrittSport";
import SchrittErfahrung from "@/components/einrichten/SchrittErfahrung";
import SchrittZiel from "@/components/einrichten/SchrittZiel";
import SchrittZeit from "@/components/einrichten/SchrittZeit";
import SchrittCoach from "@/components/einrichten/SchrittCoach";

export const metadata = { title: "Einrichtung — AI-Coach" };

type Params = { schritt?: string; connected?: string; verbunden?: string; error?: string; linked?: string; code?: string };

const ANBIETER_NAMEN: Record<string, string> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  google_calendar: "Google Kalender",
  microsoft_calendar: "Outlook Kalender",
  apple_calendar: "iCloud Kalender",
  telegram: "Telegram",
};

export default async function EinrichtenPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireExistingUser();
  const [profile, params] = await Promise.all([getAthleteProfile(user.sub), searchParams]);

  // Fertig eingerichtet? Dann gehoert der Athlet aufs Dashboard, nicht in den
  // Ablauf — auch ueber einen alten Link.
  if (profile.coachIntroCompleted) redirect("/");

  const schritt = aktuellerSchritt(profile.setupSchritt, params.schritt ?? null);
  const info = schrittInfo(schritt);
  const nummer = schrittIndex(schritt) + 1;
  const zone = zeitzoneOderZurich(profile.timezone);
  const heute = todayIsoIn(zone);

  // Frisch verbunden? Dann den Erst-Sync anstossen (eigene Invocation, wie
  // auf dem Dashboard) — die naechsten Schritte lesen aus der Historie vor.
  // Nachrichten entstehen dabei keine: lib/proactive.ts sperrt sie, solange
  // die Einrichtung laeuft.
  const frischVerbunden = params.connected ?? params.verbunden ?? null;
  if (frischVerbunden) dispatchProactiveCheck(user.sub);

  return (
    <div className="mx-auto max-w-2xl py-6">
      <header className="mb-6">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Einrichtung</p>
          <p className="text-[11px] text-faint" aria-label={`Schritt ${nummer} von ${SCHRITTE.length}`}>
            Schritt {nummer} von {SCHRITTE.length}
          </p>
        </div>
        <ol className="mt-2 flex gap-1" aria-hidden="true">
          {SCHRITTE.map((s, i) => (
            <li key={s.id} className={["h-1 flex-1 rounded-full", i < nummer ? "bg-brand" : "bg-hairline"].join(" ")} />
          ))}
        </ol>
        <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight">{info.titel}</h1>
        <p className="mt-2 max-w-[60ch] text-[14px] leading-snug text-muted">{info.satz}</p>
      </header>

      {params.error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-rose-300/60 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-700/50 dark:text-rose-300">
          {params.error}
        </p>
      ) : null}

      <Inhalt schritt={schritt} userId={user.sub} profile={profile} params={params} heute={heute} frischVerbunden={frischVerbunden} />
    </div>
  );
}

async function Inhalt({
  schritt,
  userId,
  profile,
  params,
  heute,
  frischVerbunden,
}: {
  schritt: (typeof SCHRITTE)[number]["id"];
  userId: string;
  profile: Awaited<ReturnType<typeof getAthleteProfile>>;
  params: Params;
  heute: string;
  frischVerbunden: string | null;
}) {
  const gespeichert = profile.setupSchritt;

  switch (schritt) {
    case "geraete": {
      const status = await verbindungsStatusFuer(userId);
      const quellen = verbundeneQuellen(status);
      return (
        <div>
          {frischVerbunden ? (
            <p className="mb-3 text-[13px] text-ink">
              ✓ {ANBIETER_NAMEN[frischVerbunden] ?? frischVerbunden} ist verbunden. Die Daten werden gerade geholt — du kannst
              weitermachen.
            </p>
          ) : null}
          {quellen.length > 0 && !frischVerbunden ? (
            <p className="mb-3 text-[13px] text-muted">
              Verbunden: {quellen.map((q) => ANBIETER_NAMEN[q] ?? q).join(", ")}.
            </p>
          ) : null}
          <ChatVerbindungen
            status={status}
            zurueck="/einrichten?schritt=geraete"
            code={params.code}
            codeKanal={params.linked}
            botUsername={process.env.TELEGRAM_BOT_USERNAME}
            whatsappNumber={process.env.WHATSAPP_DISPLAY_NUMBER}
          />
          <Navigation schritt="geraete" weiterText={quellen.length > 0 ? "Weiter" : "Weiter"} spaeterText={quellen.length > 0 ? undefined : "Später verbinden"} />
        </div>
      );
    }

    case "koerper": {
      const gewicht = await getLatestWeight(userId);
      return (
        <SchrittKoerper
          birthYear={profile.birthYear}
          heightCm={profile.heightCm}
          sex={profile.sex}
          weightKg={gewicht?.weightKg ?? null}
          zyklusErteiltAm={profile.cycleConsentAt}
        />
      );
    }

    case "sport": {
      const gewaehlt = schrittErledigt(gespeichert, "sport") || profile.sport !== "laufsport" ? profile.sport : null;
      let vorschlag: { sport: string; label: string; anzahl: number } | null = null;
      if (!gewaehlt) {
        const activities = await getActivities(userId, 200);
        const grenze = shiftIsoDate(heute, -90);
        const buckets = activities.filter((a) => a.date >= grenze).map((a) => classifySport(a.type));
        const v = sportVorschlag(buckets);
        if (v) vorschlag = { sport: v.sport, label: SPORTS.find((s) => s.id === v.sport)?.label ?? v.sport, anzahl: v.anzahl };
      }
      return (
        <SchrittSport
          sport={gewaehlt}
          zweit={profile.secondarySports}
          optionen={SPORTS.map((s) => ({ id: s.id, name: s.label }))}
          vorschlag={vorschlag}
        />
      );
    }

    case "erfahrung": {
      const activities = await getActivities(userId, 200);
      const historie = eingabenAusHistorie(
        activities.map((a) => ({ date: a.date, distanceKm: a.distanceKm, durationMin: a.durationMin })),
        heute,
      );
      return (
        <SchrittErfahrung
          jahre={profile.trainingAgeYears}
          level={schrittErledigt(gespeichert, "erfahrung") ? (profile.level as Level) : null}
          historie={{
            longestKm: historie.longestKm != null ? Math.round(historie.longestKm) : null,
            einheitenProWoche: historie.einheitenProWoche != null ? Math.round(historie.einheitenProWoche * 2) / 2 : null,
            wochenStunden: historie.wochenStunden ?? null,
          }}
          distanzOptionen={distanzOptionenFuer(profile.sport)}
        />
      );
    }

    case "ziel": {
      const races = (await getRaces(userId)).filter((r) => r.kind !== "trainingslager" && r.date >= heute);
      const hybrid = profile.secondarySports.length > 0;
      const sportOptionen = hybrid
        ? [profile.sport, ...profile.secondarySports].map((id) => ({ id, name: SPORTS.find((s) => s.id === id)?.label ?? id }))
        : [];
      return (
        <SchrittZiel
          goal={profile.goal}
          rennen={races.map((r) => ({ id: r.id, name: r.name, date: r.date, priority: r.priority }))}
          sportOptionen={sportOptionen}
          heute={heute}
        />
      );
    }

    case "zeit":
      return <SchrittZeit stundenId={stundenOptionFuer(profile.weeklyGoalHours)} raster={rasterAusSkelett(profile.trainingSkeleton)} />;

    case "coach": {
      const status = await verbindungsStatusFuer(userId);
      const gewaehlt = schrittErledigt(gespeichert, "coach") || profile.coachStyle !== "partner" ? profile.coachStyle : null;
      return (
        <SchrittCoach
          stil={gewaehlt}
          stile={COACH_STIL_ANZEIGE}
          morgen={{ aktiv: profile.morningBriefingEnabled, zeit: profile.morningBriefingTime }}
          telegram={{
            verbunden: status.telegram?.verbunden ?? false,
            konfiguriert: status.telegram?.konfiguriert ?? false,
            botUsername: process.env.TELEGRAM_BOT_USERNAME,
            code: params.linked === "telegram" ? (params.code ?? null) : null,
          }}
        />
      );
    }

    default:
      // Gesundheit, Plan und Abschluss kommen in Phase 3 des Auftrags.
      return (
        <div>
          <div className="rounded-2xl border border-dashed border-hairline px-4 py-6 text-[13px] text-faint">
            Dieser Schritt ({schritt}) wird gerade gebaut.
          </div>
          <Navigation schritt={schritt} />
        </div>
      );
  }
}
