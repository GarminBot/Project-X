/**
 * /freunde — Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md).
 *
 * Der groesste Hebel auf "wird trainiert" ist sozial: ein fester Termin mit
 * einer zweiten Person. Diese Seite ist der Ort dafuer — Einladungslink,
 * Freundesliste, wann man koennte, die anstehenden Verabredungen mit dem
 * Eigen-Check, und die Runclubs, bei denen man dabei ist.
 *
 * DIE DATEN KOMMEN VON EINER STELLE: die anstehenden Termine sind das
 * Overlay der Plansicht (ladePlanSicht, dieselbe wie /plan und Coach) — hier
 * wird nichts ein zweites Mal aufgeloest.
 */

import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { ladePlanSicht } from "@/lib/plan";
import { loadOverloadVerdict } from "@/lib/overload";
import { todayIsoIn } from "@/lib/time";
import { eigenChecks, meinPartnerLink, partnerLink } from "@/lib/partner";
import { ladePartnerschaften, ladeVerfuegbarkeit, MAX_FREUNDE } from "@/lib/partnerRepo";
import { ladeMitgliedschaften, ladeRunclubs } from "@/lib/runclubRepo";
import { GEMEINSAM_TYP_LABEL, STATUS_LABEL, tagLabel, terminKennzahlen, terminTitel } from "@/lib/partnerTermine";
import { EMPFEHLUNG_LABEL } from "@/lib/partnerCheck";
import { wochentageText } from "@/lib/tagesbloecke";
import {
  addVerfuegbarkeitAction,
  deleteVerfuegbarkeitAction,
  entfernePartnerAction,
  erneuerePartnerLinkAction,
  setzeStatusAction,
} from "@/lib/partnerActions";
import LinkTeilen from "@/components/freunde/LinkTeilen";
import WochentagWahl from "@/components/freunde/WochentagWahl";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Freunde" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

function zeitSpanne(z: { startTime: string | null; endTime: string | null }): string {
  return z.startTime && z.endTime ? `${z.startTime}–${z.endTime}` : "ganztägig";
}

export default async function FreundeSeite({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string; link?: string; entfernt?: string; status?: string }>;
}) {
  const user = await requireExistingUser();
  const { fehler, link, entfernt, status } = await searchParams;
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);

  const [einladung, { aktive, beendete }, verfuegbarkeit, sicht, ueberlastung, clubs, mitglied] = await Promise.all([
    meinPartnerLink(user.sub),
    ladePartnerschaften(user.sub),
    ladeVerfuegbarkeit(user.sub),
    ladePlanSicht(user.sub, profile),
    loadOverloadVerdict(user.sub, profile.performanceSettings, heute, profile.sourcePriority, profile.sex).catch(() => null),
    ladeRunclubs({ nurAktive: true }),
    ladeMitgliedschaften(user.sub),
  ]);
  const allgemein = verfuegbarkeit.filter((z) => !z.partnerschaftId);
  const checks = eigenChecks(sicht, ueberlastung, heute);
  const verabredungen = checks.filter((c) => c.termin.art === "partner");
  const clubTermine = checks.filter((c) => c.termin.art === "runclub");
  const meineClubs = clubs.filter((c) => mitglied.includes(c.id));
  const nameVon = new Map(aktive.map((p) => [p.id, p.partnerName]));

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          Zusammen trainieren
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Füg einen Freund hinzu, gebt beide an, wann ihr könntet — und Sniixx zeigt euch, an welchen Tagen ein gemeinsames
          Training passt, ohne dass einer seinen Plan verbiegt. Gleicher Termin, gleiche Struktur, eigene Intensität.
        </p>
      </header>

      {(fehler || link === "neu" || entfernt === "1" || status) && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {link === "neu" && <Hinweis>Neuer Link erzeugt — der alte gilt nicht mehr.</Hinweis>}
          {entfernt === "1" && <Hinweis>Freund entfernt. Künftige Verabredungen sind damit verfallen.</Hinweis>}
          {status && <Hinweis>Status gesetzt: {STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}.</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Freund einladen</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Schick den Link deinem Freund — per WhatsApp oder wie du willst. Er gilt einmal; sobald er angenommen ist,
            entsteht hier ein neuer. Sniixx verschickt selbst nichts.
          </p>
        </div>
        <LinkTeilen link={partnerLink(einladung.code)} vonName={einladung.vonName} />
        <form action={erneuerePartnerLinkAction}>
          <button type="submit" className={STILL}>
            Link erneuern (alter Link wird ungültig)
          </button>
        </form>
      </section>

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Deine Freunde</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Auf dem Profil eines Freundes siehst du, welche Tage passen, gibst an, wann du für ihn Zeit hast, und legst
            Verabredungen an. Dein Freund sieht nie deinen Plan — nur, ob der Tag passt.
          </p>
        </div>
        {aktive.length === 0 && beendete.length === 0 ? (
          <p className="text-[14px] text-muted">Noch niemand — teil den Link oben.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {aktive.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <Link href={`/freunde/${p.id}`} className="text-[15px] font-medium text-ink underline decoration-dotted underline-offset-4 hover:text-brand">
                  {p.partnerName}
                </Link>
                <span className="text-[12.5px] text-faint">
                  seit {tagLabel(p.seit.toISOString().slice(0, 10))}
                  {p.eingeladenVon === user.sub ? " · von dir eingeladen" : " · hat dich eingeladen"}
                </span>
              </li>
            ))}
            {beendete.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span className="text-[15px] text-muted line-through decoration-hairline">{p.partnerName}</span>
                <span className="flex items-baseline gap-3 text-[12.5px] text-faint">
                  nicht mehr verfügbar
                  <form action={entfernePartnerAction}>
                    <input type="hidden" name="partnerschaftId" value={p.id} />
                    <button type="submit" className={STILL}>
                      wegklicken
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        )}
        {aktive.length >= MAX_FREUNDE && (
          <p className="text-[13px] text-muted">Du hast {MAX_FREUNDE} Trainingspartner — mehr vergleicht die Seite nicht.</p>
        )}
      </section>

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Wann du könntest</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Gilt für alle Freunde — auf dem Profil eines Freundes kannst du es für ihn anders angeben. Verglichen wird
            <strong className="font-medium text-ink"> nur an Tagen, die ihr beide anbietet</strong>; was du hier nicht angibst,
            wird über dich auch nicht ausgewertet.
          </p>
        </div>
        {allgemein.length > 0 && (
          <ul className="divide-y divide-hairline">
            {allgemein.map((z) => (
              <li key={z.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="text-[14px] text-ink">
                  {wochentageText(z.weekdays)} <span className="tnum text-muted">· {zeitSpanne(z)}</span>
                </span>
                <form action={deleteVerfuegbarkeitAction}>
                  <input type="hidden" name="id" value={z.id} />
                  <input type="hidden" name="zurueck" value="/freunde" />
                  <button type="submit" className={STILL}>
                    entfernen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addVerfuegbarkeitAction} className="space-y-3 rounded-xl border border-hairline p-4">
          <input type="hidden" name="zurueck" value="/freunde" />
          <div>
            <span className="mb-1.5 block text-[11.5px] text-muted">Wochentage</span>
            <WochentagWahl />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">von (optional)</span>
              <input name="von" type="time" className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">bis (optional)</span>
              <input name="bis" type="time" className={eingabe} />
            </label>
            <div className="flex items-end">
              <SubmitButton className={LEISE} pendingText="Speichere…">
                Hinzufügen
              </SubmitButton>
            </div>
          </div>
          <p className="text-[12px] text-faint">Ohne Uhrzeiten gilt der ganze Tag.</p>
        </form>
      </section>

      <section className="rise rise-5 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Verabredungen</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Was in den nächsten vier Wochen ansteht. Passt ein Termin nicht mehr zu deinem Plan oder deinem Zustand, sagt
            es dir die Zeile — dann entscheidest du: halten, kleiner, absagen. Dein Freund erfährt nur den Status.
          </p>
        </div>
        {verabredungen.length === 0 ? (
          <p className="text-[14px] text-muted">Keine Verabredung geplant. Auf dem Profil eines Freundes siehst du, welche Tage passen.</p>
        ) : (
          <ul className="space-y-3">
            {verabredungen.map(({ termin: t, check }) => (
              <li key={`${t.id}-${t.datum}`} className="rounded-xl border border-hairline p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="text-[15px] font-medium text-ink">
                    {tagLabel(t.datum)} · {terminTitel(t)}
                  </span>
                  <span className="tnum text-[13px] text-muted">{terminKennzahlen(t)}</span>
                </div>
                <p className="mt-1 text-[12.5px] text-faint">
                  {t.wiederkehrend ? "wiederkehrend · " : ""}
                  Status: {STATUS_LABEL[t.status]}
                  {t.statusVon && t.statusVon !== user.sub ? ` (von ${nameVon.get(t.quelleId) ?? "deinem Freund"})` : ""}
                </p>
                {check.grund && (
                  <p className={`mt-2 border-l-2 pl-3 text-[13px] leading-relaxed ${check.konflikt ? "border-amber-500/70 text-ink" : "border-brand/60 text-muted"}`}>
                    {check.grund}
                    {check.konflikt ? ` Empfohlen: ${EMPFEHLUNG_LABEL[check.empfehlung]}.` : ""}
                  </p>
                )}
                {t.status === "offen" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(["gehalten", "kleiner", "abgesagt"] as const).map((s) => (
                      <form key={s} action={setzeStatusAction}>
                        <input type="hidden" name="partnerschaftId" value={t.quelleId} />
                        <input type="hidden" name="verabredungId" value={t.id} />
                        <input type="hidden" name="datum" value={t.datum} />
                        <input type="hidden" name="status" value={s} />
                        <input type="hidden" name="zurueck" value="/freunde" />
                        <button type="submit" className={`${LEISE} ${s === "abgesagt" ? "text-rose-600 dark:text-rose-400" : ""}`}>
                          {s === "gehalten" ? "halten" : s === "kleiner" ? "halten, aber kleiner" : "absagen"}
                        </button>
                      </form>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rise rise-6 space-y-4 border-t border-hairline pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Runclubs</h2>
          <Link href="/runclubs" className={STILL}>
            Alle Runclubs
          </Link>
        </div>
        {meineClubs.length === 0 ? (
          <p className="text-[14px] text-muted">
            Du bist in keinem Club. {clubs.length > 0 ? `${clubs.length} ${clubs.length === 1 ? "Club wartet" : "Clubs warten"} — ohne Einladung, einfach beitreten.` : "Sobald der Betreiber einen anlegt, steht er hier."}
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {meineClubs.map((c) => {
              const naechste = clubTermine.filter((x) => x.termin.quelleId === c.id).slice(0, 2);
              return (
                <li key={c.id} className="py-2.5">
                  <Link href={`/runclubs/${c.id}`} className="text-[15px] font-medium text-ink underline decoration-dotted underline-offset-4 hover:text-brand">
                    {c.name}
                  </Link>
                  {naechste.length > 0 && (
                    <p className="mt-0.5 text-[12.5px] text-muted">
                      {naechste
                        .map(({ termin: t }) => `${tagLabel(t.datum)}${t.startTime ? ` ${t.startTime}` : ""} ${t.titel} (${GEMEINSAM_TYP_LABEL[t.typ]})`)
                        .join(" · ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
