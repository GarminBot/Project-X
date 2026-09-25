/**
 * Ein Abschnitt der Startseite oder einer Unterseite: Haarlinie oben, ein
 * Kicker nur dort, wo er etwas ordnet (nicht ueber jedem Titel — das ist der
 * Rhythmus jeder generierten Seite), grosse Ueberschrift links, darunter der
 * Inhalt. Der Kopf blendet beim Erreichen ein (.hebe).
 *
 * `nacht` stellt den Abschnitt auf den dunklen Grund (.nacht in globals.css):
 * dieselben Komponenten, andere Tokens.
 */
export default function Abschnitt({
  id,
  kicker,
  titel,
  einleitung,
  children,
  ohneLinie = false,
  nacht = false,
  eng = false,
}: {
  id?: string;
  kicker?: string;
  titel?: string;
  einleitung?: string;
  children?: React.ReactNode;
  ohneLinie?: boolean;
  nacht?: boolean;
  eng?: boolean;
}) {
  return (
    <section id={id} className={[nacht ? "nacht" : "", ohneLinie || nacht ? "" : "border-t border-linie"].join(" ")}>
      <div className={["mx-auto w-full max-w-[1280px] px-5 sm:px-8", eng ? "py-14 sm:py-20" : "py-16 sm:py-24 lg:py-28"].join(" ")}>
        {(kicker || titel) && (
          <header className="hebe mb-12 max-w-[64ch] sm:mb-16">
            {kicker && <p className="mb-4 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">{kicker}</p>}
            {titel && (
              <h2 className="text-[34px] font-extrabold leading-[1.0] tracking-[-0.035em] text-tinte sm:text-[48px] lg:text-[58px]">{titel}</h2>
            )}
            {einleitung && <p className="mt-5 max-w-[52ch] text-[18px] leading-[1.5] text-grau sm:text-[20px]">{einleitung}</p>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
