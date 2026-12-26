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
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MCP_AUFTRAG_COOKIE } from "@/lib/mcp/auftragCookie";
import { sportBeispiele } from "@/lib/sportBeispiele";
import { hauptSportBucket } from "@/lib/sportreihe";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import { requireExistingUser } from "@/lib/auth";
import { getActivities, getAthleteProfile, getLatestWeight, getRaces } from "@/lib/repo";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { baldFuerKarte, verbindungsStatusFuer, verbundeneQuellen } from "@/lib/verbindungsStatus";
import { classifySport } from "@/lib/trainingLoad";
import { eingabenAusHistorie } from "@/lib/levelRule";
import { ausGarminDaten, GARMIN, quellenDerEinheiten } from "@/lib/garminNennung";
import { berechneTrainingsRealitaet } from "@/lib/trainingsRealitaet";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { SPORTS } from "@/lib/framework";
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
import SchrittGesundheit from "@/components/einrichten/SchrittGesundheit";
import SchrittPlan from "@/components/einrichten/SchrittPlan";
import SchrittAbschluss, { type Zeile } from "@/components/einrichten/SchrittAbschluss";
import { SicherungsRahmen } from "@/components/einrichten/Bausteine";
import { erfahrungsStand } from "@/lib/einrichtenWeiter";
import { getMemoryEntries } from "@/lib/repo";
import { QUELLE_ONBOARDING } from "@/lib/einrichtenGesundheit";
import { LEVELS } from "@/lib/framework";
import { nameFuerStil, REPLY_LENGTH_ANZEIGE, stilFuer } from "@/lib/coachStil";
import { ESSEN_HINWEISE_ANZEIGE } from "@/lib/essensvorschlag";
import { messSportarten } from "@/lib/aufnahme";
import { aufnahmeDaten } from "@/lib/aufnahmeLage";
import { uebungenAus, zeitWahlAus, zeitWahlText } from "@/lib/aufnahmeFormular";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { STUNDEN_OPTIONEN } from "@/lib/einrichten";
import { KEIN_PLAN, leseVersandtag, VERSANDTAG_NAMEN, vorliebenZeile } from "@/lib/essplan";

export const metadata = { title: "Einrichtung" };
// Die Server-Aktionen dieser Seite laufen unter DIESER Frist: Schritt 9 wertet
// ein PDF oder Foto ueber das Modell aus (10-60 s), Schritt 10 laesst den
// Coach die erste Nachricht schreiben. Dieselbe Begruendung wie bei
// app/api/coach/route.ts — Fluid compute erlaubt 300 s auch im Hobby-Tarif.
export const maxDuration = 300;

/** Herkunft eines Dokuments im Gedaechtnis (Schritt 9). */
const DOKUMENT_QUELLE = /^(pdf|phaseplan|plan):/;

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
  health_connect: "Health Connect",
  google_health: "Google Health",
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
  // Die Einwilligung (lib/einwilligung.ts) kommt VOR allem anderen, auch vor
  // der Einrichtung: ohne sie arbeitet Sniixx nicht mit Gesundheitsdaten.
  const einwilligung = einwilligungsAdresse(profile, "/einrichten");
  if (einwilligung) redirect(einwilligung);
  // Kam der Athlet aus einer KI-App (Claude, ChatGPT), die sich verbinden
  // wollte, geht es zuerst dorthin zurueck — die Einrichtung des Coachs
  // braucht der MCP nicht (lib/mcp/auftragCookie.ts).
  if ((await cookies()).get(MCP_AUFTRAG_COOKIE)?.value) redirect("/api/mcp/weiter");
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
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Einrichtung</p>
          <p className="text-[11px] text-faint" aria-label={`Schritt ${nummer} von ${SCHRITTE.length}`}>
            Schritt {nummer} von {SCHRITTE.length}
          </p>
        </div>
        <ol className="mt-2 flex gap-1" aria-hidden="true">
          {SCHRITTE.map((s, i) => (
            <li key={s.id} className={["h-1 flex-1 rounded-full", i < nummer ? "bg-brand" : "bg-hairline"].join(" ")} />
          ))}
        </ol>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight">{info.titel}</h1>
        <p className="mt-2 max-w-[60ch] text-[14px] leading-snug text-muted">{info.satz}</p>
      </header>

      {params.error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-rose-300/60 px-4 py-3 text-[13px] text-rose-700 dark:border-rose-700/50 dark:text-rose-300">
          {params.error}
        </p>
      ) : null}

      <SicherungsRahmen key={schritt}>
        <Inhalt schritt={schritt} userId={user.sub} profile={profile} params={params} heute={heute} frischVerbunden={frischVerbunden} />
      </SicherungsRahmen>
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
            bald={baldFuerKarte(status)}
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
          gewichtVonGarmin={gewicht?.quelle === GARMIN}
          zyklusErteiltAm={profile.cycleConsentAt}
          essplanVersandtag={profile.essplanVersandtag}
          ernaehrungVorlieben={profile.ernaehrungVorlieben}
        />
      );
    }

    case "sport": {
      const gewaehlt = schrittErledigt(gespeichert, "sport") || profile.sport !== "laufsport" ? profile.sport : null;
      let vorschlag: { sport: string; label: string; anzahl: number; nennung: string | null } | null = null;
      if (!gewaehlt) {
        const grenze = shiftIsoDate(heute, -90);
        const activities = (await getActivities(userId, 200)).filter((a) => a.date >= grenze);
        const v = sportVorschlag(activities.map((a) => classifySport(a.type)));
        if (v)
          vorschlag = {
            sport: v.sport,
            label: SPORTS.find((s) => s.id === v.sport)?.label ?? v.sport,
            anzahl: v.anzahl,
            nennung: ausGarminDaten(quellenDerEinheiten(activities)),
          };
      }
      return (
        <SchrittSport
          sport={gewaehlt}
          zweit={profile.secondarySports}
          rollen={profile.aufnahme?.rollen ?? {}}
          optionen={SPORTS.map((s) => ({ id: s.id, name: s.label }))}
          vorschlag={vorschlag}
        />
      );
    }

    case "erfahrung": {
      const activities = await getActivities(userId, 200);
      const historie = eingabenAusHistorie(
        activities.map((a) => ({ date: a.date, distanceKm: a.distanceKm, durationMin: a.durationMin, type: a.type, title: a.title })),
        heute,
        // Die laengste Strecke der Sportart, nach der die Distanzfrage fragt —
        // nicht die laengste ueberhaupt. Ohne Distanzfrage (Langlauf, MX,
        // Fitness) bleiben alle Einheiten: sonst fiele ein Langlaeufer mit
        // 40-km-Einheiten auf seinen 4-km-Lauf zurueck und hiesse Einsteiger.
        distanzOptionenFuer(profile.sport).length > 0 ? hauptSportBucket(profile.sport) : undefined,
      );
      // Umfang und Geraet nur, wo die Aufzeichnungen es nicht schon sagen (lib/aufnahmeLage.ts). Seine
      // eigene Geraete-Angabe zaehlt hier nicht als Aufzeichnung: beim Zurueckkommen steht sie im Feld.
      const { geraete, ...ohneGeraete } = profile.performanceSettings ?? {};
      const daten = aufnahmeDaten(ohneGeraete, { einheiten: mergeDuplicateActivities(activities, profile.sourcePriority), races: [], heute });
      const misst = messSportarten(profile);
      const sportName = (id: string) => (SPORTS.find((s) => s.id === id)?.label ?? id).replace(/ \/ .*$/, "");
      return (
        <SchrittErfahrung
          umfang={
            daten.umfangAusDaten
              ? []
              : [profile.sport, ...profile.secondarySports].map((id) => {
                  const min = profile.aufnahme?.umfang?.minuten[id];
                  return { id, name: sportName(id), stunden: min == null ? "" : String(Math.round(min / 6) / 10).replace(".", ",") };
                })
          }
          geraete={(["lauf", "rad"] as const)
            .filter((s) => misst[s] && (s === "rad" ? daten.messLage.radWatt : daten.messLage.laufTempo) == null)
            .map((s) => ({ sport: s, name: s === "rad" ? "auf dem Rad" : "beim Laufen", werte: (geraete ?? []).find((g) => g.sport === s && !g.name && !g.ort)?.misst ?? [] }))}
          jahre={profile.trainingAgeYears}
          level={erfahrungsStand({ erledigt: schrittErledigt(gespeichert, "erfahrung"), level: profile.level, trainingAgeYears: profile.trainingAgeYears }).level}
          historie={{
            longestKm: historie.longestKm != null ? Math.round(historie.longestKm) : null,
            einheitenProWoche: historie.einheitenProWoche != null ? Math.round(historie.einheitenProWoche * 2) / 2 : null,
            wochenStunden: historie.wochenStunden ?? null,
          }}
          // Dieselben acht Wochen, aus denen eingabenAusHistorie rechnet.
          nennung={ausGarminDaten(quellenDerEinheiten(activities.filter((a) => a.date >= shiftIsoDate(heute, -56))))}
          distanzOptionen={distanzOptionenFuer(profile.sport)}
          pauseWochen={
            profile.fundament?.quelle === "einrichtung" && profile.fundament.art === "wiedereinstieg" ? (profile.fundament.pauseWochen ?? null) : null
          }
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
          beispiele={sportBeispiele(profile.sport)}
        />
      );
    }

    case "zeit": {
      const raster = rasterAusSkelett(profile.trainingSkeleton);
      return (
        <SchrittZeit
          stundenId={stundenOptionFuer(profile.weeklyGoalHours)}
          raster={raster}
          zeiten={zeitWahlAus(profile.trainingSkeleton?.festeRegeln, raster)}
        />
      );
    }

    case "coach": {
      const status = await verbindungsStatusFuer(userId);
      const gewaehlt = schrittErledigt(gespeichert, "coach") || profile.coachStyle !== "partner" ? profile.coachStyle : null;
      return (
        <SchrittCoach
          stil={gewaehlt}
          stile={COACH_STIL_ANZEIGE}
          morgen={{ aktiv: profile.morningBriefingEnabled, zeit: profile.morningBriefingTime }}
          // Vorgewaehlt ist «Kurz», solange er nichts anderes bestaetigt hat.
          vorlieben={{
            laenge: profile.aufnahme?.vorliebenAm ? profile.replyLength : "kurz",
            essen: profile.essenHinweise,
            ohneTrinkmengen: profile.textVorlieben.includes("trinkmengen"),
          }}
          laengen={REPLY_LENGTH_ANZEIGE}
          essen={ESSEN_HINWEISE_ANZEIGE.map((e) => ({ id: e.id, name: e.name }))}
          telegram={{
            verbunden: status.telegram?.verbunden ?? false,
            konfiguriert: status.telegram?.konfiguriert ?? false,
            botUsername: process.env.TELEGRAM_BOT_USERNAME,
            code: params.linked === "telegram" ? (params.code ?? null) : null,
          }}
        />
      );
    }

    case "gesundheit": {
      const memory = await getMemoryEntries(userId);
      return (
        <SchrittGesundheit
          antwort={
            profile.aufnahme?.beschwerden
              ? {
                  beschwerden: profile.aufnahme.beschwerden.antwort,
                  ...(typeof profile.aufnahme.beschwerden.springen === "boolean" ? { springen: profile.aufnahme.beschwerden.springen } : {}),
                }
              : null
          }
          uebungen={uebungenAus(profile.trainingSkeleton?.festeRegeln).map((u) => u.charAt(0).toUpperCase() + u.slice(1)).join(", ")}
          eintraege={memory.filter((m) => m.source === QUELLE_ONBOARDING).map((m) => ({ id: m.id, text: m.content }))}
        />
      );
    }

    case "plan": {
      const memory = await getMemoryEntries(userId);
      return (
        <SchrittPlan
          dokumente={memory
            .filter((m) => DOKUMENT_QUELLE.test(m.source))
            .map((m) => ({ id: m.id, name: m.source.replace(DOKUMENT_QUELLE, "") === "text" ? "Abgetippter Plan" : m.source.replace(DOKUMENT_QUELLE, "") }))}
          planBeispiel={sportBeispiele(profile.sport).plan}
          trainer={profile.aufnahme?.trainer?.ja ?? null}
        />
      );
    }

    case "abschluss": {
      const [status, races, memory, gewicht, einheiten] = await Promise.all([
        verbindungsStatusFuer(userId),
        getRaces(userId),
        getMemoryEntries(userId),
        getLatestWeight(userId),
        // Was der Sync gebracht hat, der beim Verbinden im Schritt 1 gestartet
        // ist. Er lief parallel zu den Schritten 2-9; hier zeigen wir dem
        // Athleten, was sein Coach daraus WEISS — statt nur, was er ihm
        // erzaehlt hat. Faellt er aus, steht dort schlicht die Geraeteliste.
        getActivities(userId, LAST_ZEILEN).catch(() => []),
      ]);
      const gelesen = berechneTrainingsRealitaet(einheiten, profile.performanceSettings, heute);
      const quellen = verbundeneQuellen(status);
      const sportName = (id: string) => SPORTS.find((s) => s.id === id)?.label ?? id;
      const levelName = LEVELS.find((l) => l.id === profile.level)?.label ?? profile.level;
      const rennen = races.filter((r) => r.kind !== "trainingslager" && r.date >= heute).sort((a, b) => a.date.localeCompare(b.date));
      const stunden = STUNDEN_OPTIONEN.find((o) => o.id === stundenOptionFuer(profile.weeklyGoalHours))?.label;
      const versandtag = leseVersandtag(profile.essplanVersandtag);
      const koerper = [
        profile.birthYear ? `Jahrgang ${profile.birthYear}` : null,
        profile.heightCm ? `${profile.heightCm} cm` : null,
        gewicht?.weightKg != null ? `${gewicht.weightKg} kg${gewicht.quelle === GARMIN ? " von Garmin" : ""}` : null,
        profile.sex === "m" ? "männlich" : profile.sex === "w" ? "weiblich" : null,
      ].filter(Boolean);
      const zeilen: Zeile[] = [
        {
          schritt: "geraete",
          label: "Geräte",
          wert:
            quellen.length === 0
              ? "noch keins verbunden"
              : quellen.map((q) => ANBIETER_NAMEN[q] ?? q).join(", ") +
                (gelesen.einheiten > 0
                  ? ` · ${gelesen.einheiten} Einheiten der letzten 8 Wochen gelesen, ${gelesen.minutenProWoche} Min/Woche`
                  : " · Daten noch unterwegs"),
        },
        { schritt: "koerper", label: "Über dich", wert: koerper.length > 0 ? koerper.join(" · ") : "keine Angaben" },
        {
          schritt: "koerper",
          label: "Ernährung",
          wert:
            vorliebenZeile(profile.ernaehrungVorlieben) +
            (versandtag === KEIN_PLAN ? " · kein Wochenplan" : versandtag ? ` · Wochenplan jeden ${VERSANDTAG_NAMEN[versandtag]}` : " · Wochenplan noch offen"),
        },
        {
          schritt: "sport",
          label: "Sportarten",
          wert: sportName(profile.sport) + (profile.secondarySports.length > 0
              ? `, dazu ${profile.secondarySports.map((s) => sportName(s) + (profile.aufnahme?.rollen?.[s] === "ernsthaft" ? " (besser werden)" : profile.aufnahme?.rollen?.[s] === "ausgleich" ? " (Ausgleich)" : "")).join(", ")}`
              : ""),
        },
        { schritt: "erfahrung", label: "Level", wert: levelName + (profile.trainingAgeYears != null ? ` · ${profile.trainingAgeYears} Jahre Training` : "") },
        {
          schritt: "ziel",
          label: "Ziel",
          // Ein Wettkampf, den der Zieltext schon nennt (Schritt 5 setzt ihn
          // als Vorlage ein), steht nicht ein zweites Mal daneben.
          wert:
            (profile.goal.trim() || "—") +
            (rennen.filter((r) => !profile.goal.includes(r.name)).length > 0
              ? ` · ${rennen
                  .filter((r) => !profile.goal.includes(r.name))
                  .map((r) => `${r.name} (${r.date.split("-").reverse().join(".")}, Prio ${r.priority})`)
                  .join("; ")}`
              : ""),
        },
        {
          schritt: "zeit",
          label: "Zeit",
          wert:
            (stunden ?? "nicht angegeben") +
            [profile.trainingSkeleton?.wortlaut, zeitWahlText(zeitWahlAus(profile.trainingSkeleton?.festeRegeln, rasterAusSkelett(profile.trainingSkeleton)))]
              .map((s) => (s ? ` · ${s}` : ""))
              .join(""),
        },
        {
          schritt: "coach",
          label: "Coach",
          wert:
            nameFuerStil(stilFuer(profile).style) +
            (profile.morningBriefingEnabled
              ? ` · Morgengruss${profile.morningBriefingTime ? ` ab ${profile.morningBriefingTime}` : " nach dem Aufwachen"}`
              : " · kein Morgengruss") +
            (status.telegram?.verbunden ? " · Telegram" : ""),
        },
      ];
      const eintraege = memory
        .filter((m) => m.source === QUELLE_ONBOARDING || DOKUMENT_QUELLE.test(m.source) || m.source === "arzt")
        .map((m) => ({
          id: m.id,
          text: DOKUMENT_QUELLE.test(m.source)
            ? (m.source.replace(DOKUMENT_QUELLE, "") === "text" ? "Abgetippter Plan" : m.source.replace(DOKUMENT_QUELLE, ""))
            : m.content,
          art: DOKUMENT_QUELLE.test(m.source) ? ("dokument" as const) : ("gemerkt" as const),
        }));
      return <SchrittAbschluss zeilen={zeilen} eintraege={eintraege} coachName={nameFuerStil(stilFuer(profile).style)} />;
    }

    default:
      return <Navigation schritt={schritt} />;
  }
}
