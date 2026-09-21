/**
 * /freunde/einladung/[code] — die Annahme einer Trainingspartner-Einladung.
 *
 * OEFFENTLICH (lib/oeffentlichePfade.ts): der Link kommt per WhatsApp, und wer
 * ihn oeffnet, hat meist noch kein Konto. Die Seite zeigt nur den Vornamen
 * des Einladenden und den Einwilligungstext (Abschnitt 7 des Auftrags).
 *
 *   - ohne Sitzung: "Anmelden" / "Konto erstellen" — beides ueber
 *     /api/freunde/einladung/merken, das den Code als Cookie festhaelt.
 *   - mit Sitzung: "Annehmen" — die Einwilligung ist der Klick.
 *
 * Kein requireExistingUser hier: das wuerde umleiten. getCurrentUser liefert
 * null, und dann ist die Seite eben die oeffentliche Fassung.
 */

import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { lesePartnerEinladung } from "@/lib/partnerRepo";
import { normalisierePartnerCode } from "@/lib/partnerEinladungCookie";
import { lehneEinladungAbAction, nimmEinladungAnAction } from "@/lib/partnerActions";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Einladung" };

const PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13.5px] text-ink transition-colors hover:bg-surface-2";

export default async function EinladungSeite({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ fehler?: string }>;
}) {
  const { code: roh } = await params;
  const { fehler } = await searchParams;
  const code = normalisierePartnerCode(decodeURIComponent(roh));
  const [einladung, user] = await Promise.all([code ? lesePartnerEinladung(code) : Promise.resolve(null), getCurrentUser()]);

  return (
    <div className="mx-auto w-full max-w-[40rem] space-y-8">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Trainingspartner</p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.08] tracking-[-0.015em] text-ink sm:text-[40px]">
          {einladung ? `${einladung.vonName} möchte mit dir trainieren` : "Diese Einladung gilt nicht mehr"}
        </h1>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
          {einladung
            ? "Ihr gebt beide an, wann ihr könntet, und Sniixx zeigt euch, an welchen Tagen ein gemeinsames Training zu euren Plänen passt — ohne dass einer seinen Plan verbiegt."
            : "Vielleicht wurde sie schon angenommen, oder der Link wurde erneuert. Bitte deinen Freund um einen neuen Link."}
        </p>
      </header>

      {fehler && (
        <section className="rise rise-2">
          <Hinweis art="warnung">{fehler}</Hinweis>
        </section>
      )}

      {einladung && (
        <section className="rise rise-2 space-y-4 rounded-2xl border border-hairline p-5">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">Was du damit erlaubst</h2>
          <p className="text-[15px] leading-relaxed text-ink">
            An den Tagen, die ihr beide anbietet, prüft die App, ob eure Trainings zusammenpassen. Der andere sieht deinen Plan
            nicht — nur, ob der Tag passt.
          </p>
          <p className="text-[13.5px] leading-relaxed text-muted">
            Ausgetauscht werden Termindaten (Datum, Uhrzeit, Dauer, Art, Status) — keine Messwerte, keine Pläne, keine
            Gesundheitsdaten. Du kannst den Freund jederzeit entfernen; das ist der Widerruf, sofort wirksam. Mehr in der{" "}
            <Link href="/datenschutz" className="underline decoration-dotted underline-offset-4 hover:text-ink">
              Datenschutzerklärung
            </Link>
            .
          </p>

          {user ? (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <form action={nimmEinladungAnAction}>
                <input type="hidden" name="code" value={einladung.code} />
                <SubmitButton className={PRIMAER} pendingText="Nehme an…">
                  Einladung annehmen
                </SubmitButton>
              </form>
              <form action={lehneEinladungAbAction}>
                <button type="submit" className={LEISE}>
                  Nicht annehmen
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <p className="text-[13.5px] text-muted">Zum Annehmen brauchst du ein Sniixx-Konto — melde dich an oder erstell eines. Die Einladung wartet.</p>
              <div className="flex flex-wrap items-center gap-3">
                <a href={`/api/freunde/einladung/merken?code=${encodeURIComponent(einladung.code)}&ziel=neu`} className={PRIMAER}>
                  Konto erstellen
                </a>
                <a href={`/api/freunde/einladung/merken?code=${encodeURIComponent(einladung.code)}&ziel=login`} className={LEISE}>
                  Anmelden
                </a>
              </div>
            </div>
          )}
        </section>
      )}

      {!einladung && (
        <p className="rise rise-2 text-[13.5px]">
          <Link href={user ? "/freunde" : "/start"} className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
            {user ? "Zu deinen Freunden" : "Zur Startseite"}
          </Link>
        </p>
      )}
    </div>
  );
}
