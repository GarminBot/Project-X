import type { Metadata } from "next";
import Faq from "@/components/Faq";
import { kanonisch } from "@/lib/app";
import { faqGruppen } from "@/lib/faq";
import { vorschau } from "@/lib/metadaten";
import { slug } from "@/lib/slug";
import { UnterseiteKopf } from "@/components/Unterseite";
import { Brotkrumen } from "@/components/Strukturdaten";

export const metadata: Metadata = {
  title: "FAQ: Trainingsplan-App, Geräte, Daten und Abo",
  description: "Geräte, Coach, Daten und Sicherheit, Probezeit und Abo, Gesundheit — die Fragen, die vor dem ersten Konto kommen, mit ehrlichen Antworten.",
  alternates: { canonical: kanonisch("/faq") },
  openGraph: vorschau("/faq"),
};

/**
 * Alle Fragen, nach Gruppen, schwarz und weiss im Wechsel. Die Gruppen kommen
 * aus content/faq/, eine Datei je Gruppe; die Reihenfolge steht in lib/faq.ts.
 */
export default function FaqSeite() {
  const gruppen = faqGruppen();
  return (
    <>
      <Brotkrumen pfad="/faq" />
      <UnterseiteKopf kopf={{ titel: "Fragen und Antworten", untertitel: "Was vor dem ersten Konto gefragt wird — und was ehrlich dazugehört." }} />
      <nav aria-label="Gruppen" className="raum">
        <ul className="breit hebe saetze">
          {gruppen.map((g) => (
            <li key={g.datei}>
              <a href={`#${slug(g.titel)}`}>{g.titel}</a>
            </li>
          ))}
        </ul>
      </nav>
      {gruppen.map((g, i) => (
        <section key={g.datei} id={slug(g.titel)} className={["scroll-mt-16 raum", i % 2 === 0 ? "hell" : ""].join(" ")}>
          <div className="breit">
            <h2 className="hebe titel-riese mb-8 sm:mb-14">{g.titel}</h2>
            <Faq fragen={g.fragen} />
          </div>
        </section>
      ))}
    </>
  );
}
