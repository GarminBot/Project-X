/**
 * /admin/runclubs/[id] — einen Club pflegen: Angaben, Bilder, Laeufe, und
 * einzelne Tage absagen (Club-Ausnahme). Nur der Betreiber.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { SPORTS } from "@/lib/framework";
import { todayIsoZurich } from "@/lib/time";
import { ladeRunclub, MAX_BILDER } from "@/lib/runclubRepo";
import { clubTermineAlle } from "@/lib/runclubAnzeige";
import { GEMEINSAM_TYPEN, GEMEINSAM_TYP_LABEL, regelText, tagLabel } from "@/lib/partnerTermine";
import {
  addRunclubLaufAction,
  aktualisiereRunclubAction,
  loescheRunclubAction,
  loescheRunclubBildAction,
  loescheRunclubLaufAction,
  setzeLaufAusnahmeAction,
} from "@/lib/runclubActions";
import RunclubBilder from "@/components/admin/RunclubBilder";
import WochentagWahl from "@/components/freunde/WochentagWahl";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Runclub (Admin)" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

export default async function AdminRunclubSeite({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fehler?: string; angelegt?: string; gespeichert?: string; lauf?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const { fehler, angelegt, gespeichert, lauf } = await searchParams;
  const club = await ladeRunclub(id);
  if (!club) notFound();
  const heute = todayIsoZurich();
  const termine = await clubTermineAlle([id], heute, 28);
  const regeln = club.laeufe.filter((l) => !l.regelId && l.weekdays && l.weekdays.length > 0);
  const einmalige = club.laeufe.filter((l) => !l.regelId && l.datum).sort((a, b) => (a.datum! < b.datum! ? -1 : 1));
  const ausnahmen = club.laeufe.filter((l) => l.regelId && l.datum);

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/admin/runclubs" className={STILL}>
            ← Runclubs
          </Link>
          <span className="mx-2 text-faint">·</span>
          <Link href={`/runclubs/${id}`} className={STILL}>
            Athleten-Ansicht
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          {club.name}
        </h1>
        <p className="text-[13.5px] text-muted">
          {club.mitglieder} {club.mitglieder === 1 ? "Mitglied" : "Mitglieder"} · {club.aktiv ? "aktiv" : "inaktiv"}
        </p>
      </header>

      {(fehler || angelegt === "1" || gespeichert === "1" || lauf === "1") && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {angelegt === "1" && <Hinweis>Club angelegt. Jetzt Bilder und Läufe dazu.</Hinweis>}
          {gespeichert === "1" && <Hinweis>Gespeichert.</Hinweis>}
          {lauf === "1" && <Hinweis>Lauf eingetragen — Mitglieder sehen ihn ab jetzt und können sich dafür eintragen.</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-4 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Angaben</h2>
        <form action={aktualisiereRunclubAction} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="runclubId" value={id} />
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[11.5px] text-muted">Name</span>
            <input name="name" required maxLength={120} defaultValue={club.name} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Ort</span>
            <input name="ort" maxLength={120} defaultValue={club.ort} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Treffpunkt</span>
            <input name="treffpunkt" maxLength={200} defaultValue={club.treffpunkt} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Sportart</span>
            <select name="sport" defaultValue={club.sport} className={eingabe} aria-label="Sportart">
              {SPORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Website</span>
            <input name="link" type="url" maxLength={300} defaultValue={club.link ?? ""} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Instagram (Handle oder Link)</span>
            <input name="instagram" maxLength={120} defaultValue={club.instagram} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Ansprechperson</span>
            <input name="ansprechperson" maxLength={120} defaultValue={club.ansprechperson} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Kontakt (E-Mail oder WhatsApp-Gruppe)</span>
            <input name="kontakt" maxLength={200} defaultValue={club.kontakt} className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Kosten</span>
            <input name="kosten" maxLength={120} defaultValue={club.kosten} placeholder="gratis" className={eingabe} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[11.5px] text-muted">Für wen (Niveau, Tempogruppen)</span>
            <input name="niveau" maxLength={300} defaultValue={club.niveau} placeholder="Alle Niveaus — Gruppen 5:00 / 5:45 / 6:30 min/km" className={eingabe} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[11.5px] text-muted">Beschreibung</span>
            <textarea name="beschreibung" rows={5} maxLength={4000} defaultValue={club.beschreibung} className={eingabe} />
          </label>
          <label className="flex items-center gap-2 text-[13.5px] text-ink sm:col-span-2">
            <input type="hidden" name="aktiv" value="0" />
            <input type="checkbox" name="aktiv" value="1" defaultChecked={club.aktiv} className="accent-[color:var(--brand)]" /> nimmt neue Mitglieder auf
          </label>
          <div className="sm:col-span-2">
            <SubmitButton className={PRIMAER} pendingText="Speichere…">
              Speichern
            </SubmitButton>
          </div>
        </form>
      </section>

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Bilder</h2>
        {club.bildIds.length > 0 && (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {club.bildIds.map((b) => (
              <li key={b} className="space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/runclubs/bild/${b}`} alt="" className="h-28 w-full rounded-lg object-cover" />
                <form action={loescheRunclubBildAction}>
                  <input type="hidden" name="runclubId" value={id} />
                  <input type="hidden" name="bildId" value={b} />
                  <button type="submit" className={STILL}>
                    löschen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <RunclubBilder runclubId={id} anzahl={club.bildIds.length} max={MAX_BILDER} />
      </section>

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        <div>
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Läufe und Termine</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Wöchentlich (jeden Dienstag 18:30) oder einmalig (der Longrun am Samstag) — jederzeit nachtragbar. Mitglieder sehen die
            Läufe als Info; in ihren Plan kommt ein Lauf erst, wenn sie sich dafür eintragen oder ihn mit dem Coach abmachen.
          </p>
        </div>
        {[...regeln, ...einmalige].length > 0 && (
          <ul className="divide-y divide-hairline">
            {[...regeln, ...einmalige].map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <span className="font-medium text-ink">{l.titel}</span>
                  <span className="block text-muted">
                    {l.weekdays && l.weekdays.length > 0 ? regelText(l.weekdays) : l.datum ? tagLabel(l.datum) : ""}
                    {l.startTime ? ` um ${l.startTime}` : ""}
                    {l.dauerMin ? ` · ${l.dauerMin} Min` : ""}
                    {l.distanzKm ? ` · ${l.distanzKm} km` : ""} · {GEMEINSAM_TYP_LABEL[(l.typ as keyof typeof GEMEINSAM_TYP_LABEL) ?? "locker"] ?? l.typ}
                    {l.treffpunkt ? ` · ${l.treffpunkt}` : ""}
                  </span>
                </span>
                <form action={loescheRunclubLaufAction}>
                  <input type="hidden" name="runclubId" value={id} />
                  <input type="hidden" name="laufId" value={l.id} />
                  <button type="submit" className={STILL}>
                    löschen
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addRunclubLaufAction} className="space-y-3 rounded-xl border border-hairline p-4">
          <input type="hidden" name="runclubId" value={id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11.5px] text-muted">Titel</span>
              <input name="titel" required maxLength={120} placeholder="Dienstagslauf" className={eingabe} />
            </label>
            <div className="flex flex-wrap gap-4 text-[13.5px] text-ink sm:col-span-2">
              <label className="flex items-center gap-2">
                <input type="radio" name="rhythmus" value="regel" defaultChecked className="accent-[color:var(--brand)]" /> jede Woche
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="rhythmus" value="einmal" className="accent-[color:var(--brand)]" /> einmalig
              </label>
            </div>
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">Wochentage (jede Woche)</span>
              <WochentagWahl />
            </div>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Datum (einmalig)</span>
              <input name="datum" type="date" min={heute} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Uhrzeit</span>
              <input name="startTime" type="time" className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Dauer (Min)</span>
              <input name="dauerMin" type="number" min={15} max={600} step={5} defaultValue={60} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Art</span>
              <select name="typ" defaultValue="locker" className={eingabe} aria-label="Art des Laufs">
                {GEMEINSAM_TYPEN.map((t) => (
                  <option key={t} value={t}>
                    {GEMEINSAM_TYP_LABEL[t]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Distanz (km, optional)</span>
              <input name="distanzKm" type="number" min={1} max={200} step={0.5} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Treffpunkt (wenn anders als der Club)</span>
              <input name="treffpunkt" maxLength={200} className={eingabe} />
            </label>
            <label>
              <span className="mb-1 block text-[11.5px] text-muted">Beschreibung</span>
              <input name="beschreibung" maxLength={2000} placeholder="Tempogruppen 5:00 / 5:45 / 6:30" className={eingabe} />
            </label>
          </div>
          <SubmitButton className={LEISE} pendingText="Trage ein…">
            Lauf eintragen
          </SubmitButton>
        </form>
      </section>

      {termine.length > 0 && (
        <section className="rise rise-5 space-y-4 border-t border-hairline pt-6">
          <div>
            <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Die nächsten vier Wochen</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">Fällt ein Tag aus (Feiertag, Wetter): hier absagen — der Tag verschwindet aus den Plänen aller Mitglieder.</p>
          </div>
          <ul className="divide-y divide-hairline">
            {termine.map((t) => (
              <li key={`${t.id}-${t.datum}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-[13.5px]">
                <span className="text-ink">
                  <span className="tnum">{tagLabel(t.datum)}</span>
                  {t.startTime ? ` ${t.startTime}` : ""} · {t.titel}
                </span>
                {t.regelId && (
                  <form action={setzeLaufAusnahmeAction}>
                    <input type="hidden" name="runclubId" value={id} />
                    <input type="hidden" name="regelId" value={t.regelId} />
                    <input type="hidden" name="datum" value={t.datum} />
                    <button type="submit" className={STILL}>
                      fällt aus
                    </button>
                  </form>
                )}
              </li>
            ))}
            {ausnahmen
              .filter((a) => a.entfaellt && a.datum! >= heute)
              .map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-[13.5px]">
                  <span className="text-muted line-through decoration-hairline">
                    <span className="tnum">{tagLabel(a.datum!)}</span> · {a.titel}
                  </span>
                  <form action={setzeLaufAusnahmeAction}>
                    <input type="hidden" name="runclubId" value={id} />
                    <input type="hidden" name="regelId" value={a.regelId!} />
                    <input type="hidden" name="datum" value={a.datum!} />
                    <input type="hidden" name="ausnahmeId" value={a.id} />
                    <input type="hidden" name="aufheben" value="1" />
                    <button type="submit" className={STILL}>
                      findet doch statt
                    </button>
                  </form>
                </li>
              ))}
          </ul>
        </section>
      )}

      <section className="rise rise-6 space-y-3 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Club löschen</h2>
        <p className="text-[13.5px] leading-relaxed text-muted">Unwiderruflich: Bilder, Läufe und Mitgliedschaften gehen mit. Die Pläne der Mitglieder verlieren die Termine beim nächsten Aufruf.</p>
        <form action={loescheRunclubAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="runclubId" value={id} />
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Zur Bestätigung LOESCHEN tippen</span>
            <input name="bestaetigung" className={eingabe} autoComplete="off" />
          </label>
          <SubmitButton className={`${LEISE} text-rose-600 dark:text-rose-400`} pendingText="Lösche…">
            Club löschen
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
