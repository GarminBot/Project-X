/**
 * Die oeffentlichen Allgemeinen Geschaeftsbedingungen.
 *
 * Gebaut wie /datenschutz: der Text liegt in content/agb.md, gerendert mit
 * demselben Markdown-Leser. Oeffentlich, weil die AGB VOR dem Abschluss eines
 * Abos lesbar sein muessen — auch von jemandem, der noch kein Konto hat —
 * und weil Stripe fuer die TWINT-Freischaltung eine erreichbare Seite mit
 * den Vertragsbedingungen verlangt. Liest keine Athletendaten.
 */

import type { Metadata } from "next";
import Link from "next/link";
import MarkdownLeicht from "@/components/framework/MarkdownLeicht";
import { inhaltsSeite } from "@/lib/landingDoc";

export function generateMetadata(): Metadata {
  const { kopf } = inhaltsSeite("agb");
  return {
    title: kopf.titel || "AGB",
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: "/agb" },
  };
}

export default function AgbSeite() {
  const { kopf, text } = inhaltsSeite("agb");
  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-4">
        <p className="text-[12.5px] text-muted">Sniixx · Rechtliches</p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          {kopf.titel || "Allgemeine Geschäftsbedingungen"}
        </h1>
        {kopf.untertitel && <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">{kopf.untertitel}</p>}
      </header>

      <div className="rise rise-2 border-t border-hairline pt-2">
        <MarkdownLeicht text={text} />
      </div>

      <div className="rise rise-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-6 text-[13.5px]">
        <Link href="/impressum" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Impressum
        </Link>
        <Link href="/datenschutz" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Datenschutz
        </Link>
        <Link href="/abo" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Zum Abo
        </Link>
      </div>
    </div>
  );
}
