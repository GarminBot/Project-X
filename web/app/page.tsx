import Link from "next/link";
import { einheitenAmTag, einheitenText } from "@/lib/planner";
import { slotLabel } from "@/db/schema";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { raceStatus, sportLabel, taperAnkerRennen } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
import { zyklusAnzeige, ladePlanSicht, phasenAnzeige } from "@/lib/plan";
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
import { RHR_DEVICE, RHR_ESTIMATED, RHR_MANUAL, RHR_POLAR_NIGHTLY } from "@/lib/restingHrMethod";
import { syncAllProviders } from "@/lib/sync";
import { syncAllProvidersAction } from "@/lib/actions";
import { currentHourZurich, lastDaysZurich, shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { getWeather } from "@/lib/weather";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { resolveSourceOrder, waehlbareQuellen } from "@/lib/sourcePriority";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import SubmitButton from "@/components/SubmitButton";
import ActivitiesPanel from "@/components/ActivitiesPanel";
import GarminPanel from "@/components/GarminPanel";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";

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

  // Sicherheitsnetz für die proaktiven Nachrichten: hängt nicht allein am
  // externen Cron (siehe lib/proactive.ts). Kostet nichts, wenn heute schon
  // gesendet wurde.
  dispatchProactiveCheck(user.sub);

  // Ohne explizite Wahl über den Umschalter: die Quelle mit der höchsten
  // Priorität (direkt vom Gerät > Drittanbieter, siehe lib/repo.ts
  // SOURCE_PRIORITY) — das Dashboard zeigt IMMER genau eine Quelle, nie mehr
  // "alle kombiniert", das hätte sonst z.B. dieselbe Einheit doppelt gezeigt,
  // wenn Garmin sie automatisch zu Strava hochlädt.
  const [resolvedActivitySource, resolvedHealthSource] = await Promise.all([
    activitySource ?? getPrimaryActivitySource(user.sub, profile.sourcePriority),
    healthSource ?? getPrimaryHealthSource(user.sub, profile.sourcePriority),
  ]);

  const [rohAktivitaeten, healthDays, garminRow] = await Promise.all([
    // ── ALLE QUELLEN LADEN, DUPLIKATE ZUSAMMENFUEHREN ────────────────────
    //
    // Hier stand `getActivities(user.sub, 30, resolvedActivitySource)` — also
    // gefiltert auf EINE Quelle. Der Coach-Kontext laedt dagegen alle Quellen
    // und fuehrt Duplikate zusammen. Zwei Verfahren fuer dasselbe Problem, und
    // an echten Daten laufen sie auseinander: bei einem Konto zeigte das
    // Dashboard 176 km Wochenumfang, waehrend der Coach im selben Moment 264
    // nannte — sechs Garmin-Einheiten gegen sieben bei Strava, eine Fahrt
    // existierte nur dort.
    //
    // Der Quellenfilter war die Loesung von damals fuer ein echtes Problem
    // (dieselbe Einheit doppelt, wenn Garmin zu Strava hochlaedt).
    // mergeDuplicateActivities loest dasselbe besser: es entfernt die
    // Duplikate UND behaelt, was nur in einer Quelle steht.
    //
    // Die Tiefe steigt von 30 auf LAST_ZEILEN, weil aus der ungefilterten
    // Liste nach dem Zusammenfuehren weniger Einheiten uebrig bleiben — mit 30
    // Rohzeilen waere die Wochensumme bei einem Athleten mit zwei Quellen
    // knapp geworden.
    getActivities(user.sub, LAST_ZEILEN),
    // Ohne Umschalter (healthSource undefined) fällt jedes einzelne FELD auf
    // die nächste Quelle der Reihenfolge zurück; mit Umschalter gilt strikt
    // die gewählte Quelle. Beides ist gewollt: die automatische Anzeige soll
    // möglichst vollständig sein, die manuelle Wahl soll wirklich zwingen.
    getHealthMetrics(user.sub, 7, healthSource, profile.sourcePriority),
    // Garmins eigene Werte — lagen seit dem Sync in der Datenbank, waren aber
    // auf keiner Seite sichtbar, nur im Coach-Kontext.
    getLatestGarminSnapshot(user.sub),
  ]);
  // Duplikate zusammenfuehren — dasselbe Verfahren wie im Coach-Kontext.
  //
  // Die GEWAEHLTE Quelle fuehrt: der Umschalter entscheidet damit nicht mehr,
  // WELCHE Einheiten sichtbar sind (das waren vorher zu wenige), sondern
  // welche Quelle die Messwerte einer Einheit liefert, die in mehreren steht.
  // Das ist naeher an dem, was er soll — "zeig mir die Werte meiner Uhr, nicht
  // die von Strava".
  const activities = mergeDuplicateActivities(
    rohAktivitaeten,
    resolvedActivitySource
      ? [resolvedActivitySource, ...resolveSourceOrder(profile.sourcePriority).filter((q) => q !== resolvedActivitySource)]
      : profile.sourcePriority ?? undefined,
  );
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;

  const weather = await getWeather(profile.city);
  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const { plan, isCustom: hasCustomPlan, source: customPlanSource, currentPhase: phase } = await ladePlanSicht(user.sub, profile);
  // Anzeige-Phase: in der Deloadwoche gilt dieselbe Regel wie im Prompt,
  // sonst stuende "Deloadwoche" direkt ueber "70-80 % Volumen".
  const anzeigePhase = phasenAnzeige(profile, phase);

  const todayIso = todayIsoZurich();
  // Nach dem Datum suchen, nicht die erste Zeile nehmen: fehlt die heutige
  // Einheit im individuellen Plan (Ruhetag, den der Coach gar nicht erst
  // eingetragen hat), rutschte hier die Einheit von MORGEN unter die
  // Ueberschrift "Heute" - der Athlet sah also ein Training, das erst am
  // naechsten Tag ansteht.
  // ALLE Einheiten des Tages (8.4). Bei einer ist todayWorkout genau wie
  // vorher — die Kachel sieht fuer den Normalfall unveraendert aus.
  const todayAll = einheitenAmTag(plan, todayIso);
  const todayWorkout = todayAll[0];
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

  // taperAnkerRennen statt nextRace: ein Testrennen drei Tage vor dem Marathon
  // verdeckte sonst den A-Taper, und das Dashboard haette "kein Taper"
  // angezeigt, waehrend der Coach im Taper steuert.
  const upcoming = taperAnkerRennen(races, profile.level, todayIso);
  const upcomingTaper = upcoming ? raceStatus(upcoming, profile.level, todayIso) : undefined;
  const today = healthDays[0];
  // UHR ZUERST: Garmins EIGENE Training Readiness gilt, wenn sie fuer HEUTE
  // vorliegt — sie ist gemessen, unsere ist gerechnet. Bewusst an das Datum
  // gebunden: der Schnappschuss haelt pro Tag einen Stand, und ohne getragene
  // Uhr ist der neueste Stand aelter als heute. Einen zwei Tage alten Score
  // unter "Readiness" zu zeigen waere derselbe Fehler wie eine ungepruefte
  // Schlaf-Kachel.
  const garminReadiness =
    garmin && garmin.date === todayIso && garmin.readinessScore != null
      ? { score: garmin.readinessScore, level: garmin.readinessLevel, recoveryTimeHours: garmin.recoveryTimeHours }
      : null;
  // WARUM hier keine gemessene Readiness steht — und zwar unterschieden,
  // statt in einen Satz gepresst:
  //
  //   "veraltet"  Es GIBT einen Garmin-Stand, er ist nur nicht von heute.
  //               Das ist der Regelfall beim ersten Seitenaufruf des Tages,
  //               weil der Sync ueber after() erst nach dem Rendern laeuft.
  //               Frueher stand hier "dein Geraet liefert keinen" — eine
  //               Aussage ueber die Hardware, die nur die Aktualitaet gemessen
  //               hat und fuer eine Uhr MIT Readiness schlicht falsch war.
  //   "nie"       Es gibt einen Stand von heute, aber nie einen Score.
  //   "keine"     Gar kein Garmin.
  //
  // Die Geraetenamen sind bewusst NICHT mehr im Text: der Endpunkt
  // (/device-service/deviceregistration/devices) liefert ALLE je registrierten
  // Geraete, auch laengst verkaufte — "X liefert keinen" waere damit eine
  // Behauptung ueber ein Geraet, das gar nicht mehr im Spiel ist.
  const readinessQuelle: "veraltet" | "nie" | "keine" =
    garmin == null ? "keine" : garmin.date !== todayIso ? "veraltet" : "nie";
  const garminStand = garmin ? relativerTag(garmin.date, todayIso) : null;
  // Gesundheitsdaten sind der NEUESTE vorhandene Tag, nicht zwingend heute.
  // Faellt der Sync aus, stand ein zwei Tage alter Schlafwert kommentarlos
  // unter "letzte Nacht".
  const healthStale = today != null && today.date !== todayIso;
  const healthStand = today ? relativerTag(today.date, todayIso) : null;
  // Polars Wert ist ausdrücklich dabei: er ist laut Polars eigener
  // Spezifikation der Durchschnittspuls über vier Stunden ab 30 Minuten nach
  // dem Einschlafen — ein echter Messwert, aber KEIN Ruhepuls im selben Sinn
  // (siehe lib/restingHrMethod.ts). Ohne Vermerk sähe er auf der Kachel exakt
  // aus wie Garmins Wert. Die Baseline trennt beide schon lange; hier fehlte
  // nur noch die Beschriftung.
  const rhrHerkunft =
    today?.restingHr == null
      ? null
      : today.restingHrMethod === RHR_DEVICE
        ? "vom Gerät"
        : today.restingHrMethod === RHR_ESTIMATED
          ? "geschätzt"
          : today.restingHrMethod === RHR_POLAR_NIGHTLY
            ? "Nachtmittel"
            : today.restingHrMethod === RHR_MANUAL
              ? "selbst eingetragen"
              : null;
  // EHRLICHE BESCHRIFTUNG: seit die Gesundheitsdaten pro FELD auf die nächste
  // Quelle zurückfallen (lib/repo.ts getHealthMetrics), kann ein einzelner
  // Wert von einem anderen Gerät stammen als die Zeile darüber. Ein
  // Polar-HRV-Wert darf dann nicht aussehen wie ein Garmin-Wert — genau
  // deshalb trägt jede Zeile ihre Feld-Herkunft mit.
  const fremdQuelle = (feld: "sleepHours" | "restingHr" | "hrv" | "bodyBattery"): string | null => {
    const h = today?.herkunft?.[feld];
    return h?.abweichend && !h.unterdrueckt ? h.quelle : null;
  };
  // Ein unterdrückter Wert ist NICHT dasselbe wie ein fehlender: die Messung
  // liegt vor, sie stammt nur aus einem anderen Verfahren als die Reihe und
  // wird deshalb nicht mitgerechnet (lib/healthMerge.ts). Ohne diesen Zusatz
  // stünde auf der Kachel ein Strich, obwohl das zweite Gerät gemessen hat.
  const unterdrueckt = (feld: "sleepHours" | "restingHr" | "hrv" | "bodyBattery"): string | null => {
    const h = today?.herkunft?.[feld];
    return h?.unterdrueckt && h.wert != null ? `${h.wert} von ${h.quelle} — andere Messung` : null;
  };
  const zusatz = (...teile: (string | null | false)[]) => teile.filter(Boolean).join(" · ");
  // Body Battery (Garmin) und Recovery (WHOOP) liegen in derselben Spalte —
  // das Label muss der Quelle des WERTES folgen, nicht der Zeile.
  const bodyBatteryQuelle = today?.herkunft?.bodyBattery?.quelle ?? resolvedHealthSource;
  const latestActivity = activities[0];
  const connectedDeviceNames = connections
    .filter((c) => c.provider !== "telegram" && c.provider !== "whatsapp")
    .map((c) => DEVICE_LABEL[c.provider] ?? c.provider);

  const hot = weather.maxTempC >= 27;

  // "Manuell" gehoert NICHT in den Umschalter: von Hand nachgetragene
  // Einheiten und Werte zaehlen ohnehin IMMER mit, unabhaengig von der
  // gewaehlten Geraetequelle (lib/repo.ts getActivities/getHealthMetrics
  // fuehren sie zusaetzlich bzw. feldweise zusammen). Als waehlbare Option
  // suggeriert es eine Trennung, die es nicht gibt.
  //
  // Dasselbe gilt seit den Indoor-Plattformen fuer ZUSATZ_QUELLEN (Zwift,
  // MyWhoosh): sie decken nur Rollentrainer-Fahrten ab. Waehlbar zu sein
  // hiesse hier "alles andere ausblenden" — genau das, was sie nicht tun
  // sollen. Deshalb der gemeinsame Filter statt zweimal `!== "Manuell"`.
  const waehlbareAktivitaetsQuellen = waehlbareQuellen(activitySources);
  const waehlbareGesundheitsQuellen = waehlbareQuellen(healthSources);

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
      {(waehlbareAktivitaetsQuellen.length > 1 || waehlbareGesundheitsQuellen.length > 1) && (
        <section className="flex flex-wrap items-center justify-end gap-4 text-xs">
          {waehlbareAktivitaetsQuellen.length > 1 && (
            <SourceToggle
              label="Aktivitäten"
              param="activitySource"
              current={resolvedActivitySource}
              options={waehlbareAktivitaetsQuellen}
              otherParam="healthSource"
              otherValue={healthSource}
              erzwungen={activitySource != null}
              wirkung="Alle Einheiten bleiben sichtbar — diese Quelle liefert bevorzugt die Messwerte, wenn eine Einheit in mehreren steht."
            />
          )}
          {waehlbareGesundheitsQuellen.length > 1 && (
            <SourceToggle
              label="Erholungsdaten"
              param="healthSource"
              current={resolvedHealthSource}
              options={waehlbareGesundheitsQuellen}
              otherParam="activitySource"
              otherValue={activitySource}
              erzwungen={healthSource != null}
              wirkung="Nur die Werte dieser Quelle, ohne Rückfall auf ein anderes Gerät."
            />
          )}
          {/* Ohne Klick gilt die Reihenfolge aus /verbindungen, und einzelne
              fehlende Erholungswerte werden von der nächsten Quelle ergänzt.
              Ein Klick erzwingt genau eine Quelle — ohne diesen Hinweis wäre
              nicht erkennbar, dass die Ansicht überhaupt zwei Modi hat. */}
          <Link href="/verbindungen" className="text-zinc-500 hover:text-brand">
            Reihenfolge ändern →
          </Link>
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
            ? // Distanz nur nennen, wenn es eine gibt: "Fussballmatch (0 km)"
              // las sich wie ein abgebrochenes Training.
              `Letztes Training: ${latestActivity.title} (${
                latestActivity.distanceKm > 0 ? `${latestActivity.distanceKm} km` : `${latestActivity.durationMin} Min`
              }) ${relativerTag(latestActivity.date, todayIso)}. `
            : "Noch keine Trainings erfasst — verbinde Strava oder Garmin, damit ich deine Trainings sehe. "}
          {todayAll.length > 0 ? `Heute: ${einheitenText(plan, todayIso)}. ` : "Heute steht nichts im Plan. "}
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
            {/* Kein zweiter Decode — siehe app/verbindungen/page.tsx. */}
            ⚠️ Aktualisierung teilweise fehlgeschlagen: {syncError}
          </p>
        )}
      </section>

      {/* Sportart & Zyklus-Phase */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-surface-border bg-surface p-4">
        <div>
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {sportLabel(profile.sport)}
            {zyklusAnzeige(profile)}
          </span>
          <div className="font-[family-name:var(--font-display)] text-lg font-medium">{anzeigePhase.label}</div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{anzeigePhase.focus}</p>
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
        {/* Alle vier Erholungs-Kacheln zeigen den NEUESTEN vorhandenen Tag.
            Ist der nicht heute, steht das jetzt dabei — vorher las sich ein
            zwei Tage alter Wert wie die letzte Nacht. */}
        <Stat
          label="Schlaf"
          value={today?.sleepHours != null ? `${today.sleepHours} h` : "—"}
          sub={zusatz(
            healthStale ? `Stand ${healthStand}` : "letzte Nacht",
            fremdQuelle("sleepHours") && `von ${fremdQuelle("sleepHours")}`,
            unterdrueckt("sleepHours"),
          )}
        />
        <Stat
          label="Ruhepuls"
          value={today?.restingHr != null ? `${today.restingHr}` : "—"}
          // Ob der Wert von der Uhr kommt oder unsere Naeherung ist (Tagesminimum
          // der Herzfrequenzkurve), macht an echten Daten 4-6 bpm aus. Genau
          // diese Vermischung war die Ursache des gemeldeten Readiness-Absturzes,
          // also gehoert sie sichtbar an den Wert.
          sub={zusatz(
            "bpm",
            rhrHerkunft,
            fremdQuelle("restingHr") && `von ${fremdQuelle("restingHr")}`,
            unterdrueckt("restingHr"),
            healthStale && healthStand,
          )}
        />
        <Stat
          label="HRV"
          value={today?.hrv != null ? `${Math.round(today.hrv)}` : "—"}
          sub={zusatz(
            "ms",
            fremdQuelle("hrv") && `von ${fremdQuelle("hrv")}`,
            unterdrueckt("hrv"),
            healthStale && today?.hrv != null && healthStand,
          )}
        />
        {/* In der Spalte body_battery liegt bei WHOOP der Recovery-Score
            (0-100) — das Label muss zur tatsächlichen Quelle passen, sonst
            zeigt die App eine Garmin-Kennzahl, die keine ist. */}
        <Stat
          label={bodyBatteryQuelle === "Whoop" ? "Recovery" : "Body Battery"}
          value={today?.bodyBattery != null ? `${today.bodyBattery}` : "—"}
          sub={zusatz(
            "von 100",
            fremdQuelle("bodyBattery") && `von ${fremdQuelle("bodyBattery")}`,
            unterdrueckt("bodyBattery"),
            healthStale && today?.bodyBattery != null && healthStand,
          )}
        />
        {/* SUBJEKTIVER STRESS — nur wenn erfasst, und das ist bewusst so.
            Der Wert kommt vom Athleten selbst (1-10, ueber den Chat), nicht
            vom Geraet, und ist NICHT Garmins Stress-Score aus der HRV. Er ist
            das vierte, unabhaengige Signal des Tages-Gates (R-16.3) und
            entschied bisher unsichtbar mit: gespeichert, im Coach-Kontext,
            auf keiner Seite. Eine Dauerkachel mit Gedankenstrich waere hier
            falsch — sie wuerde eine Messung suggerieren, die es nicht gibt. */}
        {today?.stressScore != null && (
          <Stat
            label="Stress"
            value={String(today.stressScore)}
            sub={zusatz("von 10, selbst eingeschätzt", healthStale && healthStand)}
          />
        )}
      </section>

      {/* Erholung + Trends */}
      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-surface-border bg-surface p-4">
          {/* UHR ZUERST: misst die Uhr selbst eine Readiness, steht SIE unter
              diesem Namen und unsere Rechnung nur als Nebenwert. Kann sie es
              nicht, heisst unsere Zahl nicht "Readiness", sondern "Tagesform
              (berechnet)" — mit der Begruendung, warum es keinen Messwert gibt.
              Genau diese Verwechslung war die gemeldete Beschwerde. */}
          {garminReadiness ? (
            <GarminReadinessCard readiness={garminReadiness} eigene={readiness} />
          ) : (
            <ReadinessCard readiness={readiness} quelle={readinessQuelle} garminStand={garminStand} />
          )}
        </div>
        <MiniBars title="HRV-Trend" unit="ms" dates={last7Dates} valueByDate={hrvByDate} />
      </section>

      {/* Das EIGENE Urteil des Geraets neben unserer Rechnung, nicht statt
          ihr — Begruendung in components/GarminPanel.tsx. Rendert seit dem
          Quellen-Umbau auch OHNE Garmin, sobald health_metrics Geraete-Werte
          traegt (VO2max/Schritte aus Apple Health) — vorher verschwand die
          Karte komplett. Die Readiness laesst das Panel aus, wenn sie oben
          schon als Hauptkarte steht. */}
      <GarminPanel
        snapshot={garmin}
        heute={todayIso}
        stand={garminRow?.fetchedAt ?? null}
        ohneReadiness={garminReadiness != null}
        kompakt
        alternativ={{ vo2max: vo2maxAusMetrics(healthDays), schritte: schritteHeute(null, todayIso, healthDays) }}
      />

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
        {/* Zwei Einheiten (8.4) untereinander, mit Tagesabschnitt davor. Bei
            einer Einheit ist die Darstellung Zeichen fuer Zeichen die alte. */}
        {todayAll.map((w, i) => (
          <div key={w.id ?? i} className={i > 0 ? "mt-3 border-t border-surface-border pt-3" : undefined}>
            <div className="font-[family-name:var(--font-display)] text-lg font-medium">
              {slotLabel(w.slot) && (
                <span className="mr-2 rounded-full bg-surface-2 px-2 py-0.5 align-middle text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {slotLabel(w.slot)}
                </span>
              )}
              {w.title}
            </div>
            {w.detail ? <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{w.detail}</p> : null}
          </div>
        ))}
        {todayAll.length === 0 ? (
          <div className="font-[family-name:var(--font-display)] text-lg font-medium">Ruhetag</div>
        ) : null}
        {!todayWorkout ? (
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
        <ActivitiesPanel activities={activities} last7Dates={last7Dates} performanceSettings={profile.performanceSettings} />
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
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
};

function SourceToggle({
  label,
  param,
  current,
  options,
  otherParam,
  otherValue,
  erzwungen,
  wirkung,
}: {
  label: string;
  param: "activitySource" | "healthSource";
  current?: string;
  options: string[];
  otherParam?: "activitySource" | "healthSource";
  otherValue?: string;
  /**
   * Was ein Klick auf eine Quelle bewirkt — je Umschalter verschieden.
   *
   * Bei den AKTIVITAETEN fuehrt die gewaehlte Quelle beim Zusammenfuehren:
   * angezeigt werden alle Einheiten, die Messwerte kommen bevorzugt von dort.
   * Bei den ERHOLUNGSDATEN gilt sie strikt. Ohne diesen Hinweis verspricht
   * derselbe Knopf zwei verschiedene Dinge.
   */
  wirkung: string;
  /**
   * true, sobald der Athlet selbst geklickt hat.
   *
   * Ohne Klick ist KEINE Quelle erzwungen — dann führt zwar eine (die
   * höchstpriorisierte mit Daten), aber einzelne fehlende Werte kommen vom
   * nächsten Gerät. Vorher hob der Schalter in beiden Fällen dieselbe Quelle
   * hervor: Der Athlet sah "Erholungsdaten: Garmin" markiert, während die HRV
   * daneben von Polar stammte — und ein Klick auf die ohnehin markierte
   * Quelle liess Werte VERSCHWINDEN (aus Rückfall wird Zwang), was wie ein
   * Fehler wirkt. Deshalb ist "Automatisch" ein eigener, sichtbarer Zustand.
   */
  erzwungen: boolean;

}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-zinc-500">{label}:</span>
      {!erzwungen && (
        <span className="rounded-full bg-brand/15 px-2.5 py-1 font-medium text-brand" title={`Reihenfolge gilt, fehlende Werte kommen vom nächsten Gerät${current ? ` — führend: ${current}` : ""}`}>
          Automatisch
        </span>
      )}
      {options.map((opt) => {
        const active = erzwungen && current === opt;
        const params = new URLSearchParams();
        params.set(param, opt);
        if (otherParam && otherValue) params.set(otherParam, otherValue);
        return (
          <Link
            key={opt}
            href={`?${params.toString()}`}
            title={wirkung}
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

/**
 * Garmins EIGENE Training Readiness — gemessen, nicht gerechnet.
 *
 * Steht unter dem Namen "Readiness", weil sie es tatsaechlich ist. Unsere
 * Rechnung laeuft weiter und steht als Nebenzeile darunter: beide sind
 * unterschiedlich kalibriert (Garmins Wert ist last-getrieben und faellt nach
 * einer harten Einheit auf 20-30, unserer bleibt bei guter Nacht bei ~70), und
 * genau deshalb duerfen sie nicht wortlos gegeneinander ausgetauscht werden.
 */
function GarminReadinessCard({
  readiness,
  eigene,
}: {
  readiness: { score: number; level: string | null; recoveryTimeHours: number | null };
  eigene: ReturnType<typeof computeReadiness>;
}) {
  const ton = readiness.score >= 70 ? "bereit" : readiness.score >= 40 ? "moderat" : "erholung";
  const style = readinessStyles[ton];
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Readiness · von der Uhr</span>
        {readiness.level && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.chip}`}>{readiness.level}</span>
        )}
      </div>
      <div className="mt-1 font-[family-name:var(--font-display)] text-2xl font-medium">
        {readiness.score}
        <span className="text-sm font-normal text-zinc-400"> / 100</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${readiness.score}%` }} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
        Garmin misst das selbst auf der Uhr
        {readiness.recoveryTimeHours ? ` — noch ${readiness.recoveryTimeHours} h Erholung angesetzt` : ""}.
      </p>
      {eigene.hasData && (
        <p className="mt-1 text-[11px] text-zinc-400">
          Unsere eigene Rechnung daneben: Tagesform {eigene.score}/100 ({eigene.label}) — andere Skala, deshalb nicht
          identisch.
        </p>
      )}
    </div>
  );
}

function ReadinessCard({
  readiness,
  quelle,
  garminStand,
}: {
  readiness: ReturnType<typeof computeReadiness>;
  quelle: "veraltet" | "nie" | "keine";
  garminStand: string | null;
}) {
  const style = readinessStyles[readiness.status];
  return (
    <div>
      <div className="flex items-center justify-between">
        {/*
          Hiess "Readiness" — genau wie die Karte auf /analytics, obwohl beide
          etwas anderes messen und an echten Daten 60 Punkte auseinanderlagen.
          Diese hier ist das ABSOLUTE Erholungsniveau von heute (Schlaf gegen
          8 h, Body Battery, gestrige Belastung), die dortige die ABWEICHUNG
          von der eigenen Norm. Siehe lib/readiness.ts, Abgrenzungs-Block.

          Der Zusatz "berechnet" ist kein Schmuck: solange kein Geraet einen
          eigenen Score liefert, ist das eine SCHAETZUNG aus Schlaf und
          Ruhepuls und darf nicht aussehen wie eine Messung.
        */}
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Tagesform · berechnet</span>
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
      {/* Worauf der Wert NICHT beruht — und zwar nur das, was tatsaechlich
          belegt ist. "Dein Geraet liefert keinen" steht ausschliesslich dann
          da, wenn fuer HEUTE ein Garmin-Stand vorliegt und darin kein Score
          war; ist der Stand aelter, sagen wir genau das. */}
      {readiness.hasData && (
        <p className="mt-1 text-[11px] text-zinc-400">
          {quelle === "veraltet"
            ? `Für heute liegt noch kein gemessener Readiness-Wert von Garmin vor${
                garminStand ? ` (letzter Stand: ${garminStand})` : ""
              }. Diese Zahl rechnen wir so lange selbst aus deinen Schlaf- und Pulsdaten.`
            : quelle === "nie"
              ? "Deine Uhr hat für heute keinen eigenen Readiness-Wert geliefert. Diese Zahl rechnen wir selbst aus deinen Schlaf- und Pulsdaten."
              : "Aus deinen Schlaf- und Pulsdaten gerechnet — keine Messung eines Geräts."}
        </p>
      )}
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
  // Ein Tag OHNE Messung ist nicht dasselbe wie ein Tag mit dem Wert 0.
  // Vorher wurde beides als Null-Balken gezeichnet — ein ausgefallener Sync
  // sah damit optisch aus wie ein HRV-Einbruch. Jetzt: null = Luecke (grauer
  // Strich), 0 = echte Null.
  const values = dates.map((d) => valueByDate.get(d) ?? null);
  const gemessen = values.filter((v): v is number => v != null);
  const max = Math.max(...gemessen, 1);
  const min = Math.min(...gemessen.filter((v) => v > 0), 0);
  const span = max - min || 1;
  const latest = values[values.length - 1];
  const luecken = values.length - gemessen.length;

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</span>
        <span className="text-sm font-semibold">
          {latest != null ? `${unit === "km" ? latest.toFixed(1) : Math.round(latest)} ${unit}` : "—"}
        </span>
      </div>
      <div className="mt-3 flex h-14 items-end gap-0.5">
        {dates.map((d, i) => {
          const v = values[i];
          return (
            <div key={d} title={v == null ? `${d}: keine Messung` : `${d}: ${v} ${unit}`} className="flex h-full flex-1 items-end">
              <div
                className={`w-full rounded-t ${
                  v == null ? "bg-zinc-200 dark:bg-zinc-700" : i === dates.length - 1 ? "bg-brand" : "bg-brand/40"
                }`}
                style={{ height: v == null || v === 0 ? "2px" : `${15 + 85 * ((v - min) / span)}%` }}
              />
            </div>
          );
        })}
      </div>
      {luecken > 0 && (
        <p className="mt-1 text-[10px] text-zinc-400">
          {luecken === 1 ? "1 Tag ohne Messung" : `${luecken} Tage ohne Messung`} (grau) — nicht als Null gerechnet.
        </p>
      )}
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
