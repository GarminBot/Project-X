/**
 * /freunde — Trainingspartner (AUFTRAG-TRAININGSPARTNER.md).
 *
 * Der groesste Hebel auf "wird trainiert" ist sozial: ein fester Termin mit
 * einer zweiten Person. Die Seite beantwortet drei Fragen auf einen Blick:
 * Wer ist mein Partner (und hat er angenommen)? Wann koennten wir — beide?
 * Und welcher Tag passt als naechster?
 *
 * DIE DATEN KOMMEN VON EINER STELLE: die anstehenden Termine sind das
 * Overlay der Plansicht (ladePlanSicht, dieselbe wie /plan und Coach), der
 * Vergleich laeuft ueber vergleicheMitPartner — hier wird nichts ein zweites
 * Mal aufgeloest.
 */

import Link from "next/link";
import { istAdmin, requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { ladePlanSicht } from "@/lib/plan";
import { loadOverloadVerdict } from "@/lib/overload";
import { todayIsoIn } from "@/lib/time";
import {
  PLAN_STAND_TEXT,
  eigenChecks,
  fensterText,
  meinPartnerLink,
  nachEignung,
  partnerLink,
  planStand,
  vergleicheMitPartner,
} from "@/lib/partner";
import { ladePartnerschaften, ladeVerfuegbarkeit, MAX_FREUNDE } from "@/lib/partnerRepo";
import { STATUS_LABEL, tagLabel, terminKennzahlen, terminTitel } from "@/lib/partnerTermine";
import { URTEIL_LABEL } from "@/lib/partnerMatch";
import { EMPFEHLUNG_LABEL } from "@/lib/partnerCheck";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";
import { entfernePartnerAction, erneuerePartnerLinkAction, setzeStatusAction, setzeVerfuegbarkeitAction } from "@/lib/partnerActions";
import LinkTeilen from "@/components/freunde/LinkTeilen";
import WochentagWahl from "@/components/freunde/WochentagWahl";
import WochenLeiste from "@/components/freunde/WochenLeiste";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Freunde" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

const URTEIL_PILLE: Record<string, string> = {
  passt: "border-brand/40 bg-brand/10 text-brand",
  knapp: "border-brand/40 bg-brand/10 text-brand",
  umplanen: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  offen: "border-hairline text-muted",
};

export default async function FreundeSeite({
  searchParams,
}: {
  searchParams: Promise<{ fehler?: string; link?: string; entfernt?: string; status?: string; verfuegbarkeit?: string }>;
}) {
  const user = await requireExistingUser();
  const { fehler, link, entfernt, status, verfuegbarkeit } = await searchParams;
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);

  const [einladung, { aktive, beendete }, zeilen, sicht, ueberlastung, admin] = await Promise.all([
    meinPartnerLink(user.sub),
    ladePartnerschaften(user.sub),
    ladeVerfuegbarkeit(user.sub),
    ladePlanSicht(user.sub, profile),
    loadOverloadVerdict(user.sub, profile.performanceSettings, heute, profile.sourcePriority, profile.sex).catch(() => null),
    istAdmin(),
  ]);
  const allgemein = zeilen.filter((z) => !z.partnerschaftId);
  const meineFenster = allgemein.map((z) => ({ weekdays: z.weekdays, startTime: z.startTime, endTime: z.endTime }));
  // Je Freund der Vergleich — serverseitig, nur das Ergebnis (E1).
  const vergleiche = await Promise.all(aktive.map((p) => vergleicheMitPartner(user.sub, p.id)));
  const verabredungen = eigenChecks(sicht, ueberlastung, heute).filter((c) => c.termin.art === "partner");
  const nameVon = new Map(aktive.map((p) => [p.id, p.partnerName]));
  // Fuer planStand: ist die Anpassung an eine Verabredung noch im Gang?
  const jetzt = new Date();
  const keineFreunde = aktive.length === 0 && beendete.length === 0;

  const einladungsBlock = (
    <div className="space-y-3">
      <LinkTeilen link={partnerLink(einladung.code)} vonName={einladung.vonName} />
      {/* div, nicht p: ein <form> darf in HTML nicht in einem <p> stehen (Hydrierungsfehler). */}
      <div className="text-[12.5px] text-faint">
        Der Link gilt einmal; sobald er angenommen ist, entsteht hier ein neuer. Sniixx verschickt selbst nichts.{" "}
        <form action={erneuerePartnerLinkAction} className="inline">
          <button type="submit" className={STILL}>
            Link erneuern
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          Zusammen trainieren
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Ihr gebt beide an, wann ihr könntet. Sniixx vergleicht an diesen Tagen eure Pläne und sagt, ob ein gemeinsames
          Training passt. Dann macht ihr den Tag ab — und er steht bei beiden im Plan: gleicher Termin, gleiche Struktur,
          eigene Intensität.
        </p>
      </header>

      {(fehler || link === "neu" || entfernt === "1" || status || verfuegbarkeit) && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {link === "neu" && <Hinweis>Neuer Link erzeugt — der alte gilt nicht mehr.</Hinweis>}
          {entfernt === "1" && <Hinweis>Freund entfernt. Künftige Verabredungen sind damit verfallen.</Hinweis>}
          {status && <Hinweis>Status gesetzt: {STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}.</Hinweis>}
          {verfuegbarkeit === "gesetzt" && <Hinweis>Gespeichert — deine Freunde sehen jetzt, an welchen Tagen es bei dir passen könnte.</Hinweis>}
          {verfuegbarkeit === "geloescht" && <Hinweis>Angabe gelöscht.</Hinweis>}
        </section>
      )}

      {keineFreunde ? (
        <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">So geht es los</h2>
          <ol className="space-y-2 text-[14px] leading-relaxed text-ink">
            <li>
              <span className="mr-2 font-[family-name:var(--font-display)] text-brand">1</span>
              Schick deinem Freund den Link — per WhatsApp oder wie du willst.
            </li>
            <li>
              <span className="mr-2 font-[family-name:var(--font-display)] text-brand">2</span>
              Ihr gebt beide an, wann ihr könntet (unten).
            </li>
            <li>
              <span className="mr-2 font-[family-name:var(--font-display)] text-brand">3</span>
              Sniixx zeigt, welche Tage passen — ihr macht einen ab, er steht bei beiden im Plan.
            </li>
          </ol>
          {einladungsBlock}
        </section>
      ) : (
        <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Deine Freunde</h2>
          <ul className="space-y-4">
            {aktive.map((p, i) => {
              const v = vergleiche[i];
              // Schon verabredete Tage nicht nochmals vorschlagen — ein Klick
              // legte sonst dieselbe Einheit ein zweites Mal an.
              const beste = nachEignung(v.tage)
                .filter((t) => !t.schonVerabredet)
                .slice(0, 3);
              const mitDiesem = verabredungen.filter((c) => c.termin.quelleId === p.id);
              return (
                <li key={p.id} className="rounded-2xl border border-hairline p-5">
                  <div className="flex items-start gap-4">
                    <span
                      aria-hidden="true"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand/15 font-[family-name:var(--font-display)] text-[18px] font-medium text-brand"
                    >
                      {p.partnerName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1 space-y-3">
                      <div>
                        <Link href={`/freunde/${p.id}`} className="font-[family-name:var(--font-display)] text-[20px] font-medium leading-tight text-ink hover:text-brand">
                          {p.partnerName}
                        </Link>
                        <p className="mt-0.5 text-[13px] text-muted">
                          <span className="font-medium text-brand">✓ Trainingspartner</span> seit {tagLabel(p.seit.toISOString().slice(0, 10))} ·{" "}
                          {p.eingeladenVon === user.sub ? "hat deine Einladung angenommen" : "du hast die Einladung angenommen"}
                        </p>
                      </div>
                      <p className="text-[13.5px] text-muted">
                        <span className="text-ink">{p.partnerName} könnte:</span> {fensterText(v.seineFenster)}
                        {v.meineFenster.length === 0 ? (
                          <>
                            {" "}
                            · <span className="text-amber-700 dark:text-amber-400">du hast noch nichts angegeben</span>
                          </>
                        ) : null}
                      </p>
                      {mitDiesem.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[12px] uppercase tracking-[0.08em] text-faint">Verabredet</p>
                          <ul className="space-y-1">
                            {mitDiesem.slice(0, 4).map(({ termin: t, eigeneEinheit, check }) => (
                              <li key={`${t.id}-${t.datum}`} className="text-[13.5px] text-ink">
                                <span className="tnum font-medium">{tagLabel(t.datum)}</span> · {terminKennzahlen(t)}
                                <span className="ml-2 text-[12px] text-muted">
                                  {PLAN_STAND_TEXT[planStand({ termin: t, check, eigeneEinheit }, profile, jetzt)].kurz}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {v.grund ? (
                        <p className="text-[13.5px] leading-relaxed text-muted">{v.grund}</p>
                      ) : beste.length === 0 ? (
                        <p className="text-[13.5px] leading-relaxed text-muted">
                          An den Tagen, die ihr beide anbietet, passt es in den nächsten vier Wochen nicht —{" "}
                          <Link href={`/freunde/${p.id}`} className="underline decoration-dotted underline-offset-4 hover:text-ink">
                            warum, steht auf dem Profil
                          </Link>
                          .
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          <p className="text-[12px] uppercase tracking-[0.08em] text-faint">Nächste gemeinsame Tage</p>
                          <div className="flex flex-wrap gap-2">
                            {beste.map((t) => (
                              <Link
                                key={t.datum}
                                href={`/freunde/${p.id}?datum=${t.datum}&zeit=${t.startVorschlag}&typ=${t.typ ?? "locker"}#verabreden`}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors hover:bg-surface-2 ${URTEIL_PILLE[t.urteil] ?? "border-hairline text-muted"}`}
                              >
                                <span className="tnum font-medium">{tagLabel(t.datum)}</span>
                                <span className="text-[12px] opacity-80">{URTEIL_LABEL[t.urteil]}</span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3">
                        <Link href={`/freunde/${p.id}`} className={PRIMAER}>
                          Tage ansehen und verabreden
                        </Link>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
            {beendete.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-2xl border border-hairline p-5">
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
          {aktive.length >= MAX_FREUNDE && (
            <p className="text-[13px] text-muted">Du hast {MAX_FREUNDE} Trainingspartner — mehr vergleicht die Seite nicht.</p>
          )}
        </section>
      )}

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Wann könntest du?</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Gilt für alle Freunde; auf dem Profil eines Freundes kannst du es für ihn anders angeben. Verglichen wird{" "}
            <span className="font-medium text-ink">nur an Tagen, die ihr beide anbietet</span> — was du hier nicht angibst, wird
            über dich auch nicht ausgewertet.
          </p>
        </div>
        {meineFenster.length > 0 && (
          <div className="space-y-1.5">
            <WochenLeiste fenster={meineFenster} />
            <p className="text-[12.5px] text-muted">{fensterText(meineFenster)}</p>
          </div>
        )}
        <form action={setzeVerfuegbarkeitAction} className="space-y-3 rounded-xl border border-hairline p-4">
          <input type="hidden" name="zurueck" value="/freunde" />
          <div>
            <span className="mb-1.5 block text-[11.5px] text-muted">Wochentage</span>
            <WochentagWahl vorgewaehlt={allgemein[0]?.weekdays ?? []} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">von (optional)</span>
              <input name="von" type="time" defaultValue={allgemein[0]?.startTime ?? ""} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">bis (optional)</span>
              <input name="bis" type="time" defaultValue={allgemein[0]?.endTime ?? ""} className={eingabe} />
            </label>
            <div className="flex items-end">
              <SubmitButton className={LEISE} pendingText="Speichere…">
                {meineFenster.length > 0 ? "Ändern" : "Speichern"}
              </SubmitButton>
            </div>
          </div>
          <p className="text-[12px] text-faint">Ohne Uhrzeiten gilt der ganze Tag. Keine Wochentage gewählt = Angabe löschen.</p>
        </form>
      </section>

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Verabredungen</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Was in den nächsten vier Wochen ansteht. Passt ein Termin nicht mehr zu deinem Plan oder deinem Zustand, steht es
            dabei — dann entscheidest du: halten, kleiner, absagen. Dein Freund erfährt den Status, und beide Pläne passen sich an.
          </p>
        </div>
        {verabredungen.length === 0 ? (
          <p className="text-[14px] text-muted">Noch keine Verabredung. Auf dem Profil eines Freundes wählst du einen Tag.</p>
        ) : (
          <ul className="space-y-3">
            {verabredungen.map(({ termin: t, check, eigeneEinheit }) => (
              <li key={`${t.id}-${t.datum}`} className="rounded-xl border border-hairline p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="text-[15px] font-medium text-ink">
                    <span className="tnum">{tagLabel(t.datum)}</span> · {terminTitel(t)}
                  </span>
                  <span className="tnum text-[13px] text-muted">{terminKennzahlen(t)}</span>
                </div>
                <p className="mt-1 text-[12.5px] text-faint">
                  {t.wiederkehrend ? "wiederkehrend · " : ""}
                  Status: {STATUS_LABEL[t.status]}
                  {t.statusVon && t.statusVon !== user.sub ? ` (von ${nameVon.get(t.quelleId) ?? "deinem Freund"})` : ""}
                </p>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">
                  {eigeneEinheit ? (
                    <>
                      <span className="text-brand">✓ In deinem Plan:</span> {eigeneEinheit.title}
                      {eigeneEinheit.durationMin ? ` (${eigeneEinheit.durationMin} Min)` : ""}
                    </>
                  ) : (
                    PLAN_STAND_TEXT[planStand({ termin: t, check, eigeneEinheit }, profile, jetzt)].lang
                  )}
                </p>
                {check?.grund && (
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

      {!keineFreunde && (
        <section className="rise rise-5 space-y-3 border-t border-hairline pt-6">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Noch jemanden einladen</h2>
          {einladungsBlock}
        </section>
      )}

      {darfRunclubsSehen(admin) && (
        <p className="rise rise-6 border-t border-hairline pt-6 text-[13.5px] text-muted">
          Läufe in der Gruppe findest du unter{" "}
          <Link href="/runclubs" className="text-ink underline decoration-dotted underline-offset-4 hover:text-brand">
            Runclubs
          </Link>{" "}
          — das ist kein Freund, sondern ein Angebot: du trägst dich pro Lauf ein.
        </p>
      )}
    </div>
  );
}
