import type { Metadata } from "next";
import Faq from "@/components/Faq";
import { kanonisch } from "@/lib/app";
import { faqGruppen } from "@/lib/faq";
import { slug } from "@/lib/slug";

export const metadata: Metadata = {
  title: "Fragen und Antworten",
  description: "Geräte, Coach, Daten und Sicherheit, Probezeit und Abo, Gesundheit — die Fragen, die vor dem ersten Konto kommen, mit ehrlichen Antworten.",
  alternates: { canonical: kanonisch("/faq") },
};

/**
 * Alle Fragen, nach Gruppen. Die Gruppen kommen aus content/faq/, eine
 * Datei je Gruppe; die Reihenfolge steht in lib/faq.ts.
 */
export default function FaqSeite() {
  const gruppen = faqGruppen();
  return (
    <>
      <header className="mx-auto w-full max-w-[1200px] px-5 pb-10 pt-12 sm:px-8 sm:pb-14 sm:pt-16">
        <div className="max-w-[62ch] space-y-4">
          <h1 className="text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[52px]">Fragen und Antworten</h1>
          <p className="text-[18px] leading-[1.5] text-grau sm:text-[20px]">Was vor dem ersten Konto gefragt wird — und was ehrlich dazugehört.</p>
        </div>
        <nav aria-label="Gruppen" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-grau">
          {gruppen.map((g) => (
            <a key={g.datei} href={`#${slug(g.titel)}`} className="hover:text-tinte">
              {g.titel}
            </a>
          ))}
        </nav>
      </header>
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-8 sm:px-8">
        {gruppen.map((g) => (
          <section key={g.datei} id={slug(g.titel)} className="scroll-mt-6 py-8 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] md:gap-14">
            <h2 className="mb-4 text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[30px] md:mb-0">{g.titel}</h2>
            <Faq fragen={g.fragen} />
          </section>
        ))}
      </div>
    </>
  );
}
