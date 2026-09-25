/**
 * Die oeffentliche Datenschutzerklaerung.
 *
 * Gebaut wie /start: der Text liegt in content/datenschutz.md, damit der
 * Betreiber ihn direkt auf GitHub aendern kann (Adresse nachtragen, einen
 * neuen Anbieter ergaenzen), ohne Code anzufassen. Gerendert mit demselben
 * Markdown-Leser wie /start und /framework — kein zweiter Renderer.
 *
 * Oeffentlich, weil Apple (TestFlight, App Store) und jeder Interessent die
 * Seite OHNE Konto lesen koennen muessen. Sie liest keine Athletendaten und
 * ruft weder requireExistingUser() noch getCurrentUser(); der Proxy laesst
 * sie ueber einen exakten Eintrag in lib/oeffentlichePfade.ts durch.
 */

import type { Metadata } from "next";
import Link from "next/link";
import MarkdownLeicht from "@/components/framework/MarkdownLeicht";
import { inhaltsSeite } from "@/lib/landingDoc";

export function generateMetadata(): Metadata {
  const { kopf } = inhaltsSeite("datenschutz");
  return {
    title: kopf.titel || "Datenschutz",
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: "/datenschutz" },
  };
}

export default function DatenschutzSeite() {
  const { kopf, text } = inhaltsSeite("datenschutz");
  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-4">
        <p className="text-[12.5px] text-muted">Sniixx · Rechtliches</p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          {kopf.titel || "Datenschutz"}
        </h1>
        {kopf.untertitel && <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">{kopf.untertitel}</p>}
      </header>

      <div className="rise rise-2 border-t border-hairline pt-2">
        <MarkdownLeicht text={text} />
      </div>

      <div className="rise rise-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-6 text-[13.5px]">
        <Link href="/start" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Zur Startseite
        </Link>
        <Link href="/login" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Anmelden
        </Link>
      </div>
    </div>
  );
}
