import Link from "next/link";

/**
 * Ein Abschnitt der Startseite: ein Kicker nur dort, wo er etwas ordnet
 * (nicht ueber jedem Titel — das ist der Rhythmus jeder generierten Seite),
 * die Ueberschrift links und gross, darunter der Inhalt. Der Kopf blendet
 * beim Erreichen ein (.hebe). Statt Haarlinien trennt das Schwarz.
 *
 * Groessen, Rand und Abstand kommen aus globals.css (.titel-gross, .breit,
 * .abschnitt). `weg` ist ein Verweis rechts neben der Ueberschrift.
 */
export default function Abschnitt({
  id,
  kicker,
  titel,
  einleitung,
  children,
  weg,
  eng = false,
  angebot = false,
}: {
  id?: string;
  kicker?: string;
  titel?: string;
  einleitung?: string;
  children?: React.ReactNode;
  weg?: { href: string; text: string };
  eng?: boolean;
  /** Die Einleitung nennt die Probezeit als Angebot: /bewegung.js setzt dort die Tage eines Aktionscodes ein. */
  angebot?: boolean;
}) {
  return (
    <section id={id}>
      <div className={`breit ${eng ? "abschnitt-eng" : "abschnitt"}`}>
        {(kicker || titel) && (
          <header className="hebe mb-8 sm:mb-10">
            {kicker && <p className="kicker mb-4">{kicker}</p>}
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
              {titel && <h2 className="titel-gross max-w-[22ch] text-tinte">{titel}</h2>}
              {weg && (
                <Link href={weg.href} className="weg text-tinte">
                  {weg.text}
                </Link>
              )}
            </div>
            {einleitung && <p data-angebot={angebot || undefined} className="mt-4 max-w-[60ch] text-[16px] leading-[1.5] text-grau sm:text-[17px]">{einleitung}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
