/**
 * /runclubs/[id] — ein Club: Bilder, Beschreibung, Niveau, Kontakt, und seine
 * Laeufe als INFORMATION. Wer Mitglied ist, traegt sich pro Lauf ein: fuer
 * eine ganze Regel ("jede Woche dabei"), fuer einen einzelnen Tag, oder fuer
 * einen Einzellauf. Nur was eingetragen ist, erreicht den Plan — oder der
 * Athlet macht den Lauf mit seinem Coach ab, der ihn dann einplant.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { istAdmin, requireExistingUser } from "@/lib/auth";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";
import { getAthleteProfile } from "@/lib/repo";
import { todayIsoIn } from "@/lib/time";
import { ladeAbsagen, ladeMitgliedschaften, ladeRunclub, ladeTeilnahmen } from "@/lib/runclubRepo";
import { clubTermineAlle } from "@/lib/runclubAnzeige";
import { GEMEINSAM_TYP_LABEL, regelText, tagLabel } from "@/lib/partnerTermine";
import { setzeAbsageAction, setzeTeilnahmeAction, tritteRunclubBeiAction, verlasseRunclubAction } from "@/lib/partnerActions";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Runclub" };

const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

function typLabel(typ: string): string {
  return GEMEINSAM_TYP_LABEL[typ as keyof typeof GEMEINSAM_TYP_LABEL] ?? typ;
}

export default async function RunclubSeite({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fehler?: string; beigetreten?: string }>;
}) {
  const user = await requireExistingUser();
  // Vorerst nur fuer den Betreiber (lib/runclubSichtbarkeit.ts) — 404 wie /admin.
  if (!darfRunclubsSehen(await istAdmin())) notFound();
  const { id } = await params;
  const { fehler, beigetreten } = await searchParams;
  const club = await ladeRunclub(id);
  if (!club) notFound();
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);
  const zurueck = `/runclubs/${id}`;

  const [mitglied, teilnahmen, absagen, termine] = await Promise.all([
    ladeMitgliedschaften(user.sub),
    ladeTeilnahmen(user.sub),
    ladeAbsagen(user.sub),
    clubTermineAlle([id], heute, 28),
  ]);
  const dabei = mitglied.includes(id);
  const regeln = club.laeufe.filter((l) => !l.regelId && l.weekdays && l.weekdays.length > 0);
  const einmalige = club.laeufe.filter((l) => !l.regelId && l.datum && l.datum >= heute).sort((a, b) => (a.datum! < b.datum! ? -1 : 1));
  const facts = [
    club.ort,
    club.treffpunkt ? `Treffpunkt ${club.treffpunkt}` : null,
    club.kosten || null,
    `${club.mitglieder} ${club.mitglieder === 1 ? "Mitglied" : "Mitglieder"}`,
  ].filter(Boolean);

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/runclubs" className={STILL}>
            ← Runclubs
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          {club.name}
        </h1>
        <p className="text-[13.5px] text-muted">{facts.join(" · ")}</p>
        {(club.link || club.instagram || club.kontakt || club.ansprechperson) && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {club.link && (
              <a href={club.link} target="_blank" rel="noreferrer noopener" className="underline decoration-dotted underline-offset-4 hover:text-ink">
                Website
              </a>
            )}
            {club.instagram && (
              <a
                href={/^https?:/.test(club.instagram) ? club.instagram : `https://instagram.com/${club.instagram}`}
                target="_blank"
                rel="noreferrer noopener"
                className="underline decoration-dotted underline-offset-4 hover:text-ink"
              >
                Instagram
              </a>
            )}
            {club.ansprechperson && <span>Ansprechperson: {club.ansprechperson}</span>}
            {club.kontakt && <span>Kontakt: {club.kontakt}</span>}
          </p>
        )}
        {!club.aktiv && <Hinweis art="warnung">Dieser Club nimmt zurzeit niemanden mehr auf.</Hinweis>}
      </header>

      {(fehler || beigetreten === "1") && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {beigetreten === "1" && (
            <Hinweis>
              Du bist im Club. Die Läufe stehen jetzt als Info in deinem Plan und dein Coach kennt sie — in den Plan kommt ein Lauf erst,
              wenn du dich unten dafür einträgst oder ihn mit dem Coach abmachst.
            </Hinweis>
          )}
        </section>
      )}

      {club.bildIds.length > 0 && (
        <section className="rise rise-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {club.bildIds.map((b, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={b} src={`/api/runclubs/bild/${b}`} alt="" className={`h-40 w-full rounded-xl object-cover ${i === 0 ? "col-span-2 h-64 sm:col-span-3" : ""}`} />
          ))}
        </section>
      )}

      {(club.beschreibung || club.niveau) && (
        <section className="rise rise-2 space-y-3">
          {club.beschreibung && <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{club.beschreibung}</p>}
          {club.niveau && (
            <p className="text-[13.5px] leading-relaxed text-muted">
              <span className="font-medium text-ink">Für wen: </span>
              {club.niveau}
            </p>
          )}
        </section>
      )}

      <section className="rise rise-3 space-y-3 border-t border-hairline pt-6">
        <div className="flex flex-wrap items-center gap-3">
          {dabei ? (
            <>
              <span className="text-[14px] font-medium text-brand">Du bist im Club</span>
              <form action={verlasseRunclubAction}>
                <input type="hidden" name="runclubId" value={id} />
                <input type="hidden" name="zurueck" value={zurueck} />
                <button type="submit" className={STILL}>
                  austreten
                </button>
              </form>
            </>
          ) : (
            <form action={tritteRunclubBeiAction}>
              <input type="hidden" name="runclubId" value={id} />
              <input type="hidden" name="zurueck" value={zurueck} />
              <SubmitButton className={PRIMAER} pendingText="Trete bei…" disabled={!club.aktiv}>
                Beitreten
              </SubmitButton>
            </form>
          )}
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          Beitreten heisst: du siehst die Läufe hier und als Info in deinem Plan, und dein Coach kennt sie. Er verplant dich nicht
          automatisch — du trägst dich pro Lauf ein, oder ihr macht den Lauf im Gespräch ab.
        </p>
      </section>

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Läufe</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            {dabei
              ? "Regelmässige Läufe: «jede Woche dabei» trägt dich für alle Termine ein — oder du wählst unten einzelne Tage."
              : "Was der Club regelmässig läuft, und was ausserdem ansteht."}
          </p>
        </div>
        {regeln.length === 0 && einmalige.length === 0 ? (
          <p className="text-[14px] text-muted">Der Club hat noch keine Läufe eingetragen.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {[...regeln, ...einmalige].map((l) => {
              const ist = teilnahmen.has(l.id);
              const regel = Boolean(l.weekdays && l.weekdays.length > 0);
              return (
                <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                  <span className="min-w-0">
                    <span className="text-[15px] font-medium text-ink">{l.titel}</span>
                    <span className="block text-[13px] text-muted">
                      {regel ? regelText(l.weekdays!) : l.datum ? tagLabel(l.datum) : ""}
                      {l.startTime ? ` um ${l.startTime}` : ""}
                      {l.dauerMin ? ` · ${l.dauerMin} Min` : ""}
                      {l.distanzKm ? ` · ${l.distanzKm} km` : ""} · {typLabel(l.typ)}
                      {l.treffpunkt ? ` · ${l.treffpunkt}` : ""}
                    </span>
                    {l.beschreibung && <span className="block text-[13px] text-faint">{l.beschreibung}</span>}
                  </span>
                  {dabei && (
                    <form action={setzeTeilnahmeAction}>
                      <input type="hidden" name="laufId" value={l.id} />
                      <input type="hidden" name="dabei" value={ist ? "0" : "1"} />
                      <input type="hidden" name="zurueck" value={zurueck} />
                      <button type="submit" className={ist ? `${LEISE} border-brand text-brand` : LEISE}>
                        {ist ? (regel ? "jede Woche dabei ✓" : "eingetragen ✓") : regel ? "jede Woche dabei" : "eintragen"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {termine.length > 0 && (
        <section className="rise rise-5 space-y-4 border-t border-hairline pt-6">
          <div>
            <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Die nächsten vier Wochen</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              {dabei
                ? "Trag dich für einzelne Tage ein — nur eingetragene Läufe stehen als Termin in deinem Plan. Bist du für die ganze Regel eingetragen, kannst du dich hier für einzelne Tage abmelden."
                : "Alle Termine, die der Club eingetragen hat."}
            </p>
          </div>
          <ul className="divide-y divide-hairline">
            {termine.map((t) => {
              const laufId = t.regelId ?? t.id;
              const ganz = teilnahmen.has(laufId);
              const einzeln = t.regelId ? teilnahmen.has(`${laufId}|${t.datum}`) : false;
              const eingetragen = ganz || einzeln;
              const abgesagt = eingetragen && absagen.has(`${laufId}|${t.datum}`);
              return (
                <li key={`${t.id}-${t.datum}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-[13.5px]">
                  <span className={abgesagt || (dabei && !eingetragen) ? "text-muted" : "text-ink"}>
                    <span className="tnum">{tagLabel(t.datum)}</span>
                    {t.startTime ? ` ${t.startTime}` : ""} · {t.titel}
                    {dabei && eingetragen && !abgesagt ? <span className="ml-2 text-[12px] font-medium text-brand">eingetragen</span> : null}
                    {abgesagt ? <span className="ml-2 text-[12px] text-rose-600 dark:text-rose-400">abgemeldet</span> : null}
                  </span>
                  {dabei && ganz && t.regelId && (
                    <form action={setzeAbsageAction}>
                      <input type="hidden" name="laufId" value={laufId} />
                      <input type="hidden" name="datum" value={t.datum} />
                      <input type="hidden" name="abgesagt" value={abgesagt ? "0" : "1"} />
                      <input type="hidden" name="zurueck" value={zurueck} />
                      <button type="submit" className={STILL}>
                        {abgesagt ? "doch dabei" : "an diesem Tag nicht"}
                      </button>
                    </form>
                  )}
                  {dabei && !ganz && (
                    <form action={setzeTeilnahmeAction}>
                      <input type="hidden" name="laufId" value={laufId} />
                      {t.regelId ? <input type="hidden" name="datum" value={t.datum} /> : null}
                      <input type="hidden" name="dabei" value={einzeln ? "0" : "1"} />
                      <input type="hidden" name="zurueck" value={zurueck} />
                      <button type="submit" className={STILL}>
                        {einzeln ? "Eintrag zurücknehmen" : "für diesen Lauf eintragen"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
