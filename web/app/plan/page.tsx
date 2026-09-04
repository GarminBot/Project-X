/**
 * Die Trainingsplan-Seite in der Klartext-Sprache des Dashboards.
 *
 * Aufbau: eine Schlagzeile, die sagt, was diese Woche traegt; das Wochenband
 * als Bild des Rhythmus; darunter Tag fuer Tag mit allem, was man tun kann
 * (Uhr, .fit); der Rueckblick "geplant gegen gemacht"; die Saison mit dem
 * Strahl und dem Kalender. Rechts, was den Plan steuert: Stand, Abgleich,
 * Budget, feste Struktur, Hinweise.
 *
 * DIE DATEN KOMMEN VON EINER STELLE: ladePlanSicht (lib/plan.ts) — dieselbe
 * Aufloesung, die auch der Coach sieht. Die Seite rechnet nichts nach, sie
 * ordnet nur (lib/planKlartext.ts, ohne Datenbank testbar).
 */

import { reizFenster } from "@/lib/intensitaet";
import { istBlockwoche } from "@/lib/zyklus";
import { hartBudget } from "@/lib/skeleton";
import Link from "next/link";
import { slotLabel, type SkelettRolle } from "@/db/schema";
import { redirect } from "next/navigation";
import { raceStatus, sportLabel } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
import {
  addRaceAction,
  clearCustomPlanAction,
  deleteRaceAction,
  pushWorkoutToWatchAction,
  regeneratePlanNowAction,
  removeWorkoutFromWatchAction,
} from "@/lib/actions";
import { zyklusAnzeige, ladePlanSicht, getPlanAdherence, planRefreshNeed, planVersuchLage, phasenAnzeige, type PlanSichtTag } from "@/lib/plan";
import { BATCH_GEDULD_MS, laufenderBatch } from "@/lib/planBatch";
import { dispatchProactiveCheck } from "@/lib/proactive";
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
import { Abschnitt, Kennzahlen, type Kennzahl } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";
import Wochenband from "@/components/plan/Wochenband";
import Saisonstrahl from "@/components/plan/Saisonstrahl";
import {
  baueSaisonstrahl,
  baueWochenband,
  dauerKurz,
  istRuhe,
  kurzDatum,
  planSchlagzeile,
  rueckblickBilanz,
  tageText,
  tagMitDatum,
  WOCHENTAG_LANG,
  wochentagIndex,
} from "@/lib/planKlartext";

/** 16.3: Kurzlabel fuer einen hinterlegten, aber noch nicht aktiven Block. */
const VORBEREITUNG_LABEL: Record<Vorbereitungstyp, string> = {
  hoehe: "Höhenlager",
  hitze_kurz: "Hitzeakklimatisierung (kurzfristig)",
  hitze_lang: "Hitzeakklimatisierung (langfristig)",
};

const ROLLE_LABEL: Record<SkelettRolle, string> = {
  schluessel: "Schlüsseleinheit",
  grundlage: "Grundlage",
  athletik: "Athletik / Kraft",
  ruhe: "Ruhetag",
  fix: "Fixtermin",
};

const PRIO_TEXT: Record<string, string> = { A: "A — Saisonhöhepunkt", B: "B — wichtig", C: "C — Trainingswettkampf" };

export const metadata = { title: "Trainingsplan — AI-Coach" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const knopfPrimaer =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const knopfLeise = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink hover:decoration-ink";

// Ohne searchParams war der raceError, auf den lib/actions.ts bei ungültiger
// Eingabe umleitet, unsichtbar — der Athlet sah eine scheinbar wirkungslose
// Seite. Dieselbe Klasse Fehler wie schon einmal auf /kennenlernen.
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ raceError?: string }> }) {
  const { raceError } = await searchParams;
  const user = await requireExistingUser();
  const [profile, races] = await Promise.all([getAthleteProfile(user.sub), getRaces(user.sub)]);

  // Fuer JEDES Konto ohne abgeschlossenes Kennenlernen: das Onboarding laeuft
  // komplett im Chat, der Coach fragt Sportart/Level/Ziel selbst.
  if (!profile.coachIntroCompleted) {
    redirect("/coach");
  }

  const today = todayIsoZurich();

  // Dieselbe reine Funktion wie im Coach-Kontext — kein zweiter Rechenweg.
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
    today,
  });

  // Laeuft gerade eine Plan-Erstellung ueber die Batches API?
  const batch = await laufenderBatch(user.sub);
  const { laeuftSeitMinuten: laeuftGerade, ohneErgebnis: angestossenOhneErgebnis } = planVersuchLage(profile, BATCH_GEDULD_MS);
  // Ein fertiger Batch wird im proaktiven Lauf abgeholt — auch von hier, wo
  // der Athlet auf das Ergebnis wartet und neu laedt.
  if (batch) dispatchProactiveCheck(user.sub);

  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase: phase, customCoverageUntil, tage } =
    await ladePlanSicht(user.sub, profile, races);
  const anzeigePhase = phasenAnzeige(profile, phase);

  // LAST_ZEILEN: die Trainingsrealitaet rechnet ueber acht Wochen, und nach dem
  // Zusammenfuehren der Duplikate bleibt bei zwei Quellen gut die Haelfte.
  const einheiten = await getActivities(user.sub, LAST_ZEILEN);
  const adherence = await getPlanAdherence(user.sub, einheiten, today);
  const refresh = planRefreshNeed(profile, customCoverageUntil, today);

  // §6: passen die Zahlen im Plan zu dem, was er wirklich trainiert? Zur
  // LESEZEIT gerechnet — die Realitaet aendert sich mit jeder Einheit.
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
  const skelett = normalisiereSkelett(profile.trainingSkeleton);
  const befunde = pruefePlan(
    [...plan, ...roughPlan].map((p) => ({
      date: p.date,
      title: p.title,
      detail: p.detail,
      durationMin: p.durationMin,
      sessionTyp: p.sessionTyp,
      watchSport: p.watchSport,
      pinned: p.pinned,
    })),
    realitaet,
    {
      skelett,
      vorwoche: (await getPastPlannedWorkouts(user.sub, shiftIsoDate(today, -7), shiftIsoDate(today, -1))).map((w) => ({
        date: w.date,
        durationMin: w.durationMin,
        sessionTyp: w.sessionTyp,
        title: w.title,
        detail: w.detail,
        pinned: w.pinned,
      })),
      reizFenster: reizFenster(profile.weeklyGoalHours, profile.level, hartBudget(istBlockwoche(profile.memberSince, today, profile.level))),
      wechselGrund: (refresh.needed ? refresh.reason : null) ?? (/deload|taper|test|lager|regeneration/i.test(phase.label) ? phase.label : null),
    },
  );
  const warnungen = befunde.filter((b) => b.stufe === "warnung" || b.stufe === "fehler");
  if (warnungen.length > 0) console.log(`Plan-Sanity ${user.sub}: ${befundeZeile(warnungen)}`);
  const unvollstaendig = planUnvollstaendig(befunde);

  // Uhr: Garmin verbunden, Auto-Push aus, Einheiten warten — dann sagt die
  // Seite, dass es dafuer eine Einstellung gibt.
  const garmin = (await getConnections(user.sub)).find((c) => c.provider === "garmin");
  const autoPushOn = Boolean((garmin?.meta as { autoPushWorkouts?: boolean } | null)?.autoPushWorkouts);
  const pendingWatchCount = tage.filter((p) => p.watchStatus === "pending_approval").length;
  const showAutoPushHint = Boolean(garmin) && !autoPushOn && pendingWatchCount > 0;

  // ── Die Bausteine der Seite (reine Funktionen) ───────────────────────────
  const band = baueWochenband({ tage, heute: today, budgetStunden: profile.weeklyGoalHours, rueckblick: adherence });
  const schlagzeile = planSchlagzeile(band, today, anzeigePhase.label);
  const bilanz = rueckblickBilanz(adherence);
  const strahl = baueSaisonstrahl(races, today, profile.level);
  const kuenftigeRennen = races.filter((r) => r.date >= today || (r.endDate && r.endDate >= today));
  const vergangeneRennen = races.filter((r) => !kuenftigeRennen.includes(r));

  const standZeile = (() => {
    if (batch) return { art: "laeuft" as const, text: `Der Coach erstellt gerade deinen Plan (seit ${batch.minuten} Min). Der Plan unten gilt, bis der neue da ist — Seite später neu laden.` };
    if (profile.planLastRegenerationError)
      return { art: "fehler" as const, text: `Letzter Versuch ${formatRelativeTime(profile.planLastAttemptAt ?? profile.planLastRegeneratedAt)} fehlgeschlagen: ${profile.planLastRegenerationError}` };
    if (laeuftGerade) return { art: "laeuft" as const, text: `Der Coach arbeitet gerade am Plan (angestossen vor ${laeuftGerade} Min). Bis dahin gilt der Plan unten.` };
    if (angestossenOhneErgebnis)
      return { art: "warnung" as const, text: `Eine Neuplanung wurde ${formatRelativeTime(profile.planLastAttemptAt)} angestossen und ist nicht zurückgekommen. Gezielte Änderungen macht der Coach im Chat direkt.` };
    if (profile.planLastRegeneratedAt) return { art: "ok" as const, text: `Zuletzt vom Coach aktualisiert ${formatRelativeTime(profile.planLastRegeneratedAt)}.` };
    return { art: "ok" as const, text: "Noch nie vom Coach neu erstellt — es gilt der Standardplan." };
  })();

  const saisonZellen: Kennzahl[] | null = saison
    ? [
        { label: "Phase", wert: saison.label, art: "wort", notiz: saison.naechstePhaseAb ? `nächste Phase ab ${kurzDatum(saison.naechstePhaseAb)}` : null },
        {
          label: saison.anker.kind === "trainingslager" ? "Trainingslager" : "Zielwettkampf",
          wert: saison.tageZumRenntag >= 0 ? String(saison.tageZumRenntag) : String(Math.abs(saison.tageZumRenntag)),
          einheit: saison.tageZumRenntag >= 0 ? "Tage" : "Tage her",
          notiz: saison.anker.name,
        },
        {
          label: "Aufbau",
          wert: saison.aufbauWochen > 0 ? String(saison.aufbauWochen) : null,
          einheit: saison.aufbauWochen === 1 ? "Woche" : "Wochen",
          leerGrund: "Entlastung läuft",
          notiz: saison.entlastungAb ? `Entlastung ab ${kurzDatum(saison.entlastungAb)}` : null,
        },
      ]
    : null;

  return (
    <div className="mx-auto w-full max-w-[112rem]">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-8">
          {/* ── KOPF ─────────────────────────────────────────────────────── */}
          <header className="rise rise-1">
            <p className="mb-2 text-[12.5px] text-muted">
              {sportLabel(profile.sport)}
              {zyklusAnzeige(profile)} ·{" "}
              {isCustom
                ? `vom Coach geplant${customCoverageUntil ? ` bis ${kurzDatum(customCoverageUntil)}` : ""}${source && !/coach/i.test(source) ? ` · aus ${source}` : ""}`
                : "Standardplan aus dem Trainings-Wissenschafts-Framework"}
            </p>
            <h1 className="font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.06] tracking-[-0.025em] text-ink sm:text-[40px] lg:text-[44px]">
              <span className="text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]">
                {schlagzeile.kopf}
              </span>{" "}
              {schlagzeile.rest}
            </h1>
            <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-muted">
              {anzeigePhase.focus.replace(/[.;,]?\s*$/, "")}.{profile.goal ? ` Dein Ziel: ${profile.goal.replace(/[.;,]?\s*$/, "")}.` : ""}
            </p>
          </header>

          {/* ── DAS WOCHENBAND ───────────────────────────────────────────── */}
          <div className="rise rise-2">
            <Abschnitt
              id="wochenband"
              titel="Die nächsten zwei Wochen"
              meta={band.planEnde ? `geplant bis ${tagMitDatum(band.planEnde)}` : "noch nichts geplant"}
              satz="Ein Block je Einheit — so hoch, wie sie lang ist, so kräftig, wie sie hart ist. Überfahren oder antippen zeigt den Tag."
            >
              <Wochenband band={band} heute={today} />
            </Abschnitt>
          </div>

          {/* ── TAG FUER TAG ─────────────────────────────────────────────── */}
          <div className="rise rise-3">
            <Abschnitt id="tage" titel="Tag für Tag" meta={`${tage.filter((t) => t.date >= today && !istRuhe({ sessionTyp: t.sessionTyp, durationMin: t.durationMin, title: t.title })).length} Einheiten`}>
              {isCustom && !roughIsCustom ? (
                <p className="mb-3 text-[13px] text-muted">
                  Ab der zweiten Woche hat der Coach noch nichts geplant — dort steht der Standard-Rhythmus als Platzhalter. Mit „Mit dem Coach abgleichen“ verlängerst du den Plan.
                </p>
              ) : null}
              {isCustom && roughIsCustom && customCoverageUntil && tage.some((w) => w.date > customCoverageUntil) ? (
                <p className="mb-3 text-[13px] text-muted">
                  Der Plan reicht bis {tagMitDatum(customCoverageUntil)}. Was danach steht, sind einzelne vereinbarte Termine — die Tage dazwischen sind noch nicht geplant.
                </p>
              ) : null}
              <TagListe band={band} tage={tage} garmin={garmin ? { provider: garmin.provider } : undefined} />
            </Abschnitt>
          </div>

          {/* ── RUECKBLICK ───────────────────────────────────────────────── */}
          {adherence.length > 0 ? (
            <div className="rise rise-4">
              <Abschnitt id="rueckblick" titel="Geplant gegen gemacht" meta={`${adherence.length} Tage zurück`} satz="Dieselbe Zuordnung, die der Coach im Gespräch sieht — ein Ruhetag mit Training zählt als „trotzdem trainiert“, nicht als gemacht.">
                <Kennzahlen
                  klein
                  zellen={[
                    { label: "Trefferquote", wert: bilanz.quote != null ? String(bilanz.quote) : null, einheit: "%", leerGrund: "keine Einheit geplant", notiz: bilanz.geplant ? `${bilanz.gemacht} von ${bilanz.geplant} Einheiten gemacht` : null, ton: bilanz.quote == null ? null : bilanz.quote >= 80 ? "gut" : bilanz.quote >= 50 ? "warn" : "schlecht" },
                    { label: "Ausgefallen", wert: String(bilanz.ausgefallen), einheit: bilanz.ausgefallen === 1 ? "Einheit" : "Einheiten" },
                    { label: "Teilweise", wert: String(bilanz.teilweise), einheit: bilanz.teilweise === 1 ? "Einheit" : "Einheiten" },
                    { label: "Ruhetage", wert: String(bilanz.ruhetage), notiz: bilanz.trotzdem > 0 ? `davon ${bilanz.trotzdem} trotzdem trainiert` : null, ton: bilanz.trotzdem > 0 ? "warn" : null },
                  ]}
                />
                <ol className="mt-5 divide-y divide-hairline border-t border-hairline">
                  {/* Zwei Einheiten am selben Tag (8.4) teilen sich das Datum — der
                      Schluessel braucht den Index dazu. */}
                  {[...adherence].reverse().map((a, i) => (
                    <li key={`${a.date}-${i}`} className="grid grid-cols-[3.4rem_minmax(0,1fr)_auto] items-start gap-x-3 py-2.5">
                      <span className="tnum font-mono text-[11px] leading-5 text-faint">{tagMitDatum(a.date)}</span>
                      <span className="min-w-0">
                        <span className={["block text-[13.5px] leading-5", a.outcome === "ausgefallen" ? "text-muted line-through decoration-hairline" : "text-ink"].join(" ")}>{a.planned}</span>
                        {a.actual ? <span className="block text-[12.5px] text-muted">→ {a.actual}</span> : null}
                        {a.note ? <span className="block text-[12.5px] italic text-muted">„{a.note}“</span> : null}
                      </span>
                      <RueckblickWort outcome={a.outcome} />
                    </li>
                  ))}
                </ol>
              </Abschnitt>
            </div>
          ) : null}

          {/* ── SAISON ───────────────────────────────────────────────────── */}
          <Abschnitt
            id="saison"
            titel="Saison"
            meta={kuenftigeRennen.length ? `${kuenftigeRennen.length} ${kuenftigeRennen.length === 1 ? "Termin" : "Termine"}` : "noch kein Termin"}
            satz={
              saison
                ? undefined
                : "Ohne Wettkampf gibt es kein Tapering und keinen Formaufbau — trag ihn hier ein oder sag es dem Coach im Chat."
            }
          >
            {saisonZellen ? <Kennzahlen klein zellen={saisonZellen} /> : null}
            {!saison && macroOutlook.length > 0 ? (
              <Kennzahlen
                klein
                zellen={macroOutlook.slice(0, 4).map((w) => ({
                  label: w.weekOffset === 0 ? "Diese Woche" : `In ${w.weekOffset} ${w.weekOffset === 1 ? "Woche" : "Wochen"}`,
                  wert: w.label,
                  art: "wort" as const,
                  notiz: w.focus,
                }))}
              />
            ) : null}

            {races.length > 0 ? (
              <div className="mt-5 hidden sm:block">
                <Saisonstrahl strahl={strahl} />
              </div>
            ) : null}

            {kuenftigeRennen.length > 0 ? (
              <ol className="mt-4 divide-y divide-hairline border-t border-hairline">
                {kuenftigeRennen.map((r) => (
                  <Rennen key={r.id} r={r} level={profile.level} today={today} />
                ))}
              </ol>
            ) : null}

            {/* Eintragen */}
            <details className="mt-5 group" open={races.length === 0 || Boolean(raceError)}>
              <summary className="cursor-pointer list-none text-[13px] font-medium text-ink marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
                Wettkampf oder Trainingslager eintragen
              </summary>
              {raceError ? (
                <div className="mt-3">
                  <Hinweis art="gefahr">{raceError}</Hinweis>
                </div>
              ) : null}
              <form action={addRaceAction} className="mt-3 grid gap-3 sm:grid-cols-6">
                <label className="sm:col-span-3">
                  <span className="mb-1 block text-[11.5px] text-muted">Name</span>
                  <input name="name" required placeholder="Zürich Marathon" className={eingabe} />
                </label>
                <label className="sm:col-span-2">
                  <span className="mb-1 block text-[11.5px] text-muted">Datum</span>
                  <input name="date" type="date" required className={eingabe} />
                </label>
                <label className="sm:col-span-1">
                  <span className="mb-1 block text-[11.5px] text-muted">Priorität</span>
                  <select name="priority" defaultValue="B" className={eingabe} aria-label="Priorität">
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </label>
                <label className="sm:col-span-3">
                  <span className="mb-1 block text-[11.5px] text-muted">Distanz, Zielzeit oder Notiz</span>
                  <input name="note" placeholder="42.2 km, Ziel 3:30" className={eingabe} />
                </label>
                <label className="sm:col-span-2">
                  <span className="mb-1 block text-[11.5px] text-muted">Art</span>
                  <select name="kind" defaultValue="wettkampf" className={eingabe} aria-label="Art des Termins">
                    <option value="wettkampf">Wettkampf</option>
                    <option value="trainingslager">Trainingslager</option>
                  </select>
                </label>
                <label className="sm:col-span-1">
                  <span className="mb-1 block text-[11.5px] text-muted">Ende (Lager)</span>
                  <input name="endDate" type="date" className={eingabe} aria-label="Enddatum (nur beim Trainingslager)" />
                </label>
                {profile.level !== "einsteiger" ? (
                  <label className="sm:col-span-3">
                    <span className="mb-1 block text-[11.5px] text-muted">Höhen- oder Hitzeblock (nur A-Wettkampf)</span>
                    <select name="vorbereitung" defaultValue="" className={eingabe} aria-label="Vorbereitungsblock (Höhe oder Hitze)">
                      <option value="">Keiner</option>
                      <option value="hoehe">Höhenlager (1600–2500 m, Woche −7 bis −4)</option>
                      <option value="hitze_kurz">Hitze kurzfristig (7–14 Tage vorher)</option>
                      <option value="hitze_lang">Hitze langfristig (4–6 Wochen vorher)</option>
                    </select>
                  </label>
                ) : null}
                {profile.secondarySports.length > 0 ? (
                  <label className="sm:col-span-3">
                    <span className="mb-1 block text-[11.5px] text-muted">Sportart</span>
                    <select name="sport" defaultValue={profile.sport} className={eingabe} aria-label="Sportart des Wettkampfs">
                      {[profile.sport, ...profile.secondarySports].map((s) => (
                        <option key={s} value={s}>
                          {sportLabel(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="sm:col-span-6">
                  <SubmitButton pendingText="Wird eingetragen…" className={knopfPrimaer}>
                    Eintragen
                  </SubmitButton>
                </div>
              </form>
            </details>

            {vergangeneRennen.length > 0 ? (
              <details className="mt-4 group">
                <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden">
                  <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
                  {vergangeneRennen.length} vergangene {vergangeneRennen.length === 1 ? "Termin" : "Termine"}
                </summary>
                <ol className="mt-2 divide-y divide-hairline border-t border-hairline">
                  {[...vergangeneRennen].reverse().map((r) => (
                    <li key={r.id} className="flex items-baseline justify-between gap-3 py-2 text-[13px] text-muted">
                      <span>
                        {r.name} <span className="text-faint">· {r.kind === "trainingslager" ? "Lager" : `Prio ${r.priority}`}</span>
                      </span>
                      <span className="tnum font-mono text-[11px] text-faint">{kurzDatum(r.date)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </Abschnitt>
        </div>

        {/* ── RECHTS: WAS DEN PLAN STEUERT ──────────────────────────────── */}
        <aside className="rise rise-2 min-w-0 space-y-7 lg:sticky lg:top-6 lg:self-start">
          <section aria-labelledby="stand" className="border-t border-hairline pt-4">
            <h2 id="stand" className="mb-3 text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
              Der Plan
            </h2>
            {standZeile.art === "ok" ? (
              <p className="text-[13px] text-muted">{standZeile.text}</p>
            ) : (
              <Hinweis art={standZeile.art === "fehler" ? "gefahr" : standZeile.art === "warnung" ? "warnung" : "info"}>{standZeile.text}</Hinweis>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <form action={regeneratePlanNowAction}>
                <SubmitButton pendingText="Wird angestossen…" className={knopfPrimaer}>
                  Mit dem Coach abgleichen
                </SubmitButton>
              </form>
              {isCustom ? (
                <form action={clearCustomPlanAction}>
                  <button type="submit" className={knopfLeise}>
                    Zurück zum Standardplan
                  </button>
                </form>
              ) : null}
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-faint">
              Baut den Plan aus allem neu, was der Coach über dich weiss — Profil, Gedächtnis, Trainings, Nächte, Wettkämpfe. Läuft im Hintergrund, meist unter einer Minute; über die Batch-Warteschlange ein paar Minuten.
            </p>
            {refresh.needed && isCustom ? (
              <div className="mt-3">
                <Hinweis art="warnung">Der Plan wird demnächst automatisch erneuert ({refresh.reason}). Du kannst das oben auch sofort anstossen.</Hinweis>
              </div>
            ) : null}
          </section>

          <section aria-labelledby="rahmen" className="border-t border-hairline pt-4">
            <h2 id="rahmen" className="mb-3 text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
              Rahmen
            </h2>
            <dl className="space-y-3 text-[13px]">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Wochenbudget</dt>
                <dd className="tnum text-right text-ink">{profile.weeklyGoalHours ? `${dauerKurz(profile.weeklyGoalHours * 60)}` : "offen — der Coach bestimmt"}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Phase</dt>
                <dd className="text-right text-ink">{anzeigePhase.label}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">Level</dt>
                <dd className="text-right capitalize text-ink">{profile.level}</dd>
              </div>
            </dl>
            {skelett && skelett.eintraege.length > 0 ? (
              <div className="mt-4">
                <p className="mb-1.5 text-[11.5px] text-muted">Feste Struktur, jede Woche</p>
                <ul className="divide-y divide-hairline border-t border-hairline text-[13px]">
                  {[...skelett.eintraege]
                    .sort((a, b) => WOCHENTAG_INDEX[a.tag] - WOCHENTAG_INDEX[b.tag] || (a.slot === "am" ? -1 : 1))
                    .map((e, i) => (
                      <li key={`${e.tag}-${e.slot ?? "g"}-${i}`} className="flex items-baseline justify-between gap-3 py-1.5">
                        <span className="text-ink">
                          {WOCHENTAG_LANG[WOCHENTAG_INDEX[e.tag]]}
                          {e.slot ? ` ${slotLabel(e.slot)}` : ""}
                        </span>
                        <span className="text-right text-muted">
                          {ROLLE_LABEL[e.rolle]}
                          {(e as { hinweis?: string }).hinweis ? ` — ${(e as { hinweis?: string }).hinweis}` : ""}
                        </span>
                      </li>
                    ))}
                  {(skelett.ausschluesse ?? []).map((a, i) => (
                    <li key={`aus-${i}`} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="text-ink">{WOCHENTAG_LANG[WOCHENTAG_INDEX[a.tag]]}</span>
                      <span className="text-right text-muted">keine harte Einheit</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[11.5px] text-faint">Vereinbart im Chat — der Coach legt die Inhalte jede Woche hinein.</p>
              </div>
            ) : null}
          </section>

          {(befunde.length > 0 || showAutoPushHint) && (
            <section aria-labelledby="hinweise" className="border-t border-hairline pt-4">
              <h2 id="hinweise" className="mb-3 text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
                Hinweise
              </h2>
              <div className="space-y-3">
                {befunde.length > 0 ? (
                  <details open={unvollstaendig}>
                    <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      <Hinweis art={unvollstaendig ? "gefahr" : "warnung"}>
                        {unvollstaendig
                          ? "Im Plan fehlt etwas fest Vereinbartes."
                          : befunde.length === 1
                            ? "Ein Wert im Plan passt nicht zu deinen bisherigen Trainings."
                            : `${befunde.length} Werte im Plan passen nicht zu deinen bisherigen Trainings.`}{" "}
                        <span className="text-faint">Aufklappen</span>
                      </Hinweis>
                    </summary>
                    <ul className="mt-2 space-y-1.5 pl-3 text-[12.5px] leading-snug text-muted">
                      {befunde.map((b, i) => (
                        <li key={i} className={b.stufe === "fehler" ? "text-rose-600 dark:text-rose-400" : ""}>
                          {b.text}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 pl-3 text-[12px] text-faint">
                      {unvollstaendig
                        ? "Sag dem Coach im Chat Bescheid — der Termin ist vereinbart und gehört wieder in den Plan."
                        : "Muss kein Fehler sein — frag den Coach, er passt die Einheit an oder erklärt, warum sie so gedacht ist."}
                    </p>
                  </details>
                ) : null}
                {showAutoPushHint ? (
                  <Hinweis art="info">
                    {pendingWatchCount === 1 ? "Eine Einheit wartet" : `${pendingWatchCount} Einheiten warten`} auf deine Freigabe für die Uhr. Einzeln unten pushen — oder unter{" "}
                    <Link href="/verbindungen" className="text-ink underline underline-offset-2">
                      Verbindungen
                    </Link>{" "}
                    einschalten, dass neue Einheiten automatisch auf die Garmin gehen.
                  </Hinweis>
                ) : null}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

const WOCHENTAG_INDEX: Record<string, number> = { Mo: 0, Di: 1, Mi: 2, Do: 3, Fr: 4, Sa: 5, So: 6 };

// ── Tag fuer Tag ───────────────────────────────────────────────────────────

function TagListe({
  band,
  tage,
  garmin,
}: {
  band: ReturnType<typeof baueWochenband>;
  tage: PlanSichtTag[];
  garmin: { provider: string } | undefined;
}) {
  const proTag = new Map<string, PlanSichtTag[]>();
  for (const t of tage) {
    const l = proTag.get(t.date) ?? [];
    l.push(t);
    proTag.set(t.date, l);
  }
  return (
    <div className="space-y-6">
      {band.wochen.map((w) => {
        const kuenftig = w.tage.filter((t) => !t.vergangen);
        if (kuenftig.length === 0) return null;
        return (
          <div key={w.montag}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="text-[13px] font-medium text-ink">
                {w.label} <span className="font-normal text-faint">· KW {w.kw}</span>
              </h3>
              <p className="tnum text-[12px] text-muted">
                {w.einheiten === 0 && w.geplanteTage === 0
                  ? "noch nichts geplant"
                  : w.einheiten === 0
                    ? "Erholung"
                    : `${w.minuten > 0 ? dauerKurz(w.minuten) : ""}${w.ohneDauer > 0 ? ` + ${w.ohneDauer} ohne Dauer` : ""}${band.budgetMin && w.minuten > 0 ? ` von ${dauerKurz(band.budgetMin)}` : ""} · ${w.einheiten} ${w.einheiten === 1 ? "Einheit" : "Einheiten"}`}
                {w.standard ? " · Standard-Rhythmus" : w.grob ? " · grob geplant" : ""}
              </p>
            </div>
            <ol className="divide-y divide-hairline border-t border-hairline">
              {kuenftig.map((t) => {
                const zeilen = proTag.get(t.date) ?? [];
                return (
                  <li
                    key={t.date}
                    className={[
                      "grid grid-cols-[3.4rem_minmax(0,1fr)] gap-x-3 py-3 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-x-5",
                      t.heute ? "-ml-3 border-l-2 border-brand pl-[0.625rem] sm:-ml-4 sm:pl-[0.875rem]" : "",
                    ].join(" ")}
                  >
                    <div className="pt-0.5">
                      <div className={["text-[11px] uppercase tracking-[0.06em]", t.heute ? "font-medium text-brand" : "text-faint"].join(" ")}>{t.heute ? "Heute" : t.wochentag}</div>
                      <div className="tnum font-[family-name:var(--font-display)] text-[24px] font-medium leading-none text-ink">{t.tagNr}</div>
                    </div>
                    <div className="min-w-0 space-y-3">
                      {zeilen.length === 0 ? (
                        <p className="pt-1 text-[13.5px] text-faint">Noch nicht geplant.</p>
                      ) : (
                        zeilen.map((w, i) => <Einheit key={w.id ?? `${w.date}-${w.slot ?? "ganztags"}`} w={w} zeigeWettkampf={i === 0} garmin={garmin} />)
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function Einheit({ w, zeigeWettkampf, garmin }: { w: PlanSichtTag; zeigeWettkampf: boolean; garmin: { provider: string } | undefined }) {
  const f = planTagFakten(w);
  const ruhe = istRuhe({ sessionTyp: w.sessionTyp, durationMin: w.durationMin, title: w.title });
  const kennzahlen = [
    slotLabel(w.slot) || null,
    w.startTime ? `${w.startTime} Uhr` : null,
    f.dauerMin ? `${f.dauerMin} Min` : null,
    f.typLabel && f.typLabel !== "Ruhetag" ? f.typLabel : null,
    w.pinned ? "vereinbart" : null,
    w.herkunft === "standard" ? "Standard" : null,
  ].filter((x): x is string => Boolean(x));
  return (
    <div>
      {zeigeWettkampf
        ? w.wettkaempfe.map((r) => (
            <p key={r.raceId} className="mb-1 flex items-center gap-1.5 text-[13.5px] font-medium text-amber-700 dark:text-amber-400">
              <span aria-hidden="true" className="inline-block h-3 w-[2px] rounded bg-current" />
              {r.kind === "trainingslager" ? `Trainingslager: ${r.name}` : `Wettkampf: ${r.name}`}
              <span className="font-normal text-muted">{r.kind === "trainingslager" ? "" : ` · Prio ${r.priority}`}</span>
            </p>
          ))
        : null}
      <p className={["text-[15px] font-medium leading-snug", ruhe ? "text-muted" : "text-ink"].join(" ")}>{w.title}</p>
      {kennzahlen.length > 0 ? <p className="tnum mt-0.5 text-[12.5px] text-muted">{kennzahlen.join(" · ")}</p> : null}
      {w.detail ? <p className="mt-1 max-w-[70ch] text-[13.5px] leading-relaxed text-muted">{w.detail}</p> : null}
      <UhrZeile w={w} garmin={garmin} />
    </div>
  );
}

/**
 * Uhr-Status und -Bedienung einer geplanten Einheit — fuer JEDE Woche gleich.
 * Seit die Schrittfolge erst beim Push entsteht (lib/watchStepGen.ts), ist
 * jede Einheit jederzeit pushbar; nur der Bulk-Push bleibt auf 7 Tage
 * begrenzt. "Auf der Uhr" steht nur, wenn der Push tatsaechlich gelungen ist.
 */
function UhrZeile({ w, garmin }: { w: PlanSichtTag; garmin: { provider: string } | undefined }) {
  if (!w.watchEligible) return null;
  const punkt = (klasse: string) => <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${klasse}`} />;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
      {w.watchStatus === "pushed" ? (
        <>
          <span className="flex items-center gap-1.5 text-ink">
            {punkt("bg-brand")}
            Auf der Uhr
          </span>
          {w.watchPushError ? <span className="text-rose-600 dark:text-rose-400">Entfernen fehlgeschlagen: {w.watchPushError}</span> : null}
          {w.id ? (
            <>
              <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
                <button type="submit" className={knopfLeise}>
                  Erneut pushen
                </button>
              </form>
              <form action={removeWorkoutFromWatchAction.bind(null, w.id)}>
                <button type="submit" className={knopfLeise}>
                  Von der Uhr entfernen
                </button>
              </form>
            </>
          ) : null}
        </>
      ) : w.watchStatus === "push_failed" ? (
        <>
          <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            {punkt("bg-rose-500")}
            Push fehlgeschlagen{w.watchPushError ? `: ${w.watchPushError}` : ""}
          </span>
          {w.id ? (
            <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
              <button type="submit" className={knopfLeise}>
                Erneut versuchen
              </button>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <span className="flex items-center gap-1.5 text-muted">
            {punkt("bg-amber-500")}
            Bereit für die Uhr
          </span>
          {w.id && garmin ? (
            <form action={pushWorkoutToWatchAction.bind(null, w.id)}>
              <button type="submit" className={knopfLeise}>
                Jetzt auf die Uhr pushen
              </button>
            </form>
          ) : null}
        </>
      )}
      {/* 17.3: die Datei gibt es immer — der Weg auf Polar, Suunto, COROS, Wahoo. */}
      {w.id ? (
        <a href={`/api/workout/${w.id}/fit`} className={knopfLeise} download>
          .fit laden
        </a>
      ) : null}
    </div>
  );
}

function RueckblickWort({ outcome }: { outcome: string }) {
  const [klasse, punkt] =
    outcome === "gemacht"
      ? ["text-ink", "bg-brand"]
      : outcome === "ruhetag"
        ? ["text-faint", "bg-tick"]
        : outcome === "ausgefallen"
          ? ["text-rose-600 dark:text-rose-400", "bg-rose-500"]
          : ["text-amber-700 dark:text-amber-400", "bg-amber-500"];
  return (
    <span className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] ${klasse}`}>
      <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${punkt}`} />
      {outcome}
    </span>
  );
}

// ── Saison ─────────────────────────────────────────────────────────────────

function Rennen({
  r,
  level,
  today,
}: {
  r: Awaited<ReturnType<typeof getRaces>>[number];
  level: Parameters<typeof raceStatus>[1];
  today: string;
}) {
  const { days, taper } = raceStatus(r, level, today);
  const lager = r.kind === "trainingslager";
  const v = vorbereitungsLage({ typ: r.vorbereitung, daysUntilRace: days, level });
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 py-3.5 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:gap-x-4">
      <span
        aria-label={lager ? "Trainingslager" : `Priorität ${r.priority}`}
        className={[
          "font-[family-name:var(--font-display)] mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-medium",
          lager ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : r.priority === "A" ? "bg-brand text-[color:var(--brand-foreground)]" : r.priority === "B" ? "border-2 border-brand text-brand" : "border border-hairline text-muted",
        ].join(" ")}
      >
        {lager ? "L" : r.priority}
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-medium leading-snug text-ink">{r.name}</p>
        <p className="tnum mt-0.5 text-[12.5px] text-muted">
          {WOCHENTAG_LANG[wochentagIndex(r.date)]}, {kurzDatum(r.date)}
          {lager && r.endDate ? ` bis ${kurzDatum(r.endDate)}` : ""} · {tageText(days)}
          {!lager ? ` · ${PRIO_TEXT[r.priority] ?? r.priority}` : ""}
          {r.sport ? ` · ${sportLabel(r.sport)}` : ""}
          {r.note ? ` · ${r.note}` : ""}
        </p>
        {taper.phase !== "keiner" ? <p className="mt-1 text-[12.5px] text-amber-700 dark:text-amber-400">{taper.note}</p> : null}
        {v ? (
          <p className="mt-1 text-[12.5px] text-sky-700 dark:text-sky-400">{v.text}</p>
        ) : r.vorbereitung ? (
          <p className="mt-1 text-[12.5px] text-faint">{VORBEREITUNG_LABEL[r.vorbereitung]} hinterlegt — greift näher am Wettkampf.</p>
        ) : null}
        {!lager ? (
          <div className="mt-1.5">
            <CourseUpload raceId={r.id} profil={r.course} />
          </div>
        ) : null}
      </div>
      <form action={deleteRaceAction.bind(null, r.id)} className="col-start-2 sm:col-start-3 sm:self-start">
        <button type="submit" className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-rose-600">
          Entfernen
        </button>
      </form>
    </li>
  );
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return "nie";
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tag${days > 1 ? "en" : ""}`;
}

