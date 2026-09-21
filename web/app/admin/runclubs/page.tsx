/**
 * /admin/runclubs — Runclubs anlegen (nur der Betreiber).
 *
 * Eigene Seite statt einer weiteren Karte auf /admin: die Club-Pflege hat
 * Formulare, Bilder und Laeufe — das sprengt eine Karte. /admin verlinkt
 * hierher.
 */

import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { SPORTS } from "@/lib/framework";
import { ladeRunclubsFuerAdmin } from "@/lib/runclubRepo";
import { legeRunclubAnAction } from "@/lib/runclubActions";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Runclubs (Admin)" };

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";

export default async function AdminRunclubsSeite({ searchParams }: { searchParams: Promise<{ fehler?: string; geloescht?: string }> }) {
  await requireAdmin();
  const { fehler, geloescht } = await searchParams;
  const clubs = await ladeRunclubsFuerAdmin();

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/admin" className={STILL}>
            ← Engines
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          Runclubs
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Ein Club, den du hier anlegst, steht allen Athleten unter /runclubs offen — ohne Link. Seine Läufe erreichen den Plan
          jedes Mitglieds als feste Termine.
        </p>
      </header>

      {(fehler || geloescht === "1") && (
        <section className="rise rise-2 space-y-2">
          {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}
          {geloescht === "1" && <Hinweis>Club gelöscht — samt Bildern, Läufen und Mitgliedschaften.</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-3 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Bestehende Clubs</h2>
        {clubs.length === 0 ? (
          <p className="text-[14px] text-muted">Noch keiner.</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {clubs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <Link href={`/admin/runclubs/${c.id}`} className="text-[15px] font-medium text-ink underline decoration-dotted underline-offset-4 hover:text-brand">
                  {c.name}
                </Link>
                <span className="text-[12.5px] text-faint">
                  {c.ort ? `${c.ort} · ` : ""}
                  {c.mitglieder} {c.mitglieder === 1 ? "Mitglied" : "Mitglieder"} · {c.bildIds.length} {c.bildIds.length === 1 ? "Bild" : "Bilder"}
                  {c.aktiv ? "" : " · inaktiv"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Neuer Club</h2>
        <form action={legeRunclubAnAction} className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[11.5px] text-muted">Name</span>
            <input name="name" required maxLength={120} placeholder="Runclub Zürich" className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Ort</span>
            <input name="ort" maxLength={120} placeholder="Zürich" className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Treffpunkt</span>
            <input name="treffpunkt" maxLength={200} placeholder="Bürkliplatz, beim Brunnen" className={eingabe} />
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Sportart</span>
            <select name="sport" defaultValue="laufsport" className={eingabe} aria-label="Sportart">
              {SPORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-[11.5px] text-muted">Website oder Instagram</span>
            <input name="link" type="url" maxLength={300} placeholder="https://…" className={eingabe} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-[11.5px] text-muted">Beschreibung</span>
            <textarea name="beschreibung" rows={4} maxLength={4000} className={eingabe} placeholder="Wer ihr seid, für wen der Club ist, wie ein Lauf abläuft." />
          </label>
          <div className="sm:col-span-2">
            <SubmitButton className={PRIMAER} pendingText="Lege an…">
              Club anlegen
            </SubmitButton>
          </div>
        </form>
      </section>
    </div>
  );
}
