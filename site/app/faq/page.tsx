import type { Metadata } from "next";
import Faq from "@/components/Faq";
import { kanonisch } from "@/lib/app";
import { faqGruppen } from "@/lib/faq";
import { vorschau } from "@/lib/metadaten";
import { slug } from "@/lib/slug";
import { Brotkrumen } from "@/components/Strukturdaten";

export const metadata: Metadata = {
  title: "FAQ: Trainingsplan-App, Geräte, Daten und Abo",
  description: "Geräte, Coach, Daten und Sicherheit, Probezeit und Abo, Gesundheit — die Fragen, die vor dem ersten Konto kommen, mit ehrlichen Antworten.",
  alternates: { canonical: kanonisch("/faq") },
  openGraph: vorschau("/faq"),
};

/**
 * Alle Fragen, nach Gruppen. Die Gruppen kommen aus content/faq/, eine
 * Datei je Gruppe; die Reihenfolge steht in lib/faq.ts. Der Gruppentitel
 * bleibt am Laptop stehen, waehrend die Fragen vorbeirollen.
 */
export default function FaqSeite() {
  const gruppen = faqGruppen();
  return (
    <>
      <Brotkrumen pfad="/faq" />
      <header className="mx-auto w-full max-w-[1280px] px-5 pb-10 pt-14 sm:px-8 sm:pb-14 sm:pt-20">
        <div className="max-w-[62ch] space-y-5">
          <h1 className="auftritt text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[60px]">Fragen und Antworten</h1>
          <p className="auftritt text-[18px] leading-[1.5] text-grau sm:text-[21px]" style={{ "--verzug": "100ms" } as React.CSSProperties}>
            Was vor dem ersten Konto gefragt wird — und was ehrlich dazugehört.
          </p>
        </div>
        <nav aria-label="Gruppen" className="auftritt mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium text-grau" style={{ "--verzug": "200ms" } as React.CSSProperties}>
          {gruppen.map((g) => (
            <a key={g.datei} href={`#${slug(g.titel)}`} className="link-nav">
              {g.titel}
            </a>
          ))}
        </nav>
      </header>
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-8 sm:px-8">
        {gruppen.map((g) => (
          <section key={g.datei} id={slug(g.titel)} className="hebe scroll-mt-24 border-t border-linie py-10 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-14">
            <h2 className="mb-4 text-[26px] font-extrabold leading-[1.1] tracking-[-0.025em] text-tinte sm:text-[32px] md:sticky md:top-28 md:mb-0 md:self-start">{g.titel}</h2>
            <Faq fragen={g.fragen} />
          </section>
        ))}
      </div>
    </>
  );
}
