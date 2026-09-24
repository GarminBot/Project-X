/**
 * /einwilligung — Gesundheitsdaten samt KI-Auswertung, AGB und Alter, EIN Mal
 * und mit Nachweis (lib/einwilligung.ts). Neue Konten kommen hier vor der
 * Einrichtung vorbei, bestehende einmal beim naechsten Oeffnen von Dashboard,
 * Plan oder Coach.
 *
 * Zwei getrennte Haekchen, weil es zwei verschiedene Dinge sind: das eine ist
 * eine Einwilligung (widerrufbar), das andere ein Vertrag. Beide sind Pflicht
 * — ohne Gesundheitsdaten gibt es keinen Trainingsplan, und das steht hier
 * offen, statt es in einer Einwilligung zu verstecken.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SubmitButton from "@/components/SubmitButton";
import { ANBIETER } from "@/lib/anbieter";
import { requireExistingUser } from "@/lib/auth";
import { einwilligungsZiel } from "@/lib/einwilligung";
import { gibEinwilligungAction } from "@/lib/einwilligungActions";
import { getAthleteProfile } from "@/lib/repo";

export const metadata: Metadata = { title: "Einwilligung" };

const LINK = "text-ink underline decoration-dotted underline-offset-4 hover:text-brand";
const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";

export default async function EinwilligungSeite({ searchParams }: { searchParams: Promise<{ weiter?: string; fehler?: string }> }) {
  const user = await requireExistingUser();
  const [profile, params] = await Promise.all([getAthleteProfile(user.sub), searchParams]);
  const weiter = einwilligungsZiel(params.weiter);
  if (profile.einwilligungAm) redirect(weiter);
  const neu = !profile.coachIntroCompleted;

  return (
    <div className="mx-auto w-full max-w-[40rem] space-y-8 py-6">
      <header className="rise rise-1 space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">{neu ? "Bevor es losgeht" : "Einmal kurz"}</p>
        <h1 className="font-[family-name:var(--font-display)] text-[30px] font-medium leading-[1.1] tracking-[-0.015em] text-ink">
          Deine Einwilligung
        </h1>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
          {neu
            ? "Sniixx arbeitet mit deinen Trainings- und Gesundheitsdaten. Dafür brauche ich zwei Bestätigungen von dir, bevor du loslegst."
            : "Sniixx fragt deine Einwilligung jetzt ausdrücklich ab, statt sie aus dem Verbinden eines Geräts abzuleiten. Einmal bestätigen, dann geht es weiter wie bisher."}
        </p>
      </header>

      <section className="rise rise-2 space-y-3 border-t border-hairline pt-6 text-[14.5px] leading-relaxed text-ink">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.1em] text-faint">Was mit deinen Daten geschieht</h2>
        <ul className="list-disc space-y-2 pl-5 marker:text-faint">
          <li>
            Sniixx liest deine Trainings, Schlaf, Puls, Herzratenvariabilität, Gewicht und deine eigenen Angaben zu Befinden,
            Verletzungen und Krankheit. Das sind Gesundheitsdaten, und die sind besonders geschützt.
          </li>
          <li>
            Damit dein Coach planen und antworten kann, gehen Ausschnitte davon an KI-Sprachmodelle: über den Vermittler
            OpenRouter an Rechenanbieter, die ihren Sitz überwiegend in den USA haben. Zum Training ihrer Modelle dürfen sie die Daten nicht verwenden.
          </li>
          <li>
            Gespeichert wird in Zürich. Sniixx verkauft nichts und betreibt keine Werbung. Exportieren und löschen kannst du
            alles jederzeit auf deiner Profilseite.
          </li>
        </ul>
        <p className="text-muted">
          Alles im Detail steht in der{" "}
          <Link href="/datenschutz" target="_blank" className={LINK}>
            Datenschutzerklärung
          </Link>
          .
        </p>
      </section>

      <form action={gibEinwilligungAction} className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <input type="hidden" name="weiter" value={weiter} />
        <label className="flex items-start gap-3 text-[14.5px] leading-relaxed text-ink">
          <input type="checkbox" name="gesundheit" value="ja" required className="mt-1.5 accent-brand" />
          <span>
            Ich willige ein, dass Sniixx meine Trainings- und Gesundheitsdaten verarbeitet und dafür Ausschnitte an
            KI-Sprachmodelle übermittelt, wie in der Datenschutzerklärung beschrieben. Widerrufen kann ich jederzeit, indem
            ich mein Konto lösche oder an {ANBIETER.mail} schreibe.
          </span>
        </label>
        <label className="flex items-start gap-3 text-[14.5px] leading-relaxed text-ink">
          <input type="checkbox" name="agb" value="ja" required className="mt-1.5 accent-brand" />
          <span>
            Ich akzeptiere die{" "}
            <Link href="/agb" target="_blank" className={LINK}>
              AGB
            </Link>{" "}
            und bin mindestens 16 Jahre alt.
          </span>
        </label>
        {params.fehler && (
          <p role="alert" className="text-[13.5px] text-amber-700 dark:text-amber-400">
            Bitte bestätige beide Punkte. Ohne sie kann Sniixx nicht mit deinen Daten arbeiten.
          </p>
        )}
        <SubmitButton className={PRIMAER} pendingText="Speichere…">
          Einverstanden, weiter
        </SubmitButton>
      </form>

      <p className="rise rise-3 max-w-[60ch] text-[13px] leading-relaxed text-faint">
        Nicht einverstanden? Dann kann Sniixx nicht mit deinen Daten arbeiten. Auf deiner{" "}
        <Link href="/profil" className={LINK}>
          Profilseite
        </Link>{" "}
        kannst du alles herunterladen und dein Konto löschen.
      </p>
    </div>
  );
}
