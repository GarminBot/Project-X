import { reizFenster } from "@/lib/intensitaet";
import { istBlockwoche } from "@/lib/zyklus";
import { hartBudget } from "@/lib/skeleton";
import Link from "next/link";
import { slotLabel } from "@/db/schema";
import { redirect } from "next/navigation";
import { raceStatus, sportLabel, type RacePriority } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
import {
  addRaceAction,
  clearCustomPlanAction,
  deleteRaceAction,
  pushWorkoutToWatchAction,
  regeneratePlanNowAction,
  removeWorkoutFromWatchAction,
} from "@/lib/actions";
import { zyklusAnzeige, ladePlanSicht, getPlanAdherence, planRefreshNeed, planVersuchLage, phasenAnzeige } from "@/lib/plan";
import { BATCH_GEDULD_MS, laufenderBatch } from "@/lib/planBatch";
import { dispatchProactiveCheck } from "@/lib/proactive";
import type { PlanDay } from "@/lib/planner";
import { getActivities, getAthleteProfile, getConnections, getPastPlannedWorkouts, getRaces } from "@/lib/repo";
import { saisonLage } from "@/lib/saison";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { berechneTrainingsRealitaet } from "@/lib/trainingsRealitaet";
import { befundeZeile, planUnvollstaendig, pruefePlan } from "@/lib/planSanity";
import { normalisiereSkelett } from "@/lib/skeleton";
import SubmitButton from "@/components/SubmitButton";
import { CourseUpload } from "@/components/CourseUpload";
import { vorbereitungsLage, type Vorbereitungstyp } from "@/lib/mx";
import { shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { planTagFakten } from "@/lib/planRender";

/** 16.3: Kurzlabel fuer einen hinterlegten, aber noch nicht aktiven Block. */
const VORBEREITUNG_LABEL: Record<Vorbereitungstyp, string> = {
  hoehe: "Hoehenlager",
  hitze_kurz: "Hitzeakklimatisierung (kurzfristig)",
  hitze_lang: "Hitzeakklimatisierung (langfristig)",
};

export const metadata = { title: "Trainingsplan — AI-Coach" };

const statusStyle: Record<PlanDay["status"], string> = {
  heute: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  geplant: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
};

const priorityStyle: Record<RacePriority, string> = {
  A: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  B: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  C: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
};

// Ohne searchParams war der raceError, auf den lib/actions.ts bei ungültiger
// Eingabe umleitet, unsichtbar — der Athlet sah eine scheinbar wirkungslose
// Seite. Dieselbe Klasse Fehler wie schon einmal auf /kennenlernen.
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ raceError?: string }>;
}) {
  const { raceError } = await searchParams;
  const user = await requireExistingUser();
  const [profile, races] = await Promise.all([getAthleteProfile(user.sub), getRaces(user.sub)]);

  // Dieselbe reine Funktion wie im Coach-Kontext — kein zweiter Rechenweg,
  // der davon abweichen koennte.
  const saison = saisonLage({
    races: races.map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      endDate: r.endDate ?? null,
      priority: r.priority as "A" | "B" | "C",
      kind: r.kind ?? null,
      sport: (r.sport as typeof profile.sport | undefined) ?? null,
    })),
    sport: profile.sport,
    level: profile.level,
    memberSince: profile.memberSince,
    today: todayIsoZurich(),
  });

  // Fuer JEDES Konto ohne abgeschlossenes Kennenlernen — nicht mehr nur nach
  // dem Profil-Formular: das Onboarding laeuft komplett im Chat, der Coach
  // fragt Sportart/Level/Ziel selbst und traegt sie per Werkzeug ein.
  if (!profile.coachIntroCompleted) {
    redirect("/coach");
  }

  // Laeuft gerade eine Plan-Erstellung ueber die Batches API?
  const batch = await laufenderBatch(user.sub);

  // Angestossen, aber noch kein Ergebnis — siehe planVersuchLage in lib/plan.ts.
  const { laeuftSeitMinuten: laeuftGerade, ohneErgebnis: angestossenOhneErgebnis } = planVersuchLage(
    profile,
    BATCH_GEDULD_MS,
  );
  // Ein fertiger Batch wird bisher NUR im proaktiven Lauf abgeholt (Dashboard,
  // /coach, Telegram, Cron) — ausgerechnet auf /plan, wo der Athlet auf das
  // Ergebnis wartet und neu laedt, passierte nichts. Genau so gemeldet: nach
  // sieben Minuten Warten auf dieser Seite war der Plan noch nicht da.
  // dispatchProactiveCheck holt den Batch als ERSTEN Schritt ab, in einer
  // eigenen Invocation — kostet hier also nur eine Profilabfrage.
  if (batch) dispatchProactiveCheck(user.sub);

  const today = todayIsoZurich();
  const {
    plan,
    roughPlan,
    macroOutlook,
    isCustom,
    source,
    roughIsCustom,
    currentPhase: phase,
    customCoverageUntil,
    // Die Auflösung liefert die Wettkämpfe pro Tag fertig mit — dieselbe
    // Zuordnung, die auch der Coach-Kontext bekommt. Vorher filterte diese
    // Seite `races` beim Rendern selbst, und lib/coach.ts baute dieselbe
    // Zuordnung nochmal als Map: zwei Rechenwege für eine Frage.
  } = await ladePlanSicht(user.sub, profile, races);
  // Anzeige-Phase: in der Deloadwoche gilt dieselbe Regel wie im Prompt,
  // sonst stuende "Deloadwoche" direkt ueber "70-80 % Volumen".
  const anzeigePhase = phasenAnzeige(profile, phase);
  // LAST_ZEILEN, nicht 100: die Trainingsrealitaet unten rechnet ueber ACHT
  // Wochen, und nach dem Zusammenfuehren der Duplikate bleibt von 100 Rohzeilen
  // bei zwei Quellen gut die Haelfte. Der Vergleich haette dann gegen einen
  // kuerzeren Zeitraum geprueft, als er behauptet.
  const einheiten = await getActivities(user.sub, LAST_ZEILEN);
  const adherence = await getPlanAdherence(user.sub, einheiten, today);
  const refresh = planRefreshNeed(profile, customCoverageUntil, today);

  // ── §6: PASSEN DIE ZAHLEN IM PLAN ZU DEM, WAS ER WIRKLICH TRAINIERT? ──────
  //
  // Bewusst zur LESEZEIT gerechnet, nicht bei der Plan-Erstellung gespeichert:
  // die Realitaet aendert sich mit jeder synchronisierten Einheit, ein
  // gespeicherter Befund waere ab dem naechsten Training veraltet. Dieselbe
  // Entscheidung wie beim Soll-Ist-Abgleich darueber — und sie gilt so auch
  // fuer Plaene, die vor dieser Pruefung entstanden sind.
  //
  // Duplikate zuerst zusammenfuehren: eine Einheit, die Garmin zu Strava
  // hochlaedt, steht zweimal in der Liste und wuerde das reale Wochenvolumen
  // verdoppeln — dann schluege die Volumen-Pruefung nie an.
  const realitaet = berechneTrainingsRealitaet(
    mergeDuplicateActivities(einheiten, profile.sourcePriority).map((a) => ({
      date: a.date,
      type: a.type,
      durationMin: a.durationMin,
      distanceKm: a.distanceKm,
      avgHr: a.avgHr,
      avgPaceMinPerKm: a.avgPaceMinPerKm,
    })),
    profile.performanceSettings,
    today,
  );
  const befunde = pruefePlan(
    [...plan, ...roughPlan].map((p) => ({
      date: p.date,
      title: p.title,
      detail: p.detail,
      durationMin: p.durationMin,
      sessionTyp: p.sessionTyp,
      // Ohne die Sportart klassifiziert "Intervalle 6x1000m" ueber den Titel
      // als "other" und findet gar keine reale Vergleichsgruppe.
      watchSport: p.watchSport,
      // Fuer Check 5: eine vom Athleten vereinbarte Zeile wird nicht bewertet.
      pinned: p.pinned,
    })),
    realitaet,
    {
      // Check 3: der Fixtermin, der in der Praxis nach einer Woche wegfiel.
      skelett: normalisiereSkelett(profile.trainingSkeleton),
      // Check 4: die sieben Tage VOR heute, aus denselben planned_workouts —
      // Kontinuitaet laesst sich nur gegen die tatsaechlich geplante Vorwoche
      // pruefen, nicht gegen die absolvierten Einheiten.
      vorwoche: (await getPastPlannedWorkouts(user.sub, shiftIsoDate(today, -7), shiftIsoDate(today, -1))).map((w) => ({
        date: w.date,
        durationMin: w.durationMin,
        sessionTyp: w.sessionTyp,
        // Check 5 (Tonalitaet, Abschnitt 7) braucht zusaetzlich den Text und
        // die Vereinbarung: eine gepinnte Zeile hat der Athlet selbst gesetzt.
        title: w.title,
        detail: w.detail,
        pinned: w.pinned,
      })),
      // Check 6 (R-51, Abschnitt 1.1): wieviele harte Einheiten die Woche tragen
      // soll. Untergrenze und Obergrenze zusammen, weil R-51 die Untergrenze bei
      // niedrigem Volumen ANHEBT und sie damit ueber das Zyklus-Budget steigen kann.
      reizFenster: reizFenster(
        profile.weeklyGoalHours,
        profile.level,
        hartBudget(istBlockwoche(profile.memberSince, today, profile.level)),
      ),
      // Ein bekannter Auslöser macht den Sprung zur Absicht statt zum Befund.
      // Bewusst konservativ: steht eine Neuplanung ohnehin an, ist der Plan in
      // Bewegung und ein Sprung nicht meldenswert; und eine Deload-/Taper-/
      // Testwoche SOLL sich deutlich von der Vorwoche unterscheiden — das ist
      // genau der "nachvollziehbare Auslöser" aus §6.
      wechselGrund:
        (refresh.needed ? refresh.reason : null) ??
        (/deload|taper|test|lager|regeneration/i.test(phase.label) ? phase.label : null),
    },
  );
  // Nur die klaren Widersprueche ins Log — ein Hinweis ist Alltag, eine Warnung
  // heisst, dass die Plan-Erstellung die Kalibrierungs-Regel uebergangen hat.
  // Ohne diese Zeile waere von aussen nicht erkennbar, ob der Block in
  // lib/trainingsRealitaet.ts beim Modell ueberhaupt ankommt.
  // "fehler" MUSS mit ins Log: das ist der Fall, bei dem die Generierung laut
  // Anforderungsdokument nicht als abgeschlossen gilt — ihn stiller zu
  // behandeln als eine Warnung waere genau verkehrt herum.
  const warnungen = befunde.filter((b) => b.stufe === "warnung" || b.stufe === "fehler");
  if (warnungen.length > 0) console.log(`Plan-Sanity ${user.sub}: ${befundeZeile(warnungen)}`);
  const unvollstaendig = planUnvollstaendig(befunde);

  // Uhr-Freigaben, die nie jemand erteilt: Ist Garmin verbunden, der
  // Auto-Push aber aus (das ist der Standard, bewusst — ein automatischer
  // Schreibzugriff auf ein echtes Garmin-Konto über eine inoffizielle
  // Schnittstelle soll niemand ungefragt bekommen), stehen die Einheiten
  // dauerhaft auf "Bereit für die Uhr" und es passiert nichts. In der
  // Produktions-Datenbank lagen so 15 Einheiten fest. Ohne diesen Hinweis
  // sieht der Athlet nur eine Schaltfläche und erfährt nie, dass es dafür
  // eine Einstellung gibt.
  const garmin = (await getConnections(user.sub)).find((c) => c.provider === "garmin");
  const autoPushOn = Boolean((garmin?.meta as { autoPushWorkouts?: boolean } | null)?.autoPushWorkouts);
  // Ueber BEIDE Wochen zaehlen. Vorher nur ueber die Tage 0-6 — in Produktion
  // lagen 12 der 14 wartenden Einheiten in den Tagen 8-14, bei zwei Konten also
  // ALLE. Der erklaerende Banner erschien fuer sie damit nie: sie sahen
  // ueberhaupt keinen Hinweis, dass etwas auf Freigabe wartet.
  const pendingWatchCount = [...plan, ...roughPlan].filter((p) => p.watchStatus === "pending_approval").length;
  const showAutoPushHint = Boolean(garmin) && !autoPushOn && pendingWatchCount > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Trainingsplan</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {profile.goal ? `Ziel: ${profile.goal}. ` : ""}
          {isCustom
            ? `Eigener Phasenplan${source ? ` aus ${source}` : ""} — nicht der generierte Standardplan.${
                customCoverageUntil ? ` Geplant bis ${customCoverageUntil}.` : ""
              }`
            : `Generiert aus dem Trainings-Wissenschafts-Framework für ${sportLabel(profile.sport)} auf Level ${profile.level}.`}
        </p>
        {/* Ein Plan deckt 14 Tage ab und lief bisher STILL aus. Der
            plan-review-Cron erneuert ihn zwar automatisch, aber falls der
            gerade nicht läuft, soll der Athlet das sehen statt sich zu
            wundern, warum immer weniger Tage dastehen. */}
        {refresh.needed && isCustom && (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
            Der Plan wird demnächst automatisch erneuert. Du kannst das mit dem Button oben auch sofort anstossen.
          </p>
        )}
        {/* §6-Sanity-Check: passen die Zahlen im Plan zu dem, was er wirklich
            trainiert? Bewusst als HINWEIS formuliert und nicht als Fehler —
            eine bewusste Steigerung, ein Trainingslager oder ein Taper sehen
            von aussen wie ein Ausreisser aus. Der Athlet soll den Widerspruch
            sehen und den Coach darauf ansprechen können, statt eine Zahl
            unbesehen zu übernehmen, die nicht zu ihm passt. */}
        {/* Ein fehlender Fixtermin ist laut Anforderungsdokument ausdrücklich
            KEIN Grenzfall, sondern ein harter Fehler — er bekommt deshalb rot
            und ist von Beginn an aufgeklappt, nicht hinter einem Klick. */}
        {befunde.length > 0 && (
          <details
            open={unvollstaendig}
            className={
              unvollstaendig
                ? "mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400"
                : "mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400"
            }
          >
            <summary className="cursor-pointer font-medium">
              {unvollstaendig
                ? "Im Plan fehlt etwas fest Vereinbartes"
                : befunde.length === 1
                  ? "Ein Wert im Plan passt nicht zu deinen bisherigen Trainings"
                  : `${befunde.length} Werte im Plan passen nicht zu deinen bisherigen Trainings`}
            </summary>
            <ul className="mt-2 space-y-1">
              {befunde.map((b, i) => (
                <li key={i}>
                  {b.stufe === "fehler" ? "✖ " : b.stufe === "warnung" ? "⚠️ " : "• "}
                  {b.text}
                </li>
              ))}
            </ul>
            <p className="mt-2 opacity-80">
              {unvollstaendig
                ? "Sag dem Coach im Chat Bescheid — der Termin ist vereinbart und gehört wieder in den Plan."
                : "Das muss kein Fehler sein — frag den Coach im Chat danach, er kann die Einheit anpassen oder erklären, warum sie so gedacht ist."}
            </p>
          </details>
        )}
        {showAutoPushHint && (
          <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-400">
            {pendingWatchCount === 1 ? "Eine Einheit wartet" : `${pendingWatchCount} Einheiten warten`} auf deine
            Freigabe für die Uhr. Du kannst sie unten einzeln pushen — oder unter{" "}
            <Link href="/verbindungen" className="underline">
              Verbindungen
            </Link>{" "}
            einschalten, dass neue Einheiten automatisch auf die Garmin gehen.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <form action={regeneratePlanNowAction}>
            <SubmitButton
              pendingText="Wird angestossen…"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90 disabled:opacity-60"
            >
              Plan jetzt mit dem Coach abgleichen
            </SubmitButton>
          </form>
          {isCustom && (
            <form action={clearCustomPlanAction}>
              <button type="submit" className="text-xs text-zinc-500 underline hover:text-brand">
                Zurück zum generierten Standard-Plan
              </button>
            </form>
          )}
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">
          Erstellt den Plan komplett neu aus allem, was der Coach über dich weiss (Profil, Gedächtnis, Trainings,
          Gesundheitsdaten, Wettkämpfe) — läuft im Hintergrund, meist in unter einer Minute. Nur wenn als
          Plan-Modell ein Anthropic-Modell gewählt ist, geht es über die Batch-Warteschlange und dauert ein paar
          Minuten. Ergebnis erscheint hier oben, sobald fertig (Seite neu laden).
        </p>

        {/* Macht JEDEN Regenerierungs-Versuch sichtbar (aus /profil oder dem
            Chat-Tool) — vorher war ein Fehlschlag nur sichtbar, wenn das
            Modell ihn zufällig im Chat konkret weitergab.

            Ein LAUFENDER Batch hat Vorrang vor dem Fehlertext: beim Anstossen
            schreibt deferPlanRegeneration "ist aber (noch) nicht
            zurückgekommen" ins Fehlerfeld, und der Batch-Weg überschreibt das
            erst, wenn er fertig ist. Ohne diesen Vorrang las der Athlet
            minutenlang einen roten Fehler, während alles nach Plan lief. */}
        {batch ? (
          <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
            ⏳ Der Coach erstellt gerade deinen Plan (seit {batch.minuten} Min). Das läuft ausserhalb der Seite und
            dauert meist ein paar Minuten — lade die Seite später einfach neu, der aktuelle Plan unten bleibt bis
            dahin gültig.
          </p>
        ) : profile.planLastRegenerationError ? (
          <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
            ⚠️ Letzter Aktualisierungsversuch ({formatRelativeTime(profile.planLastAttemptAt ?? profile.planLastRegeneratedAt)}) ist
            fehlgeschlagen: {profile.planLastRegenerationError}
          </p>
        ) : laeuftGerade ? (
          /* Angestossen, aber noch ohne Ergebnis. Vorher schrieb
             deferPlanRegeneration hier einen Text ins FEHLER-Feld — der Athlet
             las also unmittelbar nach dem Klick "⚠️ fehlgeschlagen", obwohl
             alles normal lief. Jetzt haengt der Zustand am Versuchs-Zeitstempel
             und gilt fuer JEDEN Weg, nicht nur fuer den Batch. */
          <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
            ⏳ Der Coach arbeitet gerade an deinem Plan (angestossen vor {laeuftGerade} Min). Das läuft ausserhalb der
            Seite — lade sie später einfach neu, bis dahin gilt der Plan unten.
          </p>
        ) : angestossenOhneErgebnis ? (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            ⚠️ Eine Neuplanung wurde {formatRelativeTime(profile.planLastAttemptAt)} angestossen und ist nicht
            zurückgekommen. Gezielte Änderungen macht der Coach im Chat zuverlässiger direkt.
          </p>
        ) : profile.planLastRegeneratedAt ? (
          <p className="mt-2 text-xs text-zinc-400">
            ✓ Zuletzt vom Coach aktualisiert: {formatRelativeTime(profile.planLastRegeneratedAt)}
          </p>
        ) : (
          <p className="mt-2 text-xs text-zinc-400">
            Dieser Plan wurde noch nie vom Coach automatisch neu erstellt — es gilt der generierte Standardplan.
          </p>
        )}
      </header>

      <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {sportLabel(profile.sport)}
              {zyklusAnzeige(profile)}
            </span>
            <div className="text-lg font-semibold">{anzeigePhase.label}</div>
          </div>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{anzeigePhase.focus}</p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Nächste 7 Tage</h2>
          <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand">genau</span>
        </div>
        <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          {plan.map((w, i) => (
            <li
              // 8.4: der Schluessel MUSS die Zeile identifizieren, nicht den Tag —
              // bei zwei Einheiten am selben Datum waere er sonst doppelt, und
              // React wuerde die zweite Zeile beim Neurendern verwerfen.
              key={w.id ?? `${w.date}-${w.slot ?? "ganztags"}`}
              className="flex items-start gap-4 border-b border-zinc-100 px-4 py-3 last:border-0 dark:border-zinc-800"
            >
              <div className="w-10 shrink-0 pt-0.5 text-center">
                {/* Datum nur bei der ERSTEN Einheit des Tages: die zweite
                    gehoert sichtbar zum selben Tag. */}
                {plan[i - 1]?.date !== w.date ? (
                  <>
                    <div className="text-xs font-semibold uppercase text-zinc-500">{w.day}</div>
                    <div className="text-xs text-zinc-400">{w.date.slice(8)}.</div>
                  </>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {slotLabel(w.slot) ? (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      {slotLabel(w.slot)}
                    </span>
                  ) : null}
                  <span className="font-medium">{w.title}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyle[w.status]}`}>
                    {w.status}
                  </span>
                  {/* DAUER UND ART — der Coach nannte beides, die Seite nicht.
                      Auf "wie lang ist der Longrun am Freitag?" sagte er
                      "90 Min", während hier nur der Titel stand. Beide lesen
                      jetzt dieselben Fakten (lib/planRender.ts). */}
                  <PlanKennzahlen w={w} />
                </div>
                {w.detail && <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{w.detail}</p>}

                {/* WETTKAMPF AM SELBEN TAG.
                    Er steht in `races`, der Plan in `planned_workouts` — zwei
                    getrennte Tabellen, und bisher sah man auf dieser Seite nur
                    die eine. Am 15.08. stand deshalb "Radfahren locker", waehrend
                    ein Match war, und am 29.08. "Ruhetag".

                    Die Zuordnung kommt jetzt fertig aus ladePlanSicht, nicht
                    mehr aus einem Filter hier: derselbe Rechenweg, den auch der
                    Coach-Kontext benutzt. Weg A — aufgelöst, nicht dupliziert:
                    eine Kopie in planned_workouts wäre eine zweite Wahrheit.
                    Welcher Slot eines Doppeltags den Eintrag trägt, entscheidet
                    ebenfalls die Auflösung, sonst stünde er zweimal da. */}
                {w.wettkaempfe.map((r) => (
                  <p key={r.raceId} className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-500">
                    🏁 {r.name}
                    <span className="ml-1 font-normal text-zinc-500">
                      {r.kind === "trainingslager" ? "· Trainingslager" : `· Wettkampf, Prio ${r.priority}`}
                    </span>
                  </p>
                ))}

                <UhrZeile w={w} garmin={garmin} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {roughPlan.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            {/* Nicht mehr fest "Tage 8–14": der Bereich reicht jetzt bis zum
                letzten geplanten Tag. Eine Vereinbarung wie "Social Ride jede
                Woche bis Mitte September" lag vorher in der Datenbank, ohne dass
                sie irgendwo auftauchte. */}
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Ab Tag 8</h2>
            <span className="rounded-full bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
              {roughIsCustom ? "grob geplant" : "Standard-Rhythmus"}
            </span>
          </div>
          {/* Ohne diesen Hinweis stand ueber einer reinen Formel-Woche
              dieselbe Ueberschrift wie ueber dem echten Plan des Coachs - ab
              Tag 8 nach einer Regenerierung war das der Regelfall. */}
          {isCustom && !roughIsCustom && (
            <p className="mb-2 text-xs text-zinc-500">
              Für diese Woche hat der Coach noch nichts geplant — das ist der Standard-Rhythmus als Platzhalter.{" "}
              <span className="text-zinc-400">Über „Plan jetzt mit dem Coach abgleichen“ oben verlängerst du ihn.</span>
            </p>
          )}
          {/* EINZELTERMINE SIND KEIN PLAN. An echten Daten: nach dem letzten
              geplanten Tag standen nur noch drei gepinnte "Social Ride"-Termine
              im Wochenabstand — dazwischen an elf Tagen gar nichts. Ohne diesen
              Satz liest sich die Liste, als sei bis Mitte September geplant. */}
          {isCustom && roughIsCustom && customCoverageUntil && roughPlan.some((w) => w.date > customCoverageUntil) && (
            <p className="mb-2 text-xs text-zinc-500">
              Der Plan reicht bis {customCoverageUntil}. Was danach steht, sind einzelne vereinbarte Termine — die Tage
              dazwischen sind noch nicht geplant.
            </p>
          )}
          <ul className="overflow-hidden rounded-2xl border border-dashed border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {roughPlan.map((w) => (
              <li
                key={`${w.date}-${w.slot ?? "ganztags"}`}
                className="flex items-start gap-4 border-b border-dashed border-zinc-100 px-4 py-3 text-zinc-600 last:border-0 dark:border-zinc-800 dark:text-zinc-400"
              >
                <div className="w-10 shrink-0 pt-0.5 text-center">
                  <div className="text-xs font-semibold uppercase text-zinc-400">{w.day}</div>
                  <div className="text-xs text-zinc-400">{w.date.slice(8)}.</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{w.title}</span>
                    <PlanKennzahlen w={w} />
                  </div>
                  {w.detail && <p className="mt-0.5 text-sm">{w.detail}</p>}
                  {/* WETTKAMPF AUCH HIER. Er fehlte in der zweiten Woche
                      vollständig — der Coach nannte ihn, die Seite nicht. Ein
                      Match in acht Tagen war damit auf /plan unsichtbar,
                      obwohl er im Saisonkalender weiter unten stand. */}
                  {w.wettkaempfe.map((r) => (
                    <p key={r.raceId} className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-500">
                      🏁 {r.name}
                      <span className="ml-1 font-normal text-zinc-500">
                        {r.kind === "trainingslager" ? "· Trainingslager" : `· Wettkampf, Prio ${r.priority}`}
                      </span>
                    </p>
                  ))}
                  <UhrZeile w={w} garmin={garmin} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Rueckblick: genau das, was auch der Coach im Kontext sieht (lib/plan.ts
          getPlanAdherence) — damit Athlet und Coach ueber dieselbe Woche reden. */}
      {adherence.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Rückblick — geplant gegen gemacht
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {[...adherence].reverse().map((a) => (
              <li
                key={a.date}
                className="flex items-start gap-3 border-b border-zinc-100 px-4 py-2.5 text-sm last:border-0 dark:border-zinc-800"
              >
                <span className="w-10 shrink-0 pt-0.5 text-center text-xs text-zinc-400">
                  {a.day}
                  <br />
                  {a.date.slice(8)}.
                </span>
                <span className="min-w-0 flex-1">
                  <span className={a.outcome === "ausgefallen" ? "text-zinc-500 line-through" : ""}>{a.planned}</span>
                  {a.actual && <span className="block text-xs text-zinc-500">→ {a.actual}</span>}
                  {/* Der Grund, den der Athlet selbst genannt hat — kursiv, damit
                      er sich von den gemessenen Werten darüber unterscheidet. */}
                  {a.note && <span className="block text-xs italic text-zinc-500">&bdquo;{a.note}&ldquo;</span>}
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    a.outcome === "gemacht"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : a.outcome === "ausgefallen" || a.outcome === "trotzdem trainiert" || a.outcome === "teilweise"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                  }`}
                >
                  {a.outcome}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Die Saisonphase ERSETZT den Vier-Wochen-Ausblick, wo es sie gibt.
          Sonst staenden hier zwei Wahrheiten fuer denselben Athleten: der
          gespeicherte Ausblick altert (buildMacroOutlook schiebt die Offsets
          nach unten und filtert > 0, nach drei Wochen ohne Neuaufbau bleibt
          nur die eingefrorene Phase), die Saisonlage wird bei jedem Aufruf
          neu gerechnet. Und genau diese Ersetzung ist im Coach-Kontext
          bereits passiert. */}
      {saison && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Saisonphase</h2>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="font-medium">{saison.label}</div>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              {saison.anker.name}
              {saison.tageZumRenntag >= 0
                ? ` in ${saison.tageZumRenntag} Tagen`
                : ` war vor ${Math.abs(saison.tageZumRenntag)} Tagen`}
              {saison.aufbauWochen > 0 && saison.entlastungAb
                ? ` · noch ${saison.aufbauWochen} ${saison.aufbauWochen === 1 ? "Woche" : "Wochen"} Aufbau bis ${saison.entlastungAb}`
                : ""}
            </p>
            {saison.naechstePhaseAb && saison.naechstePhase ? (
              <p className="mt-1 text-xs text-zinc-500">Ab {saison.naechstePhaseAb}: naechste Phase.</p>
            ) : null}
          </div>
        </section>
      )}

      {!saison && macroOutlook.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Ausblick bis 4 Wochen</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {macroOutlook.map((w) => (
              <li
                key={w.weekOffset}
                className="rounded-xl border border-dashed border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                  {w.weekOffset === 0 ? "Diese Woche" : `In ${w.weekOffset} Woche${w.weekOffset > 1 ? "n" : ""}`}
                </div>
                <div className="font-medium">{w.label}</div>
                <p className="mt-0.5 text-xs text-zinc-500">{w.focus}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Wettkämpfe waren bis vor Kurzem nirgends eintragbar — dadurch lief
          die gesamte Tapering-/A-B-C-Logik des Frameworks ins Leere. */}
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Saisonkalender — A-B-C-Wettkämpfe
        </h2>
        {races.length === 0 && (
          <p className="mb-2 text-sm text-zinc-500">
            Noch kein Wettkampf eingetragen. Ohne Termin gibt es kein Tapering und keinen Formaufbau — trag ihn hier
            ein oder sag es einfach dem Coach im Chat.
          </p>
        )}
        {raceError && (
          <p className="mb-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {raceError}
          </p>
        )}
        <form action={addRaceAction} className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto_auto]">
          <input
            name="name"
            required
            placeholder="Name des Wettkampfs oder Trainingslagers"
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm"
          />
          <input
            name="date"
            type="date"
            required
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm"
          />
          <select
            name="priority"
            defaultValue="B"
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm"
            aria-label="Priorität"
          >
            <option value="A">A — Saisonhöhepunkt</option>
            <option value="B">B — wichtig</option>
            <option value="C">C — Trainingswettkampf</option>
          </select>
          <SubmitButton
            pendingText="Wird eingetragen…"
            className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90 disabled:opacity-60"
          >
            Eintragen
          </SubmitButton>
          {/* Distanz und Zielzeit liessen sich vorher nur über den Chat
              hinterlegen, obwohl Server Action und Datenmodell das Feld
              längst kannten. */}
          <input
            name="note"
            placeholder="Distanz, Zielzeit oder Notiz (optional)"
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm sm:col-span-4"
          />
          {/* Abschnitt 18: ein Trainingslager ist derselbe Kalendermarker, hat
              aber die umgekehrte Wirkung auf den Plan — Volumen temporaer +30-50 %
              statt Taper, danach eine Abklingwoche. */}
          <select
            name="kind"
            defaultValue="wettkampf"
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm"
            aria-label="Art des Termins"
          >
            <option value="wettkampf">Wettkampf</option>
            <option value="trainingslager">Trainingslager</option>
          </select>
          <input
            name="endDate"
            type="date"
            className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm"
            aria-label="Enddatum (nur beim Trainingslager)"
            title="Enddatum — nur beim Trainingslager nötig"
          />
          {/* Abschnitt 16.3: Höhen- oder Hitzeblock. Die Zeitschiene rechnet
              rückwärts vom Wettkampfdatum, es braucht also nur den Typ.
              Einsteigern gar nicht erst anbieten — das Dokument nennt es für
              dieses Niveau ausdrücklich ohne Mehrwert. */}
          {profile.level !== "einsteiger" && (
            <select
              name="vorbereitung"
              defaultValue=""
              className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm sm:col-span-2"
              aria-label="Vorbereitungsblock (Höhe oder Hitze)"
              title="Nur beim A-Wettkampf sinnvoll — die Zeitschiene rechnet rückwärts vom Wettkampfdatum"
            >
              <option value="">Kein Höhen-/Hitzeblock</option>
              <option value="hoehe">Höhenlager (1600–2500 m, Woche −7 bis −4)</option>
              <option value="hitze_kurz">Hitze kurzfristig (7–14 Tage vorher)</option>
              <option value="hitze_lang">Hitze langfristig (4–6 Wochen vorher)</option>
            </select>
          )}
          {/* Nur bei Hybrid-Athleten: sonst ist die Sportart des Wettkampfs
              zwangsläufig die Hauptsportart. Sie ist nicht kosmetisch — an ihr
              hängt, ob eine Zielpace überhaupt gilt (7.3) und ob das
              MX-Sharpening statt des Ausdauer-Tapers greift (16.4). */}
          {profile.secondarySports.length > 0 && (
            <select
              name="sport"
              defaultValue={profile.sport}
              className="rounded-xl border border-surface-border bg-surface px-3 py-2 text-sm sm:col-span-2"
              aria-label="Sportart des Wettkampfs"
            >
              {[profile.sport, ...profile.secondarySports].map((s) => (
                <option key={s} value={s}>
                  {sportLabel(s)}
                </option>
              ))}
            </select>
          )}
        </form>
        {races.length > 0 && (
          <ul className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            {races.map((r) => {
              const { days, taper } = raceStatus(r, profile.level, today);
              return (
                <li
                  key={r.id}
                  className="flex items-start justify-between gap-3 border-b border-zinc-100 px-4 py-3 last:border-0 dark:border-zinc-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      {r.kind === "trainingslager" ? (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                          Trainingslager
                        </span>
                      ) : (
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${priorityStyle[r.priority]}`}>
                          {r.priority}
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-zinc-600 dark:text-zinc-400">
                      {r.date}
                      {r.kind === "trainingslager" && r.endDate ? ` bis ${r.endDate}` : ""} · in {days} Tagen
                      {/* Distanz/Zielzeit — bisher gab es dafür weder ein
                          Eingabefeld noch eine Anzeige, obwohl das Feld
                          existierte und in den Coach-Kontext floss. */}
                      {r.note && <span className="text-zinc-500"> · {r.note}</span>}
                    </div>
                    {taper.phase !== "keiner" && (
                      <p className="mt-1 text-xs italic text-amber-700 dark:text-amber-400">💡 {taper.note}</p>
                    )}
                    {/* Abschnitt 16.3: was gerade gilt, nicht nur dass etwas
                        hinterlegt ist — die Phase wechselt im Verlauf der
                        Vorbereitung, und im Re-Akklimatisationsfenster fallen
                        Tests und B-Rennen weg. */}
                    {(() => {
                      const v = vorbereitungsLage({ typ: r.vorbereitung, daysUntilRace: days, level: profile.level });
                      if (!v) {
                        return r.vorbereitung ? (
                          <p className="mt-1 text-xs text-zinc-500">
                            {VORBEREITUNG_LABEL[r.vorbereitung]} hinterlegt — greift näher am Wettkampf.
                          </p>
                        ) : null;
                      }
                      return <p className="mt-1 text-xs italic text-sky-700 dark:text-sky-400">⛰️ {v.text}</p>;
                    })()}
                    {/* Abschnitt 13.5/7.3: mit hinterlegtem Streckenprofil wird
                        die Verpflegung vor die Anstiege gelegt statt nur nach
                        der Uhr. Beim Trainingslager sinnlos — dort gibt es
                        keine Strecke, die man abläuft. */}
                    {r.kind !== "trainingslager" && <CourseUpload raceId={r.id} profil={r.course} />}
                  </div>
                  <form action={deleteRaceAction.bind(null, r.id)}>
                    <button type="submit" className="text-xs text-zinc-400 underline hover:text-rose-500">
                      Entfernen
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return "nie";
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tag${days > 1 ? "en" : ""}`;
}

/**
 * Uhr-Status und -Bedienung einer geplanten Einheit.
 *
 * GEMEINSAM fuer beide Wochen. Vorher stand dieser Block nur in der Sektion
 * "Tage 0-6"; die Sektion "Tage 8-14" zeigte weder Plakette noch Knopf noch
 * .fit-Link — und trug stattdessen die pauschale Aussage "noch nicht auf der
 * Uhr", genau die Sorte unbelegter Behauptung, die fuer die vordere Woche
 * schon einmal ersetzt wurde. In Produktion lagen 12 der 14 wartenden
 * Einheiten in diesem Bereich: wer die naechste Woche vorbereiten wollte,
 * fand auf der Seite keinen Weg zur Uhr.
 *
 * Pushbar sind sie sehr wohl — seit die Schrittfolge erst beim Push erzeugt
 * wird (lib/watchStepGen.ts), ist JEDE Einheit jederzeit pushbar. Nur der
 * BULK-Push bleibt bewusst auf 7 Tage begrenzt (Rate-Limit der inoffiziellen
 * Garmin-Schnittstelle, siehe pushEligibleWorkoutsToWatch).
 */
function UhrZeile({ w, garmin }: { w: PlanDay; garmin: { provider: string } | undefined }) {
    /* Watch-Status NUR wenn der Coach diese Einheit als
        strukturiertes Uhr-Workout vorgesehen hat — nie pauschal,
        z.B. ein fest verankertes Vereinstraining bekommt hier
        keinen Badge/Button. "Auf der Uhr" steht nur, wenn der
        Push tatsächlich erfolgreich war (watchStatus "pushed"). */
    if (!w.watchEligible) return null;
  return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {w.watchStatus === "pushed" ? (
          <>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              ⌚ Auf der Uhr
            </span>
            {w.watchPushError && (
              <span className="text-[11px] text-rose-600 dark:text-rose-400">
                Entfernen fehlgeschlagen: {w.watchPushError}
              </span>
            )}
            {w.id && (
              <>
                <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                  <button type="submit" className="text-[11px] text-zinc-500 underline hover:text-brand">
                    Erneut pushen
                  </button>
                </form>
                <form action={removeWorkoutFromWatchAction.bind(null, w.id)}>
                  <button type="submit" className="text-[11px] text-zinc-500 underline hover:text-brand">
                    Von der Uhr entfernen
                  </button>
                </form>
              </>
            )}
          </>
        ) : w.watchStatus === "push_failed" ? (
          <>
            <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
              ⚠️ Push fehlgeschlagen
            </span>
            {w.watchPushError && (
              <span className="text-[11px] text-rose-600 dark:text-rose-400">{w.watchPushError}</span>
            )}
            {w.id && (
              <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                <button type="submit" className="text-[11px] text-brand underline hover:opacity-80">
                  Erneut versuchen
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Bereit für die Uhr
            </span>
            {/* Der Push-Knopf braucht eine Garmin-Verbindung. Ohne
                sie erschien er trotzdem und scheiterte mit
                "Garmin-Sitzung abgelaufen — bitte neu verbinden",
                obwohl es nie eine gab. */}
            {w.id && garmin && (
              <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                <button type="submit" className="text-[11px] text-brand underline hover:opacity-80">
                  Jetzt auf die Uhr pushen
                </button>
              </form>
            )}
          </>
        )}
        {/* 17.3: die Datei gibt es IMMER, wenn eine Schrittstruktur
            existiert — unabhaengig von Garmin. Fuer Polar, Suunto,
            COROS, Wahoo und Hammerhead ist das der einzige Weg auf
            das Geraet, der weder Partnerprogramm noch inoffizielle
            API braucht. Ein reiner Link, kein Formular: der Export
            ist eine reine Funktion, es gibt nichts zu speichern. */}
        {w.id && (
          <a
            href={`/api/workout/${w.id}/fit`}
            className="text-[11px] text-zinc-500 underline hover:opacity-80"
            download
          >
            .fit laden
          </a>
        )}
      </div>
    );
}

/**
 * Dauer und Art einer Einheit — dieselben Fakten, die im Coach-Kontext stehen.
 *
 * Beide lesen lib/planRender.ts. Vorher zeigte diese Seite weder das eine noch
 * das andere, waehrend der Coach beides nannte: der Athlet fragte "wie lang?"
 * und fand auf der Seite keine Antwort. Der Gleichheits-Test
 * (tests/planGleichheit.test.mjs) haelt fest, dass das so bleibt.
 *
 * Die Dauer 0 ist eine Aussage ("Ruhetag"), kein fehlender Wert — sie wird
 * deshalb nicht als "0 Min" ausgegeben, sondern gar nicht.
 */
function PlanKennzahlen({ w }: { w: { durationMin?: number | null; sessionTyp?: string | null } }) {
  const f = planTagFakten(w);
  if (!f.dauerMin && !f.typLabel) return null;
  return (
    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
      {[f.dauerMin ? `${f.dauerMin} Min` : null, f.typLabel].filter(Boolean).join(" · ")}
    </span>
  );
}
