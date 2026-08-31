import {
  getCocktail,
  hasStrengthSlot,
  LEVELS,
  raceStatus,
  SPORTS,
  type RacePriority,
} from "@/lib/framework";
import { COACH_STIL_ANZEIGE, REPLY_LENGTH_ANZEIGE, TRAINING_APPROACH_ANZEIGE } from "@/lib/coachStil";
import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import KontoPanel from "@/components/KontoPanel";
import MfaPanel from "@/components/MfaPanel";
import { ladePlanSicht, phasenAnzeige, zyklusAnzeige } from "@/lib/plan";
import { getAthleteProfile, getConnections, getMemoryEntries, getRaces } from "@/lib/repo";
import {
  clearCustomPlanAction,
  deleteMemoryEntryAction,
  resetCoachKnowledgeAction,
  submitAthleteKnowledgeAction,
  updateMorningBriefingAction,
  updateZyklusEinwilligungAction,
  clearTrainingSkeleton,
  updateProfile,
} from "@/lib/actions";
import ResetCoachButton from "@/components/ResetCoachButton";
import SubmitButton from "@/components/SubmitButton";
import { briefingLage, tonKlasse } from "@/lib/briefingLage";
import { todayIsoIn, todayIsoZurich } from "@/lib/time";

export const metadata = { title: "Profil — AI-Coach" };

const priorityStyle: Record<RacePriority, string> = {
  A: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  B: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  C: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
};

// R-35: die Rollen in Alltagssprache. "schluessel" sagt dem Athleten nichts,
// "die harte Einheit" schon — und ausdruecklich OHNE die Intensitaet zu
// nennen, denn die entscheidet die jeweilige Zykluswoche.
const ROLLEN_TEXT: Record<string, string> = {
  schluessel: "die harte Einheit der Woche",
  grundlage: "lockere Grundlage",
  athletik: "Kraft / Athletik",
  ruhe: "fest frei",
  fix: "fester Termin (nicht verschiebbar)",
};

const sourceLabel = (source: string) => {
  if (source === "manual") return "manuell";
  if (source.startsWith("pdf:")) return source.slice(4);
  return source;
};

export default async function ProfilPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const user = await requireExistingUser();
  const [profile, races, connections, memory, mfa] = await Promise.all([
    getAthleteProfile(user.sub),
    getRaces(user.sub),
    getConnections(user.sub),
    getMemoryEntries(user.sub),
    // Der zweite Faktor: hier bewusst die vollstaendige Lage (inkl.
    // Faktorenliste), nicht die billige Gate-Pruefung — die Karte muss zeigen
    // koennen, wie viele Faktoren es gibt.
    (await import("@/lib/supabase/mfa")).mfaLage(),
  ]);
  const { error, saved } = await searchParams;
  const { isCustom: hasCustomPlan, source: customPlanSource, currentPhase: phase } = await ladePlanSicht(user.sub, profile);
  // Anzeige-Phase: in der Deloadwoche gilt dieselbe Regel wie im Prompt,
  // sonst stuende "Deloadwoche" direkt ueber "70-80 % Volumen".
  const anzeigePhase = phasenAnzeige(profile, phase);
  const hasMessenger = connections.some((c) => c.provider === "telegram" || c.provider === "whatsapp");
  const cocktail = getCocktail(profile.sport, profile.level);
  const today = todayIsoZurich();
  // Ortsdatum des Athleten, nicht das Serverdatum: morningBriefingLastSentDate
  // wird in SEINER Zone geschrieben, ein UTC-Vergleich waere zwischen
  // Mitternacht und 02 Uhr Sommerzeit einen Tag daneben.
  const lage = briefingLage(
    {
      aktiv: profile.morningBriefingEnabled,
      datum: profile.morningBriefingLastSentDate,
      reserviertSeit: profile.morningBriefingClaimedAt,
      lauf: profile.proactiveLastRun,
    },
    todayIsoIn(profile.timezone),
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Dein Profil</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Sportart und Level bestimmen, wie dein Coach Zonen, Trainingsinhalte, Tapering und Ernährung
          herleitet — basierend auf dem{" "}
          <Link href="/framework" className="underline hover:text-emerald-600 dark:hover:text-emerald-400">
            Trainings-Wissenschafts-Framework
          </Link>
          .
        </p>
      </header>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400">
          {/* Kein zweiter Decode — siehe app/verbindungen/page.tsx. */}
          {error
            .split(" | ")
            .map((line, i) => (
              <p key={i}>⚠️ {line}</p>
            ))}
        </div>
      )}
      {saved && !error && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
          ✓ Gespeichert.
        </div>
      )}

      <form action={updateProfile} className="space-y-6">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Sportart
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SPORTS.map((s) => (
              <label
                key={s.id}
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-zinc-200 p-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
              >
                <input
                  type="radio"
                  name="sport"
                  value={s.id}
                  defaultChecked={s.id === profile.sport}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  {s.label}
                  {s.evidenceNote && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">•</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Level</legend>
          <div className="space-y-2">
            {LEVELS.map((l) => (
              <label
                key={l.id}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 p-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
              >
                <input
                  type="radio"
                  name="level"
                  value={l.id}
                  defaultChecked={l.id === profile.level}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  <span className="font-medium">{l.label}</span>
                  <span className="block text-xs text-zinc-500">{l.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Über dich
          </legend>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Saisonziel</label>
            <input
              name="goal"
              defaultValue={profile.goal}
              placeholder="z.B. 10 km unter 55 Minuten bis Ende September"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-500">Wohnort (für Wetter)</label>
              <input
                name="city"
                defaultValue={profile.city}
                placeholder="Zürich"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-500">Zeitzone (für Uhrzeit &amp; Morgennachricht)</label>
              <input
                name="timezone"
                defaultValue={profile.timezone}
                placeholder="Europe/Zurich"
                list="zeitzonen"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
              <datalist id="zeitzonen">
                <option value="Europe/Zurich" />
                <option value="Europe/Berlin" />
                <option value="Europe/London" />
                <option value="America/New_York" />
                <option value="America/Los_Angeles" />
                <option value="Asia/Tokyo" />
                <option value="Australia/Sydney" />
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-500">Wochenbudget (Stunden)</label>
              <input
                name="weeklyGoalHours"
                type="number"
                min={0}
                step={0.5}
                defaultValue={profile.weeklyGoalHours ?? ""}
                placeholder="leer = Coach bestimmt"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
              />
              <p className="mt-1 text-[11px] text-zinc-400">Leer lassen, wenn der Coach das Volumen selbst bestimmen soll.</p>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Hybrid-Training — weitere Sportarten neben der Hauptsportart</label>
            <div className="flex flex-wrap gap-3">
              {SPORTS.filter((s) => s.id !== profile.sport).map((s) => (
                <label key={s.id} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    name="secondarySports"
                    value={s.id}
                    defaultChecked={profile.secondarySports.includes(s.id)}
                    className="accent-[var(--brand)]"
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Rahmenbedingungen (optional)</label>
            <textarea
              name="constraints"
              defaultValue={profile.constraints}
              rows={2}
              placeholder="z.B. Bürojob, wenig Zeit unter der Woche, Knie war früher empfindlich"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Vorlieben (optional)</label>
            <textarea
              name="preferences"
              defaultValue={profile.preferences}
              rows={2}
              placeholder="z.B. lieber abends, keine Intervalle auf der Bahn"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          {/* Wie der Coach auftritt — Ton, nicht Training.
              Radios statt Knöpfe: funktioniert ohne Client-JavaScript und
              speichert mit demselben Absenden wie der Rest des Formulars. */}
          <fieldset>
            <legend className="mb-1 text-xs text-zinc-500">Wie der Coach mit dir redet</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {COACH_STIL_ANZEIGE.map((s) => (
                <label
                  key={s.id}
                  className="flex cursor-pointer flex-col gap-1 rounded-xl border border-zinc-200 p-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="coachStyle"
                      value={s.id}
                      defaultChecked={s.id === profile.coachStyle}
                      className="accent-emerald-600"
                    />
                    <span className="font-medium">{s.name}</span>
                  </span>
                  <span className="text-xs text-zinc-500">{s.beschreibung}</span>
                </label>
              ))}
            </div>
            {/* Die wichtigste Zeile der ganzen Karte: sie sagt, was NICHT
                passiert. Ohne sie liest sich die Auswahl wie eine
                Trainingseinstellung — und genau das ist sie nicht. */}
            <p className="mt-2 text-xs text-zinc-500">
              Das ändert nur den Ton. Dein Trainingsplan und alles, was der Coach entscheidet, bleibt
              gleich — bei denselben Daten bekommst du dieselbe Empfehlung.
            </p>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-xs text-zinc-500">Wie ausführlich</legend>
            <div className="flex flex-wrap gap-2">
              {REPLY_LENGTH_ANZEIGE.map((l) => (
                <label
                  key={l.id}
                  className="cursor-pointer rounded-full border border-zinc-200 px-4 py-1.5 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
                >
                  <input
                    type="radio"
                    name="replyLength"
                    value={l.id}
                    defaultChecked={l.id === profile.replyLength}
                    className="mr-2 accent-emerald-600"
                  />
                  {l.name}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Gilt auch für die Nachrichten, die der Coach von sich aus schickt. Du kannst es ihm
              jederzeit im Chat sagen — „fass dich kürzer“ reicht.
            </p>
          </fieldset>

          {/* Die vierte Achse, und die einzige, die das Training berührt.
              Sie steht bewusst UNTER den beiden Ton-Reglern und mit eigener
              Erklärung: wer sie neben „wie der Coach redet" liest, hält sie
              sonst für dasselbe. */}
          <fieldset>
            <legend className="mb-1 text-xs text-zinc-500">Wie hart du trainieren willst</legend>
            <div className="flex flex-wrap gap-2">
              {TRAINING_APPROACH_ANZEIGE.map((a) => (
                <label
                  key={a.id}
                  className="flex cursor-pointer flex-col gap-0.5 rounded-xl border border-zinc-200 px-4 py-2 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 dark:border-zinc-800 dark:has-[:checked]:bg-emerald-950/40"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="trainingApproach"
                      value={a.id}
                      defaultChecked={a.id === profile.trainingApproach}
                      className="accent-emerald-600"
                    />
                    <span className="font-medium">{a.name}</span>
                  </span>
                  <span className="text-xs text-zinc-500">{a.beschreibung}</span>
                </label>
              ))}
            </div>
            {/* Das Gegenstück zum Satz bei den Charakteren — hier ist die
                Aussage aber die umgekehrte: es ändert sehr wohl etwas, nur
                eben nicht die Sicherheitsgrenzen. Ohne diese Zeile liest sich
                „Maximal" als Schalter, der die Überlastungserkennung abstellt. */}
            <p className="mt-2 text-xs text-zinc-500">
              Das verschiebt, wo im möglichen Bereich dein Training liegt — nicht die Grenzen
              selbst. Zeigen deine Werte Überlastung, wird auch auf „Maximal“ reduziert. Dein Plan
              zieht beim nächsten Aufbau nach; sag es dem Coach im Chat, wenn es sofort gelten soll.
            </p>
          </fieldset>
        </fieldset>

        <button
          type="submit"
          className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Übernehmen
        </button>
      </form>

      <section className="rounded-2xl border border-surface-border bg-surface p-5">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Was der Coach über dich weiss
        </h2>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          Sein Gedächtnis — einzelne Einträge, die du jederzeit ergänzen oder einzeln wieder löschen
          kannst.
        </p>

        {/* Die Roh-Einträge sind lang (v.a. eingelesene PDFs) und schoben alles
            Bearbeitbare weit nach unten. Deshalb eingeklappt: natives
            <details>, damit es ohne Client-JavaScript funktioniert (diese
            Seite ist eine Server-Komponente). Der Coach nutzt im Chat ohnehin
            nur noch die verdichtete Fassung (lib/brain.ts) — diese Liste
            dient der Nachvollziehbarkeit und dem gezielten Löschen. */}
        {memory.length > 0 ? (
          <details className="mb-4 rounded-xl border border-surface-border bg-background">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm text-zinc-600 marker:text-zinc-400 dark:text-zinc-400">
              {memory.length} gespeicherte {memory.length === 1 ? "Notiz" : "Notizen"} anzeigen
            </summary>
            <ul className="space-y-2 border-t border-surface-border p-3">
              {memory.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-surface-border bg-surface p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                      {sourceLabel(m.source)} · {new Date(m.createdAt).toLocaleDateString("de-CH")}
                    </p>
                    <p className="whitespace-pre-wrap text-xs text-zinc-600 dark:text-zinc-400">{m.content}</p>
                  </div>
                  <form action={deleteMemoryEntryAction.bind(null, m.id)}>
                    <button
                      type="submit"
                      className="shrink-0 text-xs text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                      aria-label="Eintrag löschen"
                    >
                      Löschen
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="mb-4 text-sm text-zinc-400">Noch nichts hinterlegt.</p>
        )}

        {/* R-35: das Wochenskelett ist eine dauerhafte Vereinbarung — der Athlet
            muss sehen, was gilt, sonst ist "gilt bis du es aenderst" eine
            Behauptung. Bewusst nur ANZEIGEN und AUFHEBEN: geaendert wird im
            Chat, weil eine Struktur ausgehandelt wird (Session 38, Nutzer
            woertlich: "einfacher und besser, wenn wir das direkt ueber den
            chat loesen"). */}
        {profile.trainingSkeleton && (
          <details className="mb-4 rounded-xl border border-surface-border bg-background">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm text-zinc-600 marker:text-zinc-400 dark:text-zinc-400">
              Dein festes Wochenskelett ({profile.trainingSkeleton.eintraege.length} Tage)
            </summary>
            <div className="border-t border-surface-border p-3">
              <p className="mb-2 text-[11px] text-zinc-400">
                Gilt dauerhaft für jede Wochenplanung — auch für weit entfernte Wochen — bis du es
                änderst. Vereinbart am{" "}
                {new Date(profile.trainingSkeleton.gesetztAm).toLocaleDateString("de-CH")}.
              </p>
              <ul className="mb-3 space-y-1 text-sm">
                {profile.trainingSkeleton.eintraege.map((e, i) => (
                  <li key={`${e.tag}-${e.slot ?? "tag"}-${i}`} className="flex gap-2">
                    <span className="w-16 shrink-0 font-medium">
                      {e.tag}
                      {e.slot === "am" ? " früh" : e.slot === "pm" ? " spät" : ""}
                    </span>
                    <span className="text-zinc-600 dark:text-zinc-400">
                      {ROLLEN_TEXT[e.rolle]}
                      {e.hinweis ? ` — ${e.hinweis}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mb-2 text-[11px] text-zinc-400">
                Wie hart eine Schlüsseleinheit ausfällt, entscheidet die jeweilige Zykluswoche — das
                Skelett legt nur fest, welcher Tag sie trägt. Ändern kannst du es im Chat &mdash; zum
                Beispiel &bdquo;Do ist ab jetzt frei&ldquo;.
              </p>
              <form action={clearTrainingSkeleton}>
                
                <SubmitButton className="text-xs text-zinc-500 underline" pendingText="Wird aufgehoben…">
                  Skelett aufheben
                </SubmitButton>
              </form>
            </div>
          </details>
        )}

        <form action={submitAthleteKnowledgeAction} className="space-y-3">
          <input type="hidden" name="returnTo" value="/profil" />
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Etwas ergänzen (optional)</label>
            <textarea
              name="trainingHistoryText"
              rows={3}
              placeholder="z.B. Ich habe jetzt eine 10-km-Anmeldung, will ab jetzt strukturierter trainieren…"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">
              Oder Unterlagen als PDF hochladen (optional, mehrere möglich, kein Zeichenlimit — wird
              vollständig gelesen)
            </label>
            <input
              type="file"
              name="historyFile"
              accept="application/pdf"
              multiple
              className="block w-full text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-foreground hover:file:opacity-90 dark:text-zinc-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Anweisungen an den Coach (optional)</label>
            <textarea
              name="methodologyPreference"
              defaultValue={profile.methodologyPreference}
              rows={2}
              placeholder="z.B. Am liebsten polarisiert, dazu 1-2x/Woche Velo statt zusätzlichem Laufen. Dienstags/donnerstags Fussballtraining."
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
            />
            <p className="mt-1 text-xs text-zinc-500">
              Was hier steht, hat Vorrang vor dem eingestellten Auftreten — es ist die konkretere Anweisung.
            </p>
          </div>

          <SubmitButton
            pendingText="Wird gespeichert…"
            className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90 disabled:opacity-60"
          >
            Speichern
          </SubmitButton>
        </form>

        <div className="mt-4 border-t border-surface-border pt-4">
          <p className="mb-2 text-xs text-zinc-500">
            Willst du, dass der Coach dich komplett neu kennenlernt?
          </p>
          <ResetCoachButton action={resetCoachKnowledgeAction} />
        </div>
      </section>

      {/* Passwort wechseln, andere Geraete abmelden, Konto loeschen — alle drei
          gab es bis hierher nicht. Bewusst NACH dem Coach-Zuruecksetzen: das
          hier sind Kontosachen, keine Trainingssachen. */}
      <MfaPanel lage={mfa} pflicht={profile.role === "admin"} />

      <KontoPanel email={user.email} />

      <details className="rounded-2xl border border-surface-border bg-surface p-5">
        <summary className="mb-1 cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Phasenplan
        </summary>
        {hasCustomPlan ? (
          <>
            <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
              Dein Coach folgt aktuell einem individuellen Plan
              {customPlanSource ? ` aus ${customPlanSource}` : ""} statt dem generierten Standardplan.
            </p>
            <form action={clearCustomPlanAction}>
              <button
                type="submit"
                className="rounded-full border border-zinc-300 px-4 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Zurück zum generierten Standard-Plan
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
              Hast du einen fertigen Trainingsplan (z.B. von einem bisherigen Coach) als PDF? Egal ob mit
              exakten Terminen oder nur Phasen/Prinzipien beschrieben — dein Coach leitet daraus einen
              konkreten Plan ab und richtet sich danach statt einen eigenen Standardplan zu generieren.
              Kann ein paar Sekunden dauern.
            </p>
            <form action={submitAthleteKnowledgeAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="returnTo" value="/profil" />
              <input
                type="file"
                name="phasePlanFile"
                accept="application/pdf"
                className="text-sm text-zinc-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-foreground hover:file:opacity-90 dark:text-zinc-400"
              />
              <SubmitButton
                pendingText="Wird verarbeitet…"
                className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90 disabled:opacity-60"
              >
                Hochladen
              </SubmitButton>
            </form>
          </>
        )}
      </details>

      <details className="rounded-2xl border border-surface-border bg-surface p-5">
        <summary className="mb-1 cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Proaktives Morgen-Briefing
        </summary>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          Statt selbst auf dem Dashboard nachzuschauen: der Coach schickt dir jeden Morgen von sich aus
          eine kurze Nachricht — gestriges Training eingeordnet, heutige Empfehlung, Wetter. Verschickt
          wird sie, sobald deine Uhr den Schlaf der Nacht fertig gemeldet hat, du also sicher wach bist.
          Die Uhrzeit unten ist eine <strong>Untergrenze</strong>: bist du früher wach, wartet der Coach
          trotzdem bis dahin. Lässt du das Feld leer, kommt die Nachricht direkt nach dem Aufwachen.
          {/* Das Briefing braucht KEINEN Messenger. lib/deliver.ts stellt es
              sonst ueber den Coach-Chat zu (kanal: "web"), und die Einstellung
              steht per Schema-Vorgabe auf AN. Das ganze Formular war fuer
              diese Athleten trotzdem deaktiviert: sie bekamen die Nachricht,
              konnten sie aber weder abschalten noch terminieren — und lasen
              daneben, dass sie dafuer Telegram braeuchten. */}
          {!hasMessenger && (
            <>
              {" "}
              Ohne{" "}
              <a href="/verbindungen" className="text-brand underline">
                Telegram oder WhatsApp
              </a>{" "}
              steht sie nur hier im Coach-Chat.
            </>
          )}
        </p>
        <form action={updateMorningBriefingAction} className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="morningBriefingEnabled"
              defaultChecked={profile.morningBriefingEnabled}
              className="accent-brand"
            />
            Aktivieren
          </label>
          <label className="flex items-center gap-2 text-zinc-500">
            Frühestens ab
            <input
              type="time"
              name="morningBriefingTime"
              defaultValue={profile.morningBriefingTime}
              className="rounded-lg border border-surface-border bg-background px-2 py-1"
            />
          </label>
          <p className="text-xs text-zinc-400">
            Ohne Uhrzeit melde ich mich, sobald deine Uhr zeigt, dass du seit etwa 20 Minuten auf den
            Beinen bist — nachts nie (kurzes Aufwachen zählt nicht als Aufstehen).
          </p>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90"
            >
              Speichern
            </button>
            {profile.morningBriefingTime && (
              <button
                type="submit"
                name="clearMorningTime"
                value="1"
                className="rounded-full border border-surface-border px-4 py-1.5 text-xs font-medium text-zinc-600 hover:bg-surface dark:text-zinc-300"
              >
                Uhrzeit löschen — direkt nach dem Aufstehen
              </button>
            )}
          </div>
        </form>

        {/* ── ZYKLUSDATEN: EIGENE, AUSDRUECKLICHE EINWILLIGUNG ──────────────
            Art. 9 DSGVO. Eine besondere Kategorie darf nicht in einer
            allgemeinen Zustimmung mitlaufen und nicht als Nebenwirkung einer
            anderen Einstellung entstehen — deshalb ein eigener Schalter mit
            eigenem Text, statt einer Zeile im grossen Profil-Formular.

            Der Text sagt ausdruecklich, WOFUER die Daten verwendet werden und
            wofuer NICHT. "Wir speichern das mal" ohne benannten Zweck waere
            weder zulaessig noch ehrlich. */}
        <div className="mt-6 rounded-xl border border-surface-border p-4">
          <h3 className="text-sm font-medium">Zyklusdaten</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Eine ausbleibende Periode ist das bekannteste Warnzeichen für zu geringe
            Energieverfügbarkeit (RED-S) — der IOC-Konsens, auf dem unser Ernährungs-Screening
            beruht, stellt sie ins Zentrum. Wenn du magst, beziehe ich sie als <em>eines</em> von
            mehreren Signalen mit ein.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            <strong>Was ich damit NICHT mache:</strong> dein Training nach Zyklusphase steuern. Dazu
            steht in unserem Trainingswissenschafts-Dokument nichts, und die Studienlage ist
            umstritten — ich würde mir die Regel also ausdenken. Das tue ich hier nicht.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Das sind besonders geschützte Gesundheitsdaten. Solange du hier nicht zustimmst, werden
            sie <strong>verworfen</strong> statt gespeichert — auch wenn deine App sie schickt. Mit
            deiner Zustimmung laufen alle deine Coach-Anfragen zusätzlich über <strong>einen
            festen</strong> KI-Anbieter statt über eine wechselnde Liste; das kostet gelegentlich
            einen Versuch mehr, macht den Empfänger dafür vorhersehbar. Ein Widerruf{" "}
            <strong>löscht</strong> die Daten, er blendet sie nicht nur aus.
          </p>
          <form action={updateZyklusEinwilligungAction} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="cycleConsent"
                defaultChecked={Boolean(profile.cycleConsentAt)}
                className="accent-brand"
              />
              Zyklusdaten einbeziehen
            </label>
            <button
              type="submit"
              className="rounded-full bg-brand px-4 py-1.5 text-xs font-medium text-brand-foreground hover:opacity-90"
            >
              Speichern
            </button>
            {profile.cycleConsentAt && (
              <span className="text-xs text-zinc-400">
                Erteilt am {new Date(profile.cycleConsentAt).toLocaleDateString("de-CH")}
              </span>
            )}
          </form>
        </div>
        {/* ── DER ZUSTAND, NICHT NUR DIE EINSTELLUNG ────────────────────────
            Diesen Abschnitt gab es nur als Formular: Schalter, Uhrzeit,
            Speichern. Ob die Nachricht heute tatsaechlich kam — und wenn
            nein, warum nicht — stand ausschliesslich auf /admin, und dorthin
            kommt genau ein Konto. Fuer alle anderen war "keine Nachricht"
            ununterscheidbar von "der Coach hatte nichts zu sagen".

            Dieselbe Ableitung wie auf /admin (lib/briefingLage.ts), damit die
            beiden Seiten nicht auseinanderlaufen koennen. */}
        <p className="mt-3 border-t border-surface-border pt-3 text-sm">
          <span className="text-zinc-500">Heute: </span>
          <span className={tonKlasse(lage.ton)}>{lage.text}</span>
        </p>
      </details>

      <details className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <summary className="mb-3 cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Was das für dich bedeutet
        </summary>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-zinc-500">Aktuelle Zyklus-Phase</dt>
            {/* Der Zusatz auch hier: ohne ihn stuende "HIT-Block" ueber
                "Volumen um 30-35 % senken" — richtig, aber unverstaendlich.
                Dashboard und /plan zeigen ihn neben der Sportart. */}
            <dd className="font-medium">
              {anzeigePhase.label}
              {zyklusAnzeige(profile)}
            </dd>
            <dd className="text-xs text-zinc-500">{anzeigePhase.focus}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Primärer Test (KPI)</dt>
            <dd className="font-medium">{cocktail.kpi}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">LIT-Fokus</dt>
            <dd className="font-medium">{cocktail.lit}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">HIT-Fokus</dt>
            <dd className="font-medium">{cocktail.hit}</dd>
          </div>
          {hasStrengthSlot(profile.sport) && (
            <div className="sm:col-span-2">
              <dt className="text-zinc-500">Kraft-Slot</dt>
              <dd className="font-medium">
                {profile.level === "einsteiger"
                  ? "1–2×/Woche Eigengewicht/GPP, Bewegungsqualität vor Last"
                  : "2×/Woche Maximalkraft (3–6 Wdh.), nicht direkt vor der HIT-Einheit"}
              </dd>
            </div>
          )}
        </dl>
      </details>

      {races.length > 0 && (
        <details className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <summary className="mb-3 cursor-pointer select-none text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Saisonkalender — A-B-C-Wettkämpfe ({races.length})
          </summary>
          <ul className="space-y-2">
            {races.map((r) => {
              const { days, taper } = raceStatus(r, profile.level, today);
              return (
                <li key={r.id} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${priorityStyle[r.priority]}`}>
                        {r.priority}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500">
                      {r.date} · in {days} Tagen{taper.phase !== "keiner" ? ` · ${taper.note}` : ""}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}

