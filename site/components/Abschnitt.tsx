/**
 * Ein Abschnitt der Startseite oder einer Unterseite: Haarlinie oben,
 * Kicker in Kapitaelchen, grosse Ueberschrift links, darunter der Inhalt.
 * Kein Kasten, kein Schatten — der Rhythmus entsteht aus Abstand und Linie.
 */
export default function Abschnitt({
  id,
  kicker,
  titel,
  einleitung,
  children,
  ohneLinie = false,
}: {
  id?: string;
  kicker?: string;
  titel?: string;
  einleitung?: string;
  children?: React.ReactNode;
  ohneLinie?: boolean;
}) {
  return (
    <section id={id} className={ohneLinie ? "" : "border-t border-linie"}>
      <div className="mx-auto w-full max-w-[1200px] px-5 py-14 sm:px-8 sm:py-20">
        {(kicker || titel) && (
          <header className="mb-10 max-w-[62ch] sm:mb-12">
            {kicker && <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.08em] text-grau">{kicker}</p>}
            {titel && (
              <h2 className="text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-tinte sm:text-[40px]">{titel}</h2>
            )}
            {einleitung && <p className="mt-4 text-[18px] leading-[1.5] text-grau">{einleitung}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
