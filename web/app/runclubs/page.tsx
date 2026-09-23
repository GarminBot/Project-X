/**
 * /runclubs — alle Clubs, ohne Einladung beitreten.
 *
 * Ein Club gehoert dem Betreiber (angelegt auf /admin/runclubs). Wer beitritt,
 * nimmt an den woechentlichen Laeufen teil (Regeln); einmalige Laeufe sind
 * opt-in. Was der Athlet mitmacht, erreicht seinen Plan als fester Termin —
 * aufgeloest, nicht kopiert (lib/partnerTermine.ts).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { istAdmin, requireExistingUser } from "@/lib/auth";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";
import { getAthleteProfile } from "@/lib/repo";
import { todayIsoIn } from "@/lib/time";
import { ladeMitgliedschaften, ladeRunclubs } from "@/lib/runclubRepo";
import { tritteRunclubBeiAction, verlasseRunclubAction } from "@/lib/partnerActions";
import { clubTermineAlle } from "@/lib/runclubAnzeige";
import { GEMEINSAM_TYP_LABEL, tagLabel } from "@/lib/partnerTermine";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Runclubs" };

const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

export default async function RunclubsSeite({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const user = await requireExistingUser();
  // Vorerst nur fuer den Betreiber (lib/runclubSichtbarkeit.ts) — 404 wie /admin.
  if (!darfRunclubsSehen(await istAdmin())) notFound();
  const { fehler } = await searchParams;
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);
  const [clubs, mitglied] = await Promise.all([ladeRunclubs({ nurAktive: true }), ladeMitgliedschaften(user.sub)]);
  const termine = await clubTermineAlle(clubs.map((c) => c.id), heute, 14);

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/freunde" className={STILL}>
            ← Freunde
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          Runclubs
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Ein Club ist ein Angebot, kein Freund: tritt bei, dann siehst du seine Läufe und dein Coach kennt sie. In deinen Plan kommt
          ein Lauf erst, wenn du dich dafür einträgst — oder du machst ihn im Gespräch mit dem Coach ab. In der Gruppe gilt dasselbe
          wie zu zweit: gemeinsamer Start, eigene Intensität.
        </p>
      </header>

      {fehler && (
        <section className="rise rise-2">
          <Hinweis art="warnung">{fehler}</Hinweis>
        </section>
      )}

      {clubs.length === 0 ? (
        <p className="rise rise-2 text-[14px] text-muted">Noch kein Club — sobald der Betreiber einen anlegt, steht er hier.</p>
      ) : (
        <ul className="rise rise-2 space-y-6">
          {clubs.map((c) => {
            const dabei = mitglied.includes(c.id);
            const naechste = termine.filter((t) => t.quelleId === c.id).slice(0, 3);
            return (
              <li key={c.id} className="overflow-hidden rounded-2xl border border-hairline">
                {c.bildIds[0] && (
                  <Link href={`/runclubs/${c.id}`} className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/runclubs/bild/${c.bildIds[0]}`} alt="" className="h-48 w-full object-cover" />
                  </Link>
                )}
                <div className="space-y-3 p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Link href={`/runclubs/${c.id}`} className="font-[family-name:var(--font-display)] text-[22px] font-medium leading-tight text-ink hover:text-brand">
                      {c.name}
                    </Link>
                    <span className="text-[12.5px] text-faint">
                      {c.ort ? `${c.ort} · ` : ""}
                      {c.mitglieder} {c.mitglieder === 1 ? "Mitglied" : "Mitglieder"}
                      {c.kosten ? ` · ${c.kosten}` : ""}
                    </span>
                  </div>
                  {c.beschreibung && <p className="line-clamp-3 text-[14px] leading-relaxed text-muted">{c.beschreibung}</p>}
                  {c.niveau && <p className="text-[13px] text-muted"><span className="font-medium text-ink">Für wen: </span>{c.niveau}</p>}
                  {naechste.length > 0 && (
                    <ul className="space-y-1 text-[13px] text-ink">
                      {naechste.map((t) => (
                        <li key={`${t.id}-${t.datum}`} className="flex flex-wrap items-baseline gap-x-2">
                          <span className="tnum text-muted">
                            {tagLabel(t.datum)}
                            {t.startTime ? ` ${t.startTime}` : ""}
                          </span>
                          <span>{t.titel}</span>
                          <span className="text-faint">· {GEMEINSAM_TYP_LABEL[t.typ]}{t.dauerMin ? `, ${t.dauerMin} Min` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {dabei ? (
                      <>
                        <span className="text-[13px] font-medium text-brand">Du bist im Club</span>
                        <Link href={`/runclubs/${c.id}`} className={LEISE}>
                          Für Läufe eintragen
                        </Link>
                        <form action={verlasseRunclubAction}>
                          <input type="hidden" name="runclubId" value={c.id} />
                          <input type="hidden" name="zurueck" value="/runclubs" />
                          <button type="submit" className={STILL}>
                            austreten
                          </button>
                        </form>
                      </>
                    ) : (
                      <>
                        <form action={tritteRunclubBeiAction}>
                          <input type="hidden" name="runclubId" value={c.id} />
                          <input type="hidden" name="zurueck" value="/runclubs" />
                          <SubmitButton className={PRIMAER} pendingText="Trete bei…">
                            Beitreten
                          </SubmitButton>
                        </form>
                        <Link href={`/runclubs/${c.id}`} className={LEISE}>
                          Mehr
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
