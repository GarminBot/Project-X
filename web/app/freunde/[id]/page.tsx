/**
 * /freunde/[id] — das Profil eines Trainingspartners.
 *
 * Hier passiert der Vergleich (E5 Fall A): die Tage, die beide anbieten,
 * gegen beide Plaene — serverseitig, in derselben Datenbank. Angezeigt wird
 * NUR das Ergebnis ("passt", "nur mit Umplanung", "passt nicht — dein Plan
 * sieht einen Ruhetag vor"); die Einheit des anderen bleibt drin (E1).
 *
 * Seit dem 23.09.2026 steht JEDER gemeinsame Tag da, auch der, der nicht
 * passt — mit dem Grund. Vorher wurden solche Tage versteckt, und wer am
 * einzigen gemeinsamen Mittwoch einen Ruhetag hatte, sah eine leere Liste
 * und hielt das Feature fuer kaputt.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile } from "@/lib/repo";
import { todayIsoIn } from "@/lib/time";
import { fensterText, nachEignung, vergleicheMitPartner } from "@/lib/partner";
import { ladePartnerschaft, ladeVerabredungen, ladeVerfuegbarkeit } from "@/lib/partnerRepo";
import {
  GEMEINSAM_TYPEN,
  GEMEINSAM_TYP_ERKLAERUNG,
  GEMEINSAM_TYP_LABEL,
  STATUS_LABEL,
  istGemeinsamTyp,
  loeseVerabredungen,
  regelText,
  tagLabel,
  termineImZeitraum,
  verschiebeTag,
} from "@/lib/partnerTermine";
import { URTEIL_LABEL, schnittFenster } from "@/lib/partnerMatch";
import { WOCHENTAGE, istUhrzeit, wochentagIso } from "@/lib/tagesbloecke";
import { addVerabredungAction, deleteVerabredungAction, entfernePartnerAction, setzeVerfuegbarkeitAction } from "@/lib/partnerActions";
import WochentagWahl from "@/components/freunde/WochentagWahl";
import WochenLeiste from "@/components/freunde/WochenLeiste";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Trainingspartner" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

/** Farbe und Zeichen je Urteil — dieselbe Reihenfolge wie URTEIL_RANG. */
const URTEIL_STIL: Record<string, { punkt: string; text: string; zeichen: string }> = {
  passt: { punkt: "bg-brand", text: "text-brand", zeichen: "●" },
  knapp: { punkt: "bg-brand/60", text: "text-brand", zeichen: "◐" },
  umplanen: { punkt: "bg-amber-500", text: "text-amber-700 dark:text-amber-400", zeichen: "◐" },
  offen: { punkt: "bg-rule", text: "text-muted", zeichen: "○" },
  nein: { punkt: "bg-rule", text: "text-faint", zeichen: "✕" },
};

function zeitSpanne(z: { startTime: string | null; endTime: string | null }): string {
  return z.startTime && z.endTime ? `${z.startTime}–${z.endTime}` : "ganztägig";
}

export default async function PartnerSeite({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fehler?: string; neu?: string; angelegt?: string; am?: string; verfuegbarkeit?: string; datum?: string; zeit?: string; typ?: string }>;
}) {
  const user = await requireExistingUser();
  const { id } = await params;
  const { fehler, neu, angelegt, am: amRoh, verfuegbarkeit, datum: datumRoh, zeit: zeitRoh, typ: typRoh } = await searchParams;
  // "Mi 30.09." bzw. "jeden Mi" — der angelegte Tag, in der Bestaetigung genannt.
  const angelegtAm = amRoh ? (/^\d{4}-\d{2}-\d{2}$/.test(amRoh) ? tagLabel(amRoh) : amRoh.slice(0, 40)) : "";
  // "Verabredet für Mi 30.09." — tagLabel endet schon mit einem Punkt.
  const bestaetigung = `Verabredet${angelegtAm ? ` für ${angelegtAm}` : ""}`.replace(/\.?$/, ".");
  const p = await ladePartnerschaft(user.sub, id);
  if (!p) notFound();
  const profile = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(profile.timezone);
  const zurueck = `/freunde/${id}`;

  const [vergleich, zeilenVerf, zeilen] = await Promise.all([
    vergleicheMitPartner(user.sub, id),
    ladeVerfuegbarkeit(user.sub),
    ladeVerabredungen([id]),
  ]);
  const fuerDiesen = zeilenVerf.filter((z) => z.partnerschaftId === id);
  const regeln = zeilen.filter((z) => !z.datum && z.weekdays && z.weekdays.length > 0);
  const namen = new Map([[id, p.partnerName]]);
  const kommende = termineImZeitraum((d) => loeseVerabredungen(zeilen, d, namen), heute, verschiebeTag(heute, 41));
  // Schon verabredete Tage fallen aus dem Vorschlag — sonst stuende das
  // Formular auf dem Tag, der gerade eben angelegt wurde.
  const beste = nachEignung(vergleich.tage).filter((t) => !t.schonVerabredet);
  // Gemeinsame Wochentage — die Schnittmenge der zwei Leisten, in Worten.
  const gemeinsameTage = WOCHENTAGE.map((k, i) => ({ k, f: schnittFenster(vergleich.meineFenster, vergleich.seineFenster, i + 1) })).filter((x) => x.f);

  // Vorbelegung des Formulars: aus dem angeklickten Tag, sonst der beste.
  const vorDatum = datumRoh && /^\d{4}-\d{2}-\d{2}$/.test(datumRoh) ? datumRoh : (beste[0]?.datum ?? "");
  const vorZeit = zeitRoh && istUhrzeit(zeitRoh) ? zeitRoh : (beste[0]?.startVorschlag ?? "");
  const vorTyp = istGemeinsamTyp(typRoh) ? typRoh : (beste[0]?.typ ?? "locker");

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/freunde" className={STILL}>
            ← Freunde
          </Link>
        </p>
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand/15 font-[family-name:var(--font-display)] text-[20px] font-medium text-brand"
          >
            {p.partnerName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
              {p.partnerName}
            </h1>
            <p className="mt-1 text-[13.5px] text-muted">
              <span className="font-medium text-brand">✓ Trainingspartner</span> seit {tagLabel(p.seit.toISOString().slice(0, 10))} ·{" "}
              {p.eingeladenVon === user.sub ? "hat deine Einladung angenommen" : "du hast die Einladung angenommen"}
            </p>
          </div>
        </div>
      </header>

      {(fehler || neu === "1" || angelegt || verfuegbarkeit) && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {neu === "1" && <Hinweis>Ihr seid jetzt Trainingspartner. Gib auf der Seite Freunde an, wann du könntest — dann zeigt diese Seite, welche Tage passen.</Hinweis>}
          {angelegt === "plan" && (
            <Hinweis>
              {bestaetigung} Dein Plan wird jetzt darauf angepasst, der von {p.partnerName} gleich oder spätestens bei seiner nächsten
              Planpflege — euer Coach plant je die eigene Einheit hinein und verschiebt, was an dem Tag sonst lag. Bei dir dauert das ein
              bis zwei Minuten; danach steht die Einheit auf{" "}
              <Link href="/plan" className="underline decoration-dotted underline-offset-4">
                deinem Plan
              </Link>
              . {p.partnerName} bekommt eine kurze Nachricht.
            </Hinweis>
          )}
          {angelegt === "1" && (
            <Hinweis>
              {bestaetigung} Der Tag liegt noch hinter eurem Plan — sobald der Plan so weit reicht, plant euer Coach je die eigene Einheit
              darauf ein. {p.partnerName} bekommt eine kurze Nachricht.
            </Hinweis>
          )}
          {verfuegbarkeit === "gesetzt" && <Hinweis>Gespeichert — gilt nur für {p.partnerName}.</Hinweis>}
          {verfuegbarkeit === "geloescht" && <Hinweis>Zurückgesetzt — für {p.partnerName} gelten wieder deine allgemeinen Angaben.</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Wann ihr könnt</h2>
        <div className="grid gap-4 sm:grid-cols-[6rem_1fr] sm:items-center">
          <span className="text-[13.5px] font-medium text-ink">Du</span>
          <div className="space-y-1">
            <WochenLeiste fenster={vergleich.meineFenster} />
            <p className="text-[12.5px] text-muted">
              {fensterText(vergleich.meineFenster)}
              {vergleich.meineFenster.length === 0 ? (
                <>
                  {" "}
                  —{" "}
                  <Link href="/freunde#wann" className="underline decoration-dotted underline-offset-4 hover:text-ink">
                    auf der Seite Freunde angeben
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <span className="text-[13.5px] font-medium text-ink">{p.partnerName}</span>
          <div className="space-y-1">
            <WochenLeiste fenster={vergleich.seineFenster} ton="ink" />
            <p className="text-[12.5px] text-muted">{fensterText(vergleich.seineFenster)}</p>
          </div>
          <span className="text-[13.5px] font-medium text-ink">Gemeinsam</span>
          <p className="text-[13.5px] text-ink">
            {gemeinsameTage.length === 0
              ? "kein Wochentag, den ihr beide anbietet"
              : gemeinsameTage.map((x) => `${x.k} ${x.f!.von}–${x.f!.bis}`).join(" · ")}
          </p>
        </div>
        <details className="rounded-xl border border-hairline p-4">
          <summary className="cursor-pointer text-[13.5px] text-ink">
            Für {p.partnerName} anders angeben {fuerDiesen.length > 0 ? "(gesetzt)" : ""}
          </summary>
          <form action={setzeVerfuegbarkeitAction} className="mt-3 space-y-3">
            <input type="hidden" name="zurueck" value={zurueck} />
            <input type="hidden" name="partnerschaftId" value={id} />
            <p className="text-[12.5px] text-muted">Ersetzt für {p.partnerName} deine allgemeinen Angaben. Keine Wochentage gewählt = zurücksetzen.</p>
            <WochentagWahl vorgewaehlt={fuerDiesen[0]?.weekdays ?? []} />
            <div className="grid gap-3 sm:grid-cols-3">
              <label>
                <span className="mb-1 block text-[11.5px] text-muted">von (optional)</span>
                <input name="von" type="time" defaultValue={fuerDiesen[0]?.startTime ?? ""} className={eingabe} />
              </label>
              <label>
                <span className="mb-1 block text-[11.5px] text-muted">bis (optional)</span>
                <input name="bis" type="time" defaultValue={fuerDiesen[0]?.endTime ?? ""} className={eingabe} />
              </label>
              <div className="flex items-end">
                <SubmitButton className={LEISE} pendingText="Speichere…">
                  Speichern
                </SubmitButton>
              </div>
            </div>
            {fuerDiesen.length > 0 && <p className="text-[12px] text-faint">Zurzeit: {fuerDiesen.map((z) => zeitSpanne(z)).join(", ")}</p>}
          </form>
        </details>
      </section>

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Die nächsten vier Wochen</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Jeder Tag, den ihr beide anbietet, verglichen mit euren Plänen. {p.partnerName} sieht deinen Plan nicht — nur, ob der Tag
            passt; du seinen auch nicht.
          </p>
        </div>
        {vergleich.grund ? (
          <Hinweis art={vergleich.meineAngabe ? "info" : "warnung"}>{vergleich.grund}</Hinweis>
        ) : (
          <ul className="divide-y divide-hairline">
            {vergleich.tage.map((t) => {
              const stil = URTEIL_STIL[t.urteil] ?? URTEIL_STIL.offen;
              return (
                <li key={t.datum} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span aria-hidden="true" className={`mt-[6px] h-3 w-3 shrink-0 rounded-full ${stil.punkt}`} />
                    <span className="min-w-0">
                      <span className="tnum text-[15px] font-medium text-ink">{tagLabel(t.datum)}</span>
                      <span className={`ml-2 text-[13px] font-medium ${stil.text}`}>{URTEIL_LABEL[t.urteil]}</span>
                      {t.schonVerabredet && (
                        <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-[12px] font-medium text-brand">✓ verabredet</span>
                      )}
                      <span className="block text-[13px] leading-relaxed text-muted">
                        {t.satz} <span className="tnum text-faint">({t.fenster.von}–{t.fenster.bis})</span>
                      </span>
                    </span>
                  </div>
                  {t.urteil !== "nein" && !t.schonVerabredet && (
                    <Link
                      href={`${zurueck}?datum=${t.datum}&zeit=${t.startVorschlag}&typ=${t.typ ?? "locker"}#verabreden`}
                      className={LEISE}
                    >
                      Verabreden
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-[12px] text-faint">
          ● passt · ◐ passt knapp oder nur mit Umplanung · ○ möglich, aber ohne Plan-Abgleich · ✕ passt nicht (der Grund steht dabei)
        </p>
      </section>

      <section id="verabreden" className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Verabreden</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Einmal oder jede Woche. Ihr teilt Termin und Struktur, nicht die Intensität — {GEMEINSAM_TYP_ERKLAERUNG.hart}
          </p>
        </div>
        {/*
          key: ein Klick auf "Verabreden" in der Liste oben aendert nur die
          Suchparameter, React behaelt das Formular. Ein neuer defaultValue
          erreicht ein Feld dann nur, solange es niemand angefasst hat — war
          das Datum einmal geaendert, blieb es beim alten Tag, waehrend der
          Hinweis darunter schon den neuen nannte (im Browser nachgestellt,
          23.09.2026). Mit dem Schluessel baut sich das Formular neu auf.
        */}
        <form key={`${vorDatum}|${vorZeit}|${vorTyp}`} action={addVerabredungAction} className="space-y-3 rounded-xl border border-hairline p-4">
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
              <input name="datum" type="date" min={heute} defaultValue={vorDatum} className={eingabe} />
            </label>
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">Wochentage (jede Woche)</span>
              <WochentagWahl vorgewaehlt={vorDatum ? [wochentagIso(vorDatum)] : []} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Uhrzeit</span>
              <input name="startTime" type="time" defaultValue={vorZeit} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Dauer (Min)</span>
              <input name="dauerMin" type="number" min={15} max={600} step={5} defaultValue={60} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Struktur</span>
              <select name="typ" defaultValue={vorTyp} className={eingabe} aria-label="Struktur der gemeinsamen Einheit">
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
          <p className="text-[12px] text-faint">
            {vorDatum
              ? `Vorausgefüllt mit ${tagLabel(vorDatum)} — ihr könnt jeden Tag nehmen, aber dann verbiegt einer seinen Plan.`
              : "Ihr könnt jeden Tag nehmen — aber dann verbiegt einer seinen Plan."}
          </p>
        </form>
      </section>

      {(regeln.length > 0 || kommende.length > 0) && (
        <section className="rise rise-5 space-y-3 border-t border-hairline pt-6">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Eure Verabredungen</h2>
          {regeln.map((r) => (
            <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13.5px]">
              <span className="text-ink">
                {regelText(r.weekdays ?? [])}
                {r.startTime ? ` um ${r.startTime}` : ""}
                {r.dauerMin ? `, ${r.dauerMin} Min` : ""} · {istGemeinsamTyp(r.typ) ? GEMEINSAM_TYP_LABEL[r.typ] : r.typ}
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
          <p className="text-[12px] text-faint">
            Status (halten / kleiner / absagen) setzt du auf der Seite{" "}
            <Link href="/freunde" className="underline decoration-dotted underline-offset-4">
              Freunde
            </Link>
            .
          </p>
        </section>
      )}

      <section className="rise rise-6 space-y-3 border-t border-hairline pt-6">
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
