import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { nextRace, raceStatus, sportLabel } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
import { currentCycleWeek, getActivePlan } from "@/lib/plan";
import { computeReadiness } from "@/lib/readiness";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getConnections,
  getHealthMetricSources,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
  getRaces,
} from "@/lib/repo";
import { syncAllProviders } from "@/lib/sync";
import { syncAllProvidersAction } from "@/lib/actions";
import { currentHourZurich, lastDaysZurich, shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { getWeather } from "@/lib/weather";
import SubmitButton from "@/components/SubmitButton";
import ActivitiesPanel from "@/components/ActivitiesPanel";
import GarminPanel from "@/components/GarminPanel";
import type { GarminSnapshot } from "@/lib/garminMetrics";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ activitySource?: string; healthSource?: string; syncError?: string }>;
}) {
  const user = await requireExistingUser();
  const { activitySource, healthSource, syncError } = await searchParams;

  const [profile, activitySources, healthSources, races, connections] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getRaces(user.sub),
    getConnections(user.sub),
  ]);

  // Fuer JEDES Konto ohne abgeschlossenes Kennenlernen — nicht mehr nur nach
  // dem Profil-Formular: das Onboarding laeuft komplett im Chat, der Coach
  // fragt Sportart/Level/Ziel selbst und traegt sie per Werkzeug ein.
  if (!profile.coachIntroCompleted) {
    redirect("/coach");
  }

  // Automatischer Sync beim Öffnen des Dashboards (max. alle 4 Minuten,
  // siehe lib/sync.ts) — damit Aktivitäten/Gesundheitsdaten nicht erst nach
  // einem manuellen Klick auf /verbindungen aktuell sind.
  //
  // NICHT MEHR BLOCKIEREND: Der Sync stand vorher vor dem Rendern. Bei
  // verbundenem Garmin sind das mehrere Sekunden Netzwerk (unter Umständen
  // ein kompletter Sitzungsaufbau), die der Athlet als weisse Seite erlebt —
  // und bei einem hängenden Anbieter als Timeout. Die Seite zeigt jetzt
  // sofort den letzten bekannten Stand; der frische kommt beim nächsten
  // Aufruf oder über den Hintergrund-Cron.
  after(async () => {
    try {
      await syncAllProviders(user.sub);
    } catch (err) {
      console.error("Auto-Sync beim Dashboard-Laden fehlgeschlagen:", err);
    }
  });

  // Sicherheitsnetz für die proaktiven Nachrichten: hängt nicht mehr allein
  // an GitHub Actions, dessen Zeitplanung nachweislich aussetzt (siehe
  // lib/proactive.ts). Kostet nichts, wenn heute schon gesendet wurde.
  dispatchProactiveCheck(user.sub);

  // Ohne explizite Wahl über den Umschalter: die Quelle mit der höchsten
  // Priorität (direkt vom Gerät > Drittanbieter, siehe lib/repo.ts
  // SOURCE_PRIORITY) — das Dashboard zeigt IMMER genau eine Quelle, nie mehr
  // "alle kombiniert", das hätte sonst z.B. dieselbe Einheit doppelt gezeigt,
  // wenn Garmin sie automatisch zu Strava hochlädt.
  const [resolvedActivitySource, resolvedHealthSource] = await Promise.all([
    activitySource ?? getPrimaryActivitySource(user.sub),
    healthSource ?? getPrimaryHealthSource(user.sub),
  ]);

  const [activities, healthDays, garminRow] = await Promise.all([
    getActivities(user.sub, 30, resolvedActivitySource),
    getHealthMetrics(user.sub, 7, resolvedHealthSource),
    // Garmins eigene Werte — lagen seit dem Sync in der Datenbank, waren aber
    // auf keiner Seite sichtbar, nur im Coach-Kontext.
    getLatestGarminSnapshot(user.sub),
  ]);
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;

  const weather = await getWeather(profile.city);
  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const { plan, isCustom: hasCustomPlan, source: customPlanSource, currentPhase: phase } = await getActivePlan(user.sub, profile);

  const todayIso = todayIsoZurich();
  // Nach dem Datum suchen, nicht die erste Zeile nehmen: fehlt die heutige
  // Einheit im individuellen Plan (Ruhetag, den der Coach gar nicht erst
  // eingetragen hat), rutschte hier die Einheit von MORGEN unter die
  // Ueberschrift "Heute" - der Athlet sah also ein Training, das erst am
  // naechsten Tag ansteht.
  const todayWorkout = plan.find((p) => p.date === todayIso);
  // Zurich statt UTC: der Server läuft auf UTC, "vor 7 Tagen" per
  // new Date()+toISOString() sprang deshalb zwischen Mitternacht und 02 Uhr
  // Sommerzeit auf den falschen Tag — die Wochen-Kilometer stimmten dann nicht
  // mit dem überein, was der Athlet auf /analytics sieht.
  const sevenDaysAgoIso = shiftIsoDate(todayIso, -6);
  const weekActivities = activities.filter((a) => a.date >= sevenDaysAgoIso);
  const weekKm = weekActivities.reduce((s, a) => s + a.distanceKm, 0);
  // Wochenumfang in STUNDEN — auf Nutzerwunsch die Leitgrösse statt km
  // (km passt nicht über Sportarten hinweg: 2 h Rad sind mehr km als 2 h
  // Lauf, sagen aber übers Pensum dasselbe).
  const weekHours = weekActivities.reduce((s, a) => s + a.durationMin, 0) / 60;

  const upcoming = nextRace(races, todayIso);
  const upcomingTaper = upcoming ? raceStatus(upcoming, profile.level, todayIso) : undefined;
  const today = healthDays[0];
  const latestActivity = activities[0];
  const connectedDeviceNames = connections
    .filter((c) => c.provider !== "telegram" && c.provider !== "whatsapp")
    .map((c) => DEVICE_LABEL[c.provider] ?? c.provider);

  const hot = weather.maxTempC >= 27;

  // "Guten Morgen" stand hier fest im Code — auch um 17 Uhr. Ein Coach, der
  // die Tageszeit nicht kennt, wirkt wie ein Automat.
  const stunde = currentHourZurich();
  const tagesgruss = stunde < 11 ? "Guten Morgen" : stunde < 18 ? "Hallo" : "Guten Abend";

  // Mini-Trends: letzte 7 Tage, ältester zuerst — dieselbe Quellenauswahl wie
  // oben (activitySource/healthSource), damit "Umschalten" auch die Grafiken
  // aktualisiert.
  const last7Dates = lastDaysZurich(7).days;
  const kmByDate = new Map<string, number>();
  for (const a of activities) kmByDate.set(a.date, (kmByDate.get(a.date) ?? 0) + a.distanceKm);
  const hrvByDate = new Map(healthDays.map((h) => [h.date, h.hrv]));

  return (
    <div className="space-y-6">
      {/* Quellen-Umschalter — nur zeigen, wenn es überhaupt eine Wahl gibt.
          Ganz oben, damit man vor allen anderen Zahlen sieht/ändert, welches
          Gerät gerade angezeigt wird (Dashboard zeigt immer genau EINE
          Quelle, siehe getPrimaryActivitySource/getPrimaryHealthSource). */}
      {(activitySources.length > 1 || healthSources.length > 1) && (
        <section className="flex flex-wrap items-center justify-end gap-4 text-xs">
          {activitySources.length > 1 && (
            <SourceToggle
              label="Aktivitäten"
              param="activitySource"
              current={resolvedActivitySource}
              options={activitySources}
              otherParam="healthSource"
              otherValue={healthSource}
            />
          )}
          {healthSources.length > 1 && (
            <SourceToggle
              label="Erholungsdaten"
              param="healthSource"
              current={resolvedHealthSource}
              options={healthSources}
              otherParam="activitySource"
              otherValue={activitySource}
            />
          )}
        </section>
      )}

      {/* Tägliches Briefing */}
      <section className="brand-glow rounded-2xl border border-brand/20 p-5">
        <div className="mb-1 flex items-center justify-between text-xs font-medium uppercase tracking-wide text-brand">
          <span>Dein Briefing für heute</span>
          <span>
            {weather.tempC}°C · {weather.description}
            {weather.isMock ? " (Demo)" : ""}
          </span>
        </div>
        <h1 className="mb-2 font-[family-name:var(--font-display)] text-2xl font-medium">
          {tagesgruss}, {profile.name}! 👋
        </h1>
        <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          {latestActivity
            ? `Letztes Training: ${latestActivity.title} (${latestActivity.distanceKm} km) ${relativerTag(latestActivity.date, todayIso)}. `
            : "Noch keine Trainings erfasst — verbinde Strava oder Garmin, damit ich deine Trainings sehe. "}
          {todayWorkout ? `Heute: ${todayWorkout.title}${todayWorkout.detail ? ` — ${todayWorkout.detail}` : ""}. ` : "Heute steht nichts im Plan. "}
          {hot
            ? `Es wird heiss (bis ${weather.maxTempC}°C): Training eher auf den Abend legen und über den Tag verteilt viel trinken.`
            : `Bei ${weather.maxTempC}°C Höchsttemperatur ist das Wetter kein Thema.`}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href="/coach"
            className="inline-block rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-brand-foreground hover:opacity-90"
          >
            Mit dem Coach sprechen →
          </Link>
          {connectedDeviceNames.length > 0 ? (
            <>
              <span className="text-xs text-zinc-500">Verbunden: {connectedDeviceNames.join(", ")}</span>
              <form action={syncAllProvidersAction}>
                <SubmitButton
                  pendingText="Aktualisiert…"
                  className="rounded-full border border-surface-border px-3 py-1.5 text-xs text-zinc-600 hover:border-brand hover:text-brand disabled:opacity-60 dark:text-zinc-400"
                >
                  Alle Aktivitäten aktualisieren
                </SubmitButton>
              </form>
            </>
          ) : (
            <Link href="/verbindungen" className="text-xs text-brand hover:underline">
              Noch kein Gerät verbunden — jetzt verbinden →
            </Link>
          )}
        </div>
        {syncError && (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
            ⚠️ Aktualisierung teilweise fehlgeschlagen: {decodeURIComponent(syncError)}
          </p>
        )}
      </section>

      {/* Sportart & Zyklus-Phase */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-border bg-surface p-4">
        <div>
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {sportLabel(profile.sport)}
            {profile.planPhaseLabel ? "" : ` · Zyklus-Woche ${currentCycleWeek(profile)}/4`}
          </span>
          <div className="font-[family-name:var(--font-display)] text-lg font-medium">{phase.label}</div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{phase.focus}</p>
        </div>
        <Link
          href="/profil"
          className="shrink-0 rounded-full border border-surface-border px-3 py-1.5 text-xs text-zinc-600 hover:border-brand hover:text-brand dark:text-zinc-400"
        >
          Profil ändern
        </Link>
      </section>

      {upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner" && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm dark:border-rose-900 dark:bg-rose-950/40">
          <span className="font-semibold text-rose-800 dark:text-rose-400">Taper — {upcoming.name}:</span>{" "}
          {upcomingTaper.taper.note}
        </section>
      )}

      {!profile.onboardingCompleted && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm dark:border-sky-900 dark:bg-sky-950/40">
          <span className="font-semibold text-sky-800 dark:text-sky-400">Fast fertig:</span>{" "}
          Schau kurz auf deinem <Link href="/profil" className="underline">Profil</Link> vorbei — trag dein Ziel
          ein und bestätige Sportart & Level, damit der Coach optimal für dich planen kann.
        </section>
      )}

      {/* Kennzahlen */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          label="Woche"
          value={`${weekHours.toFixed(1)} h`}
          sub={
            profile.weeklyGoalHours != null
              ? `Ziel: ${profile.weeklyGoalHours} h · ${weekKm.toFixed(1)} km`
              : `Ziel bestimmt der Coach · ${weekKm.toFixed(1)} km`
          }
        />
        <Stat label="Schlaf" value={today?.sleepHours != null ? `${today.sleepHours} h` : "—"} sub="letzte Nacht" />
        <Stat label="Ruhepuls" value={today?.restingHr != null ? `${today.restingHr}` : "—"} sub="bpm" />
        <Stat label="HRV" value={today?.hrv != null ? `${Math.round(today.hrv)}` : "—"} sub="ms" />
        {/* In der Spalte body_battery liegt bei WHOOP der Recovery-Score
            (0-100) — das Label muss zur tatsächlichen Quelle passen, sonst
            zeigt die App eine Garmin-Kennzahl, die keine ist. */}
        <Stat
          label={resolvedHealthSource === "Whoop" ? "Recovery" : "Body Battery"}
          value={today?.bodyBattery != null ? `${today.bodyBattery}` : "—"}
          sub="von 100"
        />
      </section>

      {/* Erholung + Trends */}
      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-surface-border bg-surface p-4">
          <ReadinessCard readiness={readiness} />
        </div>
        <MiniBars title="HRV-Trend" unit="ms" dates={last7Dates} valueByDate={hrvByDate} />
      </section>

      {/* Garmins EIGENES Urteil neben unserer Rechnung, nicht statt ihr —
          Begruendung in components/GarminPanel.tsx. Faellt weg, wenn kein
          Garmin verbunden ist. */}
      <GarminPanel snapshot={garmin} heute={todayIso} kompakt />

      {/* Heutiges Training */}
      <section className="rounded-2xl border border-surface-border bg-surface p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Heutiges Training</h2>
          {hasCustomPlan && (
            <span
              className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand"
              title={customPlanSource ? `Aus ${customPlanSource}` : undefined}
            >
              Eigener Plan
            </span>
          )}
        </div>
        <div className="font-[family-name:var(--font-display)] text-lg font-medium">
          {todayWorkout ? todayWorkout.title : "Ruhetag"}
        </div>
        {todayWorkout?.detail ? (
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{todayWorkout.detail}</p>
        ) : !todayWorkout ? (
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Für heute ist nichts eingeplant. Frag den Coach, wenn du trotzdem etwas machen willst.
          </p>
        ) : null}
        <Link href="/plan" className="mt-3 inline-block text-sm font-medium text-brand hover:underline">
          Ganzen Plan ansehen →
        </Link>
      </section>

      {/* Belastung + Letzte Aktivitäten — anklickbar für Details & Rückfragen */}
      <div className="grid gap-3 md:grid-cols-3">
        <ActivitiesPanel activities={activities} last7Dates={last7Dates} />
      </div>
      {activities.length === 0 && (
        <p className="text-sm text-zinc-500">
          Noch keine Trainings.{" "}
          <Link href="/verbindungen" className="text-brand hover:underline">
            Strava oder Garmin verbinden
          </Link>
          , um deine Aktivitäten automatisch zu sehen.
        </p>
      )}
    </div>
  );
}

const DEVICE_LABEL: Record<string, string> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "Whoop",
  oura: "Oura",
  apple_health: "Apple Health",
};

function SourceToggle({
  label,
  param,
  current,
  options,
  otherParam,
  otherValue,
}: {
  label: string;
  param: "activitySource" | "healthSource";
  current?: string;
  options: string[];
  otherParam?: "activitySource" | "healthSource";
  otherValue?: string;
}) {
  // Zeigt IMMER genau eine Quelle (kein "Alle" mehr) — welche Quelle das
  // ohne explizite Wahl ist, entscheidet die Priorität in lib/repo.ts
  // (getPrimaryActivitySource/getPrimaryHealthSource).
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-zinc-500">{label}:</span>
      {options.map((opt) => {
        const active = current === opt;
        const params = new URLSearchParams();
        params.set(param, opt);
        if (otherParam && otherValue) params.set(otherParam, otherValue);
        return (
          <Link
            key={opt}
            href={`?${params.toString()}`}
            className={`rounded-full px-2.5 py-1 font-medium ${
              active ? "bg-brand text-brand-foreground" : "bg-zinc-900/5 text-zinc-600 dark:bg-white/5 dark:text-zinc-400"
            }`}
          >
            {opt}
          </Link>
        );
      })}
    </div>
  );
}

const readinessStyles = {
  bereit: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-500" },
  moderat: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-400", bar: "bg-amber-500" },
  erholung: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-400", bar: "bg-rose-500" },
} as const;

function ReadinessCard({ readiness }: { readiness: ReturnType<typeof computeReadiness> }) {
  const style = readinessStyles[readiness.status];
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Readiness</span>
        {readiness.hasData && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.chip}`}>{readiness.label}</span>
        )}
      </div>
      {readiness.hasData ? (
        <>
          <div className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium">
            {readiness.score}
            <span className="text-sm font-normal text-zinc-400"> / 100</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${readiness.score}%` }} />
          </div>
        </>
      ) : (
        <div className="mt-1 text-lg font-semibold text-zinc-400">Keine Daten</div>
      )}
      <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{readiness.note}</p>
    </div>
  );
}

function weekdayShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short" }).slice(0, 2);
}

function MiniBars({
  title,
  unit,
  dates,
  valueByDate,
}: {
  title: string;
  unit: string;
  dates: string[];
  valueByDate: Map<string, number | null | undefined>;
}) {
  const values = dates.map((d) => valueByDate.get(d) ?? 0);
  const max = Math.max(...values, 1);
  const min = Math.min(...values.filter((v) => v > 0), 0);
  const span = max - min || 1;
  const latest = values[values.length - 1];

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</span>
        <span className="text-sm font-semibold">
          {latest ? `${unit === "km" ? latest.toFixed(1) : Math.round(latest)} ${unit}` : "—"}
        </span>
      </div>
      <div className="mt-3 flex h-14 items-end gap-0.5">
        {dates.map((d, i) => {
          const v = values[i];
          return (
            <div key={d} title={`${d}: ${v} ${unit}`} className="flex h-full flex-1 items-end">
              <div
                className={`w-full rounded-t ${i === dates.length - 1 ? "bg-brand" : "bg-brand/40"}`}
                style={{ height: v === 0 ? "2px" : `${15 + 85 * ((v - min) / span)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-0.5">
        {dates.map((d) => (
          <span key={d} className="flex-1 text-center text-[10px] text-zinc-400">
            {weekdayShort(d)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium">{value}</div>
      <div className="text-xs text-zinc-500">{sub}</div>
    </div>
  );
}

// "am 2026-07-26" liest sich wie ein Datenbankauszug. Ein Coach sagt
// "gestern".
function relativerTag(datum: string, heute: string): string {
  if (datum === heute) return "heute";
  if (datum === shiftIsoDate(heute, -1)) return "gestern";
  if (datum === shiftIsoDate(heute, -2)) return "vorgestern";
  const [j, m, t] = datum.split("-");
  return `am ${t}.${m}.${j}`;
}
