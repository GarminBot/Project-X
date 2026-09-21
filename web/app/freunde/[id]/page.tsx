/**
 * /freunde/[id] — das Profil eines Trainingspartners.
 *
 * Hier passiert der eigentliche Vergleich (E5 Fall A): die Tage, die beide
 * anbieten, gegen beide Plaene — serverseitig, in derselben Datenbank.
 * Angezeigt wird NUR das Ergebnis ("passt", "nur mit Umplanung"); Tage, die
 * nicht passen, tauchen gar nicht erst auf. Dazu: wann ich fuer DIESEN Freund
 * kann, die Verabredungen mit ihm, und der Weg, ihn zu entfernen (E6 — der
 * Widerruf der Einwilligung, sofort wirksam).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { todayIsoIn } from "@/lib/time";
import { nachEignung, vergleicheMitPartner } from "@/lib/partner";
import { ladePartnerschaft, ladeVerabredungen, ladeVerfuegbarkeit } from "@/lib/partnerRepo";
import { GEMEINSAM_TYPEN, GEMEINSAM_TYP_ERKLAERUNG, GEMEINSAM_TYP_LABEL, STATUS_LABEL, loeseVerabredungen, regelText, tagLabel, termineImZeitraum } from "@/lib/partnerTermine";
import { URTEIL_LABEL } from "@/lib/partnerMatch";
import { wochentageText } from "@/lib/tagesbloecke";
import { verschiebeTag } from "@/lib/partnerTermine";
import {
  addVerabredungAction,
  addVerfuegbarkeitAction,
  deleteVerabredungAction,
  deleteVerfuegbarkeitAction,
  entfernePartnerAction,
} from "@/lib/partnerActions";
import WochentagWahl from "@/components/freunde/WochentagWahl";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Trainingspartner" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

const URTEIL_FARBE: Record<string, string> = {
  passt: "text-brand",
  knapp: "text-brand",
  offen: "text-muted",
  umplanen: "text-amber-700 dark:text-amber-400",
};

function zeitSpanne(z: { startTime: string | null; endTime: string | null }): string {
  return z.startTime && z.endTime ? `${z.startTime}–${z.endTime}` : "ganztägig";
}

export default async function PartnerSeite({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fehler?: string; neu?: string; angelegt?: string }>;
}) {
  const user = await requireExistingUser();
  const { id } = await params;
  const { fehler, neu, angelegt } = await searchParams;
  const p = await ladePartnerschaft(user.sub, id);
  if (!p) notFound();
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);
  const zurueck = `/freunde/${id}`;

  const [vergleich, verfuegbarkeit, zeilen] = await Promise.all([
    vergleicheMitPartner(user.sub, id),
    ladeVerfuegbarkeit(user.sub),
    ladeVerabredungen([id]),
  ]);
  const fuerDiesen = verfuegbarkeit.filter((z) => z.partnerschaftId === id);
  const allgemein = verfuegbarkeit.filter((z) => !z.partnerschaftId);
  const regeln = zeilen.filter((z) => !z.datum && z.weekdays && z.weekdays.length > 0);
  const namen = new Map([[id, p.partnerName]]);
  const kommende = termineImZeitraum((d) => loeseVerabredungen(zeilen, d, namen), heute, verschiebeTag(heute, 41));
  const beste = nachEignung(vergleich.tage).slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/freunde" className={STILL}>
            ← Freunde
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          {p.partnerName}
        </h1>
        <p className="max-w-[68ch] text-[14px] leading-relaxed text-muted">
          Trainingspartner seit {tagLabel(p.seit.toISOString().slice(0, 10))} — {p.partnerName} sieht deinen Plan nicht, nur, ob ein Tag passt.
        </p>
      </header>

      {(fehler || neu === "1" || angelegt === "1") && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {neu === "1" && <Hinweis>Ihr seid jetzt Trainingspartner. Gib unten an, wann du könntest — dann zeigt die Seite, welche Tage passen.</Hinweis>}
          {angelegt === "1" && <Hinweis>Verabredung angelegt. Sie steht jetzt in deinem Plan und in dem von {p.partnerName}; euer Coach plant je die eigene Einheit hinein.</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Wann es passt</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Die nächsten zwei Wochen, nur Tage, die ihr beide anbietet — verglichen mit euren Trainingsplänen. Was nicht passt,
            steht hier nicht.
          </p>
        </div>
        {vergleich.grund ? (
          <Hinweis art={vergleich.meineAngabe ? "info" : "warnung"}>{vergleich.grund}</Hinweis>
        ) : (
          <ul className="divide-y divide-hairline">
            {vergleich.tage.map((t) => (
              <li key={t.datum} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <span className="min-w-0">
                  <span className="tnum text-[15px] font-medium text-ink">{tagLabel(t.datum)}</span>
                  <span className={`ml-2 text-[13px] font-medium ${URTEIL_FARBE[t.urteil] ?? "text-muted"}`}>{URTEIL_LABEL[t.urteil]}</span>
                  {t.schonVerabredet && <span className="ml-2 text-[12px] text-faint">· schon verabredet</span>}
                  <span className="block text-[13px] leading-relaxed text-muted">{t.satz}</span>
                </span>
                <span className="tnum text-[12.5px] text-faint">
                  {t.fenster.von}–{t.fenster.bis}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Verabreden</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Einmal oder jede Woche. Ihr teilt Termin und Struktur, nicht die Intensität: {GEMEINSAM_TYP_ERKLAERUNG.hart}
          </p>
        </div>
        <form action={addVerabredungAction} className="space-y-3 rounded-xl border border-hairline p-4">
          <input type="hidden" name="partnerschaftId" value={id} />
          <div className="flex flex-wrap gap-4 text-[13.5px] text-ink">
            <label className="flex items-center gap-2">
              <input type="radio" name="rhythmus" value="einmal" defaultChecked className="accent-[color:var(--brand)]" /> einmal
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="rhythmus" value="regel" className="accent-[color:var(--brand)]" /> jede Woche
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Datum (einmal)</span>
              <input name="datum" type="date" min={heute} defaultValue={beste[0]?.datum ?? ""} className={eingabe} />
            </label>
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">Wochentage (jede Woche)</span>
              <WochentagWahl />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Uhrzeit</span>
              <input name="startTime" type="time" defaultValue={beste[0]?.startVorschlag ?? ""} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Dauer (Min)</span>
              <input name="dauerMin" type="number" min={15} max={600} step={5} defaultValue={60} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Struktur</span>
              <select name="typ" defaultValue={beste[0]?.typ ?? "locker"} className={eingabe} aria-label="Struktur der gemeinsamen Einheit">
                {GEMEINSAM_TYPEN.map((t) => (
                  <option key={t} value={t}>
                    {GEMEINSAM_TYP_LABEL[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <SubmitButton className={PRIMAER} pendingText="Lege an…">
            Verabredung anlegen
          </SubmitButton>
          {beste.length > 0 && (
            <p className="text-[12px] text-faint">
              Vorausgefüllt mit dem besten Tag ({tagLabel(beste[0].datum)}, {URTEIL_LABEL[beste[0].urteil]}). Ihr könnt jeden Tag nehmen —
              aber dann verbiegt einer seinen Plan.
            </p>
          )}
        </form>

        {(regeln.length > 0 || kommende.length > 0) && (
          <div className="space-y-2">
            {regeln.map((r) => (
              <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13.5px]">
                <span className="text-ink">
                  {regelText(r.weekdays ?? [])}
                  {r.startTime ? ` um ${r.startTime}` : ""}
                  {r.dauerMin ? `, ${r.dauerMin} Min` : ""} · {GEMEINSAM_TYP_LABEL[(r.typ as keyof typeof GEMEINSAM_TYP_LABEL) ?? "locker"] ?? r.typ}
                </span>
                <form action={deleteVerabredungAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="zurueck" value={zurueck} />
                  <button type="submit" className={STILL}>
                    Regel löschen
                  </button>
                </form>
              </div>
            ))}
            <ul className="divide-y divide-hairline">
              {kommende.map((t) => (
                <li key={`${t.id}-${t.datum}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-[13.5px]">
                  <span className={t.status === "abgesagt" ? "text-muted line-through decoration-hairline" : "text-ink"}>
                    <span className="tnum">{tagLabel(t.datum)}</span>
                    {t.startTime ? ` ${t.startTime}` : ""}
                    {t.dauerMin ? ` · ${t.dauerMin} Min` : ""} · {GEMEINSAM_TYP_LABEL[t.typ]}
                    {t.status !== "offen" ? <span className="ml-2 text-[12px] text-faint">{STATUS_LABEL[t.status]}</span> : null}
                  </span>
                  {!t.wiederkehrend && (
                    <form action={deleteVerabredungAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="zurueck" value={zurueck} />
                      <button type="submit" className={STILL}>
                        löschen
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-[12px] text-faint">Status (halten / kleiner / absagen) setzt du auf <Link href="/freunde" className="underline decoration-dotted underline-offset-4">/freunde</Link>.</p>
          </div>
        )}
      </section>

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Wann du für {p.partnerName} könntest</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            {fuerDiesen.length > 0
              ? `Diese Angaben gelten nur für ${p.partnerName} und ersetzen deine allgemeinen.`
              : allgemein.length > 0
                ? `Zurzeit gelten deine allgemeinen Angaben (${allgemein.map((z) => `${wochentageText(z.weekdays)} ${zeitSpanne(z)}`).join("; ")}). Trag hier etwas ein, wenn es für ${p.partnerName} anders ist.`
                : "Du hast noch nichts angegeben — ohne Angabe gibt es keinen Vergleich."}
          </p>
        </div>
        {fuerDiesen.length > 0 && (
          <ul className="divide-y divide-hairline">
            {fuerDiesen.map((z) => (
              <li key={z.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="text-[14px] text-ink">
                  {wochentageText(z.weekdays)} <span className="tnum text-muted">· {zeitSpanne(z)}</span>
                </span>
                <form action={deleteVerfuegbarkeitAction}>
                  <input type="hidden" name="id" value={z.id} />
                  <input type="hidden" name="zurueck" value={zurueck} />
                  <button type="submit" className={STILL}>
                    entfernen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addVerfuegbarkeitAction} className="space-y-3 rounded-xl border border-hairline p-4">
          <input type="hidden" name="zurueck" value={zurueck} />
          <input type="hidden" name="partnerschaftId" value={id} />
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
        </form>
      </section>

      <section className="rise rise-5 space-y-3 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Freund entfernen</h2>
        <p className="text-[13.5px] leading-relaxed text-muted">
          Sofort wirksam: künftige Verabredungen verfallen, vergangene bleiben in der Historie. {p.partnerName} sieht dich als
          «nicht mehr verfügbar» — ohne Grund. Das ist zugleich der Widerruf der Einwilligung zum Vergleich.
        </p>
        <form action={entfernePartnerAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="partnerschaftId" value={id} />
          <label className="flex items-center gap-2 text-[13.5px] text-ink">
            <input type="checkbox" required className="accent-[color:var(--brand)]" /> Ja, entfernen
          </label>
          <SubmitButton className={`${LEISE} text-rose-600 dark:text-rose-400`} pendingText="Entferne…">
            {p.partnerName} entfernen
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
