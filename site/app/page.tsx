import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";

/**
 * Die Startseite. Jeder Abschnitt ist eine Markdown-Datei unter
 * content/start/, das Layout steht hier. Phase 0 zeigt Hero und Fakten;
 * die uebrigen Abschnitte kommen in Phase 1 dazu.
 */
export function generateMetadata(): Metadata {
  const { kopf } = inhalt("start/hero.md");
  return {
    title: { absolute: kopf.titel ? `Sniixx — ${kopf.titel}` : "Sniixx" },
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: "/" },
  };
}

export default function StartSeite() {
  const hero = inhalt("start/hero.md");
  const fakten = abschnitte(inhalt("start/fakten.md").text);

  return (
    <>
      <section className="mx-auto w-full max-w-[1200px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        <div className="grid gap-10 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-end md:gap-14">
          <div>
            {hero.kopf.kicker && (
              <p className="mb-5 text-[13px] font-medium uppercase tracking-[0.08em] text-grau">{hero.kopf.kicker}</p>
            )}
            <h1 className="max-w-[16ch] text-[40px] font-extrabold leading-[1.0] tracking-[-0.03em] text-tinte sm:text-[56px] lg:text-[68px]">
              {hero.kopf.titel}
            </h1>
            {hero.kopf.untertitel && (
              <p className="mt-6 max-w-[42ch] text-[18px] leading-[1.45] text-grau sm:text-[20px]">{hero.kopf.untertitel}</p>
            )}
            <div className="mt-7">
              <a
                href={registrierenUrl()}
                className="inline-block rounded-full bg-akzent px-6 py-3.5 text-[16px] font-bold text-akzent-text hover:opacity-90"
              >
                {hero.kopf.knopf || "30 Tage kostenlos testen"}
              </a>
              {hero.kopf.hinweis && <p className="mt-3 text-[14px] text-grau">{hero.kopf.hinweis}</p>}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="hidden aspect-[9/13] max-w-[360px] items-center justify-center border border-dashed border-linie p-6 text-center text-[13px] text-grau md:flex"
          >
            Screenshot: Dashboard auf dem Handy (Phase 2)
          </div>
        </div>
        {hero.text && (
          <div className="mt-10">
            <Markdown text={hero.text} />
          </div>
        )}
      </section>

      {fakten.teile.length > 0 && (
        <section className="border-y border-linie">
          <div className="mx-auto grid w-full max-w-[1200px] md:grid-cols-3">
            {fakten.teile.map((f, i) => (
              <div
                key={f.titel}
                className={[
                  "px-5 py-5 sm:px-8",
                  i > 0 ? "border-t border-linie md:border-l md:border-t-0" : "",
                ].join(" ")}
              >
                <p className="text-[15px] font-bold text-tinte">{f.titel}</p>
                <p className="mt-0.5 text-[15px] leading-[1.5] text-grau">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
