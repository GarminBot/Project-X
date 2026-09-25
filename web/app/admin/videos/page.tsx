/**
 * /admin/videos — was die Athleten an den Uebungsvideos geaendert haben (nur
 * der Betreiber).
 *
 * Die Videos waehlen die Athleten gemeinsam (lib/uebungVideoWahl.ts): ein
 * gesperrtes zeigt die Uebung niemandem mehr, ein gewaehltes sehen alle. Ein
 * Athlet kann nur seine EIGENE Sperre zuruecknehmen — sperrt jemand aus
 * Versehen ein gutes Video oder loescht danach sein Konto, bleibt es gesperrt.
 * Hier sieht der Betreiber jede Aenderung und kann sie aufheben, oder eine
 * schlechte Wahl selbst sperren (gewuenscht am 24.09.2026).
 *
 * KEINE NAMEN. Je Video steht nur, wie viele Athleten es abgelehnt oder
 * abgespielt haben (lib/uebungVideoRepo.ts ladeVideoUebersicht) — die
 * Datenschutzerklaerung sagt, andere sehen "nie deinen Namen".
 */

import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { ladeVideoLage, ladeVideoUebersicht, type VideoUebersichtZeile } from "@/lib/uebungVideoRepo";
import { waehleVideo, GEPRUEFT_AB } from "@/lib/uebungVideoWahl";
import { uebungsName, type UebungVideo } from "@/lib/uebungVideos";
import { videoEntsperrenAdminAction, videoSperrenAdminAction } from "@/lib/uebungVideoAdminActions";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Übungsvideos (Admin)" };

const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";
const LINK = "text-ink underline decoration-dotted underline-offset-4 hover:text-brand";
const KNOPF_LEISE =
  "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink disabled:opacity-60";

const GRUND: Record<string, string> = {
  andere_uebung: "zeigt eine andere Übung",
  schlecht_erklaert: "schlecht erklärt",
  anderes: "anderer Grund",
  ersetzt: "durch ein anderes ersetzt",
  betreiber: "vom Betreiber gesperrt",
};

function wann(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Zurich" });
}

function YoutubeLink({ id, titel }: { id: string; titel: string }) {
  // Ein Klick hier oeffnet YouTube in einem neuen Fenster — die Seite selbst
  // laedt nichts von Google.
  return (
    <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer" className={LINK}>
      {titel}
    </a>
  );
}

function Versteckt({ schluessel, videoId }: { schluessel: string; videoId: string }) {
  return (
    <>
      <input type="hidden" name="schluessel" value={schluessel} />
      <input type="hidden" name="videoId" value={videoId} />
    </>
  );
}

export default async function AdminVideosSeite({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const zeilen = await ladeVideoUebersicht();
  const schluessel = [...new Set(zeilen.map((z) => z.schluessel))];
  const lage = await ladeVideoLage(schluessel);
  const uebungen = schluessel
    .map((s) => ({
      s,
      name: uebungsName(s),
      aktuell: waehleVideo(s, lage),
      eintraege: zeilen.filter((z) => z.schluessel === s),
    }))
    .sort((a, b) => {
      // Uebungen mit Sperren zuerst — dort gibt es etwas zu entscheiden.
      const ga = a.eintraege.some((z) => z.gesperrtAm) ? 0 : 1;
      const gb = b.eintraege.some((z) => z.gesperrtAm) ? 0 : 1;
      return ga - gb || a.name.localeCompare(b.name, "de");
    });
  const gesperrt = zeilen.filter((z) => z.gesperrtAm).length;
  const gewaehlt = zeilen.filter((z) => z.gewaehltAm && !z.gesperrtAm).length;

  return (
    <div className="mx-auto w-full max-w-[52rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/admin" className={STILL}>
            ← Admin
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          Übungsvideos
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Was die Athleten an den Videos geändert haben. Ein gesperrtes Video zeigt die Übung niemandem mehr, ein gewähltes sehen alle.
          Ein Athlet kann nur seine eigene Sperre zurücknehmen — hier hebst du jede auf oder sperrst eine schlechte Wahl selbst. Wer
          etwas geändert hat, steht nirgends, nur wie viele.
        </p>
        <p className="tnum text-[13px] text-muted">
          {gesperrt} gesperrt · {gewaehlt} von Athleten gewählt · „geprüft“ ab {GEPRUEFT_AB} Athleten, die es abgespielt haben
        </p>
      </header>

      {(meldung || fehler) && (
        <section className="rise rise-2">
          {fehler ? <Hinweis art="warnung">{fehler}</Hinweis> : <Hinweis>{meldung}</Hinweis>}
        </section>
      )}

      {uebungen.length === 0 ? (
        <section className="rise rise-2 border-t border-hairline pt-6">
          <p className="text-[14px] text-muted">Noch nichts geändert — alle Übungen zeigen das Video aus der Liste.</p>
        </section>
      ) : (
        <ul className="rise rise-2 divide-y divide-hairline border-t border-hairline" aria-label="Übungen mit Änderungen">
          {uebungen.map(({ s, name, aktuell, eintraege }) => (
            <Uebung key={s} schluessel={s} name={name} aktuell={aktuell} eintraege={eintraege} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Uebung({
  schluessel,
  name,
  aktuell,
  eintraege,
}: {
  schluessel: string;
  name: string;
  aktuell: UebungVideo | null;
  eintraege: VideoUebersichtZeile[];
}) {
  const gesperrte = eintraege.filter((z) => z.gesperrtAm);
  // Gewaehlt, nicht gesperrt, aber nicht (mehr) das gezeigte — entsteht, wenn
  // zwei fast gleichzeitig waehlen. Selten, aber sichtbar statt verschwunden.
  const weitere = eintraege.filter((z) => z.gewaehltAm && !z.gesperrtAm && z.videoId !== aktuell?.id);
  return (
    <li className="space-y-3 py-5">
      <h2 className="text-[16px] font-medium text-ink">
        {name}
        {schluessel.startsWith("frei:") ? <span className="ml-2 text-[12px] font-normal text-faint">ohne Video in der Liste</span> : null}
      </h2>

      <div className="text-[13.5px] leading-relaxed">
        <p className="text-[11.5px] uppercase tracking-[0.06em] text-faint">Zeigt jetzt</p>
        {aktuell ? (
          <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="min-w-0">
              <YoutubeLink id={aktuell.id} titel={aktuell.titel} />
              <span className="text-muted">
                {aktuell.kanal ? ` · ${aktuell.kanal}` : ""} · {aktuell.herkunft === "athlet" ? "von einem Athleten gewählt" : "aus der Liste"} · abgespielt von{" "}
                {aktuell.gesehenVon ?? 0}
              </span>
              {aktuell.geprueft ? <span className="text-emerald-700 dark:text-emerald-400"> · ✓ geprüft</span> : null}
            </p>
            <form action={videoSperrenAdminAction}>
              <Versteckt schluessel={schluessel} videoId={aktuell.id} />
              <SubmitButton pendingText="Sperrt…" className={KNOPF_LEISE}>
                Sperren
              </SubmitButton>
            </form>
          </div>
        ) : (
          <p className="mt-0.5 text-muted">Keins — die Übung bietet den Athleten die Suche an.</p>
        )}
      </div>

      {gesperrte.length > 0 ? (
        <div>
          <p className="text-[11.5px] uppercase tracking-[0.06em] text-faint">Gesperrt</p>
          <ul className="mt-1 space-y-2.5">
            {gesperrte.map((z) => (
              <li key={z.videoId} className="rounded-[10px] border border-hairline px-3 py-2.5 text-[13px] leading-snug">
                <p className="min-w-0">
                  <YoutubeLink id={z.videoId} titel={z.titel} />
                  {z.kanal ? <span className="text-muted"> · {z.kanal}</span> : null}
                </p>
                <p className="tnum mt-0.5 text-[12.5px] text-muted">
                  {GRUND[z.sperrGrund ?? ""] ?? "gesperrt"} · {wann(z.gesperrtAm)} ·{" "}
                  {z.sperrGrund === "betreiber"
                    ? "ohne Athlet"
                    : z.abgelehntVon > 0
                      ? `abgelehnt von ${z.abgelehntVon} ${z.abgelehntVon === 1 ? "Athlet" : "Athleten"}`
                      : "wer es war, hat sein Konto gelöscht"}
                  {z.gewaehltAm ? " · war vorher gewählt" : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                  <form action={videoEntsperrenAdminAction}>
                    <Versteckt schluessel={schluessel} videoId={z.videoId} />
                    <input type="hidden" name="zeigen" value="1" />
                    <SubmitButton pendingText="Entsperrt…" className={`${KNOPF_LEISE} font-medium text-ink`}>
                      Entsperren und zeigen
                    </SubmitButton>
                  </form>
                  <form action={videoEntsperrenAdminAction}>
                    <Versteckt schluessel={schluessel} videoId={z.videoId} />
                    <SubmitButton pendingText="Entsperrt…" className={KNOPF_LEISE}>
                      Nur entsperren
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {weitere.length > 0 ? (
        <div>
          <p className="text-[11.5px] uppercase tracking-[0.06em] text-faint">Ebenfalls gewählt, nicht gezeigt</p>
          <ul className="mt-1 space-y-1.5">
            {weitere.map((z) => (
              <li key={z.videoId} className="flex flex-wrap items-baseline justify-between gap-x-4 text-[13px]">
                <span className="min-w-0">
                  <YoutubeLink id={z.videoId} titel={z.titel} />
                  <span className="text-muted"> · {wann(z.gewaehltAm)}</span>
                </span>
                <form action={videoSperrenAdminAction}>
                  <Versteckt schluessel={schluessel} videoId={z.videoId} />
                  <SubmitButton pendingText="Sperrt…" className={KNOPF_LEISE}>
                    Sperren
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}
